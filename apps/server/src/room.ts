import {
  CHUNK_SIZE, MAX_PLAYERS_PER_ROOM, PLAYER, PROTOCOL_VERSION,
  type ClientMessage, type PlanetId, type PlayerState, type ServerMessage, type Vec3,
} from '@galactic/shared';
import { Block, RECIPES, itemDef } from '@galactic/shared';
import {
  CreatureSim, Inventory, MELEE_RANGE, World, chunkKey, craft, creatureToNet, eat as eatFood, growCrops, isRanged,
  meleeCooldown, meleeDamage, raycastVoxels, tickVitals, tryBreak, tryPlace, worldToChunk, type ActorState,
} from '@galactic/game-core';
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
  /** Server-authoritative survival stats (multiplayer is always survival). */
  vitals: { health: number; hunger: number; stamina: number };
  vitalsAcc: { regen: number; starve: number };
  dead: boolean;
  lastAttackAt: number;
  movedRecently: boolean;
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
export const DAY_SECONDS = 600;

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
  readonly creatures: CreatureSim;
  /** Planted crops: "x,y,z" → room play-time (ms) when planted. */
  crops: Record<string, number> = {};
  /** Day/night position 0..1 (0.5 = noon); a full day lasts DAY_SECONDS. */
  time = 0.3;
  playTime = 0;
  private creatureT = 0;
  private envT = 0;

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
      const st = snapshot.state ?? {};
      if (st.crops && typeof st.crops === 'object') this.crops = { ...(st.crops as Record<string, number>) };
      if (typeof st.time === 'number') this.time = st.time;
      if (typeof st.playTime === 'number') this.playTime = st.playTime;
    }
    this.creatures = new CreatureSim(this.world, this.world.planet, 10);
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
      vitals: { health: rec?.vitals?.health ?? 20, hunger: rec?.vitals?.hunger ?? 20, stamina: 100 }, vitalsAcc: { regen: 0, starve: 0 },
      dead: false, lastAttackAt: 0, movedRecently: false,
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
      players: [...this.players.values()].map(publicState), edits, inventory: inv.snapshot(), time: this.time,
    });
    conn.send({ t: 'vitals', health: p.vitals.health, hunger: p.vitals.hunger, dead: false });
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
    if (p.dead && msg.t !== 'respawn' && msg.t !== 'chat') return;
    switch (msg.t) {
      case 'move': return this.handleMove(p, msg);
      case 'break': return this.handleBreak(p, msg);
      case 'place': return this.handlePlace(p, msg);
      case 'attack': return this.handleAttack(p, msg);
      case 'shoot': return this.handleShoot(p, msg);
      case 'respawn': {
        if (!p.dead) return;
        p.dead = false;
        p.vitals = { health: 20, hunger: Math.max(p.vitals.hunger, 12), stamina: 100 };
        p.pos = { ...this.world.findSpawn() };
        p.conn.send({ t: 'correct', pos: p.pos });
        this.sendVitals(p);
        return;
      }
      case 'craft': {
        const r = RECIPES.find((x) => x.id === msg.recipe);
        if (!r || !craft(p.inventory, r, this.nearStation(p))) p.conn.send({ t: 'reject', seq: msg.seq, reason: 'cannot craft' });
        p.conn.send({ t: 'inventory', inventory: p.inventory.snapshot() });
        return;
      }
      case 'eat': {
        const s = p.inventory.slots[msg.slot];
        if (s && itemDef(s.item)?.food && eatFood(p.vitals, s.item)) { p.inventory.removeFromSlot(msg.slot, 1); this.sendVitals(p); }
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
    p.movedRecently = horiz > 0.05;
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
    const target = m.target && [m.target.x, m.target.y, m.target.z].every(Number.isInteger) ? m.target : undefined;
    const r = tryPlace(this.world, this.actor(p), m.item, m.x, m.y, m.z, target);
    if (!r.ok) return this.reject(p, m.seq, r.reason, m.x, m.y, m.z);
    if (m.item === 'hoe' && target) { this.afterEdit(p, target.x, target.y, target.z); return; }
    if (m.item === 'seeds') this.crops[`${m.x},${m.y},${m.z}`] = this.playTime;
    this.afterEdit(p, m.x, m.y, m.z);
  }

  private sendVitals(p: ServerPlayer) {
    p.conn.send({ t: 'vitals', health: Math.round(p.vitals.health * 10) / 10, hunger: Math.round(p.vitals.hunger * 10) / 10, dead: p.dead });
  }

  private hasItem(p: ServerPlayer, item: string | null) {
    return item === null || p.inventory.count(item) > 0;
  }

  private handleAttack(p: ServerPlayer, m: Extract<ClientMessage, { t: 'attack' }>) {
    const item = typeof m.item === 'string' ? m.item : null;
    if (!this.hasItem(p, item) || isRanged(item)) return;
    const t = this.now();
    if (t - p.lastAttackAt < meleeCooldown(item) * 1000 * 0.8) return;
    const c = this.creatures.get(Number(m.creature));
    if (!c) return;
    const eye = { x: p.pos.x, y: p.pos.y + PLAYER.eyeHeight, z: p.pos.z };
    const d = Math.hypot(c.body.x - eye.x, c.body.y + 0.5 - eye.y, c.body.z - eye.z);
    if (d > MELEE_RANGE + 1.5) return; // latency slack
    p.lastAttackAt = t;
    this.applyHit(p, c, meleeDamage(item));
  }

  private handleShoot(p: ServerPlayer, m: Extract<ClientMessage, { t: 'shoot' }>) {
    const def = itemDef(m.item);
    if (!def?.ammo || !this.hasItem(p, m.item)) return;
    const t = this.now();
    if (t - p.lastAttackAt < (def.cooldown ?? 0.35) * 1000 * 0.8) return;
    const dir = m.dir;
    const len = dir && Math.hypot(dir.x, dir.y, dir.z);
    if (!len || !Number.isFinite(len)) return;
    if (!p.inventory.remove(def.ammo, 1)) { p.conn.send({ t: 'reject', seq: m.seq, reason: 'no energy cells' }); return; }
    p.lastAttackAt = t;
    const eye = { x: p.pos.x, y: p.pos.y + PLAYER.eyeHeight, z: p.pos.z };
    const nd = { x: dir.x / len, y: dir.y / len, z: dir.z / len };
    const range = def.range ?? 24;
    const wall = raycastVoxels(eye.x, eye.y, eye.z, nd.x, nd.y, nd.z, range, (x, y, z) => this.world.getBlock(x, y, z), (id) => id !== 5);
    const maxD = wall ? wall.distance : range;
    const hit = this.creatures.raycast(eye.x, eye.y, eye.z, nd.x, nd.y, nd.z, maxD);
    this.broadcast({ t: 'shot', from: p.id, origin: eye, dir: nd, dist: hit ? hit.distance : maxD });
    if (hit) this.applyHit(p, hit.creature, def.damage ?? 6);
    p.conn.send({ t: 'inventory', inventory: p.inventory.snapshot() });
  }

  private applyHit(p: ServerPlayer, c: Parameters<CreatureSim['damage']>[0], dmg: number) {
    const drop = this.creatures.damage(c, dmg, p.pos.x, p.pos.z);
    if (drop) {
      p.inventory.add(drop.item, drop.count);
      p.conn.send({ t: 'inventory', inventory: p.inventory.snapshot() });
      p.conn.send({ t: 'chat', from: 'server', text: `You defeated a creature (+${drop.count} ${itemDef(drop.item)?.name})` });
    }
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
    return { crops: this.crops, time: this.time, playTime: this.playTime };
  }

  /** Simulation step: day/night, survival stats, creatures, crops. Called at 10 Hz. */
  tick(dt = 0.1) {
    if (this.players.size === 0) return;
    this.playTime += dt * 1000;
    this.time = (this.time + dt / DAY_SECONDS) % 1;
    const isNight = Math.sin((this.time - 0.25) * Math.PI * 2) * 2 + 0.5 < 0.2;

    for (const p of this.players.values()) {
      if (p.dead) continue;
      const before = Math.ceil(p.vitals.health), hb = Math.ceil(p.vitals.hunger);
      tickVitals(p.vitals, dt, { sprinting: false, moving: p.movedRecently }, p.vitalsAcc);
      if (p.vitals.health <= 0) { p.dead = true; this.broadcast({ t: 'chat', from: 'server', text: `${p.name} was knocked out` }); }
      if (Math.ceil(p.vitals.health) !== before || Math.ceil(p.vitals.hunger) !== hb || p.dead) this.sendVitals(p);
    }

    const sim = [...this.players.values()].map((p) => ({ id: p.id, x: p.pos.x, y: p.pos.y, z: p.pos.z, alive: !p.dead }));
    for (const a of this.creatures.update(dt, sim, isNight, false)) {
      const p = this.players.get(a.playerId);
      if (!p || p.dead) continue;
      p.vitals.health = Math.max(0, p.vitals.health - a.damage);
      if (p.vitals.health <= 0) { p.dead = true; this.broadcast({ t: 'chat', from: 'server', text: `${p.name} was knocked out` }); }
      this.sendVitals(p);
    }
    this.creatureT += dt;
    if (this.creatureT >= 0.1) {
      this.creatureT = 0;
      this.broadcast({ t: 'creatures', list: this.creatures.list.map(creatureToNet) });
    }
    this.envT += dt;
    if (this.envT >= 5) {
      this.envT = 0;
      this.broadcast({ t: 'env', time: this.time });
      for (const key of growCrops(this.world, this.crops, this.playTime)) {
        const [x, y, z] = key.split(',').map(Number);
        this.broadcast({ t: 'block', x, y, z, block: this.world.getBlock(x, y, z) });
        this.dirty = true;
      }
    }
    this.tickPlayers();
  }

  private tickPlayers() {
    if (this.players.size === 0) return;
    this.broadcast({ t: 'players', players: [...this.players.values()].map(publicState) });
  }

  broadcast(msg: ServerMessage, except?: string) {
    for (const p of this.players.values()) if (p.id !== except) p.conn.send(msg);
  }

  private record(p: ServerPlayer): PlayerRecord {
    return { inventory: p.inventory.snapshot(), pos: { ...p.pos }, vitals: { health: Math.max(1, p.vitals.health), hunger: p.vitals.hunger } };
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
