/**
 * recipe-lookup.js
 *
 * Bob is the agent. It has Local-Carbon-MCP in its MCP config which exposes
 * get_recipes. Bob's only job here is recipe selection:
 *
 *   1. Call get_recipes to find the best-matching recipe for the user's query.
 *   2. Call attempt_completion with result: "done" — no JSON copying.
 *
 * Bob does NOT generate data. Data comes from the caller (server.js).
 *
 * Result extraction:
 *   We parse the get_recipes tool_result directly from the stream-json output
 *   instead of asking Bob to copy it into attempt_completion. This avoids a
 *   second LLM inference pass that transcribes data we already have.
 *   attempt_completion is kept in --allowed-tools so Bob exits cleanly and
 *   quickly after calling it with the short "done" string.
 */

import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

const BOB_BIN     = process.env.BOB_BIN ?? 'bob';
const BOB_TIMEOUT = Number(process.env.BOB_TIMEOUT_MS ?? 60_000);
const MCP_SERVER  = process.env.BOB_MCP_SERVER ?? 'Local-Carbon-MCP';

// ---------------------------------------------------------------------------
// Prompt
// ---------------------------------------------------------------------------

function buildPrompt(query, appData) {
  return (
    `You are a Carbon UI agent. The user has requested: "${query}"\n\n` +
    `Call get_recipes once with the core subject keywords from the request as the query string. Use limit: 1.\n` +
    `Example: "Show me my latest transactions" → query: "latest transactions"\n` +
    `Example: "Give me a server health dashboard" → query: "server health"\n` +
    `Strip filler words (show me, give me, my, please, etc.) — keep only the domain nouns.\n\n` +
    `After get_recipes returns, immediately call attempt_completion with result: "done". Do not summarize or repeat the output.` +
    (appData ? `\n\nContext (for reference only): ${JSON.stringify(appData)}` : '')
  );
}

// ---------------------------------------------------------------------------
// Bob invocation
// ---------------------------------------------------------------------------

async function runBob(prompt) {
  const env = { ...process.env, BOB_SKIP_RULES: 'true' };

  const { stdout, stderr } = await execFileAsync(
    BOB_BIN,
    [
      '--chat-mode', 'ask',
      '--output-format', 'stream-json',
      '--hide-intermediary-output',
      '--allowed-mcp-server-names', MCP_SERVER,
      '--allowed-tools', 'get_recipes', '--allowed-tools', 'attempt_completion',
      prompt,
    ],
    { env, timeout: BOB_TIMEOUT, maxBuffer: 4 * 1024 * 1024 },
  );

  if (stderr) {
    const meaningful = stderr.split('\n')
      .filter(l => !l.includes('[DEP0040]') && !l.includes('DeprecationWarning') && !l.includes('node --trace') && !l.includes('[ERROR] [ImportProcessor]') && l.trim())
      .join('\n');
    if (meaningful) console.warn('[recipe-lookup] Bob stderr:', meaningful);
  }

  return stdout.trim();
}

// ---------------------------------------------------------------------------
// Result extraction
// ---------------------------------------------------------------------------

/**
 * Parse Bob's stream-json output and extract the recipe directly from the
 * get_recipes tool_result event — not from attempt_completion output.
 *
 * We build a tool_id→tool_name map from tool_use events, find the tool_result
 * whose tool_id maps to "get_recipes", and parse it directly.
 */
function extractRecipe(streamJsonOutput) {
  const lines = streamJsonOutput.split('\n').filter(l => l.trim().startsWith('{'));

  const toolNames = new Map();
  let initTs = null;

  for (const line of lines) {
    try {
      const event = JSON.parse(line);

      if (event.type === 'init') {
        initTs = new Date(event.timestamp).getTime();
      }

      if (event.type === 'tool_use') {
        toolNames.set(event.tool_id, event.tool_name);
        if (initTs) {
          const elapsed = new Date(event.timestamp).getTime() - initTs;
          console.log(`[recipe-lookup] ⏱ Bob tool_use ${event.tool_name} at +${elapsed}ms`);
        }
      }

      if (event.type === 'tool_result' && initTs) {
        const elapsed = new Date(event.timestamp).getTime() - initTs;
        const toolName = toolNames.get(event.tool_id) ?? '?';
        const preview = typeof event.output === 'string' ? event.output.slice(0, 120) : '(non-string)';
        console.log(`[recipe-lookup] ⏱ Bob tool_result (${toolName}) at +${elapsed}ms — ${preview}`);

        if (toolName === 'get_recipes') {
          const payload = JSON.parse(event.output);
          return payload.results?.[0] ?? null;
        }
      }

      if (event.type === 'result' && initTs) {
        const elapsed = new Date(event.timestamp).getTime() - initTs;
        console.log(`[recipe-lookup] ⏱ Bob result at +${elapsed}ms — duration_ms=${event.stats?.duration_ms} tokens_in=${event.stats?.input_tokens} tokens_out=${event.stats?.output_tokens}`);
      }
    } catch { /* skip malformed lines */ }
  }

  return null;
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Ask Bob to find the best-matching recipe for `query`.
 * Returns { recipeName, a2ui } or null if nothing matched.
 *
 * @param {string} query         The user's natural-language request.
 * @param {object|null} appData  Optional: app data context forwarded to Bob.
 * @returns {Promise<{recipeName: string, a2ui: object[]} | null>}
 */
export async function lookupRecipe(query, appData = null) {
  const t0 = Date.now();
  console.log(`[recipe-lookup] ── lookupRecipe start: "${query}"`);

  const prompt = buildPrompt(query, appData);

  let raw;
  try {
    raw = await runBob(prompt);
  } catch (err) {
    console.error(`[recipe-lookup] Bob invocation failed: ${err.message}`);
    throw new Error(`Bob unavailable: ${err.message}`);
  }
  console.log(`[recipe-lookup] ⏱ Bob total: ${Date.now() - t0}ms`);

  const recipe = extractRecipe(raw);

  if (!recipe?.a2ui) {
    console.warn(`[recipe-lookup] Bob found no recipe for query: "${query}"`);
    return null;
  }

  console.log(`[recipe-lookup] ⏱ lookupRecipe done: ${Date.now() - t0}ms — picked "${recipe.name}"`);
  return { recipeName: recipe.name, a2ui: recipe.a2ui };
}
