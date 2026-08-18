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

"""Entry point for the Carbon Recipes A2UI agent server."""

import logging
import os

import click
import uvicorn
from a2a.server.apps import A2AStarletteApplication
from a2a.server.request_handlers import DefaultRequestHandler
from a2a.server.tasks import InMemoryTaskStore
from dotenv import load_dotenv
from starlette.middleware.cors import CORSMiddleware

from agent import CarbonRecipesAgent
from agent_executor import CarbonRecipesAgentExecutor

load_dotenv()
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)


@click.command()
@click.option("--host", default="localhost", help="Host to bind the server to.")
@click.option("--port", default=10005, help="Port to listen on.")
def main(host: str, port: int) -> None:
    """Run the Carbon Recipes A2UI demo agent."""
    if not os.getenv("GOOGLE_GENAI_USE_VERTEXAI") == "TRUE":
        if not os.getenv("GEMINI_API_KEY"):
            logger.error(
                "GEMINI_API_KEY is not set. "
                "Set it in .env or export GEMINI_API_KEY=<your-key>."
            )
            raise SystemExit(1)

    base_url = f"http://{host}:{port}"
    agent = CarbonRecipesAgent(base_url=base_url)
    executor = CarbonRecipesAgentExecutor(agent)

    handler = DefaultRequestHandler(
        agent_executor=executor,
        task_store=InMemoryTaskStore(),
    )
    server = A2AStarletteApplication(
        agent_card=agent.agent_card,
        http_handler=handler,
    )
    app = server.build()
    app.add_middleware(
        CORSMiddleware,
        allow_origins=["*"],
        allow_credentials=False,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    logger.info(f"Carbon Recipes agent running at {base_url}")
    uvicorn.run(app, host=host, port=port)


if __name__ == "__main__":
    main()
