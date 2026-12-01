import {
  CHUNK_SIZE, MAX_PLAYERS_PER_ROOM, PLAYER, PROTOCOL_VERSION,
  type ClientMessage, type CreatureFx, type PlanetId, type PlayerState, type ServerMessage, type TradeItem, type Vec3,
} from '@galactic/shared';
import { Block, RECIPES, itemDef } from '@galactic/shared';
import {
  CREATURE_KINDS, CreatureSim, Inventory, droidHarvest, MELEE_RANGE, World, chunkKey, craft, creatureToNet, eat as eatFood, growCrops, isRanged,
  meleeCooldown, meleeDamage, pelletDirs, raycastVoxels, DROID_KINDS, tickVitals, tryBreak, tryPlace, worldToChunk, type ActorState,
  ABILITIES, SUITS, absorbDamage, castAbility, damageMultiplier, newCombatState, tickCombat, type CombatState, type SuitId,
  XP_REWARDS, addXp, newProgression, rankUpAbility, rareDrop, upgradeWeapon, weaponBonus, type AbilityId,
} from '@galactic/game-core';
import type { PlayerRecord, Profile } from './store.js';
import { SquadOps } from './squadops.js';

export interface Connection {
  send(msg: ServerMessage): void;
  close(code?: number, reason?: string): void;
}

interface ServerPlayer {
  id: string;
  /** Lava burn timer. */
  lavaT?: number;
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
  /** Server-side exosuit state (multiplayer loadouts are free; abilities run at rank 1). */
  combat: CombatState;
  look: { primary: number; accent: number; helmet: number };
  /** Movement allowance after a dash/blink: extra distance accepted until `burstUntil`. */
  burstUntil: number;
  burstDist: number;
  exoT: number;
  /** Account progression (guests: in-memory only). */
  profile: Profile;
}

export interface RoomSnapshot {
  version?: 1;
  seed: number;
  planet: PlanetId;
  edits: Record<string, number[]>;
  inventories?: Record<string, ReturnType<Inventory['snapshot']>>;
  state?: Record<string, unknown>;
}

export interface Identity { accountId: string; name: string; record: PlayerRecord | null; profile?: Profile | null }

/** Credits per kill in multiplayer (operations pay more). */
export const KILL_CREDITS: Record<string, number> = { grazer: 1, scuttler: 4, stalker: 8, drone: 6, brute: 15, warden: 120, vulpin: 1, glider: 1, trooper: 7, juggernaut: 30, sentinel: 0, minnow: 1, glowfin: 2, snapper: 4, hopper: 1, shellback: 2 };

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
  private leftProfiles: [string, Profile][] = [];
  readonly creatures: CreatureSim;
  /** Planted crops: "x,y,z" → room play-time (ms) when planted. */
  crops: Record<string, number> = {};
  /** Day/night position 0..1 (0.5 = noon); a full day lasts DAY_SECONDS. */
  time = 0.3;
  playTime = 0;
  private creatureT = 0;
  readonly ops: SquadOps = new SquadOps(this);
  private trades = new Map<number, { id: number; from: string; to: string; give: TradeItem[]; want: TradeItem[]; expires: number }>();
  private nextTrade = 1;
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
      combat: newCombatState('striker'), look: { primary: SUITS.striker.colors[0], accent: SUITS.striker.colors[1], helmet: 0 },
      burstUntil: 0, burstDist: 0, exoT: 0,
      profile: identity?.profile ? structuredClone(identity.profile) : { progression: newProgression(), credits: 0 },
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
    this.sendProgress(p);
    if (this.ops.op) conn.send({ t: 'op', op: this.ops.view() });
    this.broadcast({ t: 'player_join', player: publicState(p) }, p.id);
    for (const o of this.players.values()) if (o.id !== p.id) conn.send({ t: 'look', id: o.id, suit: o.combat.suit, look: o.look });
    this.broadcast({ t: 'chat', from: 'server', text: `${name} joined` });
    return p;
  }

  leave(id: string) {
    const p = this.players.get(id);
    if (!p) return;
    for (const t of [...this.trades.values()]) if (t.from === id || t.to === id) this.trades.delete(t.id);
    // Droids pack themselves back into the owner's inventory; pets go back to the wild.
    for (const c of this.creatures.companionsOf(id)) {
      if (DROID_KINDS.includes(c.kind)) { p.inventory.add(`droid_${c.kind}`, 1); c.health = 0; } else { c.owner = undefined; c.sit = false; }
    }
    if (p.accountId) { this.leftRecords.push([p.accountId, this.record(p)]); this.leftProfiles.push([p.accountId, structuredClone(p.profile)]); }
    else this.savedInventories[p.name] = p.inventory.snapshot();
    this.profileDirty.delete(id);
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
      case 'loadout': return this.handleLoadout(p, msg);
      case 'ability': return this.handleAbility(p, msg);
      case 'op_start': {
        const err = this.ops.start(p.id, String(msg.type), Number(msg.difficulty));
        if (err) p.conn.send({ t: 'chat', from: 'server', text: err });
        return;
      }
      case 'op_abandon': return this.ops.abandon(p.id);
      case 'op_interact': return this.ops.interact(p.id);
      case 'rank_ability': {
        const err = rankUpAbility(p.profile.progression, msg.ability as AbilityId);
        if (err || !ABILITIES[msg.ability as AbilityId]) p.conn.send({ t: 'chat', from: 'server', text: err ?? 'Unknown ability' });
        else this.profileDirty.add(p.id);
        return this.sendProgress(p);
      }
      case 'upgrade_weapon': {
        if (itemDef(msg.item)?.kind !== 'weapon') return;
        const err = upgradeWeapon(p.profile.progression, msg.item, p.inventory, p.profile);
        if (err) p.conn.send({ t: 'chat', from: 'server', text: err });
        else { this.profileDirty.add(p.id); p.conn.send({ t: 'inventory', inventory: p.inventory.snapshot() }); }
        return this.sendProgress(p);
      }
      case 'trade_offer': return this.handleTradeOffer(p, msg);
      case 'trade_respond': return this.handleTradeRespond(p, msg);
      case 'shoot': return this.handleShoot(p, msg);
      case 'respawn': {
        if (!p.dead) return;
        p.dead = false;
        p.vitals = { health: 20, hunger: Math.max(p.vitals.hunger, 12), stamina: 100 };
        p.combat = newCombatState(p.combat.suit);
        p.pos = { ...this.world.findSpawn() };
        p.conn.send({ t: 'correct', pos: p.pos });
        this.sendVitals(p);
        return;
      }
      case 'craft': {
        const r = RECIPES.find((x) => x.id === msg.recipe);
        if (!r || !craft(p.inventory, r, { station: this.nearStation(p), bench: this.nearStation(p, Block.Workbench) })) p.conn.send({ t: 'reject', seq: msg.seq, reason: 'cannot craft' });
        p.conn.send({ t: 'inventory', inventory: p.inventory.snapshot() });
        return;
      }
      case 'eat': {
        const s = p.inventory.slots[msg.slot];
        if (s && itemDef(s.item)?.food && eatFood(p.vitals, s.item)) { p.inventory.removeFromSlot(msg.slot, 1); this.sendVitals(p); }
        p.conn.send({ t: 'inventory', inventory: p.inventory.snapshot() });
        return;
      }
      case 'swap': {
        p.inventory.swap(Number(msg.a), Number(msg.b));
        return;
      }
      case 'tame': {
        const c = this.creatures.get(Number(msg.creature));
        const s = p.inventory.slots[msg.slot];
        if (!c || !s) return;
        if (Math.hypot(c.body.x - p.pos.x, c.body.y - p.pos.y, c.body.z - p.pos.z) > MELEE_RANGE + 2) return;
        const r = this.creatures.tame(c, p.id, s.item);
        if (!r) return;
        p.inventory.removeFromSlot(msg.slot, 1);
        p.conn.send({ t: 'inventory', inventory: p.inventory.snapshot() });
        p.conn.send({ t: 'chat', from: 'server', text: r === 'tamed' ? `The ${c.kind} is now your companion!` : `The ${c.kind} likes that… keep trying` });
        return;
      }
      case 'droid': {
        const s = p.inventory.slots[msg.slot];
        const d = s && itemDef(s.item);
        if (!d?.droid) return;
        if (this.creatures.companionsOf(p.id).length >= 4) { p.conn.send({ t: 'chat', from: 'server', text: 'You can have up to 4 companions' }); return; }
        p.inventory.removeFromSlot(msg.slot, 1);
        this.creatures.spawnCompanion(d.droid, p.id, p.pos.x + 1, p.pos.y + 0.5, p.pos.z + 1);
        p.conn.send({ t: 'inventory', inventory: p.inventory.snapshot() });
        return;
      }
      case 'companions': {
        for (const c of this.creatures.companionsOf(p.id)) {
          if (msg.cmd === 'sit') c.sit = true;
          else if (msg.cmd === 'follow') c.sit = false;
        }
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
    // Parkour (dash/slide/wall-run) is fast; dash and blink get an extra one-off allowance.
    const burst = t < p.burstUntil ? p.burstDist : 0;
    const maxH = 11 * 1.4 * dt + 1.2 + burst;
    const maxUp = PLAYER.jumpVelocity * 1.6 * dt + 2.2 + burst;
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
    this.creatures.noise(m.x, m.y, m.z, 6); // digging is heard nearby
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

  // ───────────── player trading (atomic, validated) ─────────────

  private cleanItems(list: unknown): TradeItem[] | null {
    if (!Array.isArray(list) || list.length > 8) return null;
    const out: TradeItem[] = [];
    for (const x of list) {
      const it = x as TradeItem;
      if (!it || typeof it.item !== 'string' || !itemDef(it.item) || !Number.isInteger(it.count) || it.count < 1 || it.count > 999) return null;
      out.push({ item: it.item, count: it.count });
    }
    return out;
  }

  private hasAll(inv: Inventory, items: TradeItem[]) {
    const need = new Map<string, number>();
    for (const i of items) need.set(i.item, (need.get(i.item) ?? 0) + i.count);
    return [...need].every(([item, n]) => inv.count(item) >= n);
  }

  private handleTradeOffer(p: ServerPlayer, m: Extract<ClientMessage, { t: 'trade_offer' }>) {
    const give = this.cleanItems(m.give), want = this.cleanItems(m.want);
    const to = this.players.get(String(m.to));
    const fail = (reason: string) => p.conn.send({ t: 'trade_result', id: 0, status: 'failed', reason });
    if (!give || !want || (!give.length && !want.length)) return fail('Invalid offer');
    if (!to || to.id === p.id) return fail('That player is not here');
    if (!this.hasAll(p.inventory, give)) return fail('You do not have those items');
    if ([...this.trades.values()].filter((t) => t.from === p.id).length >= 3) return fail('You already have 3 open offers');
    const id = this.nextTrade++;
    this.trades.set(id, { id, from: p.id, to: to.id, give, want, expires: this.now() + 60_000 });
    to.conn.send({ t: 'trade_offer', id, from: { id: p.id, name: p.name }, give, want });
    p.conn.send({ t: 'trade_result', id, status: 'sent' });
  }

  private handleTradeRespond(p: ServerPlayer, m: Extract<ClientMessage, { t: 'trade_respond' }>) {
    const t = this.trades.get(Number(m.id));
    if (!t || t.to !== p.id) return;
    this.trades.delete(t.id);
    const from = this.players.get(t.from);
    const notify = (status: 'accepted' | 'declined' | 'failed' | 'expired', reason?: string) => {
      from?.conn.send({ t: 'trade_result', id: t.id, status, reason });
      p.conn.send({ t: 'trade_result', id: t.id, status, reason });
    };
    if (!m.accept) return notify('declined');
    if (!from) return notify('failed', 'The other player left');
    if (t.expires < this.now()) return notify('expired');
    if (!this.hasAll(from.inventory, t.give)) return notify('failed', `${from.name} no longer has the offered items`);
    if (!this.hasAll(p.inventory, t.want)) return notify('failed', 'You do not have the requested items');
    // Dry run on copies so a full inventory can never lose or duplicate items.
    const a = new Inventory(from.inventory.slots.length), b = new Inventory(p.inventory.slots.length);
    a.load(from.inventory.snapshot()); b.load(p.inventory.snapshot());
    for (const i of t.give) a.remove(i.item, i.count);
    for (const i of t.want) b.remove(i.item, i.count);
    if (t.want.some((i) => a.add(i.item, i.count) > 0)) return notify('failed', `${from.name}'s inventory is full`);
    if (t.give.some((i) => b.add(i.item, i.count) > 0)) return notify('failed', 'Your inventory is full');
    from.inventory.load(a.snapshot());
    p.inventory.load(b.snapshot());
    from.conn.send({ t: 'inventory', inventory: from.inventory.snapshot() });
    p.conn.send({ t: 'inventory', inventory: p.inventory.snapshot() });
    this.dirty = true;
    notify('accepted');
  }

  private handleLoadout(p: ServerPlayer, m: Extract<ClientMessage, { t: 'loadout' }>) {
    const suit = String(m.suit) as SuitId;
    if (!SUITS[suit]) return;
    const col = (n: unknown, d: number) => (Number.isInteger(n) && (n as number) >= 0 && (n as number) <= 0xffffff ? (n as number) : d);
    const def = SUITS[suit];
    p.look = { primary: col(m.look?.primary, def.colors[0]), accent: col(m.look?.accent, def.colors[1]), helmet: [0, 1, 2].includes(m.look?.helmet) ? m.look.helmet : 0 };
    if (p.combat.suit !== suit) {
      const energy = Math.min(p.combat.energy, def.energy);
      p.combat = newCombatState(suit);
      p.combat.energy = energy;
      p.combat.shield = 0; // no free shield refill by swapping suits
    }
    this.broadcast({ t: 'look', id: p.id, suit, look: p.look }, p.id);
    this.sendExo(p);
  }

  private handleAbility(p: ServerPlayer, m: Extract<ClientMessage, { t: 'ability' }>) {
    const slot = SUITS[p.combat.suit].abilities.indexOf(m.ability as never);
    if (slot < 0) return;
    const r = castAbility(p.combat, slot as 0 | 1 | 2, p.profile.progression.abilityRanks);
    if (!r.ok) { this.sendExo(p); return; }
    const at = { x: p.pos.x, y: p.pos.y + 1, z: p.pos.z };
    let radius = 1.5;
    switch (r.ability) {
      case 'dash': p.burstUntil = this.now() + 700; p.burstDist = r.power * 0.35 + 2; break;
      case 'blink': p.burstUntil = this.now() + 700; p.burstDist = r.extent + 3; break;
      case 'slam':
      case 'pulse': {
        radius = r.extent;
        const mult = damageMultiplier(p.combat, false);
        for (const k of this.creatures.damageRadius(at.x, at.y, at.z, r.extent, r.power * mult, r.ability === 'pulse' ? 10 : 12)) {
          p.inventory.add(k.drop.item, k.drop.count);
          this.reward(p, k.kind);
        }
        p.conn.send({ t: 'inventory', inventory: p.inventory.snapshot() });
        break;
      }
      case 'restore': {
        radius = r.extent;
        for (const o of this.players.values()) {
          if (o.dead || Math.hypot(o.pos.x - p.pos.x, o.pos.z - p.pos.z) > r.extent) continue;
          o.vitals.health = Math.min(20, o.vitals.health + r.power);
          o.combat.shield = SUITS[o.combat.suit].shield;
          this.sendVitals(o);
          this.sendExo(o);
        }
        break;
      }
    }
    this.broadcast({ t: 'fx', from: p.id, ability: r.ability, pos: at, radius, color: p.look.accent }, p.id);
    this.sendExo(p);
    void ABILITIES;
  }

  /** Profiles changed since the last flush (by player id). */
  readonly profileDirty = new Set<string>();

  /** XP, credits, energy and rare drops for a kill (shared rules with single-player). */
  reward(p: ServerPlayer, kind: string, extra?: { xp: number; credits: number }) {
    const xp = (XP_REWARDS[kind] ?? 5) + (extra?.xp ?? 0);
    const credits = (KILL_CREDITS[kind] ?? 1) + (extra?.credits ?? 0);
    const ranks = addXp(p.profile.progression, xp);
    p.profile.credits += credits;
    p.combat.energy = Math.min(SUITS[p.combat.suit].energy, p.combat.energy + 5);
    if (!extra) {
      const rare = rareDrop(kind, Math.random());
      if (rare) { p.inventory.add(rare.item, rare.count); p.conn.send({ t: 'chat', from: 'server', text: `Rare drop: ${rare.count}× ${itemDef(rare.item)?.name}` }); }
    }
    this.profileDirty.add(p.id);
    this.sendProgress(p, { xp, credits, ranks });
  }

  sendProgress(p: ServerPlayer, gained?: { xp: number; credits: number; ranks: number }) {
    p.conn.send({ t: 'progress', progression: p.profile.progression, credits: p.profile.credits, gained });
  }

  private sendExo(p: ServerPlayer) {
    p.conn.send({ t: 'exo', energy: Math.floor(p.combat.energy), shield: Math.round(p.combat.shield * 10) / 10, overshield: Math.round(p.combat.overshield * 10) / 10, veil: p.combat.veilT });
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
    this.applyHit(p, c, meleeDamage(item) * damageMultiplier(p.combat, true) * weaponBonus(p.profile.progression, item));
  }

  private handleShoot(p: ServerPlayer, m: Extract<ClientMessage, { t: 'shoot' }>) {
    const def = itemDef(m.item);
    if (!def?.ammo || !this.hasItem(p, m.item)) return;
    const t = this.now();
    if (t - p.lastAttackAt < (def.cooldown ?? 0.35) * 1000 * 0.8) return;
    const dir = m.dir;
    const len = dir && Math.hypot(dir.x, dir.y, dir.z);
    if (!len || !Number.isFinite(len)) return;
    if (!p.inventory.remove(def.ammo, 1)) { p.conn.send({ t: 'reject', seq: m.seq, reason: `no ${itemDef(def.ammo)?.name ?? 'ammo'}` }); return; }
    p.lastAttackAt = t;
    const eye = { x: p.pos.x, y: p.pos.y + PLAYER.eyeHeight, z: p.pos.z };
    const range = def.range ?? 24;
    // Gunfire is loud (bows and kunai are quiet).
    this.creatures.noise(eye.x, eye.y, eye.z, def.style === 'bow' || def.style === 'kunai' ? 8 : 22);
    for (const nd of pelletDirs(dir, def.pellets ?? 1)) {
      const wall = raycastVoxels(eye.x, eye.y, eye.z, nd.x, nd.y, nd.z, range, (x, y, z) => this.world.getBlock(x, y, z), (id) => id !== 5);
      const maxD = wall ? wall.distance : range;
      const hit = this.creatures.raycast(eye.x, eye.y, eye.z, nd.x, nd.y, nd.z, maxD);
      this.broadcast({ t: 'shot', from: p.id, origin: eye, dir: nd, dist: hit ? hit.distance : maxD, item: m.item });
      if (hit && hit.creature.health > 0) this.applyHit(p, hit.creature, (def.damage ?? 6) * damageMultiplier(p.combat, false) * weaponBonus(p.profile.progression, m.item));
    }
    p.conn.send({ t: 'inventory', inventory: p.inventory.snapshot() });
  }

  private applyHit(p: ServerPlayer, c: Parameters<CreatureSim['damage']>[0], dmg: number) {
    const kind = c.kind;
    const drop = this.creatures.damage(c, dmg, p.pos.x, p.pos.z);
    if (drop) {
      this.reward(p, kind);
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

  private nearStation(p: ServerPlayer, block: Block = Block.CraftingTable): boolean {
    const bx = Math.floor(p.pos.x), by = Math.floor(p.pos.y), bz = Math.floor(p.pos.z);
    for (let y = by - 2; y <= by + 3; y++)
      for (let z = bz - 4; z <= bz + 4; z++)
        for (let x = bx - 4; x <= bx + 4; x++) if (this.world.getBlock(x, y, z) === block) return true;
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
      tickCombat(p.combat, dt);
      p.exoT += dt;
      if (p.exoT >= 1) { p.exoT = 0; this.sendExo(p); }
      const before = Math.ceil(p.vitals.health), hb = Math.ceil(p.vitals.hunger);
      tickVitals(p.vitals, dt, { sprinting: false, moving: p.movedRecently }, p.vitalsAcc);
      // Lava burns (same rule as single-player): 2 damage every half second.
      const lx = Math.floor(p.pos.x), lz = Math.floor(p.pos.z);
      if (this.world.getBlock(lx, Math.floor(p.pos.y + 0.2), lz) === Block.Lava || this.world.getBlock(lx, Math.floor(p.pos.y + 1.2), lz) === Block.Lava) {
        p.lavaT = (p.lavaT ?? 0) - dt;
        if (p.lavaT <= 0) { p.lavaT = 0.5; p.vitals.health = Math.max(0, p.vitals.health - absorbDamage(p.combat, 2)); }
      } else p.lavaT = 0;
      if (p.vitals.health <= 0) { p.dead = true; this.broadcast({ t: 'chat', from: 'server', text: `${p.name} was knocked out` }); }
      if (Math.ceil(p.vitals.health) !== before || Math.ceil(p.vitals.hunger) !== hb || p.dead) this.sendVitals(p);
    }

    const sim = [...this.players.values()].map((p) => ({ id: p.id, x: p.pos.x, y: p.pos.y, z: p.pos.z, alive: !p.dead, hidden: p.combat.veilT > 0 }));
    for (const a of this.creatures.update(dt, sim, isNight, false)) {
      const p = this.players.get(a.playerId);
      if (!p || p.dead) continue;
      p.vitals.health = Math.max(0, p.vitals.health - absorbDamage(p.combat, a.damage));
      this.sendExo(p);
      if (p.vitals.health <= 0) { p.dead = true; this.broadcast({ t: 'chat', from: 'server', text: `${p.name} was knocked out` }); }
      this.sendVitals(p);
    }
    const fx: CreatureFx[] = [];
    for (const e of this.creatures.events) {
      if (e.type === 'zap') this.broadcast({ t: 'zap', from: { x: e.x, y: e.y, z: e.z }, to: { x: e.tx, y: e.ty, z: e.tz }, color: e.color });
      else if (e.type === 'heal') {
        const p = this.players.get(e.owner);
        if (p && !p.dead && p.vitals.health < 20) { p.vitals.health = Math.min(20, p.vitals.health + e.amount); this.sendVitals(p); this.broadcast({ t: 'heal_fx', pos: { x: e.x, y: e.y, z: e.z } }); }
      } else if (e.type === 'companion_kill') {
        const p = this.players.get(e.owner);
        if (p) { this.reward(p, e.kind); p.inventory.add(e.drop.item, e.drop.count); p.conn.send({ t: 'inventory', inventory: p.inventory.snapshot() }); }
      } else if (e.type === 'harvest') {
        // Worker droid: harvest and replant for its owner.
        const p = this.players.get(e.owner);
        if (p && droidHarvest(this.world, e.x, e.y, e.z, p.inventory)) {
          if (this.world.getBlock(e.x, e.y, e.z) === Block.WheatSprout) this.crops[`${e.x},${e.y},${e.z}`] = this.playTime;
          this.broadcast({ t: 'block', x: e.x, y: e.y, z: e.z, block: Math.max(0, this.world.getBlock(e.x, e.y, e.z)) });
          p.conn.send({ t: 'inventory', inventory: p.inventory.snapshot() });
          this.dirty = true;
        }
      } else if (e.type === 'scout') {
        this.players.get(e.owner)?.conn.send({ t: 'chat', from: 'Rollo', text: `Beep! A ${e.kind} spotted ${Math.round(Math.hypot(e.x - (this.players.get(e.owner)?.pos.x ?? 0), e.z - (this.players.get(e.owner)?.pos.z ?? 0)))} blocks away` });
      } else if (e.type === 'death') fx.push({ k: 'death', id: e.id, kind: CREATURE_KINDS.indexOf(e.kind), x: e.x, y: e.y, z: e.z, yaw: e.yaw, variant: e.variant });
      else if (e.type === 'block') fx.push({ k: 'block', x: e.x, y: e.y, z: e.z });
      else if (e.type === 'repair') fx.push({ k: 'repair', x: e.x, y: e.y, z: e.z });
    }
    if (fx.length) this.broadcast({ t: 'cfx', fx });
    this.ops.tick(dt);
    this.creatures.clearEvents();
    this.creatureT += dt;
    if (this.creatureT >= 0.1) {
      this.creatureT = 0;
      const r2 = (n: number) => Math.round(n * 100) / 100;
      this.broadcast({ t: 'creatures', list: this.creatures.list.map(creatureToNet), proj: this.creatures.projectiles.map((q) => [q.id, r2(q.x), r2(q.y), r2(q.z), q.color ?? 0xff4a3a]) });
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
  takeDirty(): { chunks: [string, number[]][]; players: [string, PlayerRecord][]; profiles: [string, Profile][] } {
    const all = this.world.exportEdits();
    const chunks: [string, number[]][] = [...this.dirtyChunks].map((k) => [k, all[k] ?? []]);
    this.dirtyChunks.clear();
    const players: [string, PlayerRecord][] = [...this.leftRecords];
    this.leftRecords = [];
    for (const pl of this.players.values()) if (pl.accountId) players.push([pl.accountId, this.record(pl)]);
    const profiles: [string, Profile][] = [...this.leftProfiles];
    this.leftProfiles = [];
    for (const id of this.profileDirty) { const pl = this.players.get(id); if (pl?.accountId) profiles.push([pl.accountId, structuredClone(pl.profile)]); }
    this.profileDirty.clear();
    this.dirty = false;
    return { chunks, players, profiles };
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
    if (!['join', 'move', 'break', 'place', 'craft', 'eat', 'chat', 'attack', 'shoot', 'respawn', 'trade_offer', 'trade_respond', 'swap', 'tame', 'droid', 'companions', 'loadout', 'ability', 'rank_ability', 'upgrade_weapon', 'op_start', 'op_abandon', 'op_interact'].includes(m.t)) return null;
    return m as ClientMessage;
  } catch {
    return null;
  }
}
