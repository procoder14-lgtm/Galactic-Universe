/** Client for the server's account & friends HTTP API. The token is kept in localStorage on this device only. */
export interface Session { token: string; name: string; server: string }
export interface Friend { id: string; name: string; status: 'friends' | 'incoming' | 'outgoing'; room: string | null }

const KEY = 'galactic.account.v1';

export function httpBase(wsUrl: string): string {
  const u = new URL(wsUrl);
  u.protocol = u.protocol === 'wss:' ? 'https:' : 'http:';
  u.pathname = '';
  return u.toString().replace(/\/$/, '');
}

export function loadSession(server: string): Session | null {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Session | null;
    return s && s.server === server ? s : null;
  } catch { return null; }
}

export function storeSession(s: Session | null) {
  try { if (s) localStorage.setItem(KEY, JSON.stringify(s)); else localStorage.removeItem(KEY); } catch { /* private mode */ }
}

async function call<T>(server: string, path: string, init: RequestInit & { token?: string } = {}): Promise<T> {
  const res = await fetch(httpBase(server) + path, {
    ...init,
    headers: { 'content-type': 'application/json', ...(init.token ? { authorization: `Bearer ${init.token}` } : {}) },
    cache: 'no-store',
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((body as { error?: string }).error ?? `Server error ${res.status}`);
  return body as T;
}

export const api = {
  register: (server: string, name: string, password: string) =>
    call<{ token: string; account: { name: string } }>(server, '/api/register', { method: 'POST', body: JSON.stringify({ name, password }) }),
  login: (server: string, name: string, password: string) =>
    call<{ token: string; account: { name: string } }>(server, '/api/login', { method: 'POST', body: JSON.stringify({ name, password }) }),
  logout: (s: Session) => call(s.server, '/api/logout', { method: 'POST', token: s.token }),
  me: (s: Session) => call<{ account: { name: string } }>(s.server, '/api/me', { token: s.token }),
  friends: (s: Session) => call<{ friends: Friend[] }>(s.server, '/api/friends', { token: s.token }),
  addFriend: (s: Session, name: string) => call<{ status: string }>(s.server, '/api/friends', { method: 'POST', token: s.token, body: JSON.stringify({ name }) }),
  removeFriend: (s: Session, id: string) => call(s.server, `/api/friends/${encodeURIComponent(id)}`, { method: 'DELETE', token: s.token }),
};
