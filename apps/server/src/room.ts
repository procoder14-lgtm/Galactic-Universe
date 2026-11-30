import {
  CHUNK_SIZE, MAX_PLAYERS_PER_ROOM, PLAYER, PROTOCOL_VERSION,
  type ClientMessage, type PlanetId, type PlayerState, type ServerMessage, type Vec3,
} from '@galactic/shared';
import { Block, RECIPES, itemDef } from '@galactic/shared';
import { Inventory, World, chunkKey, craft, tryBreak, tryPlace, worldToChunk, type ActorState } from '@galactic/game-core';
import type { PlayerRecord } from './store.js';

export interface Connection {
  send(msg: ServerMessage): void;
  close(code?: number, reason?: string): void;
}

interface ServerPlayer {
  id: string;
  name: string;
  /** Registered account id, or null for guests (guests are not persisted across restarts). */
  accountId: string | null;
  conn: Connection;
  pos: Vec3;
  yaw: number;
  pitch: number;
  lastMoveAt: number;
  inventory: Inventory;
  /** Token bucket for edit actions (anti-spam). */
  editTokens: number;
  lastTokenAt: number;
}

export interface RoomSnapshot {
  version?: 1;
  seed: number;
  planet: PlanetId;
  edits: Record<string, number[]>;
  inventories?: Record<string, ReturnType<Inventory['snapshot']>>;
  state?: Record<string, unknown>;
}

export interface Identity { accountId: string; name: string; record: PlayerRecord | null }

const STARTER_KIT: [string, number][] = [['stone_pick', 1], ['planks', 32], ['glass', 16], ['lamp', 8], ['bread', 4]];
const MAX_EDITS_PER_SEC = 12;

/**
 * One shared world. Everything that matters (block edits, inventory) is decided here using the
 * same rule functions as single-player; clients only send *requests*.
 */
export class Room {
  readonly world: World;
  readonly players = new Map<string, ServerPlayer>();
  private savedInventories: Record<string, ReturnType<Inventory['snapshot']>> = {};
  private nextId = 1;
  dirty = false;
  /** Chunks whose edits changed since the last flush to the store. */
  readonly dirtyChunks = new Set<string>();
  /** Account records of players who left since the last flush. */
  private leftRecords: [string, PlayerRecord][] = [];

  constructor(
    readonly name: string,
    seed: number,
    planet: PlanetId,
    snapshot?: RoomSnapshot,
    private now: () => number = () => Date.now(),
  ) {
    this.world = new World(snapshot?.seed ?? seed, snapshot?.planet ?? planet);
    if (snapshot) {
      this.world.importEdits(snapshot.edits);
      this.savedInventories = snapshot.inventories ?? {};
    }
    this.world.onBlockChanged = (x, _y, z) => {
      this.dirty = true;
      this.dirtyChunks.add(chunkKey(worldToChunk(x), worldToChunk(z)));
    };
  }

  get isFull() {
    return this.players.size >= MAX_PLAYERS_PER_ROOM;
  }

  join(conn: Connection, rawName: string, protocol: number, identity?: Identity): ServerPlayer | null {
    if (protocol !== PROTOCOL_VERSION) {
      conn.send({ t: 'error', message: 'Game version mismatch — please refresh to update.' });
      conn.close(4001, 'protocol');
      return null;
    }
    if (this.isFull) {
      conn.send({ t: 'error', message: 'Room is full (max 8 players).' });
      conn.close(4002, 'full');
      return null;
    }
    if (identity && [...this.players.values()].some((pl) => pl.accountId === identity.accountId)) {
      // Same account connecting twice (e.g. a second tab): drop the older connection.
      const old = [...this.players.values()].find((pl) => pl.accountId === identity.accountId)!;
      old.conn.send({ t: 'error', message: 'You joined from another device or tab.' });
      old.conn.close(4004, 'replaced');
      this.leave(old.id);
    }
    // Guests are labelled so they cannot impersonate registered players.
    const name = identity ? identity.name : `${sanitizeName(rawName)}·guest`.slice(0, 22);
    let spawn = this.world.findSpawn();
    const inv = new Inventory();
    const rec = identity?.record;
    const saved = identity ? rec?.inventory : this.savedInventories[name];
    if (saved) inv.load(saved);
    else for (const [item, n] of STARTER_KIT) inv.add(item, n);
    if (rec?.pos && [rec.pos.x, rec.pos.y, rec.pos.z].every(Number.isFinite)) spawn = { ...rec.pos };
    const p: ServerPlayer = {
      id: `p${this.nextId++}`, name, accountId: identity?.accountId ?? null, conn, pos: { ...spawn }, yaw: 0, pitch: 0, lastMoveAt: this.now(),
      inventory: inv, editTokens: MAX_EDITS_PER_SEC, lastTokenAt: this.now(),
    };
    this.players.set(p.id, p);
    const edits: [number, number, number, number][] = [];
    for (const [key, m] of this.world.edits) {
      const [cx, cz] = key.split(',').map(Number);
      for (const [idx, id] of m) {
        const lx = idx % CHUNK_SIZE, lz = Math.floor(idx / CHUNK_SIZE) % CHUNK_SIZE, y = Math.floor(idx / (CHUNK_SIZE * CHUNK_SIZE));
        edits.push([cx * CHUNK_SIZE + lx, y, cz * CHUNK_SIZE + lz, id]);
      }
    }
    conn.send({
      t: 'welcome', id: p.id, seed: this.world.seed, planet: this.world.planet,
      players: [...this.players.values()].map(publicState), edits, inventory: inv.snapshot(),
    });
    this.broadcast({ t: 'player_join', player: publicState(p) }, p.id);
    this.broadcast({ t: 'chat', from: 'server', text: `${name} joined` });
    return p;
  }

  leave(id: string) {
    const p = this.players.get(id);
    if (!p) return;
    if (p.accountId) this.leftRecords.push([p.accountId, this.record(p)]);
    else this.savedInventories[p.name] = p.inventory.snapshot();
    this.players.delete(id);
    this.dirty = true;
    this.broadcast({ t: 'player_leave', id });
    this.broadcast({ t: 'chat', from: 'server', text: `${p.name} left` });
  }

  handle(id: string, msg: ClientMessage) {
    const p = this.players.get(id);
    if (!p) return;
    switch (msg.t) {
      case 'move': return this.handleMove(p, msg);
      case 'break': return this.handleBreak(p, msg);
      case 'place': return this.handlePlace(p, msg);
      case 'craft': {
        const r = RECIPES.find((x) => x.id === msg.recipe);
        if (!r || !craft(p.inventory, r, this.nearStation(p))) p.conn.send({ t: 'reject', seq: msg.seq, reason: 'cannot craft' });
        p.conn.send({ t: 'inventory', inventory: p.inventory.snapshot() });
        return;
      }
      case 'eat': {
        const s = p.inventory.slots[msg.slot];
        if (s && itemDef(s.item)?.food) p.inventory.removeFromSlot(msg.slot, 1);
        p.conn.send({ t: 'inventory', inventory: p.inventory.snapshot() });
        return;
      }
      case 'chat': {
        const text = String(msg.text ?? '').replace(/[\u0000-\u001f]/g, '').slice(0, 200).trim();
        if (text) this.broadcast({ t: 'chat', from: p.name, text });
        return;
      }
    }
  }

  private handleMove(p: ServerPlayer, msg: Extract<ClientMessage, { t: 'move' }>) {
    if (!isVec(msg.pos)) return;
    const t = this.now();
    const dt = Math.max(0.05, (t - p.lastMoveAt) / 1000);
    p.lastMoveAt = t;
    const dx = msg.pos.x - p.pos.x, dz = msg.pos.z - p.pos.z, dy = msg.pos.y - p.pos.y;
    const horiz = Math.hypot(dx, dz);
    // Generous limits (latency, jitter, falling) — but teleporting is rejected.
    const maxH = PLAYER.sprintSpeed * 1.6 * dt + 1.0;
    const maxUp = PLAYER.jumpVelocity * dt + 1.6;
    if (horiz > maxH || dy > maxUp || msg.pos.y < -10 || msg.pos.y > 200) {
      p.conn.send({ t: 'correct', pos: p.pos });
      return;
    }
    p.pos = { x: msg.pos.x, y: msg.pos.y, z: msg.pos.z };
    p.yaw = Number(msg.yaw) || 0;
    p.pitch = Math.max(-1.6, Math.min(1.6, Number(msg.pitch) || 0));
    this.ensureAround(p.pos);
  }

  private takeToken(p: ServerPlayer): boolean {
    const t = this.now();
    p.editTokens = Math.min(MAX_EDITS_PER_SEC, p.editTokens + ((t - p.lastTokenAt) / 1000) * MAX_EDITS_PER_SEC);
    p.lastTokenAt = t;
    if (p.editTokens < 1) return false;
    p.editTokens -= 1;
    return true;
  }

  private actor(p: ServerPlayer): ActorState {
    return {
      eye: { x: p.pos.x, y: p.pos.y + PLAYER.eyeHeight, z: p.pos.z },
      feet: p.pos, mode: 'survival', inventory: p.inventory,
    };
  }

  private reject(p: ServerPlayer, seq: number, reason: string, x: number, y: number, z: number) {
    const block = this.world.getBlock(x, y, z);
    p.conn.send({ t: 'reject', seq, reason, x, y, z, block: block < 0 ? 0 : block });
    p.conn.send({ t: 'inventory', inventory: p.inventory.snapshot() });
  }

  private handleBreak(p: ServerPlayer, m: Extract<ClientMessage, { t: 'break' }>) {
    if (![m.x, m.y, m.z].every(Number.isInteger)) return;
    if (!this.takeToken(p)) return this.reject(p, m.seq, 'too fast', m.x, m.y, m.z);
    this.world.ensureChunk(worldToChunk(m.x), worldToChunk(m.z));
    const r = tryBreak(this.world, this.actor(p), m.x, m.y, m.z);
    if (!r.ok) return this.reject(p, m.seq, r.reason, m.x, m.y, m.z);
    this.afterEdit(p, m.x, m.y, m.z);
  }

  private handlePlace(p: ServerPlayer, m: Extract<ClientMessage, { t: 'place' }>) {
    if (![m.x, m.y, m.z].every(Number.isInteger) || typeof m.item !== 'string') return;
    if (!this.takeToken(p)) return this.reject(p, m.seq, 'too fast', m.x, m.y, m.z);
    this.world.ensureChunk(worldToChunk(m.x), worldToChunk(m.z));
    const r = tryPlace(this.world, this.actor(p), m.item, m.x, m.y, m.z);
    if (!r.ok) return this.reject(p, m.seq, r.reason, m.x, m.y, m.z);
    this.afterEdit(p, m.x, m.y, m.z);
  }

  private afterEdit(p: ServerPlayer, x: number, y: number, z: number) {
    this.dirty = true;
    // Broadcast every changed cell around the edit (plants can pop off above a broken block).
    for (const yy of [y, y + 1]) this.broadcast({ t: 'block', x, y: yy, z, block: Math.max(0, this.world.getBlock(x, yy, z)) });
    p.conn.send({ t: 'inventory', inventory: p.inventory.snapshot() });
  }

  private nearStation(p: ServerPlayer): boolean {
    const bx = Math.floor(p.pos.x), by = Math.floor(p.pos.y), bz = Math.floor(p.pos.z);
    for (let y = by - 2; y <= by + 3; y++)
      for (let z = bz - 4; z <= bz + 4; z++)
        for (let x = bx - 4; x <= bx + 4; x++) if (this.world.getBlock(x, y, z) === Block.CraftingTable) return true;
    return false;
  }

  private ensureAround(pos: Vec3) {
    const cx = worldToChunk(pos.x), cz = worldToChunk(pos.z);
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) this.world.ensureChunk(cx + dx, cz + dz);
  }

  /** Free chunks no player is near (edits are kept separately, so nothing is lost). */
  gcChunks() {
    const keep = new Set<string>();
    for (const p of this.players.values()) {
      const cx = worldToChunk(p.pos.x), cz = worldToChunk(p.pos.z);
      for (let dx = -3; dx <= 3; dx++) for (let dz = -3; dz <= 3; dz++) keep.add(`${cx + dx},${cz + dz}`);
    }
    for (const key of this.world.chunks.keys()) if (!keep.has(key)) this.world.chunks.delete(key);
  }

  /** Room state saved alongside chunk edits (crops, creatures…); filled by later systems. */
  persistentState(): Record<string, unknown> | undefined {
    return undefined;
  }

  tick(_dt = 0.1) {
    if (this.players.size === 0) return;
    this.broadcast({ t: 'players', players: [...this.players.values()].map(publicState) });
  }

  broadcast(msg: ServerMessage, except?: string) {
    for (const p of this.players.values()) if (p.id !== except) p.conn.send(msg);
  }

  private record(p: ServerPlayer): PlayerRecord {
    return { inventory: p.inventory.snapshot(), pos: { ...p.pos } };
  }

  /** Everything that must be written to the store since the last call. */
  takeDirty(): { chunks: [string, number[]][]; players: [string, PlayerRecord][] } {
    const all = this.world.exportEdits();
    const chunks: [string, number[]][] = [...this.dirtyChunks].map((k) => [k, all[k] ?? []]);
    this.dirtyChunks.clear();
    const players: [string, PlayerRecord][] = [...this.leftRecords];
    this.leftRecords = [];
    for (const pl of this.players.values()) if (pl.accountId) players.push([pl.accountId, this.record(pl)]);
    this.dirty = false;
    return { chunks, players };
  }

  hasAccount(accountId: string) {
    for (const p of this.players.values()) if (p.accountId === accountId) return true;
    return false;
  }

  snapshot(): RoomSnapshot {
    const inventories = { ...this.savedInventories };
    for (const p of this.players.values()) inventories[p.name] = p.inventory.snapshot();
    return { version: 1, seed: this.world.seed, planet: this.world.planet, edits: this.world.exportEdits(), inventories };
  }
}

function publicState(p: ServerPlayer): PlayerState {
  return { id: p.id, name: p.name, pos: p.pos, yaw: p.yaw, pitch: p.pitch };
}

function isVec(v: unknown): v is Vec3 {
  const o = v as Vec3;
  return !!o && [o.x, o.y, o.z].every((n) => typeof n === 'number' && Number.isFinite(n));
}

export function sanitizeName(name: unknown): string {
  const s = String(name ?? '').replace(/[^\p{L}\p{N} _-]/gu, '').trim().slice(0, 16);
  return s || 'Explorer';
}

export function parseClientMessage(raw: string): ClientMessage | null {
  try {
    const m = JSON.parse(raw);
    if (!m || typeof m !== 'object' || typeof m.t !== 'string') return null;
    if (!['join', 'move', 'break', 'place', 'craft', 'eat', 'chat', 'use', 'attack', 'trade'].includes(m.t)) return null;
    return m as ClientMessage;
  } catch {
    return null;
  }
}
