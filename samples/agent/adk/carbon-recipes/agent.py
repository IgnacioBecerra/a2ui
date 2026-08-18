# Copyright 2024 Google LLC
#
# Licensed under the Apache License, Version 2.0 (the "License");
# you may not use this file except in compliance with the License.
# You may obtain a copy of the License at
#
#      https://www.apache.org/licenses/LICENSE-2.0
#
# Unless required by applicable law or agreed to in writing, software
# distributed under the License is distributed on an "AS IS" BASIS,
# WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
# See the License for the specific language governing permissions and
# limitations under the License.

"""Carbon Recipes A2UI agent."""

import logging
import os
from collections import OrderedDict
from collections.abc import AsyncIterable
from pathlib import Path
from typing import Any, Dict, Optional

from a2a.types import (
    AgentCapabilities,
    AgentCard,
    AgentSkill,
    Part,
    TextPart,
)
from google.adk.agents import run_config
from google.adk.agents.llm_agent import LlmAgent
from google.adk.artifacts import InMemoryArtifactService
from google.adk.memory.in_memory_memory_service import InMemoryMemoryService
from google.adk.models import Gemini
from google.adk.runners import Runner
from google.adk.sessions import InMemorySessionService
from google.genai import types

from a2ui.schema.constants import VERSION_0_9_1
from a2ui.inference_formats.direct_json import DirectJsonFormat
from a2ui.inference_formats.direct_json.streaming import DirectJsonStreamParser
from a2ui.schema.catalog import CatalogConfig
from a2ui.schema.catalog_provider import FileSystemCatalogProvider
from a2ui.schema.common_modifiers import remove_strict_validation
from a2ui.a2a.extension import get_a2ui_agent_extension
from a2ui.a2a.parts import stream_response_to_parts, parse_content_to_parts

from prompt_builder import (
    ROLE_DESCRIPTION,
    UI_DESCRIPTION,
    get_text_prompt,
)

logger = logging.getLogger(__name__)

_HERE = Path(__file__).parent
_CATALOG_PATH = _HERE / "catalog" / "carbon_catalog.json"
_EXAMPLES_PATH = _HERE / "examples" / VERSION_0_9_1


class CarbonRecipesAgent:
    """A2UI agent that renders Carbon Design System dashboards from ai-recipes."""

    SUPPORTED_CONTENT_TYPES = ["text/plain"]

    def __init__(self, base_url: str):
        self.base_url = base_url
        self._agent_name = "carbon_recipes_agent"
        self._user_id = "remote_agent"

        self._inference_formats: Dict[str, DirectJsonFormat] = {}
        self._ui_runners: Dict[str, Runner] = {}
        self._parsers: OrderedDict[str, DirectJsonStreamParser] = OrderedDict()
        self._max_parsers = 500

        # Build text-only runner
        self._text_runner: Optional[Runner] = self._build_runner(
            self._build_llm_agent()
        )

        # Build UI runner for v0.9.1
        inference_format = self._build_inference_format(VERSION_0_9_1)
        self._inference_formats[VERSION_0_9_1] = inference_format
        self._ui_runners[VERSION_0_9_1] = self._build_runner(
            self._build_llm_agent(inference_format)
        )

        self._agent_card = self._build_agent_card()

    @property
    def agent_card(self) -> AgentCard:
        return self._agent_card

    def _build_inference_format(self, version: str) -> DirectJsonFormat:
        catalog_provider = FileSystemCatalogProvider(str(_CATALOG_PATH))
        return DirectJsonFormat(
            version=version,
            catalogs=[
                CatalogConfig(
                    name="carbon-recipes-catalog",
                    provider=catalog_provider,
                    examples_path=str(_EXAMPLES_PATH),
                )
            ],
            schema_modifiers=[remove_strict_validation],
        )

    def _build_agent_card(self) -> AgentCard:
        extensions = [
            get_a2ui_agent_extension(
                VERSION_0_9_1,
                fmt.accepts_inline_catalogs,
                fmt.supported_catalog_ids,
            )
            for fmt in self._inference_formats.values()
        ]

        skill = AgentSkill(
            id="carbon_recipes",
            name="Carbon Recipes Dashboard",
            description=(
                "Renders IBM Carbon Design System dashboards using ai-recipe "
                "layouts. Ask about transactions, server health, metrics, and more."
            ),
            tags=["carbon", "dashboard", "transactions", "metrics", "recipes"],
            examples=[
                "Show me my latest transactions",
                "Give me a server health dashboard",
                "Show a metrics filter grid",
                "Display the incident summary",
            ],
        )

        return AgentCard(
            name="Carbon Recipes Agent",
            description=(
                "Renders Carbon Design System UI dashboards from ai-recipe "
                "definitions in response to natural language requests."
            ),
            url=self.base_url,
            version="1.0.0",
            default_input_modes=self.SUPPORTED_CONTENT_TYPES,
            default_output_modes=self.SUPPORTED_CONTENT_TYPES,
            capabilities=AgentCapabilities(
                streaming=True,
                extensions=extensions,
            ),
            skills=[skill],
        )

    def _build_runner(self, agent: LlmAgent) -> Runner:
        return Runner(
            app_name=self._agent_name,
            agent=agent,
            artifact_service=InMemoryArtifactService(),
            session_service=InMemorySessionService(),
            memory_service=InMemoryMemoryService(),
        )

    def _build_llm_agent(
        self, inference_format: Optional[DirectJsonFormat] = None
    ) -> LlmAgent:
        model_name = (
            os.getenv("MODEL_NAME")
            or os.getenv("LITELLM_MODEL")
            or "gemini-3.6-flash"
        ).split("/")[-1]

        if inference_format:
            instruction = inference_format.generate_system_prompt(
                role_description=ROLE_DESCRIPTION,
                ui_description=UI_DESCRIPTION,
                include_schema=True,
                include_examples=True,
                validate_examples=False,
            )
        else:
            instruction = get_text_prompt()

        return LlmAgent(
            model=Gemini(model=model_name),
            name="carbon_recipes_llm",
            description="Renders Carbon Design System dashboards from ai-recipes.",
            instruction=instruction,
            tools=[],  # No external tools — data is generated inline by the LLM
        )

    async def stream(
        self,
        query: str,
        session_id: str,
        ui_version: Optional[str] = None,
        use_streaming: bool = True,
    ) -> AsyncIterable[dict[str, Any]]:
        if ui_version:
            runner = self._ui_runners[ui_version]
            inference_format = self._inference_formats[ui_version]
            selected_catalog = inference_format.get_selected_catalog()
        else:
            runner = self._text_runner
            inference_format = None
            selected_catalog = None

        session = await runner.session_service.get_session(
            app_name=self._agent_name,
            user_id=self._user_id,
            session_id=session_id,
        )
        if session is None:
            session = await runner.session_service.create_session(
                app_name=self._agent_name,
                user_id=self._user_id,
                state={},
                session_id=session_id,
            )

        current_message = types.Content(
            role="user", parts=[types.Part.from_text(text=query)]
        )
        full_tokens: list[str] = []
        parts_streamed = False

        async def token_stream():
            async for event in runner.run_async(
                user_id=self._user_id,
                session_id=session.id,
                run_config=run_config.RunConfig(
                    streaming_mode=(
                        run_config.StreamingMode.SSE
                        if use_streaming
                        else run_config.StreamingMode.NONE
                    )
                ),
                new_message=current_message,
            ):
                if event.content and event.content.parts:
                    for p in event.content.parts:
                        if p.text:
                            full_tokens.append(p.text)
                            yield p.text

        if selected_catalog:
            if session_id not in self._parsers:
                self._parsers[session_id] = DirectJsonStreamParser(
                    catalog=selected_catalog
                )
                if len(self._parsers) > self._max_parsers:
                    self._parsers.popitem(last=False)
            else:
                self._parsers.move_to_end(session_id)

            async for part in stream_response_to_parts(
                self._parsers[session_id],
                token_stream(),
                version=ui_version,
            ):
                parts_streamed = True
                yield {"is_task_complete": False, "parts": [part]}
        else:
            async for token in token_stream():
                yield {"is_task_complete": False, "updates": token}

        final_content = "".join(full_tokens)
        if inference_format and selected_catalog:
            final_parts = parse_content_to_parts(
                final_content,
                parser=inference_format.parser,
                fallback_text="OK.",
                version=ui_version,
            )
        else:
            from a2ui.a2a.parts import parse_response_to_parts
            final_parts = parse_response_to_parts(
                final_content, fallback_text="OK.", version=ui_version
            )

        yield {
            "is_task_complete": True,
            "parts": [] if (use_streaming and parts_streamed) else final_parts,
        }
