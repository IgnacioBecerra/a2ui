# Carbon Recipes A2UI Agent

A minimal A2UI demo agent that renders IBM Carbon Design System UI components
in response to natural-language requests about the included ai-recipes.

## What it does

The user types a request like **"Show me my latest transactions"** in the chat.
The agent picks the matching recipe, generates an A2UI payload using Carbon web
components, and the client renders it live using `@carbon/web-components`.

## Recipes included

| Recipe | Trigger phrases |
|---|---|
| **Latest transactions** | "latest transactions", "show my transactions" |
| **Editor demo** | "dashboard", "editor demo", "system overview" |
| **Selectors grid** | "filter metrics", "selectors", "cpu usage filter" |
| **Conditional insights** | "server health", "conditional insights", "metrics" |
| **Links view** | "hosts", "links view", "incident summary" |
| **Latest transaction** | "transaction widget", "failed transactions" |

## Prerequisites

- Python ≥ 3.10
- [uv](https://github.com/astral-sh/uv) package manager
- A Google Gemini API key **or** Vertex AI credentials

## Quick start

```bash
# 1. Set your API key
cp .env.example .env
# Edit .env and add GEMINI_API_KEY=...

# 2. Run the agent server (default port 10005)
uv run .

# 3. Open the demo client in a browser
open client/index.html
```

The client connects to `http://localhost:10005` and renders Carbon components.

## Regenerating the catalog

```bash
# From repo root — regenerate catalog from @carbon/web-components
node tools/generate-carbon-catalog.mjs

# Regenerate A2UI examples from recipes.json
node tools/recipe-to-a2ui-examples.mjs \
  --recipes samples/agent/adk/carbon-recipes/recipes.json \
  --out     samples/agent/adk/carbon-recipes/examples/0.9.1
```

## Project layout

```
carbon-recipes/
├── catalog/
│   └── carbon_catalog.json   # A2UI catalog (auto-generated from CEM)
├── client/
│   └── index.html            # Standalone HTML chat client
├── examples/
│   └── 0.9.1/                # Few-shot A2UI examples per recipe
├── recipes.json              # Source recipe definitions (schema v2.0.0)
├── agent.py                  # CarbonRecipesAgent (A2A + ADK)
├── agent_executor.py         # A2A AgentExecutor
├── prompt_builder.py         # System prompt construction
├── __main__.py               # Entry point (uvicorn server)
├── pyproject.toml
└── .env.example
```
