import { createServer } from 'node:http';
import { WebSocketServer, type WebSocket } from 'ws';
import { PROTOCOL_VERSION, type PlanetId, type ServerMessage } from '@galactic/shared';
import { seedFromString } from '@galactic/game-core';
import { Room, parseClientMessage, type Identity } from './room.js';
import { createStore, type Store } from './store.js';
import { Auth, handleApi, originAllowed, parseOrigins } from './auth.js';

const PORT = Number(process.env.PORT ?? 2567);
/** Comma-separated list of allowed browser origins; empty = allow all (development). */
const ALLOWED_ORIGINS = parseOrigins(process.env.ALLOWED_ORIGINS);
const MAX_ROOMS = Number(process.env.MAX_ROOMS ?? 20);
/** How often dirty chunks and player records are written to the store (write-through). */
const FLUSH_MS = Number(process.env.FLUSH_MS ?? 5000);
const MAX_MSG_BYTES = 4096;
const MAX_MSGS_PER_SEC = 40;

const store: Store = createStore();
const auth = new Auth(store);
const rooms = new Map<string, Room>();
const loading = new Map<string, Promise<Room | null>>();

const PLANETS: PlanetId[] = ['verdania', 'rubra', 'glacius', 'umbra'];

function getRoom(name: string): Promise<Room | null> {
  const existing = rooms.get(name);
  if (existing) return Promise.resolve(existing);
  const pending = loading.get(name);
  if (pending) return pending; // two players joining a cold room at once share one load
  if (rooms.size >= MAX_ROOMS) return Promise.resolve(null);
  const p = (async () => {
    let rec = await store.loadRoom(name);
    if (!rec) {
      const seed = seedFromString(`room:${name}`);
      const planet = PLANETS[Math.abs(seedFromString(name)) % PLANETS.length];
      await store.createRoom(name, seed, planet);
      rec = { seed, planet, edits: {}, state: {} };
    }
    const room = new Room(name, rec.seed, rec.planet, { seed: rec.seed, planet: rec.planet, edits: rec.edits, state: rec.state });
    rooms.set(name, room);
    return room;
  })().finally(() => loading.delete(name));
  loading.set(name, p);
  return p;
}

async function flush(room: Room) {
  const { chunks, players, profiles } = room.takeDirty();
  if (profiles.length) await store.saveProfiles(profiles);
  if (chunks.length) await store.saveChunks(room.name, chunks);
  if (players.length) await store.savePlayers(room.name, players);
  const state = room.persistentState?.();
  if (state) await store.saveRoomState(room.name, state);
}

function presence(accountId: string) {
  for (const r of rooms.values()) if (r.hasAccount(accountId)) return { room: r.name };
  return { room: null };
}

const http = createServer((req, res) => {
  handleApi(req, res, auth, store, presence, ALLOWED_ORIGINS).then((handled) => {
    if (handled) return;
    if (req.url === '/health') {
      // Public, read-only status (the title screen shows the live player count), so any origin may read it.
      res.writeHead(200, { 'content-type': 'application/json', 'access-control-allow-origin': '*' });
      res.end(JSON.stringify({ ok: true, protocol: PROTOCOL_VERSION, storage: store.kind, rooms: rooms.size, players: [...rooms.values()].reduce((n, r) => n + r.players.size, 0) }));
      return;
    }
    res.writeHead(200, { 'content-type': 'text/plain' });
    res.end('GALACTIC UNIVERSE multiplayer server. Connect via WebSocket at /ws');
  }).catch((e) => { console.error(e); res.writeHead(500); res.end(); });
});

const wss = new WebSocketServer({ server: http, path: '/ws', maxPayload: MAX_MSG_BYTES });

wss.on('connection', (ws: WebSocket, req) => {
  const origin = req.headers.origin ?? '';
  if (!originAllowed(ALLOWED_ORIGINS, origin)) {
    ws.close(4003, 'origin not allowed');
    return;
  }
  const conn = {
    send: (m: ServerMessage) => ws.readyState === ws.OPEN && ws.send(JSON.stringify(m)),
    close: (code?: number, reason?: string) => ws.close(code, reason),
  };
  let room: Room | null = null;
  let playerId: string | null = null;
  let joining = false;
  let budget = MAX_MSGS_PER_SEC;
  const refill = setInterval(() => (budget = MAX_MSGS_PER_SEC), 1000);
  // Keep-alive so idle proxies don't drop the socket (also counts as traffic for free hosts).
  let alive = true;
  ws.on('pong', () => (alive = true));
  const ping = setInterval(() => { if (!alive) ws.terminate(); alive = false; ws.ping(); }, 25_000);

  ws.on('message', async (data) => {
    if (--budget < 0) return; // drop flood traffic silently
    const msg = parseClientMessage(data.toString());
    if (!msg) return;
    if (msg.t === 'join') {
      if (room || joining) return;
      joining = true;
      try {
        const roomName = String(msg.room ?? 'lobby').toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 24) || 'lobby';
        const r = await getRoom(roomName);
        if (!r) { conn.send({ t: 'error', message: 'Server is at capacity, try later.' }); ws.close(); return; }
        let identity: Identity | undefined;
        if (msg.token) {
          const acc = await auth.verify(msg.token);
          if (!acc) { conn.send({ t: 'error', message: 'Your login expired — please log in again.' }); ws.close(4005, 'auth'); return; }
          identity = { accountId: acc.id, name: acc.name, record: await store.loadPlayer(roomName, acc.id), profile: await store.loadProfile(acc.id) };
        }
        if (ws.readyState !== ws.OPEN) return;
        const p = r.join(conn, msg.name, msg.protocol, identity);
        if (p) { room = r; playerId = p.id; }
      } catch (e) {
        console.error('[join]', e);
        conn.send({ t: 'error', message: 'Could not join (server storage error). Please try again.' });
        ws.close();
      } finally {
        joining = false;
      }
      return;
    }
    if (room && playerId) room.handle(playerId, msg);
  });

  ws.on('close', () => {
    clearInterval(refill);
    clearInterval(ping);
    if (room && playerId) {
      room.leave(playerId);
      flush(room).catch((e) => console.error('[flush on leave]', e));
    }
  });
});

setInterval(() => { for (const r of rooms.values()) r.tick(1 / 10); }, 100);
let flushing = false;
setInterval(async () => {
  if (flushing) return;
  flushing = true;
  try {
    for (const r of rooms.values()) {
      await flush(r).catch((e) => console.error('[flush]', e.message));
      if (r.players.size === 0 && r.dirtyChunks.size === 0) rooms.delete(r.name);
    }
  } finally {
    flushing = false;
  }
}, FLUSH_MS);
setInterval(() => { for (const r of rooms.values()) r.gcChunks(); }, 30_000);

async function shutdown(sig: string) {
  console.log(`${sig}: saving rooms before exit…`);
  await Promise.all([...rooms.values()].map((r) => flush(r).catch((e) => console.error(e))));
  await store.close().catch(() => {});
  process.exit(0);
}
process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));

store.init().then(() => {
  http.listen(PORT, () => console.log(`GALACTIC UNIVERSE server on :${PORT} (ws /ws, storage: ${store.kind})`));
}).catch((e) => {
  console.error('Could not initialise storage:', e.message);
  process.exit(1);
});
