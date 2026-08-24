/**
 * Carbon Recipes demo app element.
 *
 * The A2A + A2UI protocol wiring lives entirely in A2AClient.
 * This file is only responsible for the shell UI: header, chat sidebar,
 * quick-action chips, textarea, and the content pane where surfaces land.
 */

import {LitElement, html, css} from 'lit';
import {customElement, state, query} from 'lit/decorators.js';
import {repeat} from 'lit/directives/repeat.js';
import {SignalWatcher} from '@lit-labs/signals';

import {A2AClient, type DataContext} from './a2a-client.js';

// ---------------------------------------------------------------------------
// Sample data contexts — stand-ins for what a real app would fetch from its
// own APIs before sending a request to the agent.
// In production: replace these with live API calls.
// ---------------------------------------------------------------------------

const SAMPLE_DATA: Record<string, DataContext> = {
  'Show me my latest transactions': {
    Successful: {value: 18, total: 23},
    Failures:   {value: 5,  total: 23},
    'Most recent errors': [
      {label: 'payments-api — HTTP 503 (2m ago)'},
      {label: 'auth-svc — HTTP 500 (7m ago)'},
      {label: 'checkout-svc — HTTP 502 (11m ago)'},
      {label: 'order-mgr — HTTP 504 (19m ago)'},
      {label: 'inventory-svc — HTTP 429 (25m ago)'},
    ],
    time_range: 'Based on 20th Aug, 2026 09:21:00 - 09:51:00',
  },
  'Give me a server health dashboard': {
    CPU:     {value: 72.4, total: 100},
    Memory:  {value: 58.1, total: 100},
    Errors:  {value: 12,   total: 100},
    Latency: {value: 234,  total: 1000},
  },
  'Show a metrics filter grid': {
    Region: {items: [{id: 'us-south', text: 'us-south'}, {id: 'eu-de', text: 'eu-de'}, {id: 'ap-north', text: 'ap-north'}], selectedItem: null},
    Host:   {items: [{id: 'node-001.us-south.example.com', text: 'node-001'}, {id: 'node-002.eu-de.example.com', text: 'node-002'}], selectedItem: null},
    'Filter metric labels': {items: [{id: 'CPU Usage', text: 'CPU Usage'}, {id: 'Memory Usage', text: 'Memory Usage'}, {id: 'Disk I/O', text: 'Disk I/O'}], selectedItems: []},
    table: {
      headers: ['Host', 'Metric', 'Value', 'Unit'],
      rows: [
        ['node-001', 'CPU Usage',    '81.2', '%'],
        ['node-001', 'Memory Usage', '44.7', '%'],
        ['node-001', 'Disk I/O',     '12.3', 'MB/s'],
        ['node-002', 'CPU Usage',    '23.5', '%'],
        ['node-002', 'Memory Usage', '67.9', '%'],
        ['node-002', 'Disk I/O',     '8.1',  'MB/s'],
      ],
    },
  },
  'Show conditional server insights': {
    CPU:     {value: 88.3, total: 100},
    Memory:  {value: 61.0, total: 100},
    Errors:  {value: 7,    total: 100},
    Latency: {value: 312,  total: 1000},
  },
  'Show host list and incident summary': {
    table: {
      headers: ['Host', 'Region', 'Status', 'CPU %', 'Mem %'],
      rows: [
        ['node-001.us-south.example.com', 'us-south', 'Running',  '72.1', '44.3'],
        ['node-002.eu-de.example.com',    'eu-de',    'Degraded', '91.4', '88.2'],
        ['node-003.ap-north.example.com', 'ap-north', 'Running',  '34.7', '52.1'],
      ],
    },
    Incidents: [
      {label: '[P1] us-east — elevated error rate (8m ago)'},
      {label: '[P2] eu-de — high latency (34m ago)'},
      {label: '[P3] ap-north — disk usage > 90% (61m ago)'},
    ],
    'Action log': [
      {label: 'Scale up replicas by ops-bot (5m ago)'},
      {label: 'Rollback deployment by deploy-pipeline (42m ago)'},
    ],
  },
  'Show the editor demo dashboard': {
    'CPU Usage':      {value: 54.2, total: 100},
    'Memory usage':   {value: 71.8, total: 100},
    'Active servers': {value: 11,   total: 14},
    Incidents: [
      {label: '[P2] us-south — pod crash-looping (12m ago)'},
      {label: '[P3] eu-de — certificate expiry (88m ago)'},
    ],
  },
};

const AGENT_BASE_URL = 'http://localhost:10005';

interface ChatMessage {
  id: string;
  role: 'user' | 'agent' | 'system';
  text: string;
  working?: boolean;
}

@customElement('carbon-recipes-app')
export class CarbonRecipesApp extends SignalWatcher(LitElement) {
  static override styles = css`
    :host {
      display: flex;
      flex-direction: column;
      height: 100vh;
      overflow: hidden;
      font-family: var(--cds-body-font-family, 'IBM Plex Sans', sans-serif);
      font-size: var(--cds-body-01-font-size, 0.875rem);
      color: var(--cds-text-primary, #161616);
      background: var(--cds-background, #ffffff);
    }

    #app-header {
      display: flex;
      align-items: center;
      gap: 0.75rem;
      padding: 0 1rem;
      height: 3rem;
      background: var(--cds-layer-01, #f4f4f4);
      border-bottom: 1px solid var(--cds-border-subtle-00, #e0e0e0);
      flex-shrink: 0;
    }

    #app-header svg { flex-shrink: 0; }
    #app-header h1 { font-size: 0.875rem; font-weight: 600; margin: 0; }
    #app-header .subtitle { font-size: 0.75rem; color: var(--cds-text-secondary, #525252); }
    #app-header .agent-url { margin-left: auto; font-size: 0.75rem; color: var(--cds-text-secondary, #525252); }

    #main { display: flex; flex: 1; height: calc(100% - 3rem); min-height: 0; overflow: hidden; }

    #sidebar {
      width: 280px;
      flex-shrink: 0;
      display: flex;
      flex-direction: column;
      height: 100%;
      min-height: 0;
      overflow: hidden;
      border-right: 1px solid var(--cds-border-subtle-00, #e0e0e0);
      background: var(--cds-layer-01, #f4f4f4);
    }

    #sidebar-header {
      padding: 0.75rem 1rem;
      font-size: 0.75rem;
      font-weight: 600;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      color: var(--cds-text-secondary, #525252);
      border-bottom: 1px solid var(--cds-border-subtle-00, #e0e0e0);
    }

    #message-log {
      flex: 1;
      overflow-y: auto;
      padding: 0.75rem;
      display: flex;
      flex-direction: column;
      gap: 0.5rem;
    }

    .msg-bubble {
      padding: 0.5rem 0.75rem;
      border-radius: 4px;
      font-size: 0.875rem;
      line-height: 1.43;
      max-width: 100%;
      word-break: break-word;
    }

    .msg-bubble.user { background: var(--cds-layer-accent-01, #e8e8e8); align-self: flex-end; }
    .msg-bubble.agent { background: var(--cds-layer-02, #ffffff); border: 1px solid var(--cds-border-subtle-01, #e0e0e0); }
    .msg-bubble.working { color: var(--cds-text-secondary, #525252); font-style: italic; animation: pulse 1.2s ease-in-out infinite; }

    @keyframes pulse { 0%, 100% { opacity: 1; } 50% { opacity: 0.5; } }

    #quick-actions {
      padding: 0.5rem 0.75rem;
      display: flex;
      flex-wrap: wrap;
      gap: 0.5rem;
      border-top: 1px solid var(--cds-border-subtle-00, #e0e0e0);
    }

    #input-area {
      padding: 0.75rem;
      border-top: 1px solid var(--cds-border-subtle-00, #e0e0e0);
      display: flex;
      flex-direction: column;
      gap: 0.5rem;
    }

    #chat-input { width: 100%; }

    #content-pane {
      flex: 1;
      overflow-y: auto;
      padding: 1rem;
      display: flex;
      flex-direction: column;
      gap: 1rem;
    }

    #content-pane:empty::after {
      content: 'Send a message to generate a Carbon UI';
      color: var(--cds-text-secondary, #525252);
      font-style: italic;
      font-size: 0.875rem;
      display: block;
      text-align: center;
      margin-top: 4rem;
    }

    #status-bar {
      padding: 0.25rem 1rem;
      font-size: 0.75rem;
      color: var(--cds-text-secondary, #525252);
      background: var(--cds-layer-01, #f4f4f4);
      border-top: 1px solid var(--cds-border-subtle-00, #e0e0e0);
      flex-shrink: 0;
    }

    #status-bar.error { color: var(--cds-support-error, #da1e28); }
  `;

  @state() private _messages: ChatMessage[] = [];
  @state() private _statusText = 'Ready · v0.9.1';
  @state() private _statusError = false;
  @state() private _sending = false;
  @state() private _inputValue = '';

  @query('#content-pane') private _contentPane!: HTMLElement;

  private _client: A2AClient | null = null;

  override firstUpdated() {
    // A2AClient needs _contentPane to exist in the DOM first.
    this._client = new A2AClient({
      agentUrl: AGENT_BASE_URL,
      surfaceContainer: this._contentPane,
      onStatus: (text, isError) => {
        this._statusText = text;
        this._statusError = isError ?? false;
      },
      onAgentText: text => {
        this._appendMessage('agent', text);
      },
    });
    this._client.checkAgent();
  }

  private _appendMessage(role: ChatMessage['role'], text: string, working = false): string {
    const id = crypto.randomUUID();
    this._messages = [...this._messages, {id, role, text, working}];
    return id;
  }

  private _removeMessage(id: string) {
    this._messages = this._messages.filter(m => m.id !== id);
  }

  private async _handleSend(context?: DataContext) {
    const text = this._inputValue.trim();
    if (!text || this._sending || !this._client) return;

    this._inputValue = '';
    this._appendMessage('user', text);
    const workingId = this._appendMessage('system', 'Routing…', true);
    this._sending = true;

    try {
      const rendered = await this._client.send(text, context);
      this._removeMessage(workingId);
      this._statusText = rendered ? 'Done · Carbon components rendered' : 'Done · text response';
      this._statusError = false;
    } catch (err: any) {
      this._removeMessage(workingId);
      this._appendMessage('agent', `Error: ${err.message}`);
      this._statusText = `Error: ${err.message}`;
      this._statusError = true;
      console.error(err);
    } finally {
      this._sending = false;
    }
  }

  private _handleKeyDown(e: KeyboardEvent) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      this._handleSend();
    }
  }

  private _sendQuery(text: string) {
    this._inputValue = text;
    this._handleSend(SAMPLE_DATA[text]);
  }

  override render() {
    return html`
      <header id="app-header">
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <rect width="24" height="24" rx="2" fill="#0f62fe" />
          <text x="6" y="17" font-size="11" fill="#fff" font-family="monospace" font-weight="bold">A2</text>
        </svg>
        <div>
          <h1>Carbon Recipes Demo</h1>
          <div class="subtitle">A2UI + IBM Carbon Design System</div>
        </div>
        <div class="agent-url">Agent: ${AGENT_BASE_URL}</div>
      </header>

      <div id="main">
        <aside id="sidebar">
          <div id="sidebar-header">Conversation</div>

          <div id="message-log">
            ${repeat(
              this._messages,
              m => m.id,
              m => html`<div class="msg-bubble ${m.role} ${m.working ? 'working' : ''}">${m.text}</div>`,
            )}
          </div>

          <div id="quick-actions" aria-label="Quick actions" role="group">
            <cds-selectable-tag text="Latest transactions"    @click=${() => this._sendQuery('Show me my latest transactions')}></cds-selectable-tag>
            <cds-selectable-tag text="Server health"          @click=${() => this._sendQuery('Give me a server health dashboard')}></cds-selectable-tag>
            <cds-selectable-tag text="Filter metrics"         @click=${() => this._sendQuery('Show a metrics filter grid')}></cds-selectable-tag>
            <cds-selectable-tag text="Conditional insights"   @click=${() => this._sendQuery('Show conditional server insights')}></cds-selectable-tag>
            <cds-selectable-tag text="Hosts &amp; incidents"  @click=${() => this._sendQuery('Show host list and incident summary')}></cds-selectable-tag>
            <cds-selectable-tag text="Editor demo"            @click=${() => this._sendQuery('Show the editor demo dashboard')}></cds-selectable-tag>
          </div>

          <div id="input-area">
            <cds-textarea
              id="chat-input"
              label="Message"
              placeholder="Ask for a Carbon UI…"
              rows="3"
              .value=${this._inputValue}
              @cds-textarea-input=${(e: any) => { this._inputValue = e.target.value; }}
              @keydown=${this._handleKeyDown}
            ></cds-textarea>
            <cds-button kind="primary" size="md" ?disabled=${this._sending} @click=${this._handleSend}>
              Send
            </cds-button>
          </div>

          <div id="status-bar" class=${this._statusError ? 'error' : ''}>
            ${this._statusText}
          </div>
        </aside>

        <!-- Content pane: surfaces rendered imperatively by watchCarbonSurface -->
        <main id="content-pane"></main>
      </div>
    `;
  }
}
