import { createHash, randomBytes, scrypt as scryptCb, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Account, Store } from './store.js';

const scrypt = promisify(scryptCb) as (pw: string, salt: Buffer, len: number) => Promise<Buffer>;
const SESSION_DAYS = 30;

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await scrypt(password, salt, 32);
  return `scrypt$${salt.toString('base64')}$${key.toString('base64')}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [alg, saltB64, keyB64] = stored.split('$');
  if (alg !== 'scrypt' || !saltB64 || !keyB64) return false;
  const expected = Buffer.from(keyB64, 'base64');
  const key = await scrypt(password, Buffer.from(saltB64, 'base64'), expected.length);
  return key.length === expected.length && timingSafeEqual(key, expected);
}

/** Only a hash of each session token is stored, so a database leak does not leak usable tokens. */
export const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

/** Normalise an origin for comparison: trim, lower-case, drop trailing slashes (users often paste "https://x.app/"). */
export const normalizeOrigin = (o: string) => o.trim().toLowerCase().replace(/\/+$/, '');

/** Parse ALLOWED_ORIGINS ("a, b/, C") into normalised origins. */
export const parseOrigins = (raw: string | undefined) => (raw ?? '').split(',').map(normalizeOrigin).filter(Boolean);

export function originAllowed(allowed: string[], origin: string | undefined) {
  return !allowed.length || allowed.includes(normalizeOrigin(origin ?? ''));
}

export function validateCredentials(name: unknown, password: unknown): string | null {
  if (typeof name !== 'string' || !/^[A-Za-z0-9_-]{3,16}$/.test(name)) return 'Name must be 3–16 letters, numbers, _ or -';
  if (typeof password !== 'string' || password.length < 8 || password.length > 128) return 'Password must be 8–128 characters';
  return null;
}

export class Auth {
  /** Simple per-IP limiter for login/register attempts (in-memory; resets on restart). */
  private attempts = new Map<string, { n: number; reset: number }>();

  constructor(private store: Store, private now: () => number = () => Date.now()) {}

  limited(ip: string): boolean {
    const t = this.now();
    const a = this.attempts.get(ip);
    if (!a || a.reset < t) { this.attempts.set(ip, { n: 1, reset: t + 10 * 60_000 }); return false; }
    a.n++;
    return a.n > 20;
  }

  async register(name: string, password: string): Promise<{ token: string; account: Account } | { error: string }> {
    const bad = validateCredentials(name, password);
    if (bad) return { error: bad };
    const account = await this.store.createAccount(name, await hashPassword(password));
    if (!account) return { error: 'That name is taken' };
    return { token: await this.issue(account.id), account };
  }

  async login(name: string, password: string): Promise<{ token: string; account: Account } | { error: string }> {
    const acc = typeof name === 'string' ? await this.store.findAccountByName(name) : null;
    if (!acc || typeof password !== 'string' || !(await verifyPassword(password, acc.passwordHash))) return { error: 'Wrong name or password' };
    return { token: await this.issue(acc.id), account: { id: acc.id, name: acc.name } };
  }

  private async issue(accountId: string): Promise<string> {
    const token = randomBytes(32).toString('base64url');
    await this.store.createSession(accountId, hashToken(token), this.now() + SESSION_DAYS * 86_400_000);
    return token;
  }

  async verify(token: unknown): Promise<Account | null> {
    if (typeof token !== 'string' || token.length < 20 || token.length > 100) return null;
    return this.store.findSession(hashToken(token));
  }

  logout(token: string) {
    return this.store.deleteSession(hashToken(token));
  }
}

// ───────────────────────── HTTP API ─────────────────────────

export interface Presence { room: string | null }

async function readJson(req: IncomingMessage): Promise<Record<string, unknown>> {
  let size = 0;
  const chunks: Buffer[] = [];
  for await (const c of req) {
    size += (c as Buffer).length;
    if (size > 8192) throw new Error('too large');
    chunks.push(c as Buffer);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'); } catch { return {}; }
}

/**
 * Handles /api/* requests. Returns false if the path is not an API route.
 * CORS is restricted to ALLOWED_ORIGINS when set; tokens travel in the Authorization header (no cookies).
 */
export async function handleApi(
  req: IncomingMessage, res: ServerResponse, auth: Auth, store: Store,
  presence: (accountId: string) => Presence, allowedOrigins: string[],
): Promise<boolean> {
  const url = new URL(req.url ?? '/', 'http://x');
  if (!url.pathname.startsWith('/api/')) return false;
  const origin = req.headers.origin ?? '';
  const allow = originAllowed(allowedOrigins, origin);
  if (allow && origin) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Headers', 'content-type, authorization');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE');
  }
  res.setHeader('Cache-Control', 'no-store');
  const send = (code: number, body: unknown) => {
    res.writeHead(code, { 'content-type': 'application/json' });
    res.end(JSON.stringify(body));
  };
  if (req.method === 'OPTIONS') { res.writeHead(allow ? 204 : 403); res.end(); return true; }
  if (!allow) { send(403, { error: 'origin not allowed' }); return true; }

  try {
    const ip = (req.headers['x-forwarded-for'] as string | undefined)?.split(',')[0]?.trim() || req.socket.remoteAddress || '?';
    if (req.method === 'POST' && (url.pathname === '/api/register' || url.pathname === '/api/login')) {
      if (auth.limited(ip)) { send(429, { error: 'Too many attempts — try again in 10 minutes' }); return true; }
      const body = await readJson(req);
      const r = url.pathname === '/api/register'
        ? await auth.register(String(body.name ?? ''), String(body.password ?? ''))
        : await auth.login(String(body.name ?? ''), String(body.password ?? ''));
      send('error' in r ? 400 : 200, r);
      return true;
    }
    const token = (req.headers.authorization ?? '').replace(/^Bearer /, '');
    const me = await auth.verify(token);
    if (!me) { send(401, { error: 'Please log in' }); return true; }

    if (req.method === 'GET' && url.pathname === '/api/me') { send(200, { account: me }); return true; }
    if (req.method === 'POST' && url.pathname === '/api/logout') { await auth.logout(token); send(200, { ok: true }); return true; }
    if (req.method === 'GET' && url.pathname === '/api/friends') {
      const list = await store.listFriends(me.id);
      send(200, { friends: list.map((f) => ({ ...f, room: f.status === 'friends' ? presence(f.id).room : null })) });
      return true;
    }
    if (req.method === 'POST' && url.pathname === '/api/friends') {
      const body = await readJson(req);
      const other = await store.findAccountByName(String(body.name ?? ''));
      if (!other) { send(404, { error: 'No player with that name' }); return true; }
      if (other.id === me.id) { send(400, { error: "That's you!" }); return true; }
      send(200, { status: await store.requestFriend(me.id, other.id) });
      return true;
    }
    if (req.method === 'DELETE' && url.pathname.startsWith('/api/friends/')) {
      await store.removeFriend(me.id, decodeURIComponent(url.pathname.slice('/api/friends/'.length)));
      send(200, { ok: true });
      return true;
    }
    send(404, { error: 'not found' });
  } catch (e) {
    console.error('[api]', e);
    send(500, { error: 'Server error' });
  }
  return true;
}
