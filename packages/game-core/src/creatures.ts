import { Block, PLANETS, type PlanetId } from '@galactic/shared';
import { moveBody, type Body } from './physics.js';
import { raycastVoxels } from './raycast.js';
import type { World } from './world.js';
import { findPath, type PathNode } from './pathfinding.js';
import { regionStructure, type StructureSite } from './worldgen-structures.js';
import {
  AQUATIC_KINDS, AQUATIC_TABLE, CREATURE_KINDS, CREATURE_SPEC, SPAWN_TABLE, TAME_FOOD, planetVariant,
  type CreatureKind, type Temper,
} from './creature-specs.js';

export * from './creature-specs.js';

/**
 * Creature simulation shared by single-player (browser) and the multiplayer server.
 * No rendering here — the client draws whatever states it is given.
 *
 * Each kind has a role (see creature-specs.ts) that picks its brain: herds graze, sleep and stampede,
 * critters are curious or shy, flyers flock, hunters stalk and flank, gunners keep range and aim,
 * heavies shield and stomp, guards patrol settlements, companions do their job for their owner.
 * Perception (line-of-sight raycasts) and pathfinding are throttled and budgeted, and creatures far
 * from every player think less often, so dozens of creatures stay cheap on tablets and the server.
 */
export type AiState =
  | 'idle' | 'wander' | 'chase' | 'attack' | 'flee' | 'retreat' | 'windup' | 'charge' | 'stunned'
  | 'sleep' | 'eat' | 'investigate' | 'patrol' | 'aim' | 'dodge' | 'return';

export interface CreatureState {
  /** Fish only: seconds spent out of water (they flop and weaken). */
  strandT?: number;
  id: number;
  kind: CreatureKind;
  body: Body;
  health: number;
  yaw: number;
  ai: AiState;
  timer: number;
  hurtT: number;
  attackCd: number;
  target: string | null;
  /** Remembered last-seen / last-heard position (keeps chasing or investigating after losing sight). */
  lastSeen: { x: number; z: number } | null;
  /** Spawned by an operation: never despawns by distance or daylight. */
  ops?: boolean;
  /** Companion: id of the player it belongs to (pets and droids). Never despawns, never hostile to players. */
  owner?: string;
  /** Feeding progress toward taming. */
  tameTries?: number;
  /** Companion told to stay put. */
  sit?: boolean;
  /** Boss phase (warden). */
  phase?: number;
  special?: number;
  /** Boss intro: stands still (facing the players) while the cinematic plays. */
  introT?: number;
  // ── v0.10 behaviour state ──
  temper: Temper;
  /** Colour variant for the renderer (0 = common). */
  variant: number;
  /** Territory / patrol centre. */
  home?: { x: number; y: number; z: number };
  /** Guards spawned for a structure remember which one. */
  siteKey?: string;
  path?: PathNode[];
  pathT?: number;
  stuckT?: number;
  senseT?: number;
  sees?: boolean;
  /** Seconds left in the current attack animation (drives the renderer). */
  attackT?: number;
  /** Shield flash after a blocked hit. */
  blockT?: number;
  /** Guards: angry at the player who hit them. */
  aggroT?: number;
  aggroAt?: { x: number; z: number };
  /** Fight back against the creature that hurt it. */
  revenge?: number;
  revengeT?: number;
  fleeFrom?: { x: number; z: number };
  patrolI?: number;
  burst?: number;
  thinkAcc?: number;
  lastSpeed?: number;
  /** Companion job cooldowns. */
  jobT?: number;
  scoutAt?: { x: number; z: number };
}

export interface Projectile { id: number; x: number; y: number; z: number; vx: number; vy: number; vz: number; life: number; damage: number; color?: number }
export type SimEvent =
  | { type: 'shockwave'; x: number; y: number; z: number; r: number }
  | { type: 'objective_hit'; damage: number }
  | { type: 'phase'; id: number; phase: number }
  | { type: 'companion_kill'; owner: string; kind: CreatureKind; drop: { item: string; count: number } }
  | { type: 'zap'; x: number; y: number; z: number; tx: number; ty: number; tz: number; color: number }
  | { type: 'heal'; owner: string; amount: number; x: number; y: number; z: number }
  | { type: 'death'; id: number; kind: CreatureKind; x: number; y: number; z: number; yaw: number; variant: number }
  | { type: 'block'; x: number; y: number; z: number }
  | { type: 'repair'; x: number; y: number; z: number }
  | { type: 'harvest'; owner: string; x: number; y: number; z: number }
  | { type: 'scout'; owner: string; kind: CreatureKind; x: number; z: number };

export interface SimPlayer { id: string; x: number; y: number; z: number; alive: boolean; hidden?: boolean }
export interface Attack { playerId: string; creatureId: number; damage: number; knockback?: { x: number; y: number; z: number } }

const TAU = Math.PI * 2;
const yawTo = (fx: number, fz: number, tx: number, tz: number) => Math.atan2(-(tx - fx), -(tz - fz));

export class CreatureSim {
  readonly list: CreatureState[] = [];
  readonly projectiles: Projectile[] = [];
  /**
   * Effects for the renderer and the server. They accumulate (deaths from player hits happen between
   * updates) until the owner calls `clearEvents()` after handling them.
   */
  events: SimEvent[] = [];

  clearEvents() { this.events = []; }
  /** Defence objective: hostile ops creatures that can't see a player go for this point. */
  objective: { x: number; y: number; z: number } | null = null;
  /** Natural spawning can be disabled (e.g. during survival operations the wave director spawns). */
  natural = true;
  private nextId = 1;
  private nextProj = 1;
  private spawnT = 0;
  private fishT = 1;
  private siteT = 0;
  private clock = 0;
  private pathBudget = 0;
  private siteCache = new Map<string, StructureSite | null>();
  private clearedAt = new Map<string, number>();

  constructor(
    private world: World,
    private planet: PlanetId,
    public max: number,
    private rng: () => number = Math.random,
  ) {}

  /** Line of sight from creature eyes to a point at eye height (blocks only; foliage and glass don't block). */
  private canSeePoint(c: CreatureState, x: number, y: number, z: number, sight: number): boolean {
    const ex = c.body.x, ey = c.body.y + CREATURE_SPEC[c.kind].h * 0.8, ez = c.body.z;
    const dx = x - ex, dy = y - ey, dz = z - ez;
    const dist = Math.hypot(dx, dy, dz);
    if (dist > sight) return false;
    const hit = raycastVoxels(ex, ey, ez, dx, dy, dz, dist, (bx, by, bz) => this.world.getBlock(bx, by, bz), (id) => id !== Block.Water && id !== Block.Leaves && id !== Block.Glass && id !== Block.Wheat && id !== Block.WheatSprout && id !== Block.TallGrass);
    return !hit;
  }

  private canSee(c: CreatureState, p: SimPlayer, sight: number): boolean {
    if (p.hidden) return false;
    return this.canSeePoint(c, p.x, p.y + 1.6, p.z, sight);
  }

  /** Avoid walking off cliffs (>3 drop) or into water/lava. */
  private safeAhead(c: CreatureState, yaw: number): boolean {
    const ax = Math.floor(c.body.x - Math.sin(yaw) * 1.2), az = Math.floor(c.body.z - Math.cos(yaw) * 1.2);
    const by = Math.floor(c.body.y);
    const ah = this.world.getBlock(ax, by, az), bl = this.world.getBlock(ax, by - 1, az);
    if (ah === Block.Water || bl === Block.Water || ah === Block.Lava || bl === Block.Lava) return false;
    for (let d = 0; d <= 3; d++) {
      const b = this.world.getBlock(ax, by - 1 - d, az);
      if (b === -1) return false;
      if (b !== Block.Air && b !== Block.WheatSprout && b !== Block.Wheat && b !== Block.TallGrass) return true;
    }
    return false;
  }

  /** A wall 2+ blocks high right ahead (can't simply hop over it). */
  private wallAhead(c: CreatureState, yaw: number): boolean {
    const ax = Math.floor(c.body.x - Math.sin(yaw) * 0.9), az = Math.floor(c.body.z - Math.cos(yaw) * 0.9);
    const by = Math.floor(c.body.y);
    return this.world.solidAt(ax, by, az) && this.world.solidAt(ax, by + 1, az);
  }

  private nearestPlayer(c: CreatureState, players: SimPlayer[]) {
    let target: SimPlayer | null = null, dist = Infinity;
    for (const p of players) {
      const d = Math.hypot(p.x - c.body.x, p.z - c.body.z);
      if (d < dist) { dist = d; target = p; }
    }
    return { target, dist };
  }

  update(dt: number, players: SimPlayer[], isNight: boolean, peaceful: boolean): Attack[] {
    const attacks: Attack[] = [];
    if (this.events.length > 500) this.events = []; // nobody is draining: don't grow forever
    this.clock += dt;
    this.pathBudget = 3;
    const alive = players.filter((p) => p.alive);
    this.updateProjectiles(dt, alive, attacks);
    this.spawnDirector(dt, alive, isNight, peaceful);

    for (let i = this.list.length - 1; i >= 0; i--) {
      const c = this.list[i];
      if (!this.list.includes(c)) continue; // removed earlier this tick
      const spec = CREATURE_SPEC[c.kind];
      if (c.owner) {
        if (this.world.getBlock(Math.floor(c.body.x), 1, Math.floor(c.body.z)) === -1) continue;
        this.updateCompanion(c, alive, dt, attacks);
        continue;
      }
      const { target, dist } = this.nearestPlayer(c, alive);
      const offShift = !c.ops && !c.siteKey && c.ai !== 'chase' && dist > 20 && (
        (spec.activity === 'night' && !isNight) || (spec.activity === 'day' && isNight && spec.role === 'flyer'));
      const despawn = c.health <= 0 || (!c.ops && (!target || (dist > (c.siteKey ? 110 : 80) && c.kind !== 'warden') || (spec.hostile && peaceful) || offShift));
      if (despawn) { this.list.splice(this.list.indexOf(c), 1); continue; }
      if (this.world.getBlock(Math.floor(c.body.x), 1, Math.floor(c.body.z)) === -1) continue; // chunk not loaded
      c.timer -= dt; c.hurtT -= dt; c.attackCd -= dt;
      c.attackT = Math.max(0, (c.attackT ?? 0) - dt);
      c.blockT = Math.max(0, (c.blockT ?? 0) - dt);
      if (c.aggroT) c.aggroT -= dt;
      if (c.revengeT) c.revengeT -= dt;
      if (!target) { c.body.vx = c.body.vz = 0; continue; }
      const p = target;
      // AI level of detail: far from every player, decide only a few times a second (keep moving meanwhile).
      if (dist > 40 && !c.ops && c.ai !== 'chase') {
        c.thinkAcc = (c.thinkAcc ?? 0) + dt;
        if (c.thinkAcc < 0.4) { this.moveFor(c, c.lastSpeed ?? 0, dt); continue; }
        c.thinkAcc = 0;
      }
      if ((c.introT ?? 0) > 0) {
        c.introT! -= dt;
        c.yaw = yawTo(c.body.x, c.body.z, p.x, p.z);
        this.move(c, 0, dt);
        continue;
      }
      // Perception is throttled: nearby creatures look often, distant ones rarely.
      c.senseT = (c.senseT ?? 0) - dt;
      if (c.senseT <= 0) { c.senseT = dist < 24 ? 0.15 : 0.5; c.sees = this.canSee(c, p, spec.sight); }
      switch (spec.role) {
        case 'gunship': this.updateDrone(c, p, dist, dt); break;
        case 'gunner': this.updateGunner(c, p, dist, dt, attacks); break;
        case 'heavy': this.updateHeavy(c, p, dist, dt, attacks); break;
        case 'guard': this.updateGuard(c, alive, dt, attacks); break;
        case 'flyer': this.updateFlyer(c, p, dist, dt); break;
        case 'swimmer': this.updateSwimmer(c, p, dist, dt, attacks); break;
        case 'herd': case 'critter': this.updatePassive(c, p, dist, dt, isNight); break;
        default: this.updateHunter(c, p, dist, dt, isNight, attacks);
      }
    }
    return attacks;
  }

  // ───────────────────────── movement ─────────────────────────

  /** Ground movement with gravity, swimming, obstacle avoidance and hopping. Returns distance moved. */
  private move(c: CreatureState, speed: number, dt: number): number {
    const spec = CREATURE_SPEC[c.kind];
    c.lastSpeed = speed;
    // Steer around tall walls: try 45° either side before walking into them.
    if (speed > 0 && c.body.onGround && this.wallAhead(c, c.yaw)) {
      for (const off of [0.8, -0.8, 1.6, -1.6]) if (!this.wallAhead(c, c.yaw + off)) { c.yaw += off * Math.min(1, dt * 10); break; }
    }
    c.body.vx = -Math.sin(c.yaw) * speed;
    c.body.vz = -Math.cos(c.yaw) * speed;
    c.body.vy -= 26 * PLANETS[this.planet].gravityScale * dt;
    const inBlock = this.world.getBlock(Math.floor(c.body.x), Math.floor(c.body.y + 0.3), Math.floor(c.body.z));
    if (inBlock === Block.Water || inBlock === Block.Lava) c.body.vy = Math.max(c.body.vy, 1.5);
    const wasX = c.body.x, wasZ = c.body.z;
    moveBody(c.body, dt, (x, y, z) => this.world.solidAt(x, y, z), { width: spec.w, height: spec.h, stepUp: true });
    const moved = Math.hypot(c.body.x - wasX, c.body.z - wasZ);
    // Blocked by a 2-high wall: jump.
    if (speed > 0 && c.body.onGround && moved < speed * dt * 0.3) c.body.vy = 7;
    c.stuckT = speed > 0 && moved < speed * dt * 0.35 ? (c.stuckT ?? 0) + dt : 0;
    return moved;
  }

  /** Flying movement toward a height (no gravity). */
  private fly(c: CreatureState, vx: number, vz: number, wantY: number, dt: number) {
    const spec = CREATURE_SPEC[c.kind];
    c.body.vx = vx; c.body.vz = vz;
    c.body.vy = Math.max(-4, Math.min(4, (wantY - c.body.y) * 2));
    c.lastSpeed = Math.hypot(vx, vz);
    moveBody(c.body, dt, (x, y, z) => this.world.solidAt(x, y, z), { width: spec.w, height: spec.h });
  }

  private moveFor(c: CreatureState, speed: number, dt: number) {
    if (CREATURE_SPEC[c.kind].flying) {
      const g = this.world.surfaceY(Math.floor(c.body.x), Math.floor(c.body.z));
      this.fly(c, -Math.sin(c.yaw) * speed, -Math.cos(c.yaw) * speed, (g > 0 ? g : c.body.y) + 6, dt);
    } else this.move(c, speed, dt);
  }

  /**
   * Head for (tx, tz): straight line when possible, an A* path (budgeted) when stuck against terrain.
   * Returns the yaw to use this tick.
   */
  private steerTo(c: CreatureState, tx: number, tz: number, dt: number): number {
    c.pathT = (c.pathT ?? 0) - dt;
    const direct = yawTo(c.body.x, c.body.z, tx, tz);
    const blocked = !c.path?.length && Math.hypot(tx - c.body.x, tz - c.body.z) > 1.5 && this.wallAhead(c, direct);
    if (((c.stuckT ?? 0) > 0.5 || blocked) && this.pathBudget > 0 && (c.pathT ?? 0) <= 0) {
      this.pathBudget--;
      c.path = findPath(this.world, { x: c.body.x, y: c.body.y, z: c.body.z }, { x: tx, z: tz }, Math.ceil(CREATURE_SPEC[c.kind].h)) ?? undefined;
      c.pathT = 3;
      c.stuckT = 0;
    }
    if (c.path?.length) {
      const n = c.path[0];
      if (Math.hypot(n.x - c.body.x, n.z - c.body.z) < 0.6) c.path.shift();
      const m = c.path[0];
      if (m) return yawTo(c.body.x, c.body.z, m.x, m.z);
    }
    return direct;
  }

  // ───────────────────────── brains ─────────────────────────

  /** Herds and critters: graze, wander together, nap, investigate, flee from danger. */
  private updatePassive(c: CreatureState, p: SimPlayer, dist: number, dt: number, isNight: boolean) {
    const spec = CREATURE_SPEC[c.kind];
    const herd = spec.role === 'herd';
    // Danger: a hostile creature close by.
    let threat: CreatureState | null = null;
    for (const o of this.list) {
      if (o === c || o.owner || !CREATURE_SPEC[o.kind].hostile) continue;
      if (Math.hypot(o.body.x - c.body.x, o.body.z - c.body.z) < 8) { threat = o; break; }
    }
    if (c.hurtT > 0 && c.ai !== 'flee') {
      c.ai = 'flee'; c.timer = 4;
      c.fleeFrom = c.fleeFrom ?? { x: p.x, z: p.z };
      // A frightened animal startles its herd.
      for (const o of this.list) if (o !== c && o.kind === c.kind && !o.owner && Math.hypot(o.body.x - c.body.x, o.body.z - c.body.z) < 10 && o.ai !== 'flee') { o.ai = 'flee'; o.timer = 3; o.fleeFrom = { ...c.fleeFrom }; }
    } else if (threat && c.ai !== 'flee') { c.ai = 'flee'; c.timer = 3; c.fleeFrom = { x: threat.body.x, z: threat.body.z }; }
    else if (c.ai === 'sleep') {
      if (dist < 2.5 || !isNight === herd && c.timer <= 0) { c.ai = 'idle'; c.timer = 1; }
      this.move(c, 0, dt);
      return;
    }

    let speed = 0;
    if (c.ai === 'flee') {
      if (c.timer <= 0) { c.ai = 'wander'; c.fleeFrom = undefined; }
      else {
        const f = c.fleeFrom ?? { x: p.x, z: p.z };
        let yaw = Math.atan2(f.x - c.body.x, f.z - c.body.z);
        if (!this.safeAhead(c, yaw)) yaw += Math.PI / 2;
        c.yaw = yaw;
        speed = spec.speed * 2.2;
      }
    } else if (c.temper === 'shy' && c.sees && dist < 6) {
      c.ai = 'flee'; c.timer = 2.5; c.fleeFrom = { x: p.x, z: p.z };
    } else if ((c.temper === 'curious' || c.temper === 'friendly') && c.sees && dist < 12 && (c.special ?? 0) <= 0) {
      // Curious: come closer, stop a few blocks away and watch.
      if (c.ai !== 'investigate') { c.ai = 'investigate'; c.timer = 6 + this.rng() * 4; }
      c.yaw = yawTo(c.body.x, c.body.z, p.x, p.z);
      speed = dist > (c.temper === 'friendly' ? 2.5 : 3.5) ? spec.speed * 0.6 : 0;
      if (c.timer <= 0) { c.ai = 'wander'; c.special = 20; } // lose interest for a while
    } else {
      c.special = (c.special ?? 0) - dt;
      if (c.timer <= 0) {
        const r = this.rng();
        const night = isNight === herd; // herds sleep at night; critters nap by day
        if (night && r < (herd ? 0.7 : 0.15)) { c.ai = 'sleep'; c.timer = 20 + this.rng() * 20; }
        else if (r < (herd ? 0.4 : 0.15)) { c.ai = 'eat'; c.timer = 3 + this.rng() * 3; }
        else if (r < 0.75) { c.ai = 'wander'; c.timer = 2 + this.rng() * 4; c.yaw += (this.rng() - 0.5) * 2.5; }
        else { c.ai = 'idle'; c.timer = 1.5 + this.rng() * 3; }
        // Herds drift back together.
        if (herd && c.ai === 'wander') {
          let cx = 0, cz = 0, n = 0;
          for (const o of this.list) if (o !== c && o.kind === c.kind && !o.owner && Math.hypot(o.body.x - c.body.x, o.body.z - c.body.z) < 14) { cx += o.body.x; cz += o.body.z; n++; }
          if (n && Math.hypot(cx / n - c.body.x, cz / n - c.body.z) > 5) c.yaw = yawTo(c.body.x, c.body.z, cx / n, cz / n) + (this.rng() - 0.5) * 0.6;
        }
      }
      if (c.ai === 'wander') {
        if (!this.safeAhead(c, c.yaw)) c.yaw += Math.PI * (0.5 + this.rng() * 0.5);
        speed = spec.speed * 0.6;
      }
    }
    this.move(c, speed, dt);
  }

  /** Flocking flyers: drift together at altitude, curious ones circle the player, all climb away when hit. */
  private updateFlyer(c: CreatureState, p: SimPlayer, dist: number, dt: number) {
    const spec = CREATURE_SPEC[c.kind];
    const ground = this.world.surfaceY(Math.floor(c.body.x), Math.floor(c.body.z));
    let wantY = (ground > 0 ? ground : c.body.y) + 7 + Math.sin(c.id * 1.3 + this.clock * 0.3) * 2;
    let speed = spec.speed;
    if (c.hurtT > 0 || (c.ai === 'flee' && c.timer > 0)) {
      if (c.ai !== 'flee') { c.ai = 'flee'; c.timer = 4; }
      c.yaw = Math.atan2(p.x - c.body.x, p.z - c.body.z);
      speed *= 1.8; wantY += 8;
    } else {
      if (c.ai === 'flee') c.ai = 'wander';
      // Boids: align with and stay near flock mates, keep a little apart.
      let ax = 0, az = 0, cx = 0, cz = 0, sx = 0, sz = 0, n = 0;
      for (const o of this.list) {
        if (o === c || o.kind !== c.kind) continue;
        const dx = o.body.x - c.body.x, dz = o.body.z - c.body.z, d = Math.hypot(dx, dz);
        if (d > 16) continue;
        n++; ax += -Math.sin(o.yaw); az += -Math.cos(o.yaw); cx += dx; cz += dz;
        if (d < 3) { sx -= dx / (d || 1); sz -= dz / (d || 1); }
      }
      let hx = -Math.sin(c.yaw), hz = -Math.cos(c.yaw);
      if (n) { hx += ax / n * 0.6 + cx / n * 0.04 + sx * 0.5; hz += az / n * 0.6 + cz / n * 0.04 + sz * 0.5; }
      if (c.temper === 'curious' && dist < 18 && c.sees) { hx += (p.z - c.body.z) * 0.05; hz -= (p.x - c.body.x) * 0.05; } // circle the player
      if (c.temper === 'shy' && dist < 7) { hx += (c.body.x - p.x) * 0.3; hz += (c.body.z - p.z) * 0.3; }
      if (c.timer <= 0) { c.timer = 3 + this.rng() * 4; hx += (this.rng() - 0.5); hz += (this.rng() - 0.5); }
      const target = Math.atan2(-hx, -hz);
      let dy = target - c.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
      c.yaw += dy * Math.min(1, dt * 2);
      c.ai = 'wander';
    }
    this.fly(c, -Math.sin(c.yaw) * speed, -Math.cos(c.yaw) * speed, wantY, dt);
  }

  private isWater(x: number, y: number, z: number) {
    return this.world.getBlock(Math.floor(x), Math.floor(y), Math.floor(z)) === Block.Water;
  }

  /**
   * Fish: swim in 3D inside water, school with their own kind (boids), dart away from players and from
   * anything that hurts them, and turn back before leaving the water. Predators bite players who swim
   * nearby. A fish stranded on land (water mined away) flops about and weakens.
   */
  private updateSwimmer(c: CreatureState, p: SimPlayer, dist: number, dt: number, attacks: Attack[]) {
    const spec = CREATURE_SPEC[c.kind];
    const midY = c.body.y + spec.h * 0.5;
    const solid = (x: number, y: number, z: number) => this.world.solidAt(x, y, z);
    if (!this.isWater(c.body.x, midY, c.body.z)) {
      c.body.vx *= 0.5; c.body.vz *= 0.5;
      c.body.vy -= 20 * dt;
      if (c.body.onGround && this.rng() < dt * 2.5) { c.body.vy = 4; c.yaw += (this.rng() - 0.5) * 3; }
      moveBody(c.body, dt, solid, { width: spec.w, height: spec.h });
      c.strandT = (c.strandT ?? 0) + dt;
      if (c.strandT > 1.5) { c.strandT = 0; c.health -= 1; c.hurtT = 0.3; }
      c.ai = 'flee'; c.lastSpeed = 0;
      return;
    }
    c.strandT = 0;
    let speed = spec.speed * 0.55;
    let hx = -Math.sin(c.yaw), hz = -Math.cos(c.yaw), hy = Math.sin(this.clock * 0.6 + c.id) * 0.25;
    const playerSwimming = this.isWater(p.x, p.y + 1, p.z);
    if (spec.hostile && playerSwimming && dist < spec.sight) { // fish sense swimmers by vibration, no line of sight needed
      // Predator: go for the swimmer.
      c.ai = 'chase';
      hx = p.x - c.body.x; hz = p.z - c.body.z; hy = (p.y + 1 - midY) * 0.6;
      speed = spec.speed;
      if (dist < 1.4 && c.attackCd <= 0) {
        attacks.push({ playerId: p.id, creatureId: c.id, damage: spec.damage });
        c.attackCd = 1.3; c.attackT = 0.35;
      }
    } else if (c.hurtT > 0 || (!spec.hostile && dist < 5)) {
      // Dart away, the whole school with it.
      c.ai = 'flee';
      hx = c.body.x - p.x; hz = c.body.z - p.z; hy = 0.2;
      speed = spec.speed * 1.9;
      for (const o of this.list) if (o.kind === c.kind && o !== c && Math.abs(o.body.x - c.body.x) + Math.abs(o.body.z - c.body.z) < 5 && o.ai !== 'flee') { o.ai = 'flee'; o.timer = 1.2; }
    } else {
      if (c.ai === 'flee' && c.timer > 0) { c.timer -= dt; hx = c.body.x - p.x; hz = c.body.z - p.z; speed = spec.speed * 1.5; } else c.ai = 'wander';
      // Schooling: align with, move toward and keep a little apart from nearby fish of the same kind.
      let ax = 0, az = 0, cx = 0, cy = 0, cz = 0, sx = 0, sz = 0, n = 0;
      for (const o of this.list) {
        if (o === c || o.kind !== c.kind) continue;
        const dx = o.body.x - c.body.x, dz = o.body.z - c.body.z, d = Math.hypot(dx, dz);
        if (d > 7) continue;
        n++; ax += -Math.sin(o.yaw); az += -Math.cos(o.yaw); cx += dx; cy += o.body.y - c.body.y; cz += dz;
        if (d < 1) { sx -= dx / (d || 1); sz -= dz / (d || 1); }
      }
      if (n) { hx += ax / n * 0.7 + cx / n * 0.15 + sx * 0.8; hz += az / n * 0.7 + cz / n * 0.15 + sz * 0.8; hy += cy / n * 0.2; }
      if (c.temper === 'curious' && dist < 9 && dist > 3) { hx += (p.x - c.body.x) * 0.05; hz += (p.z - c.body.z) * 0.05; }
      if (c.timer <= 0) { c.timer = 2 + this.rng() * 3; hx += (this.rng() - 0.5) * 1.5; hz += (this.rng() - 0.5) * 1.5; }
      c.timer -= dt;
    }
    // Stay in the water: turn away if the way ahead is not water; stay below the surface and above the bed.
    const look = 1.1;
    let want = Math.atan2(-hx, -hz);
    if (!this.isWater(c.body.x - Math.sin(want) * look, midY, c.body.z - Math.cos(want) * look)) {
      for (const off of [0.9, -0.9, 1.8, -1.8, Math.PI]) {
        if (this.isWater(c.body.x - Math.sin(want + off) * look, midY, c.body.z - Math.cos(want + off) * look)) { want += off; break; }
      }
    }
    if (!this.isWater(c.body.x, midY + 0.6, c.body.z)) hy = Math.min(hy, -0.4);
    if (solid(c.body.x, c.body.y - 0.4, c.body.z)) hy = Math.max(hy, 0.4);
    let dy = want - c.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    c.yaw += dy * Math.min(1, dt * (c.ai === 'flee' ? 8 : 3));
    c.body.vx = -Math.sin(c.yaw) * speed;
    c.body.vz = -Math.cos(c.yaw) * speed;
    c.body.vy = Math.max(-1.5, Math.min(1.5, hy * 2));
    c.lastSpeed = speed;
    moveBody(c.body, dt, solid, { width: spec.w, height: spec.h });
  }

  /** Melee hunters, the charger and the boss: territory, investigation, pack hunting, flanking, retreat. */
  private updateHunter(c: CreatureState, p: SimPlayer, dist: number, dt: number, isNight: boolean, attacks: Attack[]) {
    const spec = CREATURE_SPEC[c.kind];
    if (spec.role === 'charger' && this.updateBrute(c, p, dist, dt, attacks)) return;
    if (spec.role === 'boss') this.wardenPhase(c, p, dist, attacks, dt);
    // Fight back against a creature that attacked it (a guard droid or a companion).
    const foe = c.revenge && (c.revengeT ?? 0) > 0 ? this.get(c.revenge) : undefined;
    if (foe) {
      const fd = Math.hypot(foe.body.x - c.body.x, foe.body.z - c.body.z);
      c.yaw = this.steerTo(c, foe.body.x, foe.body.z, dt);
      if (fd < 1.5 + CREATURE_SPEC[foe.kind].w / 2) {
        if (c.attackCd <= 0) { c.attackCd = 1.1; c.attackT = 0.4; this.damage(foe, spec.damage, c.body.x, c.body.z, 4, c); }
        this.move(c, 0, dt);
      } else this.move(c, spec.speed, dt);
      return;
    }
    // Defence: ops hostiles that can't see a player go after the objective.
    if (this.objective && c.ops && !c.sees) {
      const o = this.objective, od = Math.hypot(o.x - c.body.x, o.z - c.body.z);
      c.yaw = yawTo(c.body.x, c.body.z, o.x, o.z);
      let speed = 0;
      if (od < 2.2) {
        if (c.attackCd <= 0) { c.attackCd = 1.5; c.attackT = 0.4; this.events.push({ type: 'objective_hit', damage: spec.damage }); }
      } else speed = spec.speed;
      this.move(c, speed, dt);
      return;
    }
    // Territorial creatures (scuttlers by day) only defend their patch unless provoked.
    const home = c.home;
    const territorial = c.temper === 'territorial' && !isNight && !!home && c.hurtT < -8 && !c.ops;
    const inTerritory = !territorial || Math.hypot(p.x - home!.x, p.z - home!.z) < 12;

    // ── decide ──
    if (c.kind !== 'warden' && c.health < spec.health * (c.temper === 'cautious' ? 0.45 : 0.3) && c.ai !== 'retreat') { c.ai = 'retreat'; c.timer = 4; }
    else if (c.sees && inTerritory && (isNight || c.hurtT > -8 || c.kind === 'warden' || c.ops || (c.kind === 'scuttler' && dist < 6) || c.temper === 'aggressive' && dist < 10) && c.ai !== 'retreat') {
      if (c.ai !== 'chase' && c.ai !== 'attack') this.alertPack(c, p.id);
      c.ai = dist < 1.4 ? 'attack' : 'chase';
      c.target = p.id;
      c.lastSeen = { x: p.x, z: p.z };
    } else if ((c.ai === 'chase' || c.ai === 'attack') && c.lastSeen) {
      // Lost sight: go to last known position, then give up.
      if (Math.hypot(c.lastSeen.x - c.body.x, c.lastSeen.z - c.body.z) < 1.5 || c.timer < -6) { c.ai = 'investigate'; c.timer = 4; c.lastSeen = null; c.target = null; }
    } else if (c.ai === 'retreat' && c.timer <= 0) { c.ai = 'wander'; c.health = Math.min(spec.health, c.health + 3); }
    else if (territorial && !inTerritory && (c.ai === 'chase' || c.ai === 'attack')) { c.ai = 'return'; c.timer = 6; }

    // ── act ──
    let speed = 0;
    switch (c.ai) {
      case 'chase': {
        const tx = c.lastSeen?.x ?? p.x, tz = c.lastSeen?.z ?? p.z;
        // Stalkers flank: approach at an angle so packs surround the player.
        const flank = c.kind === 'stalker' ? Math.sin(c.id * 1.7) * 0.6 : 0;
        c.yaw = this.steerTo(c, tx, tz, dt) + (dist > 4 ? flank : 0);
        speed = spec.speed * (dist < 6 && c.kind === 'scuttler' ? 1.25 : 1); // final lunge
        break;
      }
      case 'attack':
        c.yaw = yawTo(c.body.x, c.body.z, p.x, p.z);
        if (c.attackCd <= 0 && Math.abs(p.y - c.body.y) < 1.8 && dist < 1.6) {
          c.attackCd = c.kind === 'stalker' ? 1.0 : 1.2;
          c.attackT = 0.4;
          attacks.push({ playerId: p.id, creatureId: c.id, damage: spec.damage });
        }
        break;
      case 'flee':
      case 'retreat': {
        let yaw = Math.atan2(p.x - c.body.x, p.z - c.body.z);
        if (!this.safeAhead(c, yaw)) yaw += Math.PI / 2;
        c.yaw = yaw;
        speed = spec.speed * (c.ai === 'flee' ? 2.2 : 1.4);
        break;
      }
      case 'investigate':
        if (c.lastSeen) {
          c.yaw = this.steerTo(c, c.lastSeen.x, c.lastSeen.z, dt);
          speed = spec.speed * 0.7;
          if (Math.hypot(c.lastSeen.x - c.body.x, c.lastSeen.z - c.body.z) < 1.5) c.lastSeen = null;
        } else if (c.timer <= 0) c.ai = 'wander';
        else if (Math.floor(c.timer * 2) % 3 === 0) c.yaw += dt * 2; // look around
        break;
      case 'return':
        if (home) { c.yaw = this.steerTo(c, home.x, home.z, dt); speed = spec.speed * 0.8; if (Math.hypot(home.x - c.body.x, home.z - c.body.z) < 2 || c.timer <= 0) c.ai = 'wander'; }
        else c.ai = 'wander';
        break;
      default: {
        if (c.timer <= 0) { c.timer = 2 + this.rng() * 4; c.yaw += (this.rng() - 0.5) * 2.5; c.ai = this.rng() < 0.6 ? 'wander' : 'idle'; }
        if (c.ai === 'wander') {
          // Stay near home when territorial.
          if (home && territorial && Math.hypot(home.x - c.body.x, home.z - c.body.z) > 10) c.yaw = yawTo(c.body.x, c.body.z, home.x, home.z);
          if (!this.safeAhead(c, c.yaw)) c.yaw += Math.PI * (0.5 + this.rng() * 0.5);
          speed = spec.speed * 0.6;
        }
      }
    }
    this.move(c, speed, dt);
  }

  // ── Drone: hover 5 blocks up, hold 7–13 blocks range, strafe, shoot when it has line of sight ──
  private updateDrone(c: CreatureState, p: SimPlayer, dist: number, dt: number) {
    const spec = CREATURE_SPEC.drone;
    const sees = !!c.sees;
    const ground = this.world.surfaceY(Math.floor(c.body.x), Math.floor(c.body.z));
    const wantY = (ground > 0 ? ground : c.body.y) + 5 + Math.sin(c.id + c.timer) * 0.8;
    let vx: number, vz: number;
    if (sees || c.ops) {
      c.ai = 'chase';
      const toX = (p.x - c.body.x) / (dist || 1), toZ = (p.z - c.body.z) / (dist || 1);
      const radial = dist > 13 ? 1 : dist < 7 ? -1 : 0;
      const strafe = Math.sin(c.id * 3.1 + c.timer * 0.7) > 0 ? 1 : -1;
      vx = (toX * radial + -toZ * strafe * 0.7) * spec.speed;
      vz = (toZ * radial + toX * strafe * 0.7) * spec.speed;
      c.yaw = Math.atan2(-toX, -toZ);
      if (sees && c.attackCd <= 0 && dist < spec.sight) {
        c.attackCd = 1.6 + this.rng() * 0.6;
        c.attackT = 0.25;
        this.shoot(c, p.x, p.y + 1.2, p.z, 18, spec.damage, 0xff4a3a, 0, 0.3);
      }
    } else {
      c.ai = 'wander';
      if (c.timer <= 0) { c.timer = 2 + this.rng() * 3; c.yaw += (this.rng() - 0.5) * 2; }
      vx = -Math.sin(c.yaw) * spec.speed * 0.4;
      vz = -Math.cos(c.yaw) * spec.speed * 0.4;
    }
    this.fly(c, vx, vz, wantY, dt);
  }

  /** Fire a projectile at a point, with some inaccuracy. */
  private shoot(c: CreatureState, tx: number, ty: number, tz: number, speed: number, damage: number, color: number, spread: number, eyeY: number) {
    const ex = c.body.x - Math.sin(c.yaw) * 0.4, ey = c.body.y + eyeY, ez = c.body.z - Math.cos(c.yaw) * 0.4;
    let dx = tx - ex, dy = ty - ey, dz = tz - ez;
    const l = Math.hypot(dx, dy, dz) || 1;
    dx = dx / l + (this.rng() - 0.5) * spread; dy = dy / l + (this.rng() - 0.5) * spread * 0.5; dz = dz / l + (this.rng() - 0.5) * spread;
    const m = Math.hypot(dx, dy, dz) || 1;
    this.projectiles.push({ id: this.nextProj++, x: ex, y: ey, z: ez, vx: (dx / m) * speed, vy: (dy / m) * speed, vz: (dz / m) * speed, life: 2.5, damage, color });
  }

  // ── Trooper (combat droid): patrol, spot, alert squad, hold range, aim (telegraphed), fire, roll aside when hit ──
  private updateGunner(c: CreatureState, p: SimPlayer, dist: number, dt: number, attacks: Attack[]) {
    const spec = CREATURE_SPEC[c.kind];
    void attacks;
    if (c.ai === 'dodge') {
      const side = c.special ?? 0;
      c.body.vx = -Math.sin(side) * 7; c.body.vz = -Math.cos(side) * 7;
      this.move(c, 7, dt);
      if (c.timer <= 0) c.ai = 'chase';
      return;
    }
    if (c.health < spec.health * 0.35 && c.temper === 'cautious' && c.ai !== 'retreat') { c.ai = 'retreat'; c.timer = 3; }
    if (c.ai === 'retreat') {
      c.yaw = Math.atan2(p.x - c.body.x, p.z - c.body.z);
      if (c.timer <= 0) c.ai = 'chase';
      this.move(c, spec.speed * 1.2, dt);
      return;
    }
    if (c.sees && dist < spec.sight) {
      if (c.ai !== 'chase' && c.ai !== 'aim') this.alertPack(c, p.id);
      c.lastSeen = { x: p.x, z: p.z };
      c.target = p.id;
      const face = yawTo(c.body.x, c.body.z, p.x, p.z);
      if (c.ai === 'aim') {
        c.yaw = face;
        if (c.timer <= 0) {
          this.shoot(c, p.x, p.y + 1.1, p.z, 22, spec.damage, 0xff6a2a, c.temper === 'cautious' ? 0.05 : 0.09, 1.35);
          c.attackT = 0.25;
          c.attackCd = 1.3 + this.rng() * 0.9;
          c.ai = 'chase';
        }
        this.move(c, 0, dt);
        return;
      }
      c.ai = 'chase';
      // Hold 6–11 blocks: close in, back off, and strafe sideways between shots.
      const radial = dist > 11 ? 1 : dist < 6 ? -1 : 0;
      const strafe = Math.sin(c.id * 2.3 + this.clock * 0.5) > 0 ? 1 : -1;
      c.yaw = face + (radial === 0 ? strafe * Math.PI / 2 : radial < 0 ? Math.PI : 0);
      const speed = spec.speed * (radial === 0 ? 0.5 : 0.9);
      if (c.attackCd <= 0) { c.ai = 'aim'; c.timer = 0.45; }
      this.move(c, speed, dt);
      c.yaw = c.ai === 'aim' ? face : c.yaw;
      return;
    }
    if (c.lastSeen) {
      c.ai = 'investigate';
      c.yaw = this.steerTo(c, c.lastSeen.x, c.lastSeen.z, dt);
      if (Math.hypot(c.lastSeen.x - c.body.x, c.lastSeen.z - c.body.z) < 1.5) c.lastSeen = null;
      this.move(c, spec.speed * 0.8, dt);
      return;
    }
    this.patrol(c, dt, 6, spec.speed * 0.55);
  }

  /** Walk a ring of waypoints around home, pausing at each to look around. */
  private patrol(c: CreatureState, dt: number, radius: number, speed: number) {
    const home = c.home ?? (c.home = { x: c.body.x, y: c.body.y, z: c.body.z });
    const n = 6;
    const i = c.patrolI ?? Math.floor(this.rng() * n);
    c.patrolI = i;
    const a = (i / n) * TAU + c.id;
    const wx = home.x + Math.cos(a) * radius, wz = home.z + Math.sin(a) * radius;
    if (c.ai === 'idle') {
      if (c.timer <= 0) { c.ai = 'patrol'; c.patrolI = (i + 1) % n; }
      else c.yaw += Math.sin(this.clock * 1.3 + c.id) * dt; // look around
      this.move(c, 0, dt);
      return;
    }
    c.ai = 'patrol';
    if (Math.hypot(wx - c.body.x, wz - c.body.z) < 1.2 || (c.stuckT ?? 0) > 3) { c.ai = 'idle'; c.timer = 1.5 + this.rng() * 2; c.stuckT = 0; this.move(c, 0, dt); return; }
    c.yaw = this.steerTo(c, wx, wz, dt);
    this.move(c, speed, dt);
  }

  // ── Juggernaut (heavy battle droid): advance, frontal shield, 3-shot bursts, stomp up close ──
  private updateHeavy(c: CreatureState, p: SimPlayer, dist: number, dt: number, attacks: Attack[]) {
    const spec = CREATURE_SPEC[c.kind];
    if (!c.sees && !c.lastSeen) { this.patrol(c, dt, 5, spec.speed * 0.6); return; }
    if (c.sees) { c.lastSeen = { x: p.x, z: p.z }; if (c.ai !== 'chase' && c.ai !== 'aim' && c.ai !== 'attack') this.alertPack(c, p.id); }
    const face = yawTo(c.body.x, c.body.z, p.x, p.z);
    c.yaw = face;
    if (dist < 2.4 && c.attackCd <= 0 && Math.abs(p.y - c.body.y) < 2) {
      // Stomp: knock the player back.
      c.attackCd = 2.2; c.attackT = 0.6; c.ai = 'attack';
      const k = 9 / (dist || 1);
      attacks.push({ playerId: p.id, creatureId: c.id, damage: spec.damage + 2, knockback: { x: (p.x - c.body.x) * k, y: 6, z: (p.z - c.body.z) * k } });
      this.events.push({ type: 'shockwave', x: c.body.x, y: c.body.y, z: c.body.z, r: 3 });
      this.move(c, 0, dt);
      return;
    }
    if ((c.burst ?? 0) > 0) {
      c.special = (c.special ?? 0) - dt;
      if (c.special <= 0) {
        c.special = 0.22; c.burst!--; c.attackT = 0.2;
        if (c.sees) this.shoot(c, p.x, p.y + 1.1, p.z, 20, spec.damage, 0xc07aff, 0.07, 1.9);
      }
      this.move(c, 0, dt);
      return;
    }
    if (c.ai === 'aim') { if (c.timer <= 0) { c.burst = 3; c.special = 0; c.ai = 'chase'; } this.move(c, 0, dt); return; }
    c.ai = 'chase';
    if (c.sees && c.attackCd <= 0 && dist < 20) { c.ai = 'aim'; c.timer = 0.7; c.attackCd = 3; this.move(c, 0, dt); return; }
    const tx = c.lastSeen?.x ?? p.x, tz = c.lastSeen?.z ?? p.z;
    c.yaw = this.steerTo(c, tx, tz, dt);
    this.move(c, dist > 7 || !c.sees ? spec.speed : 0, dt);
    if (!c.sees && Math.hypot(tx - c.body.x, tz - c.body.z) < 2) c.lastSeen = null;
  }

  // ── Sentinel (settlement security droid): patrol, defend the settlement, only turn on players who attack it ──
  private updateGuard(c: CreatureState, players: SimPlayer[], dt: number, attacks: Attack[]) {
    const spec = CREATURE_SPEC[c.kind];
    const home = c.home ?? (c.home = { x: c.body.x, y: c.body.y, z: c.body.z });
    // Who to fight: a player who attacked it, or a hostile creature near the settlement.
    let tp: SimPlayer | null = null;
    if ((c.aggroT ?? 0) > 0 && c.aggroAt) {
      let best = Infinity;
      for (const p of players) { const d = Math.hypot(p.x - c.aggroAt.x, p.z - c.aggroAt.z); if (d < best) { best = d; tp = p; } }
    }
    let foe: CreatureState | null = null, fd = Infinity;
    if (!tp) for (const o of this.list) {
      if (o.owner || !CREATURE_SPEC[o.kind].hostile) continue;
      const d = Math.hypot(o.body.x - c.body.x, o.body.z - c.body.z);
      if (d < fd && d < spec.sight && Math.hypot(o.body.x - home.x, o.body.z - home.z) < 20) { fd = d; foe = o; }
    }
    const tx = tp ? tp.x : foe?.body.x, tz = tp ? tp.z : foe?.body.z;
    if (tx !== undefined && tz !== undefined) {
      const d = Math.hypot(tx - c.body.x, tz - c.body.z);
      c.ai = 'chase';
      c.yaw = yawTo(c.body.x, c.body.z, tx, tz);
      if (d < 12 && c.attackCd <= 0) {
        c.attackCd = 1.3; c.attackT = 0.3;
        if (tp && this.canSee(c, tp, 14)) {
          this.events.push({ type: 'zap', x: c.body.x, y: c.body.y + 1.6, z: c.body.z, tx: tp.x, ty: tp.y + 1.2, tz: tp.z, color: 0xffd04a });
          attacks.push({ playerId: tp.id, creatureId: c.id, damage: spec.damage });
        } else if (foe) {
          this.events.push({ type: 'zap', x: c.body.x, y: c.body.y + 1.6, z: c.body.z, tx: foe.body.x, ty: foe.body.y + CREATURE_SPEC[foe.kind].h / 2, tz: foe.body.z, color: 0xffd04a });
          this.damage(foe, spec.damage, c.body.x, c.body.z, 3, c);
        }
      }
      this.move(c, d > 9 ? spec.speed : d < 4 ? -spec.speed * 0.4 : 0, dt);
      return;
    }
    // Friendly: pause and look at a player who walks up to it.
    const near = players.find((p) => Math.hypot(p.x - c.body.x, p.z - c.body.z) < 4);
    if (near) { c.ai = 'investigate'; c.yaw = yawTo(c.body.x, c.body.z, near.x, near.z); this.move(c, 0, dt); return; }
    if (c.ai === 'chase' || c.ai === 'investigate') c.ai = 'patrol';
    this.patrol(c, dt, 7, spec.speed * 0.55);
  }

  // ── Brute: chase → windup (telegraph) → straight charge → stunned on wall impact ──
  private updateBrute(c: CreatureState, p: SimPlayer, dist: number, dt: number, attacks: Attack[]): boolean {
    const spec = CREATURE_SPEC.brute;
    if (c.ai === 'windup') {
      this.move(c, 0, dt);
      if (c.timer <= 0) { c.ai = 'charge'; c.timer = 1.3; c.special = c.yaw; }
      return true;
    }
    if (c.ai === 'charge') {
      c.yaw = c.special ?? c.yaw;
      const moved = this.move(c, 11, dt);
      if (dist < 1.8 && Math.abs(p.y - c.body.y) < 2) {
        c.attackCd = 2.5; c.attackT = 0.5;
        const kx = -Math.sin(c.yaw) * 10, kz = -Math.cos(c.yaw) * 10;
        attacks.push({ playerId: p.id, creatureId: c.id, damage: spec.damage, knockback: { x: kx, y: 6, z: kz } });
        c.ai = 'chase'; c.timer = 0;
      } else if (moved < 11 * dt * 0.25) { c.ai = 'stunned'; c.timer = 1.6; c.attackCd = 2.5; }
      else if (c.timer <= 0) { c.ai = 'chase'; c.attackCd = 2.5; }
      return true;
    }
    if (c.ai === 'stunned') {
      this.move(c, 0, dt);
      if (c.timer <= 0) c.ai = 'chase';
      return true;
    }
    if ((c.ai === 'chase' || c.ai === 'attack') && dist < 9 && dist > 2.5 && c.attackCd <= 0 && c.sees) {
      c.ai = 'windup'; c.timer = 0.8;
      c.yaw = yawTo(c.body.x, c.body.z, p.x, p.z);
      return true;
    }
    return false;
  }

  // ── Warden boss: below 50% health it summons drones and slams shockwaves ──
  private wardenPhase(c: CreatureState, p: SimPlayer, dist: number, attacks: Attack[], dt: number) {
    const spec = CREATURE_SPEC.warden;
    if ((c.phase ?? 1) === 1 && c.health < spec.health * 0.5) {
      c.phase = 2;
      this.events.push({ type: 'phase', id: c.id, phase: 2 });
      for (let k = 0; k < 2; k++) { const d = this.spawnAt('drone', c.body.x + (k ? 3 : -3), c.body.y + 4, c.body.z); d.ops = c.ops; d.ai = 'chase'; }
    }
    if ((c.phase ?? 1) >= 2 && (c.special ?? 0) <= 0 && dist < 9) {
      c.special = 6;
      c.attackT = 0.8;
      this.events.push({ type: 'shockwave', x: c.body.x, y: c.body.y, z: c.body.z, r: 8 });
      if (dist < 8 && Math.abs(p.y - c.body.y) < 2.5) attacks.push({ playerId: p.id, creatureId: c.id, damage: 4, knockback: { x: (p.x - c.body.x) / (dist || 1) * 8, y: 7, z: (p.z - c.body.z) / (dist || 1) * 8 } });
    }
    c.special = (c.special ?? 0) - dt;
  }

  private updateProjectiles(dt: number, players: SimPlayer[], attacks: Attack[]) {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const pr = this.projectiles[i];
      pr.life -= dt;
      let dead = pr.life <= 0;
      const steps = Math.max(1, Math.ceil((Math.hypot(pr.vx, pr.vy, pr.vz) * dt) / 0.4));
      for (let s = 0; s < steps && !dead; s++) {
        pr.x += (pr.vx * dt) / steps; pr.y += (pr.vy * dt) / steps; pr.z += (pr.vz * dt) / steps;
        if (this.world.solidAt(Math.floor(pr.x), Math.floor(pr.y), Math.floor(pr.z))) { dead = true; break; }
        for (const p of players) {
          if (Math.abs(pr.x - p.x) < 0.45 && Math.abs(pr.z - p.z) < 0.45 && pr.y > p.y && pr.y < p.y + 1.85) {
            attacks.push({ playerId: p.id, creatureId: -1, damage: pr.damage });
            dead = true;
            break;
          }
        }
      }
      if (dead) this.projectiles.splice(i, 1);
    }
  }

  /** Area damage (abilities). Returns kills with their drops. */
  damageRadius(x: number, y: number, z: number, r: number, dmg: number, knock = 8): { kind: CreatureKind; drop: { item: string; count: number } }[] {
    const kills: { kind: CreatureKind; drop: { item: string; count: number } }[] = [];
    for (const c of [...this.list]) {
      if (c.owner) continue;
      const d = Math.hypot(c.body.x - x, c.body.y + CREATURE_SPEC[c.kind].h / 2 - y, c.body.z - z);
      if (d > r) continue;
      const falloff = 1 - (d / r) * 0.5;
      const kind = c.kind;
      const drop = this.damage(c, dmg * falloff, x, z, knock);
      if (drop) kills.push({ kind, drop });
    }
    return kills;
  }

  /**
   * Something made a noise (gunfire, explosions, breaking blocks). Hostiles and guards come to look,
   * nearby animals bolt, sleepers wake up.
   */
  noise(x: number, _y: number, z: number, radius: number) {
    for (const c of this.list) {
      if (c.owner) continue;
      const d = Math.hypot(c.body.x - x, c.body.z - z);
      if (d > radius) continue;
      const spec = CREATURE_SPEC[c.kind];
      if (c.ai === 'sleep') { c.ai = 'idle'; c.timer = 1; }
      if (spec.hostile || spec.role === 'guard') {
        if (c.ai !== 'chase' && c.ai !== 'attack' && c.ai !== 'aim' && c.ai !== 'charge' && c.ai !== 'windup') { c.ai = 'investigate'; c.timer = 6; c.lastSeen = { x, z }; }
      } else if (d < radius * 0.6) { c.ai = 'flee'; c.timer = 3; c.fleeFrom = { x, z }; }
    }
  }

  /** Companions owned by a player. */
  companionsOf(playerId: string) {
    return this.list.filter((c) => c.owner === playerId);
  }

  spawnCompanion(kind: CreatureKind, owner: string, x: number, y: number, z: number, health?: number): CreatureState {
    const c = this.spawnAt(kind, x, y, z);
    c.owner = owner;
    if (health !== undefined) c.health = Math.max(1, Math.min(CREATURE_SPEC[kind].health, health));
    return c;
  }

  /**
   * Feed a wild creature. Returns 'tamed' when it joins the player, 'progress' when it liked the food
   * but needs more, or null if this creature can't be tamed with that item.
   */
  tame(c: CreatureState, playerId: string, item: string): 'tamed' | 'progress' | null {
    if (c.owner || !TAME_FOOD[c.kind]?.includes(item)) return null;
    c.tameTries = (c.tameTries ?? 0) + 1;
    // Each treat has a 1-in-3 chance; the third treat always works so it never feels unfair.
    // Friendly and curious individuals warm up faster.
    const chance = c.temper === 'friendly' || c.temper === 'curious' ? 0.5 : 1 / 3;
    if (c.tameTries >= 3 || this.rng() < chance) {
      c.owner = playerId;
      c.ai = 'idle';
      c.temper = 'loyal';
      c.health = CREATURE_SPEC[c.kind].health;
      return 'tamed';
    }
    c.ai = 'investigate'; c.timer = 4; c.special = 0; // stays to see if there's more
    return 'progress';
  }

  /**
   * Companions follow their owner and do their job:
   *  rollo (scout) ranges ahead and reports hostiles; sentry (security) zaps enemies from range;
   *  tinker (repair) mends its owner and repairs other droids; medic (medical) heals owner and pets;
   *  porter (worker) harvests ripe wheat near you; pets fight beside you.
   */
  private updateCompanion(c: CreatureState, players: SimPlayer[], dt: number, attacks: Attack[]) {
    void attacks;
    const spec = CREATURE_SPEC[c.kind];
    c.timer -= dt; c.hurtT -= dt; c.attackCd -= dt;
    c.attackT = Math.max(0, (c.attackT ?? 0) - dt);
    c.jobT = (c.jobT ?? 0) - dt;
    const owner = players.find((p) => p.id === c.owner);
    if (!owner) { this.moveFor(c, 0, dt); return; }
    const od = Math.hypot(owner.x - c.body.x, owner.z - c.body.z);
    // Lost behind? Catch up instantly (like a loyal pet should).
    if (od > 28 || owner.y - c.body.y > 12) {
      c.body.x = owner.x + 1; c.body.y = owner.y + 0.5; c.body.z = owner.z + 1;
      c.body.vx = c.body.vy = c.body.vz = 0;
      return;
    }
    const flying = !!spec.flying;
    const hover = (speed: number) => {
      if (flying) {
        const g = this.world.surfaceY(Math.floor(c.body.x), Math.floor(c.body.z));
        const base = Math.max(g > 0 ? g : c.body.y, owner.y);
        this.fly(c, -Math.sin(c.yaw) * speed, -Math.cos(c.yaw) * speed, base + (c.kind === 'medic' ? 1.6 : 1.1) + Math.sin(this.clock * 2 + c.id) * 0.15, dt);
      } else this.move(c, speed, dt);
    };
    if (c.sit) { c.ai = 'idle'; hover(0); return; }

    // ── jobs ──
    if (c.kind === 'tinker' || c.kind === 'medic') {
      const medic = c.kind === 'medic';
      if (c.timer <= 0 && od < 8) {
        c.timer = medic ? 3 : 4;
        c.attackT = 0.5;
        this.events.push({ type: 'heal', owner: owner.id, amount: medic ? 2 : 1, x: c.body.x, y: c.body.y + 1, z: c.body.z });
        // Patch up the other companions too (tinker repairs droids, medic treats pets and droids).
        for (const o of this.list) {
          if (o === c || o.owner !== c.owner) continue;
          const os = CREATURE_SPEC[o.kind];
          if (o.health >= os.health || Math.hypot(o.body.x - c.body.x, o.body.z - c.body.z) > 10) continue;
          if (!medic && os.role !== 'companion') continue; // tinker only fixes machines
          o.health = Math.min(os.health, o.health + 3);
          this.events.push({ type: 'repair', x: o.body.x, y: o.body.y + os.h, z: o.body.z });
        }
      }
    }
    if (c.kind === 'porter' && (c.jobT ?? 0) <= 0) {
      // Find the nearest ripe wheat near the owner.
      c.jobT = 1.5;
      let best: { x: number; y: number; z: number } | null = null, bd = Infinity;
      const ox = Math.floor(owner.x), oy = Math.floor(owner.y), oz = Math.floor(owner.z);
      for (let dy = -2; dy <= 2; dy++) for (let dz = -6; dz <= 6; dz++) for (let dx = -6; dx <= 6; dx++) {
        if (this.world.getBlock(ox + dx, oy + dy, oz + dz) !== Block.Wheat) continue;
        const d = Math.hypot(ox + dx + 0.5 - c.body.x, oz + dz + 0.5 - c.body.z);
        if (d < bd) { bd = d; best = { x: ox + dx, y: oy + dy, z: oz + dz }; }
      }
      c.scoutAt = best ? { x: best.x + 0.5, z: best.z + 0.5 } : undefined;
      if (best && bd < 1.8) { this.events.push({ type: 'harvest', owner: owner.id, ...best }); c.attackT = 0.6; c.jobT = 1; c.scoutAt = undefined; }
    }
    if (c.kind === 'porter' && c.scoutAt) {
      c.ai = 'wander';
      c.yaw = this.steerTo(c, c.scoutAt.x, c.scoutAt.z, dt);
      hover(spec.speed);
      return;
    }

    // ── fighting ──
    const fighter = c.kind === 'rollo' || c.kind === 'sentry' || spec.role !== 'companion';
    if (fighter) {
      let foe: CreatureState | null = null, fd = Infinity;
      for (const o of this.list) {
        if (o.owner || !CREATURE_SPEC[o.kind].hostile) continue;
        const d = Math.hypot(o.body.x - c.body.x, o.body.z - c.body.z);
        if (d < fd && d < spec.sight && Math.hypot(o.body.x - owner.x, o.body.z - owner.z) < 18) { fd = d; foe = o; }
      }
      if (foe) {
        c.ai = 'chase';
        c.yaw = yawTo(c.body.x, c.body.z, foe.body.x, foe.body.z);
        const ranged = c.kind === 'sentry';
        let speed = 0;
        if (ranged ? fd < 14 : fd < 1.6 + CREATURE_SPEC[foe.kind].w / 2) {
          if (c.attackCd <= 0) {
            c.attackCd = ranged ? 1.1 : 0.9;
            c.attackT = 0.35;
            const fh = CREATURE_SPEC[foe.kind].h;
            if (ranged) this.events.push({ type: 'zap', x: c.body.x, y: c.body.y + 1.1, z: c.body.z, tx: foe.body.x, ty: foe.body.y + fh / 2, tz: foe.body.z, color: 0x7cf0ff });
            const kind = foe.kind;
            const drop = this.damage(foe, spec.damage, c.body.x, c.body.z, 4, c);
            if (drop) this.events.push({ type: 'companion_kill', owner: owner.id, kind, drop });
          }
          if (ranged && fd < 6) speed = -spec.speed * 0.5; // keep a little distance
        } else speed = spec.speed;
        hover(speed);
        return;
      }
    }
    // ── scouting (rollo): range ahead, report hostiles ──
    if (c.kind === 'rollo') {
      if ((c.jobT ?? 0) <= 0) {
        c.jobT = 8;
        const a = this.rng() * TAU, r = 6 + this.rng() * 5;
        c.scoutAt = { x: owner.x + Math.cos(a) * r, z: owner.z + Math.sin(a) * r };
        // Spot hostiles the owner may not have seen yet.
        for (const o of this.list) {
          if (o.owner || !CREATURE_SPEC[o.kind].hostile) continue;
          const d = Math.hypot(o.body.x - owner.x, o.body.z - owner.z);
          if (d < 26 && d > 8) { this.events.push({ type: 'scout', owner: owner.id, kind: o.kind, x: o.body.x, z: o.body.z }); break; }
        }
      }
      if (c.scoutAt && Math.hypot(c.scoutAt.x - c.body.x, c.scoutAt.z - c.body.z) > 1.5 && (c.jobT ?? 0) > 3) {
        c.ai = 'wander';
        c.yaw = this.steerTo(c, c.scoutAt.x, c.scoutAt.z, dt);
        hover(spec.speed * 0.8);
        return;
      }
    }
    // ── follow ──
    let speed = 0;
    if (od > (flying ? 2.4 : 3.2)) {
      c.ai = 'wander';
      c.yaw = this.steerTo(c, owner.x, owner.z, dt);
      speed = Math.min(spec.speed * 1.3, 2 + od);
    } else {
      c.ai = 'idle';
      if (c.timer <= 0 && c.kind !== 'tinker' && c.kind !== 'medic') { c.timer = 2 + this.rng() * 3; c.yaw += (this.rng() - 0.5) * 2; }
    }
    hover(speed);
  }

  private alertPack(c: CreatureState, playerId: string) {
    for (const o of this.list) {
      if (o === c || o.owner || !CREATURE_SPEC[o.kind].hostile || o.ai === 'retreat') continue;
      if (Math.hypot(o.body.x - c.body.x, o.body.z - c.body.z) < 14) { o.ai = 'chase'; o.target = playerId; o.lastSeen = { x: c.body.x, z: c.body.z }; }
    }
  }

  // ───────────────────────── spawning ─────────────────────────

  private spawnDirector(dt: number, alive: SimPlayer[], isNight: boolean, peaceful: boolean) {
    this.spawnT -= dt;
    this.siteT -= dt;
    if (!this.natural || !alive.length) return;
    const table = SPAWN_TABLE[this.planet]?.[isNight ? 'night' : 'day'] ?? [];
    if (this.spawnT <= 0 && table.length && PLANETS[this.planet].creature !== 'none') {
      this.spawnT = 2.5;
      const wild = this.list.filter((c) => !c.owner && !c.siteKey && !c.ops).length;
      if (wild < this.max) {
        const options = table.filter(([k]) => !(peaceful && CREATURE_SPEC[k].hostile));
        const total = options.reduce((a, [, w]) => a + w, 0);
        let r = this.rng() * total;
        let kind: CreatureKind | null = null;
        for (const [k, w] of options) { if (r < w) { kind = k; break; } r -= w; }
        if (kind) {
          const g = CREATURE_SPEC[kind].group ?? [1, 1];
          const n = Math.min(this.max - wild, g[0] + Math.floor(this.rng() * (g[1] - g[0] + 1)));
          this.trySpawnGroup(kind, alive[Math.floor(this.rng() * alive.length)], Math.max(1, n));
        }
      }
    }
    // Fish: schools spawn in open water (at least 3 deep) near players, separately from land creatures.
    this.fishT -= dt;
    const fishTable = AQUATIC_TABLE[this.planet]?.[isNight ? 'night' : 'day'];
    if (this.fishT <= 0 && fishTable) {
      this.fishT = 3;
      const fish = this.list.filter((c) => AQUATIC_KINDS.has(c.kind) && !c.owner).length;
      if (fish < 14) {
        const options = fishTable.filter(([k]) => !(peaceful && CREATURE_SPEC[k].hostile));
        const total = options.reduce((a, [, w]) => a + w, 0);
        let r = this.rng() * total;
        let kind: CreatureKind | null = null;
        for (const [k, w] of options) { if (r < w) { kind = k; break; } r -= w; }
        if (kind) {
          const g = CREATURE_SPEC[kind].group ?? [1, 1];
          this.trySpawnFish(kind, alive[Math.floor(this.rng() * alive.length)], Math.min(14 - fish, g[0] + Math.floor(this.rng() * (g[1] - g[0] + 1))));
        }
      }
    }
    // Guards at structures near players: security droids in villages, combat droids at crashed ships,
    // a heavy battle droid in pyramids, scuttlers in dungeons.
    if (this.siteT <= 0) {
      this.siteT = 4;
      for (const p of alive.slice(0, 4)) {
        const rx0 = Math.floor(p.x / 64), rz0 = Math.floor(p.z / 64);
        for (let rz = rz0 - 1; rz <= rz0 + 1; rz++) for (let rx = rx0 - 1; rx <= rx0 + 1; rx++) {
          const key = `${rx},${rz}`;
          let site = this.siteCache.get(key);
          if (site === undefined) {
            site = regionStructure(this.world.seed, this.planet, rx, rz, (x, z) => this.world.generator.heightAt(x, z));
            this.siteCache.set(key, site);
          }
          if (!site || Math.hypot(site.x - p.x, site.z - p.z) > 56) continue;
          const plan: [CreatureKind, number] | null = site.kind === 'village' ? ['sentinel', 2] : site.kind === 'wreck' ? ['trooper', 3]
            : site.kind === 'pyramid' ? ['juggernaut', 1] : site.kind === 'dungeon' ? ['scuttler', 2] : null;
          if (!plan || (peaceful && CREATURE_SPEC[plan[0]].hostile)) continue;
          if (this.list.some((c) => c.siteKey === key)) continue;
          if (this.clock - (this.clearedAt.get(key) ?? -1e9) < 240) continue; // cleared recently
          const gy = this.world.surfaceY(site.x, site.z);
          if (gy < 0) continue;
          const y = site.kind === 'dungeon' ? Math.max(6, this.world.generator.heightAt(site.x, site.z) - 20) : site.kind === 'pyramid' ? this.world.generator.heightAt(site.x, site.z) + 2 : gy;
          for (let k = 0; k < plan[1]; k++) {
            const c = this.spawnAt(plan[0], site.x + 0.5 + (k - 1) * 1.5, y + 0.05, site.z + 0.5 + (k % 2) * 1.5);
            c.siteKey = key;
            c.home = { x: site.x + 0.5, y, z: site.z + 0.5 };
          }
        }
      }
    }
  }

  private trySpawnGroup(kind: CreatureKind, near: { x: number; z: number }, n: number) {
    const a = this.rng() * TAU;
    const r = 18 + this.rng() * 14;
    const x0 = near.x + Math.cos(a) * r, z0 = near.z + Math.sin(a) * r;
    const flying = CREATURE_SPEC[kind].flying;
    for (let k = 0; k < n; k++) {
      const x = Math.floor(x0 + (this.rng() - 0.5) * 6), z = Math.floor(z0 + (this.rng() - 0.5) * 6);
      const y = this.world.surfaceY(x, z);
      if (y < 0 || (!flying && (this.world.getBlock(x, y - 1, z) === Block.Water || this.world.getBlock(x, y - 1, z) === Block.Lava))) continue;
      const c = this.spawnAt(kind, x + 0.5, y + (flying ? 6 : 0.05), z + 0.5);
      c.home = { x: c.body.x, y: c.body.y, z: c.body.z };
    }
  }

  private trySpawnFish(kind: CreatureKind, near: { x: number; z: number }, n: number) {
    for (let attempt = 0; attempt < 4; attempt++) {
      const a = this.rng() * TAU, r = 8 + this.rng() * 18;
      const x0 = Math.floor(near.x + Math.cos(a) * r), z0 = Math.floor(near.z + Math.sin(a) * r);
      const top = this.world.surfaceY(x0, z0);
      if (top < 4 || !this.isWater(x0, top - 1, z0) || !this.isWater(x0, top - 3, z0)) continue;
      for (let k = 0; k < n; k++) {
        const x = x0 + (this.rng() - 0.5) * 3, z = z0 + (this.rng() - 0.5) * 3, y = top - 2.2 - this.rng();
        if (!this.isWater(x, y + 0.2, z)) continue;
        const c = this.spawnAt(kind, x, y, z);
        c.home = { x, y, z };
      }
      return;
    }
  }

  spawnAt(kind: CreatureKind, x: number, y: number, z: number): CreatureState {
    const spec = CREATURE_SPEC[kind];
    const tempers = spec.tempers;
    let variant = planetVariant(kind, this.planet);
    // Rare variants (e.g. a golden grazer, a glowing vulpin) — 3% chance.
    if (spec.variants && spec.variants > 1 && this.rng() < 0.03) variant = spec.variants - 1;
    const c: CreatureState = {
      id: this.nextId++, kind, health: spec.health, yaw: this.rng() * 6, ai: 'idle', timer: 0, hurtT: -10, attackCd: 0,
      target: null, lastSeen: null, body: { x, y, z, vx: 0, vy: 0, vz: 0, onGround: false },
      temper: tempers[Math.floor(this.rng() * tempers.length)] ?? 'cautious', variant,
    };
    this.list.push(c);
    return c;
  }

  get(id: number) {
    return this.list.find((c) => c.id === id);
  }

  /** Ray vs creature AABBs (slab test); returns nearest within maxDist. Companions can't be hit. */
  raycast(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, maxDist: number): { creature: CreatureState; distance: number } | null {
    let best: { creature: CreatureState; distance: number } | null = null;
    for (const c of this.list) {
      if (c.owner) continue;
      const s = CREATURE_SPEC[c.kind];
      const min = [c.body.x - s.w / 2, c.body.y, c.body.z - s.w / 2];
      const max = [c.body.x + s.w / 2, c.body.y + s.h, c.body.z + s.w / 2];
      const o = [ox, oy, oz], d = [dx, dy, dz];
      let t0 = 0, t1 = maxDist;
      let ok = true;
      for (let k = 0; k < 3 && ok; k++) {
        if (Math.abs(d[k]) < 1e-9) { if (o[k] < min[k] || o[k] > max[k]) ok = false; continue; }
        let a = (min[k] - o[k]) / d[k], b = (max[k] - o[k]) / d[k];
        if (a > b) [a, b] = [b, a];
        t0 = Math.max(t0, a); t1 = Math.min(t1, b);
        if (t0 > t1) ok = false;
      }
      if (ok && (!best || t0 < best.distance)) best = { creature: c, distance: t0 };
    }
    return best;
  }

  /**
   * Apply damage with knockback. Returns drops if the creature died.
   * Shielded droids block hits from the front; stunned brutes take double; stalkers sidestep;
   * troopers may roll aside; companions are knocked down to 1 health but never destroyed.
   */
  damage(c: CreatureState, dmg: number, fromX: number, fromZ: number, knock = 6, by?: CreatureState): { item: string; count: number } | null {
    const spec = CREATURE_SPEC[c.kind];
    const dx = c.body.x - fromX, dz = c.body.z - fromZ, d = Math.hypot(dx, dz) || 1;
    // Frontal shield: the attacker is in front of the droid.
    if (spec.frontArmor) {
      const fx = -Math.sin(c.yaw), fz = -Math.cos(c.yaw);
      if ((-dx / d) * fx + (-dz / d) * fz > 0.45) {
        dmg *= spec.frontArmor;
        c.blockT = 0.3;
        this.events.push({ type: 'block', x: c.body.x - Math.sin(c.yaw) * 0.8, y: c.body.y + spec.h * 0.55, z: c.body.z - Math.cos(c.yaw) * 0.8 });
      }
    }
    c.health -= c.ai === 'stunned' ? dmg * 2 : dmg;
    c.hurtT = 1;
    if (by) { c.revenge = by.id; c.revengeT = 8; }
    if (spec.role === 'guard' && !by) { c.aggroT = 25; c.aggroAt = { x: fromX, z: fromZ }; }
    const k = c.kind === 'brute' || c.kind === 'warden' || c.kind === 'juggernaut' ? knock * 0.25 : knock;
    c.body.vx += (dx / d) * k; c.body.vz += (dz / d) * k; c.body.vy = spec.flying || c.kind === 'drone' ? c.body.vy : 5;
    if (c.owner) { c.health = Math.max(1, c.health); return null; }
    if (c.health > 0) {
      // Evasive reactions.
      if (c.kind === 'stalker' && this.rng() < 0.5) { const s = (this.rng() < 0.5 ? 1 : -1) * 7; c.body.vx += (-dz / d) * s; c.body.vz += (dx / d) * s; }
      if (c.kind === 'trooper' && this.rng() < 0.35 && c.ai !== 'dodge') { c.ai = 'dodge'; c.timer = 0.4; c.special = Math.atan2(dx, dz) + (this.rng() < 0.5 ? 1.57 : -1.57); }
      if (spec.hostile && c.ai !== 'chase' && c.ai !== 'attack' && c.ai !== 'retreat' && c.ai !== 'dodge' && c.ai !== 'charge' && c.ai !== 'windup') { c.ai = 'investigate'; c.lastSeen = { x: fromX, z: fromZ }; c.timer = 6; }
      return null;
    }
    const i = this.list.indexOf(c);
    if (i >= 0) this.list.splice(i, 1);
    this.events.push({ type: 'death', id: c.id, kind: c.kind, x: c.body.x, y: c.body.y, z: c.body.z, yaw: c.yaw, variant: c.variant });
    if (c.siteKey) this.clearedAt.set(c.siteKey, this.clock);
    return { item: spec.drop, count: spec.dropCount };
  }
}

/** Animation/behaviour flags for the renderer (also sent over the network). */
export function creatureFlags(c: CreatureState): number {
  return (c.hurtT > 0 ? 1 : 0) | (c.ai === 'windup' || c.ai === 'aim' ? 2 : 0) | (c.ai === 'charge' ? 4 : 0) | (c.ai === 'stunned' ? 8 : 0)
    | (c.owner ? 16 : 0) | (c.sit ? 32 : 0) | ((c.attackT ?? 0) > 0 ? 64 : 0) | (c.ai === 'sleep' ? 128 : 0) | (c.ai === 'eat' ? 256 : 0)
    | (c.ai === 'chase' || c.ai === 'attack' || c.ai === 'investigate' || c.ai === 'aim' ? 512 : 0) | (c.ai === 'flee' || c.ai === 'retreat' ? 1024 : 0)
    | ((c.blockT ?? 0) > 0 ? 2048 : 0);
}

/** Compact network form: [id, kindIndex, x, y, z, yaw, flags, health %, variant] (2-decimal precision). */
export type CreatureNet = [number, number, number, number, number, number, number, number, number];
export function creatureToNet(c: CreatureState): CreatureNet {
  const r = (n: number) => Math.round(n * 100) / 100;
  return [c.id, CREATURE_KINDS.indexOf(c.kind), r(c.body.x), r(c.body.y), r(c.body.z), r(c.yaw), creatureFlags(c),
    Math.max(0, Math.round((c.health / CREATURE_SPEC[c.kind].health) * 100)), c.variant];
}
