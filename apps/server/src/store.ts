import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import pg from 'pg';
import type { InventorySnapshot, PlanetId, Vec3 } from '@galactic/shared';
import type { Progression } from '@galactic/game-core';

/**
 * Persistence for the multiplayer server.
 * - PgStore: PostgreSQL (Neon free tier in production). Survives Render sleeps/restarts/redeploys.
 * - FileStore: a JSON file for local development (and the fallback when no DATABASE_URL is set).
 * Both implement the same interface and are exercised by the same test-suite.
 */
export interface Account { id: string; name: string }
export interface PlayerRecord { inventory: InventorySnapshot; pos?: Vec3; vitals?: { health: number; hunger: number } }
export interface RoomRecord { seed: number; planet: PlanetId; edits: Record<string, number[]>; state: Record<string, unknown> }
/** Account-wide multiplayer progression (shared across rooms). */
export interface Profile { progression: Progression; credits: number }
export type FriendStatus = 'friends' | 'incoming' | 'outgoing';
export interface FriendEntry { id: string; name: string; status: FriendStatus }

export interface Store {
  readonly kind: 'file' | 'postgres';
  init(): Promise<void>;
  close(): Promise<void>;
  loadRoom(name: string): Promise<RoomRecord | null>;
  createRoom(name: string, seed: number, planet: PlanetId): Promise<void>;
  saveChunks(room: string, chunks: [string, number[]][]): Promise<void>;
  saveRoomState(room: string, state: Record<string, unknown>): Promise<void>;
  loadPlayer(room: string, accountId: string): Promise<PlayerRecord | null>;
  savePlayers(room: string, records: [string, PlayerRecord][]): Promise<void>;
  loadProfile(accountId: string): Promise<Profile | null>;
  saveProfiles(records: [string, Profile][]): Promise<void>;
  createAccount(name: string, passwordHash: string): Promise<Account | null>;
  findAccountByName(name: string): Promise<(Account & { passwordHash: string }) | null>;
  createSession(accountId: string, tokenHash: string, expiresAt: number): Promise<void>;
  findSession(tokenHash: string): Promise<Account | null>;
  deleteSession(tokenHash: string): Promise<void>;
  requestFriend(from: string, to: string): Promise<FriendStatus>;
  removeFriend(a: string, b: string): Promise<void>;
  listFriends(accountId: string): Promise<FriendEntry[]>;
}

// ───────────────────────── PostgreSQL ─────────────────────────

const MIGRATIONS: string[] = [
  `CREATE TABLE IF NOT EXISTS accounts (
     id BIGSERIAL PRIMARY KEY,
     name TEXT NOT NULL,
     name_lower TEXT NOT NULL UNIQUE,
     password_hash TEXT NOT NULL,
     created_at TIMESTAMPTZ NOT NULL DEFAULT now());
   CREATE TABLE IF NOT EXISTS sessions (
     token_hash TEXT PRIMARY KEY,
     account_id BIGINT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
     expires_at TIMESTAMPTZ NOT NULL);
   CREATE TABLE IF NOT EXISTS rooms (
     name TEXT PRIMARY KEY,
     seed INTEGER NOT NULL,
     planet TEXT NOT NULL,
     state JSONB NOT NULL DEFAULT '{}'::jsonb,
     updated_at TIMESTAMPTZ NOT NULL DEFAULT now());
   CREATE TABLE IF NOT EXISTS chunk_edits (
     room TEXT NOT NULL REFERENCES rooms(name) ON DELETE CASCADE,
     chunk_key TEXT NOT NULL,
     data INTEGER[] NOT NULL,
     PRIMARY KEY (room, chunk_key));
   CREATE TABLE IF NOT EXISTS players (
     room TEXT NOT NULL REFERENCES rooms(name) ON DELETE CASCADE,
     account_id BIGINT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
     data JSONB NOT NULL,
     updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
     PRIMARY KEY (room, account_id));
   CREATE TABLE IF NOT EXISTS friendships (
     from_id BIGINT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
     to_id BIGINT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
     PRIMARY KEY (from_id, to_id));`,
  `CREATE TABLE IF NOT EXISTS profiles (
     account_id BIGINT PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
     data JSONB NOT NULL,
     updated_at TIMESTAMPTZ NOT NULL DEFAULT now());`,
];

export class PgStore implements Store {
  readonly kind = 'postgres';
  private pool: pg.Pool;

  constructor(url: string) {
    const needsSsl = /sslmode=require|neon\.tech/.test(url);
    // Neon's free tier allows few connections; a tiny pool is plenty for 2–8 players per room.
    this.pool = new pg.Pool({ connectionString: url, max: 3, idleTimeoutMillis: 30_000, ssl: needsSsl ? { rejectUnauthorized: true } : undefined });
    this.pool.on('error', (e) => console.error('[db] idle client error', e.message));
  }

  async init() {
    const c = await this.pool.connect();
    try {
      await c.query('CREATE TABLE IF NOT EXISTS schema_version (version INTEGER NOT NULL)');
      const r = await c.query('SELECT version FROM schema_version');
      let v: number = r.rows[0]?.version ?? 0;
      if (!r.rows.length) await c.query('INSERT INTO schema_version VALUES (0)');
      while (v < MIGRATIONS.length) {
        await c.query('BEGIN');
        await c.query(MIGRATIONS[v]);
        await c.query('UPDATE schema_version SET version = $1', [v + 1]);
        await c.query('COMMIT');
        v++;
      }
    } catch (e) {
      await c.query('ROLLBACK').catch(() => {});
      throw e;
    } finally {
      c.release();
    }
  }

  close() { return this.pool.end(); }

  async loadRoom(name: string): Promise<RoomRecord | null> {
    const r = await this.pool.query('SELECT seed, planet, state FROM rooms WHERE name = $1', [name]);
    if (!r.rows.length) return null;
    const e = await this.pool.query('SELECT chunk_key, data FROM chunk_edits WHERE room = $1', [name]);
    const edits: Record<string, number[]> = {};
    for (const row of e.rows) edits[row.chunk_key] = row.data;
    return { seed: r.rows[0].seed, planet: r.rows[0].planet, state: r.rows[0].state ?? {}, edits };
  }

  async createRoom(name: string, seed: number, planet: PlanetId) {
    await this.pool.query('INSERT INTO rooms (name, seed, planet) VALUES ($1, $2, $3) ON CONFLICT (name) DO NOTHING', [name, seed, planet]);
  }

  async saveChunks(room: string, chunks: [string, number[]][]) {
    if (!chunks.length) return;
    const c = await this.pool.connect();
    try {
      await c.query('BEGIN');
      for (const [key, data] of chunks) {
        await c.query(
          `INSERT INTO chunk_edits (room, chunk_key, data) VALUES ($1, $2, $3)
           ON CONFLICT (room, chunk_key) DO UPDATE SET data = EXCLUDED.data`, [room, key, data]);
      }
      await c.query('UPDATE rooms SET updated_at = now() WHERE name = $1', [room]);
      await c.query('COMMIT');
    } catch (e) {
      await c.query('ROLLBACK').catch(() => {});
      throw e;
    } finally {
      c.release();
    }
  }

  async saveRoomState(room: string, state: Record<string, unknown>) {
    await this.pool.query('UPDATE rooms SET state = $2, updated_at = now() WHERE name = $1', [room, JSON.stringify(state)]);
  }

  async loadPlayer(room: string, accountId: string) {
    const r = await this.pool.query('SELECT data FROM players WHERE room = $1 AND account_id = $2', [room, accountId]);
    return (r.rows[0]?.data as PlayerRecord) ?? null;
  }

  async savePlayers(room: string, records: [string, PlayerRecord][]) {
    for (const [id, rec] of records) {
      await this.pool.query(
        `INSERT INTO players (room, account_id, data) VALUES ($1, $2, $3)
         ON CONFLICT (room, account_id) DO UPDATE SET data = EXCLUDED.data, updated_at = now()`, [room, id, JSON.stringify(rec)]);
    }
  }

  async loadProfile(accountId: string) {
    const r = await this.pool.query('SELECT data FROM profiles WHERE account_id = $1', [accountId]);
    return (r.rows[0]?.data as Profile) ?? null;
  }

  async saveProfiles(records: [string, Profile][]) {
    for (const [id, prof] of records) {
      await this.pool.query(
        `INSERT INTO profiles (account_id, data) VALUES ($1, $2)
         ON CONFLICT (account_id) DO UPDATE SET data = EXCLUDED.data, updated_at = now()`, [id, JSON.stringify(prof)]);
    }
  }

  async createAccount(name: string, passwordHash: string) {
    const r = await this.pool.query(
      'INSERT INTO accounts (name, name_lower, password_hash) VALUES ($1, $2, $3) ON CONFLICT (name_lower) DO NOTHING RETURNING id, name',
      [name, name.toLowerCase(), passwordHash]);
    return r.rows.length ? { id: String(r.rows[0].id), name: r.rows[0].name } : null;
  }

  async findAccountByName(name: string) {
    const r = await this.pool.query('SELECT id, name, password_hash FROM accounts WHERE name_lower = $1', [name.toLowerCase()]);
    return r.rows.length ? { id: String(r.rows[0].id), name: r.rows[0].name, passwordHash: r.rows[0].password_hash } : null;
  }

  async createSession(accountId: string, tokenHash: string, expiresAt: number) {
    await this.pool.query('DELETE FROM sessions WHERE expires_at < now()');
    await this.pool.query('INSERT INTO sessions (token_hash, account_id, expires_at) VALUES ($1, $2, to_timestamp($3 / 1000.0))', [tokenHash, accountId, expiresAt]);
  }

  async findSession(tokenHash: string) {
    const r = await this.pool.query(
      'SELECT a.id, a.name FROM sessions s JOIN accounts a ON a.id = s.account_id WHERE s.token_hash = $1 AND s.expires_at > now()', [tokenHash]);
    return r.rows.length ? { id: String(r.rows[0].id), name: r.rows[0].name } : null;
  }

  async deleteSession(tokenHash: string) {
    await this.pool.query('DELETE FROM sessions WHERE token_hash = $1', [tokenHash]);
  }

  async requestFriend(from: string, to: string): Promise<FriendStatus> {
    await this.pool.query('INSERT INTO friendships (from_id, to_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [from, to]);
    const back = await this.pool.query('SELECT 1 FROM friendships WHERE from_id = $1 AND to_id = $2', [to, from]);
    return back.rows.length ? 'friends' : 'outgoing';
  }

  async removeFriend(a: string, b: string) {
    await this.pool.query('DELETE FROM friendships WHERE (from_id = $1 AND to_id = $2) OR (from_id = $2 AND to_id = $1)', [a, b]);
  }

  async listFriends(accountId: string): Promise<FriendEntry[]> {
    const r = await this.pool.query(
      `SELECT a.id, a.name,
              EXISTS (SELECT 1 FROM friendships f WHERE f.from_id = $1 AND f.to_id = a.id) AS out,
              EXISTS (SELECT 1 FROM friendships f WHERE f.from_id = a.id AND f.to_id = $1) AS inc
       FROM accounts a
       WHERE a.id IN (SELECT to_id FROM friendships WHERE from_id = $1 UNION SELECT from_id FROM friendships WHERE to_id = $1)
       ORDER BY a.name_lower`, [accountId]);
    return r.rows.map((row) => ({ id: String(row.id), name: row.name, status: row.out && row.inc ? 'friends' : row.out ? 'outgoing' : 'incoming' }));
  }
}

// ───────────────────────── File (development) ─────────────────────────

interface FileDb {
  version: 1;
  nextId: number;
  accounts: Record<string, { id: string; name: string; passwordHash: string }>; // by lower-case name
  sessions: Record<string, { accountId: string; expiresAt: number }>;
  rooms: Record<string, RoomRecord & { players: Record<string, PlayerRecord> }>;
  friendships: [string, string][];
  profiles?: Record<string, Profile>;
}

export class FileStore implements Store {
  readonly kind = 'file';
  private db: FileDb = { version: 1, nextId: 1, accounts: {}, sessions: {}, rooms: {}, friendships: [] };
  private writing: Promise<void> = Promise.resolve();
  private file: string;

  constructor(private dir: string) {
    this.file = join(dir, 'galactic-db.json');
  }

  async init() {
    try {
      this.db = JSON.parse(await readFile(this.file, 'utf8'));
    } catch { /* fresh database */ }
  }

  async close() { await this.writing; }

  private flush() {
    this.writing = this.writing.then(async () => {
      await mkdir(this.dir, { recursive: true });
      const tmp = this.file + '.tmp';
      await writeFile(tmp, JSON.stringify(this.db));
      await rename(tmp, this.file); // atomic replace
    });
    return this.writing;
  }

  async loadRoom(name: string) {
    const r = this.db.rooms[name];
    return r ? { seed: r.seed, planet: r.planet, edits: structuredClone(r.edits), state: structuredClone(r.state ?? {}) } : null;
  }

  async createRoom(name: string, seed: number, planet: PlanetId) {
    this.db.rooms[name] ??= { seed, planet, edits: {}, state: {}, players: {} };
    await this.flush();
  }

  async saveChunks(room: string, chunks: [string, number[]][]) {
    const r = this.db.rooms[room];
    if (!r) return;
    for (const [k, d] of chunks) r.edits[k] = d;
    await this.flush();
  }

  async saveRoomState(room: string, state: Record<string, unknown>) {
    const r = this.db.rooms[room];
    if (r) { r.state = structuredClone(state); await this.flush(); }
  }

  async loadPlayer(room: string, accountId: string) {
    return structuredClone(this.db.rooms[room]?.players[accountId] ?? null);
  }

  async savePlayers(room: string, records: [string, PlayerRecord][]) {
    const r = this.db.rooms[room];
    if (!r) return;
    for (const [id, rec] of records) r.players[id] = structuredClone(rec);
    await this.flush();
  }

  async loadProfile(accountId: string) {
    return structuredClone(this.db.profiles?.[accountId] ?? null);
  }

  async saveProfiles(records: [string, Profile][]) {
    this.db.profiles ??= {};
    for (const [id, p] of records) this.db.profiles[id] = structuredClone(p);
    await this.flush();
  }

  async createAccount(name: string, passwordHash: string) {
    const key = name.toLowerCase();
    if (this.db.accounts[key]) return null;
    const acc = { id: String(this.db.nextId++), name, passwordHash };
    this.db.accounts[key] = acc;
    await this.flush();
    return { id: acc.id, name };
  }

  async findAccountByName(name: string) {
    const a = this.db.accounts[name.toLowerCase()];
    return a ? { ...a } : null;
  }

  private byId(id: string) {
    return Object.values(this.db.accounts).find((a) => a.id === id);
  }

  async createSession(accountId: string, tokenHash: string, expiresAt: number) {
    const now = Date.now();
    for (const [k, s] of Object.entries(this.db.sessions)) if (s.expiresAt < now) delete this.db.sessions[k];
    this.db.sessions[tokenHash] = { accountId, expiresAt };
    await this.flush();
  }

  async findSession(tokenHash: string) {
    const s = this.db.sessions[tokenHash];
    if (!s || s.expiresAt < Date.now()) return null;
    const a = this.byId(s.accountId);
    return a ? { id: a.id, name: a.name } : null;
  }

  async deleteSession(tokenHash: string) {
    delete this.db.sessions[tokenHash];
    await this.flush();
  }

  async requestFriend(from: string, to: string): Promise<FriendStatus> {
    if (!this.db.friendships.some(([a, b]) => a === from && b === to)) this.db.friendships.push([from, to]);
    await this.flush();
    return this.db.friendships.some(([a, b]) => a === to && b === from) ? 'friends' : 'outgoing';
  }

  async removeFriend(a: string, b: string) {
    this.db.friendships = this.db.friendships.filter(([x, y]) => !((x === a && y === b) || (x === b && y === a)));
    await this.flush();
  }

  async listFriends(accountId: string): Promise<FriendEntry[]> {
    const ids = new Set<string>();
    for (const [a, b] of this.db.friendships) { if (a === accountId) ids.add(b); if (b === accountId) ids.add(a); }
    return [...ids].map((id) => {
      const out = this.db.friendships.some(([a, b]) => a === accountId && b === id);
      const inc = this.db.friendships.some(([a, b]) => a === id && b === accountId);
      return { id, name: this.byId(id)?.name ?? '?', status: (out && inc ? 'friends' : out ? 'outgoing' : 'incoming') as FriendStatus };
    }).sort((x, y) => x.name.localeCompare(y.name));
  }
}

export function createStore(): Store {
  const url = process.env.DATABASE_URL;
  if (url) return new PgStore(url);
  return new FileStore(process.env.DATA_DIR ?? join(process.cwd(), 'data'));
}
