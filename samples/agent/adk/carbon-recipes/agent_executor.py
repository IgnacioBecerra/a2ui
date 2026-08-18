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

"""A2A AgentExecutor for the Carbon Recipes agent."""

import logging

from a2a.server.agent_execution import AgentExecutor, RequestContext
from a2a.server.events import EventQueue
from a2a.server.tasks import TaskUpdater
from a2a.types import (
    DataPart,
    Part,
    Task,
    TaskState,
    TextPart,
    UnsupportedOperationError,
)
from a2a.utils import new_agent_parts_message, new_agent_text_message, new_task
from a2a.utils.errors import ServerError
from a2ui.a2a.extension import try_activate_a2ui_extension

from agent import CarbonRecipesAgent

logger = logging.getLogger(__name__)


class CarbonRecipesAgentExecutor(AgentExecutor):
    """AgentExecutor for the Carbon Recipes A2UI demo."""

    def __init__(self, agent: CarbonRecipesAgent):
        self._agent = agent

    async def execute(
        self,
        context: RequestContext,
        event_queue: EventQueue,
    ) -> None:
        active_ui_version = try_activate_a2ui_extension(
            context, self._agent.agent_card
        )
        use_streaming = True
        query = ""

        if context.message and context.message.parts:
            for part in context.message.parts:
                if isinstance(part.root, DataPart):
                    if "useStreaming" in part.root.data:
                        use_streaming = part.root.data["useStreaming"]
                elif isinstance(part.root, TextPart):
                    query = part.root.text or ""

        if not query:
            query = context.get_user_input()

        logger.info(
            f"CarbonRecipesAgentExecutor: query='{query}' "
            f"ui_version={active_ui_version} streaming={use_streaming}"
        )

        task = context.current_task
        if not task:
            task = new_task(context.message)
            await event_queue.enqueue_event(task)

        updater = TaskUpdater(event_queue, task.id, task.context_id)

        async for item in self._agent.stream(
            query, task.context_id, active_ui_version, use_streaming=use_streaming
        ):
            is_complete = item["is_task_complete"]
            if not is_complete:
                message = None
                if "parts" in item:
                    message = new_agent_parts_message(
                        item["parts"], task.context_id, task.id
                    )
                elif "updates" in item:
                    message = new_agent_text_message(
                        item["updates"], task.context_id, task.id
                    )
                if message:
                    await updater.update_status(TaskState.working, message)
                continue

            await updater.update_status(
                TaskState.input_required,
                new_agent_parts_message(
                    item["parts"], task.context_id, task.id
                ),
            )
            break

    async def cancel(
        self, request: RequestContext, event_queue: EventQueue
    ) -> Task | None:
        raise ServerError(error=UnsupportedOperationError())
