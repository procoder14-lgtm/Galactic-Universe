import { createServer } from 'node:http';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { WebSocketServer, type WebSocket } from 'ws';
import type { PlanetId, ServerMessage } from '@galactic/shared';
import { seedFromString } from '@galactic/game-core';
import { Room, parseClientMessage, type RoomSnapshot } from './room.js';

const PORT = Number(process.env.PORT ?? 2567);
const DATA_DIR = process.env.DATA_DIR ?? join(process.cwd(), 'data');
/** Comma-separated list of allowed browser origins; empty = allow all (development). */
const ALLOWED_ORIGINS = (process.env.ALLOWED_ORIGINS ?? '').split(',').map((s) => s.trim()).filter(Boolean);
const MAX_ROOMS = Number(process.env.MAX_ROOMS ?? 20);
const MAX_MSG_BYTES = 4096;
const MAX_MSGS_PER_SEC = 40;

const rooms = new Map<string, Room>();

const roomFile = (name: string) => join(DATA_DIR, `${name}.json`);

async function getRoom(name: string): Promise<Room | null> {
  const existing = rooms.get(name);
  if (existing) return existing;
  if (rooms.size >= MAX_ROOMS) return null;
  let snap: RoomSnapshot | undefined;
  try {
    snap = JSON.parse(await readFile(roomFile(name), 'utf8')) as RoomSnapshot;
  } catch { /* new room */ }
  const planets: PlanetId[] = ['verdania', 'rubra', 'glacius', 'umbra'];
  const planet = planets[Math.abs(seedFromString(name)) % planets.length];
  const room = new Room(name, seedFromString(`room:${name}`), planet, snap);
  rooms.set(name, room);
  return rooms.get(name)!;
}

async function persist(room: Room) {
  if (!room.dirty) return;
  room.dirty = false;
  await mkdir(DATA_DIR, { recursive: true });
  const tmp = roomFile(room.name) + '.tmp';
  await writeFile(tmp, JSON.stringify(room.snapshot()));
  await rename(tmp, roomFile(room.name)); // atomic replace: a crash never leaves a half-written file
}

const http = createServer((req, res) => {
  if (req.url === '/health') {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ ok: true, rooms: rooms.size, players: [...rooms.values()].reduce((n, r) => n + r.players.size, 0) }));
    return;
  }
  res.writeHead(200, { 'content-type': 'text/plain' });
  res.end('GALACTIC UNIVERSE multiplayer server. Connect via WebSocket at /ws');
});

const wss = new WebSocketServer({ server: http, path: '/ws', maxPayload: MAX_MSG_BYTES });

wss.on('connection', (ws: WebSocket, req) => {
  const origin = req.headers.origin ?? '';
  if (ALLOWED_ORIGINS.length && !ALLOWED_ORIGINS.includes(origin)) {
    ws.close(4003, 'origin not allowed');
    return;
  }
  const conn = {
    send: (m: ServerMessage) => ws.readyState === ws.OPEN && ws.send(JSON.stringify(m)),
    close: (code?: number, reason?: string) => ws.close(code, reason),
  };
  let room: Room | null = null;
  let playerId: string | null = null;
  let budget = MAX_MSGS_PER_SEC;
  const refill = setInterval(() => (budget = MAX_MSGS_PER_SEC), 1000);

  ws.on('message', async (data) => {
    if (--budget < 0) return; // drop flood traffic silently
    const msg = parseClientMessage(data.toString());
    if (!msg) return;
    if (msg.t === 'join') {
      if (room) return;
      const roomName = String(msg.room ?? 'lobby').toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 24) || 'lobby';
      const r = await getRoom(roomName);
      if (!r) { conn.send({ t: 'error', message: 'Server is at capacity, try later.' }); ws.close(); return; }
      const p = r.join(conn, msg.name, msg.protocol);
      if (p) { room = r; playerId = p.id; }
      return;
    }
    if (room && playerId) room.handle(playerId, msg);
  });

  ws.on('close', () => {
    clearInterval(refill);
    if (room && playerId) room.leave(playerId);
  });
});

setInterval(() => { for (const r of rooms.values()) r.tick(); }, 100);
setInterval(() => {
  for (const r of rooms.values()) {
    r.gcChunks();
    persist(r).catch((e) => console.error('save failed', e));
    if (r.players.size === 0 && !r.dirty) rooms.delete(r.name);
  }
}, 30_000);

async function shutdown() {
  console.log('Saving rooms before exit…');
  await Promise.all([...rooms.values()].map((r) => persist(r).catch(() => {})));
  process.exit(0);
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

http.listen(PORT, () => console.log(`GALACTIC UNIVERSE server listening on :${PORT} (ws path /ws)`));
