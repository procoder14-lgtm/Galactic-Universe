import type { CreatureKind } from '@galactic/game-core';
import {
  OP_INFO, activateOperation, buildArena, buildBeacon, buildCitadel, buildFortress, buildResearchComplex, buildReactor, freeCaptive, garrison,
  moveBody, opObjective, opReactorHit, opReward, planOperation, tickOperation, worldToChunk, type Body, type OpState, type OpType,
} from '@galactic/game-core';
import { Block, PLAYER, type SquadOpView, type Vec3 } from '@galactic/shared';
import type { Room } from './room.js';

/**
 * Squad operations: the same operation state machine as single-player, run by the server for everyone in the room.
 * Sites are stamped as normal edits and broadcast in one batch; enemies live in the room's creature sim.
 */
export class SquadOps {
  op: OpState | null = null;
  owner: string | null = null;
  private ownerName = '';
  private captive: Body | null = null;
  private prevAlive = 0;
  private endT = 0;
  private bossId: number | null = null;
  private viewT = 0;
  private built = false;
  private bossMax = 0;

  constructor(private room: Room, private rng: () => number = Math.random) {}

  start(playerId: string, type: string, difficulty: number): string | null {
    if (this.op && this.op.status !== 'success' && this.op.status !== 'failed') return 'An operation is already running in this room';
    if (!(type in OP_INFO)) return 'Unknown operation';
    const p = this.room.players.get(playerId);
    if (!p) return 'Unknown player';
    const d = (Math.max(1, Math.min(3, Math.round(difficulty))) as 1 | 2 | 3);
    this.reset();
    this.op = planOperation(type as OpType, d, { ...p.pos }, this.rng);
    this.owner = playerId;
    this.ownerName = p.name;
    this.room.broadcast({ t: 'chat', from: 'server', text: `${p.name} launched ${OP_INFO[type as OpType].name} (${['Recruit', 'Veteran', 'Elite'][d - 1]}). Follow the marker!` });
    this.broadcastView();
    return null;
  }

  abandon(playerId: string) {
    if (!this.op) return;
    // The launcher can abandon; anyone can if the launcher has left.
    if (this.owner !== playerId && this.room.players.has(this.owner ?? '')) return;
    this.room.broadcast({ t: 'chat', from: 'server', text: 'Operation abandoned' });
    this.reset();
    this.broadcastView();
  }

  interact(playerId: string) {
    const p = this.room.players.get(playerId);
    if (!p || !this.op || !this.captive || this.op.captiveFreed) return;
    if (Math.hypot(p.pos.x - this.captive.x, p.pos.z - this.captive.z) > 4 || Math.abs(p.pos.y - this.captive.y) > 3) return;
    freeCaptive(this.op);
    this.room.broadcast({ t: 'chat', from: 'server', text: `${p.name} freed the scientist! Escort her to extraction.` });
    this.broadcastView();
  }

  private reset() {
    const list = this.room.creatures.list;
    for (let i = list.length - 1; i >= 0; i--) if (list[i].ops && list[i].kind === 'warden') list.splice(i, 1);
    for (const c of list) c.ops = false;
    this.room.creatures.objective = null;
    this.room.creatures.natural = true;
    this.op = null; this.owner = null; this.captive = null; this.prevAlive = 0; this.bossId = null; this.built = false; this.bossMax = 0;
  }

  /** Stamp a structure and send every changed block to all players in one message. */
  private stamp<T>(build: () => T): T {
    const changes: [number, number, number, number][] = [];
    const prev = this.room.world.onBlockChanged;
    this.room.world.onBlockChanged = (x, y, z, id) => { prev?.(x, y, z, id); changes.push([x, y, z, id]); };
    try { return build(); } finally {
      this.room.world.onBlockChanged = prev;
      for (let i = 0; i < changes.length; i += 2000) this.room.broadcast({ t: 'blocks', list: changes.slice(i, i + 2000) });
    }
  }

  private ensureArea(x: number, z: number, r: number) {
    for (let dz = -r; dz <= r; dz += 8) for (let dx = -r; dx <= r; dx += 8) this.room.world.ensureChunk(worldToChunk(x + dx), worldToChunk(z + dz));
  }

  private spawn(kinds: CreatureKind[], at: { x: number; z: number }, spread: number) {
    const live = this.room.creatures.list.filter((c) => c.ops).length;
    const cap = 10 + 2 * this.room.players.size;
    for (const kind of kinds.slice(0, Math.max(0, cap - live))) {
      const a = this.rng() * Math.PI * 2, r = spread * (0.5 + this.rng() * 0.5);
      const x = Math.floor(at.x + Math.cos(a) * r), z = Math.floor(at.z + Math.sin(a) * r);
      this.room.world.ensureChunk(worldToChunk(x), worldToChunk(z));
      const y = this.room.world.surfaceY(x, z);
      if (y < 0) continue;
      const c = this.room.creatures.spawnAt(kind, x + 0.5, y + (kind === 'drone' ? 4 : 0.05), z + 0.5);
      c.ops = true; c.ai = 'chase';
      if (kind === 'warden' && this.op) { c.health *= (0.7 + 0.3 * this.op.difficulty) * (1 + 0.5 * (this.room.players.size - 1)); this.bossId = c.id; c.introT = 3.2; this.bossMax = c.health; }
      this.prevAlive++;
    }
  }

  private nearest(to: Vec3) {
    let best: { pos: Vec3; d: number } | null = null;
    for (const p of this.room.players.values()) {
      if (p.dead) continue;
      const d = Math.hypot(p.pos.x - to.x, p.pos.z - to.z);
      if (!best || d < best.d) best = { pos: p.pos, d };
    }
    return best;
  }

  tick(dt: number) {
    const s = this.op;
    if (!s) return;
    if (s.status === 'success' || s.status === 'failed') {
      this.endT -= dt;
      if (this.endT <= 0) { this.reset(); this.broadcastView(); }
      return;
    }
    const sim = this.room.creatures;
    const near = this.nearest(s.site);
    // Build the site when any squad member gets close.
    if (s.status === 'travel' && !this.built && (s.type === 'exploration' || (near && near.d < 60))) {
      this.built = true;
      const g = garrison(s, this.rng);
      if (s.type === 'exploration') {
        for (const b of s.beacons) { this.ensureArea(b.x, b.z, 2); b.y = this.stamp(() => buildBeacon(this.room.world, b.x, b.z)).y; }
      } else {
        this.ensureArea(s.site.x, s.site.z, s.type === 'assault' && s.difficulty === 3 ? 26 : 14);
        if (s.type === 'assault') {
          if (s.difficulty === 3) { const c = this.stamp(() => buildCitadel(this.room.world, s.site.x, s.site.z)); s.site.y = c.center.y; s.cores = c.cores.map((p) => ({ ...p, done: false })); this.spawn(g, s.site, 14); }
          else { const f = this.stamp(() => buildFortress(this.room.world, s.site.x, s.site.z)); s.site.y = f.center.y; this.spawn(g, s.site, 6); }
        }
        if (s.type === 'rescue') { const lab = this.stamp(() => buildResearchComplex(this.room.world, s.site.x, s.site.z)); s.site.y = lab.captive.y; this.captive = { ...lab.captive, vx: 0, vy: 0, vz: 0, onGround: false }; this.spawn(g, s.site, 10); }
        if (s.type === 'defence') { const r = this.stamp(() => buildReactor(this.room.world, s.site.x, s.site.z)); s.site.y = r.y; sim.objective = r; sim.natural = false; }
        if (s.type === 'survival') { s.site.y = this.stamp(() => buildArena(this.room.world, s.site.x, s.site.z)).y; sim.natural = false; }
        if (s.type === 'boss') { s.site.y = this.stamp(() => buildArena(this.room.world, s.site.x, s.site.z)).y; this.spawn(g, s.site, 3); }
        activateOperation(s);
      }
      this.prevAlive = sim.list.filter((c) => c.ops).length;
    }
    // Kills, boss, reactor damage.
    const alive = sim.list.filter((c) => c.ops).length;
    if (alive < this.prevAlive) s.killed += this.prevAlive - alive;
    this.prevAlive = alive;
    s.alive = alive;
    if (s.type === 'boss' && s.status === 'active' && this.bossId !== null && !sim.get(this.bossId)) s.bossDown = true;
    for (const e of sim.events) if (e.type === 'objective_hit') opReactorHit(s, e.damage);
    // Captive follows the nearest squad member during extraction.
    if (this.captive && s.status === 'extract') {
      const n = this.nearest(this.captive);
      if (n) {
        const cb = this.captive, dx = n.pos.x - cb.x, dz = n.pos.z - cb.z, d = Math.hypot(dx, dz);
        if (d > 24) { cb.x = n.pos.x - 1.5; cb.z = n.pos.z - 1.5; cb.y = n.pos.y; }
        const sp = d > 2.5 ? Math.min(6.5, d * 1.5) : 0;
        cb.vx = (dx / (d || 1)) * sp; cb.vz = (dz / (d || 1)) * sp; cb.vy -= PLAYER.gravity * dt;
        this.room.world.ensureChunk(worldToChunk(cb.x), worldToChunk(cb.z));
        const wx = cb.x, wz = cb.z;
        moveBody(cb, dt, (x, y, z) => this.room.world.solidAt(x, y, z), { stepUp: true });
        if (sp > 0 && cb.onGround && Math.hypot(cb.x - wx, cb.z - wz) < sp * dt * 0.3) cb.vy = 8;
      }
    }
    // The squad succeeds if anyone reaches the objective; it fails only if everyone is down.
    const target = opObjective(s).waypoint ?? s.site;
    const who = this.nearest(target);
    const anyAlive = [...this.room.players.values()].some((p) => !p.dead);
    const out = tickOperation(s, dt, { player: who?.pos ?? s.site, alive: anyAlive, coreDestroyed: (c) => this.room.world.getBlock(c.x, c.y, c.z) !== Block.PowerCore }, this.rng);
    if (out.spawnWave) {
      const a = this.rng() * Math.PI * 2;
      const from = s.type === 'rescue' && who ? { x: who.pos.x + Math.cos(a) * 20, z: who.pos.z + Math.sin(a) * 20 } : { x: s.site.x + Math.cos(a) * 16, z: s.site.z + Math.sin(a) * 16 };
      // Bigger squads face bigger waves.
      const extra = out.spawnWave.slice(0, Math.floor(out.spawnWave.length * 0.5 * (this.room.players.size - 1)));
      this.spawn([...out.spawnWave, ...extra], from, 6);
    }
    if (out.message) this.room.broadcast({ t: 'chat', from: 'server', text: out.message });
    const status = s.status as OpState['status'];
    if (status === 'success') {
      for (const p of this.room.players.values()) {
        const r = opReward(s.type, s.difficulty, this.rng());
        for (const it of r.items) p.inventory.add(it.item, it.count);
        this.room.reward(p, 'op', { xp: r.xp, credits: r.credits });
        p.conn.send({ t: 'inventory', inventory: p.inventory.snapshot() });
        p.conn.send({ t: 'chat', from: 'server', text: `Squad reward: ${r.credits}◈ · ${r.xp} XP · ${r.items.map((i) => `${i.count}× ${i.item.replace('_', ' ')}`).join(', ')}` });
      }
      this.endT = 6;
    }
    if (status === 'failed') this.endT = 6;
    this.viewT -= dt;
    if (this.viewT <= 0 || out.message) { this.viewT = 0.5; this.broadcastView(); }
  }

  view(): SquadOpView | null {
    const s = this.op;
    if (!s) return null;
    const obj = opObjective(s);
    const text = s.status === 'success' ? 'Operation complete!' : s.status === 'failed' ? `Failed: ${s.failReason}` : obj.text;
    return {
      type: s.type, difficulty: s.difficulty, status: s.status, text, owner: this.ownerName,
      waypoint: s.status === 'success' || s.status === 'failed' ? null : obj.waypoint,
      captive: this.captive ? { x: this.captive.x, y: this.captive.y, z: this.captive.z } : null,
      captiveFreed: s.captiveFreed, bossId: this.bossId,
      bossHp: (() => { const b = this.bossId !== null ? this.room.creatures.get(this.bossId) : undefined; return b ? [Math.max(0, Math.round(b.health)), Math.round(this.bossMax)] as [number, number] : null; })(),
    };
  }

  broadcastView() {
    this.room.broadcast({ t: 'op', op: this.view() });
  }
}
