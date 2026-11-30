import { Block, PLANETS, type PlanetId } from '@galactic/shared';
import { moveBody, type Body } from './physics.js';
import { raycastVoxels } from './raycast.js';
import type { World } from './world.js';

/**
 * Creature simulation shared by single-player (browser) and the multiplayer server.
 * No rendering here — the client draws whatever states it is given.
 */
export type CreatureKind = 'grazer' | 'scuttler' | 'stalker' | 'warden';
export type AiState = 'idle' | 'wander' | 'chase' | 'attack' | 'flee' | 'retreat';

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
}

export interface CreatureSpec {
  health: number; speed: number; w: number; h: number; hostile: boolean;
  damage: number; sight: number; drop: string; dropCount: number;
}

export const CREATURE_SPEC: Record<CreatureKind, CreatureSpec> = {
  grazer: { health: 8, speed: 1.6, w: 0.9, h: 1.1, hostile: false, damage: 0, sight: 8, drop: 'ration', dropCount: 1 },
  scuttler: { health: 10, speed: 3.2, w: 0.8, h: 0.7, hostile: true, damage: 2, sight: 16, drop: 'star_crystal', dropCount: 1 },
  /** Night hunter: tougher, smarter, hunts in packs. */
  /** Boss: slow, heavily armoured crystalline guardian. */
  warden: { health: 90, speed: 2.1, w: 1.6, h: 2.6, hostile: true, damage: 5, sight: 30, drop: 'star_crystal', dropCount: 8 },
  stalker: { health: 18, speed: 3.6, w: 0.7, h: 1.9, hostile: true, damage: 3, sight: 22, drop: 'energy_cell', dropCount: 2 },
};

export interface SimPlayer { id: string; x: number; y: number; z: number; alive: boolean }
export interface Attack { playerId: string; creatureId: number; damage: number }

export class CreatureSim {
  readonly list: CreatureState[] = [];
  private nextId = 1;
  private spawnT = 0;

  constructor(
    private world: World,
    private planet: PlanetId,
    public max: number,
    private rng: () => number = Math.random,
  ) {}

  /** Line of sight from creature eyes to player eyes (blocks only). */
  private canSee(c: CreatureState, p: SimPlayer, sight: number): boolean {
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
    if (this.world.getBlock(ax, by, az) === Block.Water || this.world.getBlock(ax, by - 1, az) === Block.Water) return false;
    for (let d = 0; d <= 3; d++) {
      const b = this.world.getBlock(ax, by - 1 - d, az);
      if (b === -1) return false;
      if (b !== Block.Air && b !== Block.WheatSprout && b !== Block.Wheat) return true;
    }
    return false;
  }

  update(dt: number, players: SimPlayer[], isNight: boolean, peaceful: boolean): Attack[] {
    const attacks: Attack[] = [];
    const alive = players.filter((p) => p.alive);
    const kind = PLANETS[this.planet].creature;
    this.spawnT -= dt;
    if (kind !== 'none' && alive.length && this.spawnT <= 0 && this.list.length < this.max) {
      this.spawnT = 3;
      const near = alive[Math.floor(this.rng() * alive.length)];
      if (kind === 'grazer' && !(isNight && this.rng() < 0.5)) this.trySpawn('grazer', near);
      else if (!peaceful && (isNight || kind === 'scuttler' && this.rng() < 0.3)) this.trySpawn(isNight && this.rng() < 0.35 ? 'stalker' : 'scuttler', near);
    }

    for (let i = this.list.length - 1; i >= 0; i--) {
      const c = this.list[i];
      const spec = CREATURE_SPEC[c.kind];
      // Nearest living player.
      let target: SimPlayer | null = null;
      let dist = Infinity;
      for (const p of alive) {
        const d = Math.hypot(p.x - c.body.x, p.z - c.body.z);
        if (d < dist) { dist = d; target = p; }
      }
      const despawn = !target || (dist > 80 && c.kind !== 'warden') || c.health <= 0 || (spec.hostile && peaceful) || (c.kind === 'stalker' && !isNight && c.ai !== 'chase');
      if (despawn) { this.list.splice(i, 1); continue; }
      if (this.world.getBlock(Math.floor(c.body.x), 1, Math.floor(c.body.z)) === -1) continue; // chunk not loaded
      c.timer -= dt; c.hurtT -= dt; c.attackCd -= dt;
      const p = target!;
      let speed = 0;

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

      c.body.vx = -Math.sin(c.yaw) * speed;
      c.body.vz = -Math.cos(c.yaw) * speed;
      c.body.vy -= 26 * PLANETS[this.planet].gravityScale * dt;
      if (this.world.getBlock(Math.floor(c.body.x), Math.floor(c.body.y + 0.3), Math.floor(c.body.z)) === Block.Water) c.body.vy = Math.max(c.body.vy, 1.5);
      const wasX = c.body.x, wasZ = c.body.z;
      moveBody(c.body, dt, (x, y, z) => this.world.solidAt(x, y, z), { width: spec.w, height: spec.h, stepUp: true });
      // Blocked by a 2-high wall: jump.
      if (speed > 0 && c.body.onGround && Math.hypot(c.body.x - wasX, c.body.z - wasZ) < speed * dt * 0.3) c.body.vy = 7;
    }
    return attacks;
  }

  private alertPack(c: CreatureState, playerId: string) {
    for (const o of this.list) {
      if (o === c || !CREATURE_SPEC[o.kind].hostile || o.ai === 'retreat') continue;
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
  damage(c: CreatureState, dmg: number, fromX: number, fromZ: number): { item: string; count: number } | null {
    c.health -= dmg;
    c.hurtT = 1;
    const dx = c.body.x - fromX, dz = c.body.z - fromZ, d = Math.hypot(dx, dz) || 1;
    c.body.vx += (dx / d) * 6; c.body.vz += (dz / d) * 6; c.body.vy = 5;
    if (c.health > 0) return null;
    const i = this.list.indexOf(c);
    if (i >= 0) this.list.splice(i, 1);
    const s = CREATURE_SPEC[c.kind];
    return { item: s.drop, count: s.dropCount };
  }
}

/** Compact network form: [id, kindIndex, x, y, z, yaw, hurt(0/1)] with 2-decimal precision. */
export const CREATURE_KINDS: CreatureKind[] = ['grazer', 'scuttler', 'stalker', 'warden'];
export type CreatureNet = [number, number, number, number, number, number, number];
export function creatureToNet(c: CreatureState): CreatureNet {
  const r = (n: number) => Math.round(n * 100) / 100;
  return [c.id, CREATURE_KINDS.indexOf(c.kind), r(c.body.x), r(c.body.y), r(c.body.z), r(c.yaw), c.hurtT > 0 ? 1 : 0];
}
