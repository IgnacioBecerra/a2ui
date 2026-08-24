/**
 * server.js
 *
 * Carbon Recipes A2UI agent — Node/Express.
 *
 * Protocol: A2A JSON-RPC 2.0 over HTTP + SSE streaming.
 *
 * Flow per user message:
 *   1. lookupRecipe(query, appData)
 *      Bob calls get_recipes via Local-Carbon-MCP and returns:
 *        { recipeName, a2ui }
 *      Bob picks the recipe; Bob does NOT generate data.
 *   2. Data resolution (server owns this):
 *        appData provided by client  → use verbatim  (production path)
 *        no appData                  → getMockData(recipeName)  (dev path)
 *      In production, replace getMockData with real DB/API calls here.
 *   3. spliceData — merges data into updateDataModel messages.
 *   4. Stream the a2ui message array back as A2A SSE parts.
 *
 * Run: node server.js
 */

import express from 'express';
import cors from 'cors';
import { lookupRecipe } from './recipe-lookup.js';
import { getMockData } from './mock-data.js';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const _dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT ?? 10005);
const BASE_URL = process.env.BASE_URL ?? `http://localhost:${PORT}`;

// ---------------------------------------------------------------------------
// Data splicing — merge Bob's data object into a2ui updateDataModel messages
// ---------------------------------------------------------------------------

/**
 * For each key in `data`, write it into every updateDataModel message's
 * value object. Unknown keys are added; existing keys are overwritten.
 */
function spliceData(a2uiMessages, data) {
  if (!data || !Array.isArray(a2uiMessages)) return a2uiMessages;

  return a2uiMessages.map((msg) => {
    if (!msg.updateDataModel) return msg;
    const merged = { ...(msg.updateDataModel.value ?? {}) };
    for (const [key, val] of Object.entries(data)) {
      merged[key] = val;
    }
    return { ...msg, updateDataModel: { ...msg.updateDataModel, value: merged } };
  });
}

// ---------------------------------------------------------------------------
// A2A response helpers
// ---------------------------------------------------------------------------

const AGENT_EXTENSION_URI = 'https://a2ui.org/a2a-extension/a2ui/v0.9.1';

function agentCard() {
  return {
    name: 'Carbon Recipes Agent',
    description: 'Renders Carbon Design System UI dashboards from ai-recipe definitions.',
    url: BASE_URL,
    version: '1.0.0',
    defaultInputModes: ['text/plain'],
    defaultOutputModes: ['text/plain'],
    capabilities: {
      streaming: true,
      extensions: [
        {
          uri: AGENT_EXTENSION_URI,
          required: false,
          description: 'A2UI v0.9.1 surface rendering',
          params: { version: 'v0.9.1', acceptsInlineCatalogs: false, supportedCatalogIds: [] },
        },
      ],
    },
    skills: [
      {
        id: 'carbon_recipes',
        name: 'Carbon Recipes Dashboard',
        description: 'Renders IBM Carbon Design System dashboards from ai-recipe layouts.',
        tags: ['carbon', 'dashboard', 'transactions', 'metrics', 'recipes'],
        examples: [
          'Show me my latest transactions',
          'Give me a server health dashboard',
          'Show a metrics filter grid',
          'Show conditional server insights',
          'Show host list and incident summary',
          'Show the editor demo dashboard',
        ],
      },
    ],
  };
}

function sseEvent(data) {
  return `data: ${JSON.stringify(data)}\n\n`;
}

function rpcOk(id, result) {
  return { jsonrpc: '2.0', id, result };
}

function rpcErr(id, code, message) {
  return { jsonrpc: '2.0', id, error: { code, message } };
}

// ---------------------------------------------------------------------------
// Core handler
// ---------------------------------------------------------------------------

async function handleQuery(query, taskId, contextId, res, appData = null) {
  const t0 = Date.now();
  const ms = () => `+${Date.now() - t0}ms`;
  const newId = () => crypto.randomUUID();

  const sendWorking = (text) => res.write(sseEvent({
    jsonrpc: '2.0',
    id: newId(),
    result: {
      id: taskId,
      status: {
        state: 'working',
        message: {
          role: 'agent',
          kind: 'message',
          messageId: newId(),
          contextId,
          taskId,
          parts: [{ kind: 'text', text }],
        },
      },
    },
  }));

  console.log(`[server] ── handleQuery start: "${query}"`);
  sendWorking('Finding the right recipe…');
  console.log(`[server] ⏱ ${ms()} sendWorking done`);

  // Step 1: Bob picks the recipe and returns its a2ui structure
  const result = await lookupRecipe(query, appData);
  console.log(`[server] ⏱ ${ms()} lookupRecipe done — ${result ? `"${result.recipeName}"` : 'no match'}`);

  if (!result) {
    res.write(sseEvent({
      jsonrpc: '2.0',
      id: newId(),
      result: {
        id: taskId,
        status: {
          state: 'completed',
          message: {
            role: 'agent',
            kind: 'message',
            messageId: newId(),
            contextId,
            taskId,
            parts: [{ kind: 'text', text: "Sorry, I couldn't find a recipe matching your request." }],
          },
        },
      },
    }));
    return;
  }

  // Step 2: Resolve data — server's responsibility, not Bob's.
  const data = appData ?? getMockData(result.recipeName)?.data ?? null;
  console.log(`[server] ⏱ ${ms()} data resolved — source: ${appData ? 'client appData' : 'mock'} (${data ? Object.keys(data).length : 0} keys)`);

  // Step 3: Splice data into updateDataModel messages
  const a2uiMessages = data ? spliceData(result.a2ui, data) : result.a2ui;
  console.log(`[server] ⏱ ${ms()} spliceData done — ${a2uiMessages.length} messages`);

  // Stream each a2ui message as a separate A2A data part
  for (let i = 0; i < a2uiMessages.length; i++) {
    res.write(sseEvent({
      jsonrpc: '2.0',
      id: newId(),
      result: {
        id: taskId,
        status: {
          state: 'working',
          message: {
            role: 'agent',
            kind: 'message',
            messageId: newId(),
            contextId,
            taskId,
            parts: [{ kind: 'data', data: a2uiMessages[i] }],
          },
        },
      },
    }));
    console.log(`[server] ⏱ ${ms()} wrote a2ui message [${i}] type=${Object.keys(a2uiMessages[i]).filter(k => k !== 'version').join(',')}`);
  }

  // Final completed status
  res.write(sseEvent({
    jsonrpc: '2.0',
    id: newId(),
    result: {
      id: taskId,
      status: {
        state: 'completed',
        message: {
          role: 'agent',
          kind: 'message',
          messageId: newId(),
          contextId,
          taskId,
          parts: [{ kind: 'text', text: `Here's your Carbon dashboard.` }],
        },
      },
    },
  }));
  console.log(`[server] ⏱ ${ms()} handleQuery complete`);
}

// ---------------------------------------------------------------------------
// Express app
// ---------------------------------------------------------------------------

const app = express();
app.use(cors());
app.use(express.json({ limit: '1mb' }));

// Keep SSE connections alive
app.use((req, _res, next) => {
  if ((req.headers.accept ?? '').includes('text/event-stream')) {
    req.socket?.setKeepAlive?.(true);
    req.socket?.setTimeout?.(0);
  }
  next();
});

// Agent card
app.get('/.well-known/agent-card.json', (_req, res) => res.json(agentCard()));

// Health
app.get('/health', (_req, res) => res.json({ ok: true }));

// A2A JSON-RPC entry point
app.post('/', async (req, res) => {
  const body = req.body;
  const { id, method, params } = body ?? {};

  // Batch not needed for this demo
  if (method === 'initialize') {
    return res.json(rpcOk(id, {
      protocolVersion: '2025-03-26',
      capabilities: {},
      serverInfo: { name: 'carbon-recipes-agent', version: '1.0.0' },
    }));
  }

  if (method !== 'message/stream' && method !== 'message/send') {
    return res.json(rpcErr(id, -32601, `Method not found: ${method}`));
  }

  // Extract text query and optional app data context
  const parts = params?.message?.parts ?? [];
  const query = parts.find((p) => p.kind === 'text' || p.text)?.text?.trim() ?? '';
  const appContextPart = parts.find((p) => p.kind === 'data' && p.data?.type === 'app-context');
  const appData = appContextPart?.data?.payload ?? null;

  if (!query) {
    return res.json(rpcErr(id, -32602, 'No text message provided'));
  }

  const taskId = crypto.randomUUID();
  const contextId = params?.metadata?.contextId ?? crypto.randomUUID();

  // SSE stream
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  // Initial task creation event
  res.write(sseEvent({
    jsonrpc: '2.0',
    id,
    result: {
      id: taskId,
      contextId,
      status: { state: 'submitted' },
    },
  }));

  try {
    await handleQuery(query, taskId, contextId, res, appData);
  } catch (err) {
    console.error('[server] handleQuery error:', err);
    res.write(sseEvent({
      jsonrpc: '2.0',
      id: crypto.randomUUID(),
      result: {
        id: taskId,
        status: {
          state: 'failed',
          message: {
            role: 'agent', kind: 'message',
            messageId: crypto.randomUUID(), contextId, taskId,
            parts: [{ kind: 'text', text: `Error: ${err.message}` }],
          },
        },
      },
    }));
  } finally {
    res.write('data: [DONE]\n\n');
    res.end();
  }
});

app.listen(PORT, () => {
  console.log(`Carbon Recipes agent running at ${BASE_URL}`);
  console.log(`  Bob MCP server: ${process.env.BOB_MCP_SERVER ?? 'Local-Carbon-MCP'}`);
});
