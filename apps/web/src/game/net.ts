import { PROTOCOL_VERSION, type ClientMessage, type ServerMessage } from '@galactic/shared';

export type NetStatus = 'connecting' | 'connected' | 'disconnected' | 'error';

/** Thin WebSocket client with reconnect. Never stores or caches server data on the device. */
export class NetClient {
  private ws: WebSocket | null = null;
  status: NetStatus = 'connecting';
  onMessage?: (m: ServerMessage) => void;
  onStatus?: (s: NetStatus, detail?: string) => void;
  private retries = 0;
  private closedByUser = false;
  seq = 1;

  constructor(readonly url: string, readonly name: string, readonly room: string, readonly token?: string) {}

  connect() {
    this.closedByUser = false;
    this.setStatus('connecting');
    let ws: WebSocket;
    try {
      ws = new WebSocket(this.url);
    } catch (e) {
      this.setStatus('error', String(e));
      return;
    }
    this.ws = ws;
    ws.onopen = () => {
      this.retries = 0;
      this.setStatus('connected');
      this.send({ t: 'join', name: this.name, room: this.room, protocol: PROTOCOL_VERSION, token: this.token });
    };
    ws.onmessage = (e) => {
      try { this.onMessage?.(JSON.parse(e.data as string) as ServerMessage); } catch { /* ignore malformed */ }
    };
    ws.onclose = () => {
      if (this.closedByUser) return;
      this.setStatus('disconnected');
      if (this.retries < 5) {
        const delay = Math.min(10_000, 1000 * 2 ** this.retries++);
        setTimeout(() => { if (!this.closedByUser) this.connect(); }, delay);
      } else this.setStatus('error', 'Could not reconnect to the server.');
    };
  }

  private setStatus(s: NetStatus, detail?: string) {
    this.status = s;
    this.onStatus?.(s, detail);
  }

  send(m: ClientMessage) {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(m));
  }

  close() {
    this.closedByUser = true;
    this.ws?.close();
  }
}

export function defaultServerUrl(): string {
  const env = import.meta.env.VITE_SERVER_URL as string | undefined;
  if (env) return env;
  const proto = location.protocol === 'https:' ? 'wss' : 'ws';
  return `${proto}://${location.hostname || 'localhost'}:2567/ws`;
}
