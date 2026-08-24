# Carbon Recipes A2UI Agent

A Carbon UI agent that uses **Bob** as the LLM layer. Bob calls `get_recipes`
via its Local-Carbon-MCP config, generates contextual data, and returns A2UI
v0.9.1 messages that the client renders as live IBM Carbon components.

## Architecture

```
client (port 5173)
  └── A2A JSON-RPC → server.js (port 10005)
        └── Bob CLI
              └── Local-Carbon-MCP → get_recipes
                    └── recipeConverter → { a2ui: [...], data: {...} }
        └── spliceData → stream A2A SSE → client renders Carbon components
```

Bob is the agent. It has `Local-Carbon-MCP` registered in its MCP settings,
which points to `carbon-mcp-internal` running locally with `RECIPES_ENABLED=true`.
Bob calls `get_recipes`, picks the best recipe, generates realistic data for
every data-bound component, and returns a JSON envelope `{ a2ui, data }`.
`server.js` splices the data into the `updateDataModel` messages and streams
the result back as A2A SSE parts.

## Prerequisites

- Node.js ≥ 20
- Bob Shell with `Local-Carbon-MCP` registered in MCP settings, pointing to
  `carbon-mcp-internal` running locally
- `carbon-mcp-internal` running with `RECIPES_ENABLED=true` and `OIDC_ENFORCE=false`

## carbon-mcp-internal setup

In `carbon-mcp-internal/.env.local`:

```
RECIPES_ENABLED=true
OIDC_ENFORCE=false
```

Then start it:

```bash
cd /path/to/carbon-mcp-internal
npm run dev   # listens on 127.0.0.1:8080
```

## Bob MCP setup

In Bob's MCP settings, add a server named **`Local-Carbon-MCP`** (or whatever
you prefer, then set `BOB_MCP_SERVER` to match):

```json
"Local-Carbon-MCP": {
  "type": "streamable-http",
  "url": "http://127.0.0.1:8080/mcp",
  "headers": { "Authorization": "Bearer <your-ibm-token>" },
  "alwaysAllow": ["get_recipes"]
}
```

## Quick start

```bash
# Terminal 1 — carbon-mcp-internal
cd /path/to/carbon-mcp-internal
npm run dev

# Terminal 2 — this agent
cd samples/agent/adk/carbon-recipes
cp .env.example .env
node server.js          # runs on port 10005

# Terminal 3 — Vite client (from repo root)
cd samples/agent/adk/carbon-recipes/client
yarn dev                # runs on port 5173

# Open http://localhost:5173
```

## Environment variables

| Variable | Default | Description |
|---|---|---|
| `PORT` | `10005` | Agent server port |
| `BOB_MCP_SERVER` | `Local-Carbon-MCP` | Bob MCP server name for `get_recipes` |
| `BOB_BIN` | `bob` | Path to Bob CLI binary |
| `BOB_TIMEOUT_MS` | `60000` | Bob invocation timeout (ms) |

## Project layout

```
carbon-recipes/
├── server.js           # A2A shell: invokes Bob, splices data, streams SSE
├── recipe-lookup.js    # Bob invocation: prompt → get_recipes → { a2ui, data }
├── catalog/
│   └── carbon_catalog.json
├── client/             # Vite/Lit chat + Carbon web components renderer
├── examples/
│   └── 0.9.1/          # Pre-built A2UI examples (reference only)
├── package.json
└── .env.example
```
