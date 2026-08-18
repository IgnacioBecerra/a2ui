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

"""Prompt construction for the Carbon Recipes A2UI agent."""

import json
import os
from pathlib import Path

from a2ui.schema.constants import VERSION_0_9_1, A2UI_OPEN_TAG, A2UI_CLOSE_TAG

# ---------------------------------------------------------------------------
# Paths
# ---------------------------------------------------------------------------
_HERE = Path(__file__).parent
_RECIPES_PATH = _HERE / "recipes.json"

ROLE_DESCRIPTION = (
    "You are a helpful dashboard assistant. "
    "Your job is to render IBM Carbon Design System UI dashboards in response to "
    "user requests. Your final output MUST be an A2UI JSON block."
)

# ---------------------------------------------------------------------------
# Load recipes once at import time
# ---------------------------------------------------------------------------
def _load_recipes() -> list[dict]:
    with open(_RECIPES_PATH, encoding="utf-8") as f:
        return json.load(f)


RECIPES: list[dict] = _load_recipes()

# Build a recipe index: lowercase name → recipe
RECIPE_INDEX: dict[str, dict] = {r["name"].lower(): r for r in RECIPES}

# ---------------------------------------------------------------------------
# Workflow / UI description
# ---------------------------------------------------------------------------
def _build_recipe_list() -> str:
    lines = []
    for r in RECIPES:
        tags = ", ".join(r.get("tags", []))
        lines.append(f'  - **{r["name"]}** — {r["description"]} (tags: {tags})')
    return "\n".join(lines)


UI_DESCRIPTION = f"""
You have access to the following ai-recipes. Each recipe defines a pre-designed
Carbon component layout. Choose the most appropriate recipe based on the user's
request, then populate its `updateDataModel` with realistic data.

Available recipes:
{_build_recipe_list()}

## Key rules

- ALWAYS use `version: "v0.9.1"` in all A2UI messages.
- The `catalogId` MUST be `"https://a2ui.org/samples/carbon-recipes/catalog.json"`.
- Use the recipe's component tree exactly as defined in the few-shot examples.
  Do NOT invent new component IDs or restructure the layout.
- Populate `updateDataModel` with realistic, contextually appropriate data.
- For `ContainedList` components, limit items to the 5 most recent.
- For `BigNumber` components, supply a meaningful numeric `value`.
- Date/time in spans that start with "Based on..." should use the format:
  "Based on <day><suffix> <Month>, <year> HH:MM:SS - HH:MM:SS"
  (e.g. "Based on 19th Mar, 2026 09:21:00 - 09:51:40")
- After the {A2UI_OPEN_TAG}...{A2UI_CLOSE_TAG} block you may add a brief
  conversational sentence explaining what was rendered.
"""


def get_text_prompt() -> str:
    """Fallback text-only prompt (no UI)."""
    return (
        "You are a helpful dashboard assistant. "
        "Describe the requested metrics or data in plain text.\n\n"
        "Available topics: latest transactions, server health, metrics dashboard, "
        "host list, conditional insights."
    )
