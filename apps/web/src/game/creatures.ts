import * as THREE from 'three';
import { PLANETS, type PlanetId } from '@galactic/shared';
import { moveBody, type Body, type World } from '@galactic/game-core';

export type CreatureKind = 'grazer' | 'scuttler';

export interface Creature {
  kind: CreatureKind;
  body: Body;
  mesh: THREE.Group;
  health: number;
  yaw: number;
  wanderT: number;
  fleeT: number;
  hurtT: number;
  attackCd: number;
  legs: THREE.Object3D[];
  phase: number;
}

const SPEC = {
  grazer: { health: 8, speed: 1.6, w: 0.9, h: 1.1, hostile: false, drop: 'ration' as const },
  scuttler: { health: 10, speed: 3.2, w: 0.8, h: 0.7, hostile: true, drop: 'star_crystal' as const },
};

function buildMesh(kind: CreatureKind): { group: THREE.Group; legs: THREE.Object3D[] } {
  const g = new THREE.Group();
  const legs: THREE.Object3D[] = [];
  const mat = (c: number) => new THREE.MeshLambertMaterial({ color: c });
  if (kind === 'grazer') {
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.6, 1.2), mat(0xc8b48a));
    body.position.y = 0.75;
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.5, 0.5), mat(0xa89468));
    head.position.set(0, 1.0, -0.75);
    const eye = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.1, 0.1), new THREE.MeshBasicMaterial({ color: 0x202020 }));
    eye.position.set(0, 0.08, -0.2);
    head.add(eye);
    const horn = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.3, 0.08), mat(0x6fd0ff));
    horn.position.set(0, 0.35, 0);
    head.add(horn);
    g.add(body, head);
    for (const [x, z] of [[-0.28, -0.4], [0.28, -0.4], [-0.28, 0.4], [0.28, 0.4]]) {
      const lg = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.45, 0.2).translate(0, -0.225, 0), mat(0x7a6a48));
      lg.position.set(x, 0.45, z);
      legs.push(lg);
      g.add(lg);
    }
  } else {
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.35, 0.9), mat(0x3a2a4a));
    body.position.y = 0.45;
    const shell = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.15, 0.7), mat(0x7a3ac0));
    shell.position.y = 0.7;
    const eyes = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.1, 0.05), new THREE.MeshBasicMaterial({ color: 0xff4a3a }));
    eyes.position.set(0, 0.5, -0.46);
    g.add(body, shell, eyes);
    for (let i = 0; i < 6; i++) {
      const side = i < 3 ? -1 : 1;
      const lg = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.08, 0.08).translate(side * 0.2, 0, 0), mat(0x2a1a3a));
      lg.position.set(side * 0.4, 0.35, -0.3 + (i % 3) * 0.3);
      legs.push(lg);
      g.add(lg);
    }
  }
  g.traverse((o) => { if (o instanceof THREE.Mesh) o.castShadow = true; });
  return { group: g, legs };
}

/**
 * Lightweight creature simulation for single-player. Capped per quality preset; despawns far
 * away. Grazers wander and flee; scuttlers hunt the player at night on hostile worlds.
 */
export class CreatureSystem {
  readonly group = new THREE.Group();
  readonly list: Creature[] = [];
  private spawnT = 0;

  constructor(private world: World, private planet: PlanetId, public max: number) {}

  update(dt: number, player: { x: number; y: number; z: number }, isNight: boolean, onAttack: (dmg: number) => void, peaceful: boolean) {
    const kind = PLANETS[this.planet].creature;
    this.spawnT -= dt;
    if (kind !== 'none' && this.spawnT <= 0 && this.list.length < this.max) {
      this.spawnT = 3;
      if (kind === 'grazer') this.trySpawn('grazer', player);
      else if (isNight || Math.random() < 0.3) this.trySpawn('scuttler', player);
      if (this.planet === 'glacius' && isNight && !peaceful && Math.random() < 0.3) this.trySpawn('scuttler', player);
    }
    for (let i = this.list.length - 1; i >= 0; i--) {
      const c = this.list[i];
      const spec = SPEC[c.kind];
      const dx = player.x - c.body.x, dz = player.z - c.body.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 70 || c.health <= 0 || (c.kind === 'scuttler' && peaceful)) { this.remove(i); continue; }
      const chunkLoaded = this.world.getBlock(Math.floor(c.body.x), 1, Math.floor(c.body.z)) !== -1;
      if (!chunkLoaded) continue;
      c.wanderT -= dt; c.fleeT -= dt; c.hurtT -= dt; c.attackCd -= dt;
      let speed: number;
      if (spec.hostile && (isNight || c.hurtT > -5) && dist < 18 && !peaceful) {
        c.yaw = Math.atan2(-dx, -dz);
        speed = spec.speed;
        if (dist < 1.2 && Math.abs(player.y - c.body.y) < 1.8 && c.attackCd <= 0) { c.attackCd = 1.2; onAttack(2); }
      } else if (c.fleeT > 0) {
        c.yaw = Math.atan2(dx, dz);
        speed = spec.speed * 2.2;
      } else {
        if (c.wanderT <= 0) { c.wanderT = 2 + Math.random() * 4; c.yaw += (Math.random() - 0.5) * 2.5; }
        speed = c.wanderT > 1.5 ? spec.speed * 0.6 : 0;
      }
      c.body.vx = -Math.sin(c.yaw) * speed;
      c.body.vz = -Math.cos(c.yaw) * speed;
      c.body.vy -= 26 * dt;
      const wasX = c.body.x, wasZ = c.body.z;
      moveBody(c.body, dt, (x, y, z) => this.world.solidAt(x, y, z), { width: spec.w, height: spec.h, stepUp: true });
      if (speed > 0 && c.body.onGround && Math.hypot(c.body.x - wasX, c.body.z - wasZ) < speed * dt * 0.3) c.body.vy = 7;
      c.mesh.position.set(c.body.x, c.body.y, c.body.z);
      c.mesh.rotation.y = c.yaw;
      c.phase += dt * speed * 3;
      c.legs.forEach((l, k) => { l.rotation.x = Math.sin(c.phase + k * Math.PI) * 0.5; });
      c.mesh.scale.setScalar(c.hurtT > 0.75 ? 1.1 : 1);
    }
  }

  private trySpawn(kind: CreatureKind, player: { x: number; z: number }) {
    const a = Math.random() * Math.PI * 2;
    const r = 18 + Math.random() * 14;
    const x = Math.floor(player.x + Math.cos(a) * r), z = Math.floor(player.z + Math.sin(a) * r);
    const y = this.world.surfaceY(x, z);
    if (y < 0 || this.world.getBlock(x, y - 1, z) === 5 /* water */) return;
    const { group, legs } = buildMesh(kind);
    const c: Creature = {
      kind, mesh: group, legs, health: SPEC[kind].health, yaw: Math.random() * 6, wanderT: 0, fleeT: 0, hurtT: 0, attackCd: 0, phase: 0,
      body: { x: x + 0.5, y: y + 0.1, z: z + 0.5, vx: 0, vy: 0, vz: 0, onGround: false },
    };
    group.position.set(c.body.x, c.body.y, c.body.z);
    this.group.add(group);
    this.list.push(c);
  }

  /** Ray vs creature AABBs; returns nearest hit within maxDist. */
  raycast(origin: THREE.Vector3, dir: THREE.Vector3, maxDist: number): { creature: Creature; distance: number } | null {
    let best: { creature: Creature; distance: number } | null = null;
    const ray = new THREE.Ray(origin, dir);
    const box = new THREE.Box3();
    const hit = new THREE.Vector3();
    for (const c of this.list) {
      const s = SPEC[c.kind];
      box.min.set(c.body.x - s.w / 2, c.body.y, c.body.z - s.w / 2);
      box.max.set(c.body.x + s.w / 2, c.body.y + s.h, c.body.z + s.w / 2);
      if (ray.intersectBox(box, hit)) {
        const d = hit.distanceTo(origin);
        if (d <= maxDist && (!best || d < best.distance)) best = { creature: c, distance: d };
      }
    }
    return best;
  }

  /** Returns the drop item if killed. */
  damage(c: Creature, dmg: number, fromX: number, fromZ: number): string | null {
    c.health -= dmg;
    c.hurtT = 1;
    c.fleeT = 4;
    const dx = c.body.x - fromX, dz = c.body.z - fromZ, d = Math.hypot(dx, dz) || 1;
    c.body.vx += (dx / d) * 6; c.body.vz += (dz / d) * 6; c.body.vy = 5;
    if (c.health <= 0) return SPEC[c.kind].drop;
    return null;
  }

  private remove(i: number) {
    const c = this.list[i];
    this.group.remove(c.mesh);
    c.mesh.traverse((o) => { if (o instanceof THREE.Mesh) { o.geometry.dispose(); (o.material as THREE.Material).dispose(); } });
    this.list.splice(i, 1);
  }

  dispose() {
    while (this.list.length) this.remove(this.list.length - 1);
  }
}
