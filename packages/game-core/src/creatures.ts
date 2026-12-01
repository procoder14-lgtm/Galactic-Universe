import { Block, PLANETS, type PlanetId } from '@galactic/shared';
import { moveBody, type Body } from './physics.js';
import { raycastVoxels } from './raycast.js';
import type { World } from './world.js';

/**
 * Creature simulation shared by single-player (browser) and the multiplayer server.
 * No rendering here — the client draws whatever states it is given.
 */
export type CreatureKind = 'grazer' | 'scuttler' | 'stalker' | 'warden' | 'drone' | 'brute' | 'vulpin' | 'rollo' | 'tinker' | 'sentry';
/** Companion droids (crafted, never wild). */
export const DROID_KINDS: CreatureKind[] = ['rollo', 'tinker', 'sentry'];
/** Wild creatures that can be tamed, and the food that wins them over. */
export const TAME_FOOD: Partial<Record<CreatureKind, string[]>> = { grazer: ['wheat'], vulpin: ['raw_meat', 'cooked_meat'] };
export type AiState = 'idle' | 'wander' | 'chase' | 'attack' | 'flee' | 'retreat' | 'windup' | 'charge' | 'stunned';

export interface CreatureState {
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
  /** Remembered last-seen position of the target (keeps chasing briefly after losing sight). */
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
}

export interface Projectile { id: number; x: number; y: number; z: number; vx: number; vy: number; vz: number; life: number; damage: number }
export type SimEvent =
  | { type: 'shockwave'; x: number; y: number; z: number; r: number }
  | { type: 'objective_hit'; damage: number }
  | { type: 'phase'; id: number; phase: number }
  | { type: 'companion_kill'; owner: string; kind: CreatureKind; drop: { item: string; count: number } }
  | { type: 'zap'; x: number; y: number; z: number; tx: number; ty: number; tz: number; color: number }
  | { type: 'heal'; owner: string; amount: number; x: number; y: number; z: number };

export interface CreatureSpec {
  health: number; speed: number; w: number; h: number; hostile: boolean;
  damage: number; sight: number; drop: string; dropCount: number;
}

export const CREATURE_SPEC: Record<CreatureKind, CreatureSpec> = {
  grazer: { health: 8, speed: 1.6, w: 0.9, h: 1.1, hostile: false, damage: 0, sight: 8, drop: 'raw_meat', dropCount: 2 },
  scuttler: { health: 10, speed: 3.2, w: 0.8, h: 0.7, hostile: true, damage: 2, sight: 16, drop: 'star_crystal', dropCount: 1 },
  /** Night hunter: tougher, smarter, hunts in packs. */
  /** Boss: slow, heavily armoured crystalline guardian. */
  warden: { health: 90, speed: 2.1, w: 1.6, h: 2.6, hostile: true, damage: 5, sight: 30, drop: 'star_crystal', dropCount: 8 },
  /** Flying gunship drone: keeps its distance, strafes, fires energy bolts. */
  drone: { health: 12, speed: 4.5, w: 0.8, h: 0.6, hostile: true, damage: 2, sight: 26, drop: 'energy_cell', dropCount: 1 },
  /** Armoured charger: telegraphs, then rushes in a straight line; stunned if it hits a wall. */
  brute: { health: 40, speed: 2.2, w: 1.2, h: 2.2, hostile: true, damage: 5, sight: 18, drop: 'plasteel', dropCount: 2 },
  stalker: { health: 18, speed: 3.6, w: 0.7, h: 1.9, hostile: true, damage: 3, sight: 22, drop: 'energy_cell', dropCount: 2 },
  /** Small fox-like critter: shy in the wild, a loyal fighter once tamed with meat. */
  vulpin: { health: 12, speed: 3.4, w: 0.6, h: 0.8, hostile: false, damage: 3, sight: 10, drop: 'raw_meat', dropCount: 1 },
  /** Rolling scout droid: fast, rams enemies. */
  rollo: { health: 30, speed: 4.6, w: 0.6, h: 0.9, hostile: false, damage: 3, sight: 14, drop: 'metal_plate', dropCount: 2 },
  /** Utility droid: repairs its owner's health over time. */
  tinker: { health: 40, speed: 3.2, w: 0.8, h: 1.1, hostile: false, damage: 0, sight: 10, drop: 'metal_plate', dropCount: 3 },
  /** Hover sentry: zaps enemies from range. */
  sentry: { health: 25, speed: 4, w: 0.7, h: 1.4, hostile: false, damage: 4, sight: 16, drop: 'energy_cell', dropCount: 2 },
};

export interface SimPlayer { id: string; x: number; y: number; z: number; alive: boolean; hidden?: boolean }
export interface Attack { playerId: string; creatureId: number; damage: number; knockback?: { x: number; y: number; z: number } }

export class CreatureSim {
  readonly list: CreatureState[] = [];
  readonly projectiles: Projectile[] = [];
  /** Effects for the renderer (cleared at the start of each update). */
  events: SimEvent[] = [];
  /** Defence objective: hostile ops creatures that can't see a player go for this point. */
  objective: { x: number; y: number; z: number } | null = null;
  /** Natural spawning can be disabled (e.g. during survival operations the wave director spawns). */
  natural = true;
  private nextId = 1;
  private nextProj = 1;
  private spawnT = 0;

  constructor(
    private world: World,
    private planet: PlanetId,
    public max: number,
    private rng: () => number = Math.random,
  ) {}

  /** Line of sight from creature eyes to player eyes (blocks only). */
  private canSee(c: CreatureState, p: SimPlayer, sight: number): boolean {
    if (p.hidden) return false;
    const ex = c.body.x, ey = c.body.y + CREATURE_SPEC[c.kind].h * 0.8, ez = c.body.z;
    const dx = p.x - ex, dy = p.y + 1.6 - ey, dz = p.z - ez;
    const dist = Math.hypot(dx, dy, dz);
    if (dist > sight) return false;
    const hit = raycastVoxels(ex, ey, ez, dx, dy, dz, dist, (x, y, z) => this.world.getBlock(x, y, z), (id) => id !== Block.Water && id !== Block.Leaves && id !== Block.Glass && id !== Block.Wheat && id !== Block.WheatSprout);
    return !hit;
  }

  /** Avoid walking off cliffs (>3 drop) or into deep water when wandering/fleeing. */
  private safeAhead(c: CreatureState, yaw: number): boolean {
    const ax = Math.floor(c.body.x - Math.sin(yaw) * 1.2), az = Math.floor(c.body.z - Math.cos(yaw) * 1.2);
    const by = Math.floor(c.body.y);
    const ah = this.world.getBlock(ax, by, az), bl = this.world.getBlock(ax, by - 1, az);
    if (ah === Block.Water || bl === Block.Water || ah === Block.Lava || bl === Block.Lava) return false;
    for (let d = 0; d <= 3; d++) {
      const b = this.world.getBlock(ax, by - 1 - d, az);
      if (b === -1) return false;
      if (b !== Block.Air && b !== Block.WheatSprout && b !== Block.Wheat) return true;
    }
    return false;
  }

  update(dt: number, players: SimPlayer[], isNight: boolean, peaceful: boolean): Attack[] {
    const attacks: Attack[] = [];
    this.events = [];
    const alive = players.filter((p) => p.alive);
    const kind = PLANETS[this.planet].creature;
    this.spawnT -= dt;
    this.updateProjectiles(dt, alive, attacks);
    if (this.natural && kind !== 'none' && alive.length && this.spawnT <= 0 && this.list.length - this.ownedCount() < this.max) {
      this.spawnT = 3;
      const near = alive[Math.floor(this.rng() * alive.length)];
      if (kind === 'grazer' && !(isNight && this.rng() < 0.5)) this.trySpawn(this.rng() < 0.25 ? 'vulpin' : 'grazer', near);
      else if (!peaceful && (isNight || kind === 'scuttler' && this.rng() < 0.3)) {
        // Night brings a mixed force: flankers, gun drones and the occasional brute.
        const r = this.rng();
        this.trySpawn(!isNight ? 'scuttler' : r < 0.3 ? 'stalker' : r < 0.5 ? 'drone' : r < 0.6 ? 'brute' : 'scuttler', near);
      }
    }

    for (let i = this.list.length - 1; i >= 0; i--) {
      const c = this.list[i];
      const spec = CREATURE_SPEC[c.kind];
      if (c.owner) {
        if (c.health <= 0) { this.list.splice(i, 1); continue; }
        if (this.world.getBlock(Math.floor(c.body.x), 1, Math.floor(c.body.z)) === -1) continue;
        this.updateCompanion(c, alive, dt);
        continue;
      }
      // Nearest living player.
      let target: SimPlayer | null = null;
      let dist = Infinity;
      for (const p of alive) {
        const d = Math.hypot(p.x - c.body.x, p.z - c.body.z);
        if (d < dist) { dist = d; target = p; }
      }
      const despawn = c.health <= 0 || (!c.ops && (!target || (dist > 80 && c.kind !== 'warden') || (spec.hostile && peaceful) || (c.kind === 'stalker' && !isNight && c.ai !== 'chase')));
      if (despawn) { this.list.splice(i, 1); continue; }
      if (this.world.getBlock(Math.floor(c.body.x), 1, Math.floor(c.body.z)) === -1) continue; // chunk not loaded
      c.timer -= dt; c.hurtT -= dt; c.attackCd -= dt;
      if (!target) { c.body.vx = c.body.vz = 0; continue; }
      const p = target;
      let speed = 0;
      if ((c.introT ?? 0) > 0) {
        c.introT! -= dt;
        c.yaw = Math.atan2(-(p.x - c.body.x), -(p.z - c.body.z));
        this.move(c, 0, dt);
        continue;
      }
      if (c.kind === 'drone') { this.updateDrone(c, p, dist, dt); continue; }
      if (c.kind === 'brute' && this.updateBrute(c, p, dist, dt, attacks)) continue;
      if (c.kind === 'warden') this.wardenPhase(c, p, dist, attacks, dt);
      // Defence: ops hostiles that can't see a player go after the objective.
      if (this.objective && c.ops && spec.hostile && !this.canSee(c, p, spec.sight)) {
        const o = this.objective, od = Math.hypot(o.x - c.body.x, o.z - c.body.z);
        c.yaw = Math.atan2(-(o.x - c.body.x), -(o.z - c.body.z));
        if (od < 2.2) {
          if (c.attackCd <= 0) { c.attackCd = 1.5; this.events.push({ type: 'objective_hit', damage: spec.damage }); }
        } else speed = spec.speed;
        this.move(c, speed, dt);
        continue;
      }

      // ── decide ──
      if (spec.hostile) {
        const sees = this.canSee(c, p, spec.sight);
        if (c.kind !== 'warden' && c.health < spec.health * 0.3 && c.ai !== 'retreat') { c.ai = 'retreat'; c.timer = 4; }
        else if (sees && (isNight || c.hurtT > -8 || c.kind === 'warden' || c.kind === 'scuttler' && dist < 6) && c.ai !== 'retreat') {
          if (c.ai !== 'chase' && c.ai !== 'attack') this.alertPack(c, p.id);
          c.ai = dist < 1.4 ? 'attack' : 'chase';
          c.target = p.id;
          c.lastSeen = { x: p.x, z: p.z };
        } else if ((c.ai === 'chase' || c.ai === 'attack') && c.lastSeen) {
          // Lost sight: go to last known position, then give up.
          if (Math.hypot(c.lastSeen.x - c.body.x, c.lastSeen.z - c.body.z) < 1.5 || c.timer < -6) { c.ai = 'wander'; c.lastSeen = null; c.target = null; }
        } else if (c.ai === 'retreat' && c.timer <= 0) { c.ai = 'wander'; c.health = Math.min(spec.health, c.health + 3); }
      } else if (c.hurtT > 0 || (c.ai === 'flee' && c.timer > 0)) {
        if (c.ai !== 'flee') { c.ai = 'flee'; c.timer = 4; }
      } else if (c.ai === 'flee') c.ai = 'wander';

      // ── act ──
      switch (c.ai) {
        case 'chase': {
          const tx = c.lastSeen?.x ?? p.x, tz = c.lastSeen?.z ?? p.z;
          // Stalkers flank: approach at an angle so packs surround the player.
          const flank = c.kind === 'stalker' ? Math.sin(c.id * 1.7) * 0.6 : 0;
          c.yaw = Math.atan2(-(tx - c.body.x), -(tz - c.body.z)) + (dist > 4 ? flank : 0);
          speed = spec.speed;
          break;
        }
        case 'attack':
          c.yaw = Math.atan2(-(p.x - c.body.x), -(p.z - c.body.z));
          if (c.attackCd <= 0 && Math.abs(p.y - c.body.y) < 1.8 && dist < 1.6) {
            c.attackCd = c.kind === 'stalker' ? 1.0 : 1.2;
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
        default: {
          if (c.timer <= 0) { c.timer = 2 + this.rng() * 4; c.yaw += (this.rng() - 0.5) * 2.5; c.ai = this.rng() < 0.6 ? 'wander' : 'idle'; }
          if (c.ai === 'wander') {
            if (!this.safeAhead(c, c.yaw)) c.yaw += Math.PI * (0.5 + this.rng() * 0.5);
            speed = spec.speed * 0.6;
          }
        }
      }

      this.move(c, speed, dt);
    }
    return attacks;
  }

  /** Ground movement with gravity, swimming and obstacle hopping. Returns distance moved. */
  private move(c: CreatureState, speed: number, dt: number): number {
    const spec = CREATURE_SPEC[c.kind];
    c.body.vx = -Math.sin(c.yaw) * speed;
    c.body.vz = -Math.cos(c.yaw) * speed;
    c.body.vy -= 26 * PLANETS[this.planet].gravityScale * dt;
    if (this.world.getBlock(Math.floor(c.body.x), Math.floor(c.body.y + 0.3), Math.floor(c.body.z)) === Block.Water) c.body.vy = Math.max(c.body.vy, 1.5);
    const wasX = c.body.x, wasZ = c.body.z;
    moveBody(c.body, dt, (x, y, z) => this.world.solidAt(x, y, z), { width: spec.w, height: spec.h, stepUp: true });
    const moved = Math.hypot(c.body.x - wasX, c.body.z - wasZ);
    // Blocked by a 2-high wall: jump.
    if (speed > 0 && c.body.onGround && moved < speed * dt * 0.3) c.body.vy = 7;
    return moved;
  }

  // ── Drone: hover 5 blocks up, hold 7–13 blocks range, strafe, shoot when it has line of sight ──
  private updateDrone(c: CreatureState, p: SimPlayer, dist: number, dt: number) {
    const spec = CREATURE_SPEC.drone;
    const sees = this.canSee(c, p, spec.sight);
    const ground = this.world.surfaceY(Math.floor(c.body.x), Math.floor(c.body.z));
    const wantY = (ground > 0 ? ground : c.body.y) + 5 + Math.sin(c.id + c.timer) * 0.8;
    let vx: number, vz: number;
    if (sees || c.ops) {
      const toX = (p.x - c.body.x) / (dist || 1), toZ = (p.z - c.body.z) / (dist || 1);
      const radial = dist > 13 ? 1 : dist < 7 ? -1 : 0;
      const strafe = Math.sin(c.id * 3.1 + c.timer * 0.7) > 0 ? 1 : -1;
      vx = (toX * radial + -toZ * strafe * 0.7) * spec.speed;
      vz = (toZ * radial + toX * strafe * 0.7) * spec.speed;
      c.yaw = Math.atan2(-toX, -toZ);
      if (sees && c.attackCd <= 0 && dist < spec.sight) {
        c.attackCd = 1.6 + this.rng() * 0.6;
        const ex = c.body.x, ey = c.body.y + 0.3, ez = c.body.z;
        const dx = p.x - ex, dy = p.y + 1.2 - ey, dz = p.z - ez, l = Math.hypot(dx, dy, dz) || 1;
        const sp = 18;
        this.projectiles.push({ id: this.nextProj++, x: ex, y: ey, z: ez, vx: (dx / l) * sp, vy: (dy / l) * sp, vz: (dz / l) * sp, life: 2.5, damage: spec.damage });
      }
    } else {
      if (c.timer <= 0) { c.timer = 2 + this.rng() * 3; c.yaw += (this.rng() - 0.5) * 2; }
      vx = -Math.sin(c.yaw) * spec.speed * 0.4;
      vz = -Math.cos(c.yaw) * spec.speed * 0.4;
    }
    c.body.vx = vx; c.body.vz = vz;
    c.body.vy = Math.max(-4, Math.min(4, (wantY - c.body.y) * 2));
    moveBody(c.body, dt, (x, y, z) => this.world.solidAt(x, y, z), { width: spec.w, height: spec.h });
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
        c.attackCd = 2.5;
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
    if ((c.ai === 'chase' || c.ai === 'attack') && dist < 9 && dist > 2.5 && c.attackCd <= 0 && this.canSee(c, p, spec.sight)) {
      c.ai = 'windup'; c.timer = 0.8;
      c.yaw = Math.atan2(-(p.x - c.body.x), -(p.z - c.body.z));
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

  private ownedCount() {
    let n = 0;
    for (const c of this.list) if (c.owner) n++;
    return n;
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
    if (c.tameTries >= 3 || this.rng() < 1 / 3) {
      c.owner = playerId;
      c.ai = 'idle';
      c.health = CREATURE_SPEC[c.kind].health;
      return 'tamed';
    }
    return 'progress';
  }

  /** Follow the owner, fight hostiles near them, or (tinker) repair them. */
  private updateCompanion(c: CreatureState, players: SimPlayer[], dt: number) {
    const spec = CREATURE_SPEC[c.kind];
    c.timer -= dt; c.hurtT -= dt; c.attackCd -= dt;
    const owner = players.find((p) => p.id === c.owner);
    if (!owner) { this.move(c, 0, dt); return; }
    const od = Math.hypot(owner.x - c.body.x, owner.z - c.body.z);
    // Lost behind? Catch up instantly (like a loyal pet should).
    if (od > 28 || owner.y - c.body.y > 12) {
      c.body.x = owner.x + 1; c.body.y = owner.y + 0.5; c.body.z = owner.z + 1;
      c.body.vx = c.body.vy = c.body.vz = 0;
      return;
    }
    if (c.sit) { this.move(c, 0, dt); return; }
    let speed = 0;
    if (c.kind === 'tinker') {
      if (c.timer <= 0 && od < 8) { c.timer = 4; this.events.push({ type: 'heal', owner: owner.id, amount: 1, x: c.body.x, y: c.body.y + 1, z: c.body.z }); }
    } else {
      // Nearest hostile within reach of both the owner and the companion.
      let foe: CreatureState | null = null, fd = Infinity;
      for (const o of this.list) {
        if (o.owner || !CREATURE_SPEC[o.kind].hostile) continue;
        const d = Math.hypot(o.body.x - c.body.x, o.body.z - c.body.z);
        if (d < fd && d < spec.sight && Math.hypot(o.body.x - owner.x, o.body.z - owner.z) < 18) { fd = d; foe = o; }
      }
      if (foe) {
        c.yaw = Math.atan2(-(foe.body.x - c.body.x), -(foe.body.z - c.body.z));
        const ranged = c.kind === 'sentry';
        if (ranged ? fd < 14 : fd < 1.6 + CREATURE_SPEC[foe.kind].w / 2) {
          if (c.attackCd <= 0) {
            c.attackCd = ranged ? 1.1 : 0.9;
            const fh = CREATURE_SPEC[foe.kind].h;
            if (ranged) this.events.push({ type: 'zap', x: c.body.x, y: c.body.y + 1.1, z: c.body.z, tx: foe.body.x, ty: foe.body.y + fh / 2, tz: foe.body.z, color: 0x7cf0ff });
            const kind = foe.kind;
            const drop = this.damage(foe, spec.damage, c.body.x, c.body.z, 4);
            if (drop) this.events.push({ type: 'companion_kill', owner: owner.id, kind, drop });
          }
          if (ranged && fd < 6) speed = -spec.speed * 0.5; // keep a little distance
        } else speed = spec.speed;
        this.move(c, speed, dt);
        return;
      }
    }
    if (od > 3.2) {
      c.yaw = Math.atan2(-(owner.x - c.body.x), -(owner.z - c.body.z));
      speed = Math.min(spec.speed * 1.3, 2 + od);
    } else if (c.timer <= 0) { c.timer = 2 + this.rng() * 3; c.yaw += (this.rng() - 0.5) * 2; }
    this.move(c, speed, dt);
    // Sentries hover a little above the ground.
    if (c.kind === 'sentry' && c.body.onGround) c.body.vy = 3;
  }

  private alertPack(c: CreatureState, playerId: string) {
    for (const o of this.list) {
      if (o === c || o.owner || !CREATURE_SPEC[o.kind].hostile || o.ai === 'retreat') continue;
      if (Math.hypot(o.body.x - c.body.x, o.body.z - c.body.z) < 14) { o.ai = 'chase'; o.target = playerId; o.lastSeen = { x: c.body.x, z: c.body.z }; }
    }
  }

  private trySpawn(kind: CreatureKind, near: { x: number; z: number }) {
    const a = this.rng() * Math.PI * 2;
    const r = 18 + this.rng() * 14;
    const x = Math.floor(near.x + Math.cos(a) * r), z = Math.floor(near.z + Math.sin(a) * r);
    const y = this.world.surfaceY(x, z);
    if (y < 0 || this.world.getBlock(x, y - 1, z) === Block.Water) return;
    this.spawnAt(kind, x + 0.5, y + 0.05, z + 0.5);
  }

  spawnAt(kind: CreatureKind, x: number, y: number, z: number): CreatureState {
    const c: CreatureState = {
      id: this.nextId++, kind, health: CREATURE_SPEC[kind].health, yaw: this.rng() * 6, ai: 'idle', timer: 0, hurtT: -10, attackCd: 0,
      target: null, lastSeen: null, body: { x, y, z, vx: 0, vy: 0, vz: 0, onGround: false },
    };
    this.list.push(c);
    return c;
  }

  get(id: number) {
    return this.list.find((c) => c.id === id);
  }

  /** Ray vs creature AABBs (slab test); returns nearest within maxDist. */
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

  /** Apply damage with knockback. Returns drops if the creature died. */
  damage(c: CreatureState, dmg: number, fromX: number, fromZ: number, knock = 6): { item: string; count: number } | null {
    // Stunned brutes take double damage — rewards dodging their charge.
    c.health -= c.ai === 'stunned' ? dmg * 2 : dmg;
    c.hurtT = 1;
    const dx = c.body.x - fromX, dz = c.body.z - fromZ, d = Math.hypot(dx, dz) || 1;
    const k = c.kind === 'brute' || c.kind === 'warden' ? knock * 0.25 : knock;
    c.body.vx += (dx / d) * k; c.body.vz += (dz / d) * k; c.body.vy = c.kind === 'drone' ? c.body.vy : 5;
    if (c.health > 0) return null;
    const i = this.list.indexOf(c);
    if (i >= 0) this.list.splice(i, 1);
    const s = CREATURE_SPEC[c.kind];
    return { item: s.drop, count: s.dropCount };
  }
}

/** Compact network form: [id, kindIndex, x, y, z, yaw, hurt(0/1)] with 2-decimal precision. */
export const CREATURE_KINDS: CreatureKind[] = ['grazer', 'scuttler', 'stalker', 'warden', 'drone', 'brute', 'vulpin', 'rollo', 'tinker', 'sentry'];
export type CreatureNet = [number, number, number, number, number, number, number];
export function creatureToNet(c: CreatureState): CreatureNet {
  const r = (n: number) => Math.round(n * 100) / 100;
  // flags: 1 = hurt, 2 = winding up, 4 = charging, 8 = stunned, 16 = companion
  const flags = (c.hurtT > 0 ? 1 : 0) | (c.ai === 'windup' ? 2 : 0) | (c.ai === 'charge' ? 4 : 0) | (c.ai === 'stunned' ? 8 : 0) | (c.owner ? 16 : 0) | (c.sit ? 32 : 0);
  return [c.id, CREATURE_KINDS.indexOf(c.kind), r(c.body.x), r(c.body.y), r(c.body.z), r(c.yaw), flags];
}
