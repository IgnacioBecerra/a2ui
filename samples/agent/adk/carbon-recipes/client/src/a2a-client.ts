/**
 * a2a-client.ts
 *
 * Reusable A2A + A2UI client. Sends messages to an A2A agent, processes the
 * SSE stream, feeds A2UI messages to a MessageProcessor, and renders incoming
 * surfaces into a container element via watchCarbonSurface.
 *
 * Nothing in here is Carbon-specific or demo-specific. The same module could
 * be dropped into any app that talks to an A2UI-capable A2A agent.
 */

import * as v0_9 from '@a2ui/web_core/v0_9';
import {carbonCatalog} from './catalog/index.js';
import {watchCarbonSurface} from './components/carbon-element.js';

const A2UI_EXTENSION_URI = 'https://a2ui.org/a2a-extension/a2ui/v0.9.1';

export interface A2AClientOptions {
  agentUrl: string;
  /** Container element where A2UI surfaces will be rendered. */
  surfaceContainer: HTMLElement;
  /** Called with a status string whenever connection/request state changes. */
  onStatus?: (text: string, isError?: boolean) => void;
  /** Called when the agent sends a text part (conversational text). */
  onAgentText?: (text: string) => void;
}

/**
 * Application data context sent alongside a user query.
 *
 * The agent uses this to pick the recipe whose component labels match the
 * data keys, and splices the values directly into updateDataModel instead
 * of generating mock data.
 *
 * Keys should mirror the recipe's updateDataModel keys exactly where possible.
 * Unknown keys are forwarded as-is and ignored during splicing.
 */
export type DataContext = Record<string, unknown>;

export class A2AClient {
  private readonly _agentUrl: string;
  private readonly _surfaceContainer: HTMLElement;
  private readonly _onStatus: (text: string, isError?: boolean) => void;
  private readonly _onAgentText: (text: string) => void;

  private readonly _sessionId = crypto.randomUUID();
  private readonly _processor = new v0_9.MessageProcessor(
    [carbonCatalog],
    undefined,
    {version: 'v0.9.1'},
  );
  private readonly _watchers = new Map<string, () => void>();

  constructor(opts: A2AClientOptions) {
    this._agentUrl = opts.agentUrl;
    this._surfaceContainer = opts.surfaceContainer;
    this._onStatus = opts.onStatus ?? (() => {});
    this._onAgentText = opts.onAgentText ?? (() => {});

    this._processor.onSurfaceCreated(surface => {
      const container = document.createElement('div');
      container.dataset['surfaceId'] = surface.id;
      this._surfaceContainer.appendChild(container);
      this._watchers.set(surface.id, watchCarbonSurface(surface, container));
    });

    this._processor.onSurfaceDeleted(id => {
      this._watchers.get(id)?.();
      this._watchers.delete(id);
      this._surfaceContainer.querySelector(`[data-surface-id="${id}"]`)?.remove();
    });
  }

  /** Check that the agent is reachable and update status accordingly. */
  async checkAgent(): Promise<void> {
    try {
      const r = await fetch(`${this._agentUrl}/.well-known/agent-card.json`);
      if (r.ok) {
        const card = await r.json();
        this._onStatus(`Connected · ${card.name ?? 'Agent'}`);
      } else {
        this._onStatus(`Agent not reachable (HTTP ${r.status})`, true);
      }
    } catch {
      this._onStatus(`Cannot connect to agent at ${this._agentUrl} — is it running?`, true);
    }
  }

  /**
   * Send a text message and process the SSE response.
   *
   * @param text     The user's natural-language request.
   * @param context  Optional application data to splice into the rendered UI.
   *                 When provided, the agent uses this instead of mock data and
   *                 factors the data shape into recipe selection.
   * @returns true if any A2UI surfaces were rendered.
   */
  async send(text: string, context?: DataContext): Promise<boolean> {
    this._onStatus('Sending…');

    const parts: object[] = [{kind: 'text', text}];
    if (context) {
      parts.push({kind: 'data', data: {type: 'app-context', payload: context}});
    }

    const payload = {
      jsonrpc: '2.0',
      id: crypto.randomUUID(),
      method: 'message/stream',
      params: {
        message: {
          role: 'user',
          kind: 'message',
          parts,
          extensions: [A2UI_EXTENSION_URI],
          messageId: crypto.randomUUID(),
        },
        configuration: {acceptedOutputModes: ['text/plain']},
        metadata: {contextId: this._sessionId},
      },
    };

    const resp = await fetch(`${this._agentUrl}/`, {
      method: 'POST',
      headers: {'Content-Type': 'application/json', Accept: 'text/event-stream'},
      body: JSON.stringify(payload),
    });

    if (!resp.ok) throw new Error(`HTTP ${resp.status} ${resp.statusText}`);

    this._onStatus('Streaming…');
    return this._processStream(resp);
  }

  private async _processStream(response: Response): Promise<boolean> {
    const reader = response.body!.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let hasRenderedUI = false;

    while (true) {
      const {done, value} = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, {stream: true});

      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';

      for (const line of lines) {
        if (!line.startsWith('data:')) continue;
        const dataStr = line.slice(5).trim();
        if (!dataStr || dataStr === '[DONE]') continue;

        let event: any;
        try { event = JSON.parse(dataStr); } catch { continue; }

        const parts: any[] =
          event.result?.status?.message?.parts ?? event.result?.artifact?.parts ?? [];

        for (const part of parts) {
          if (part.kind === 'data' || (part.data && !part.text)) {
            const data = part.data ?? {};
            if (data.version) {
              try {
                this._processor.processMessages([data]);
                hasRenderedUI = true;
              } catch (e) {
                console.error('[A2UI] processMessages error:', e, data);
              }
            }
          } else if (part.kind === 'text' || part.text) {
            const trimmed = (part.text ?? '').trim();
            if (trimmed.length > 3 && !trimmed.startsWith('<a2ui-json>')) {
              this._onAgentText(trimmed);
            }
          }
        }
      }
    }

    return hasRenderedUI;
  }
}
