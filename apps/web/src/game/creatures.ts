import * as THREE from 'three';
import { CREATURE_SPEC, type CreatureKind } from '@galactic/game-core';

/** Render-side view of a creature (from the local sim or a server snapshot). */
export interface CreatureVisual { id: number; kind: CreatureKind; x: number; y: number; z: number; yaw: number; hurt: boolean; flags?: number }

interface Entry { group: THREE.Group; legs: THREE.Object3D[]; phase: number; target: THREE.Vector3; yaw: number; last: THREE.Vector3; seen: number; glow?: THREE.MeshBasicMaterial; kind: CreatureKind; flags: number }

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
  } else if (kind === 'scuttler') {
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
  } else if (kind === 'drone') {
    // Hovering gun drone: body, ring of rotor pods, red sensor eye, glowing undercarriage.
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.35, 0.7), mat(0x3a3f50));
    body.position.y = 0.3;
    const eye = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.12, 0.05), new THREE.MeshBasicMaterial({ color: 0xff3a3a }));
    eye.position.set(0, 0.32, -0.37);
    const under = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.06, 0.4), new THREE.MeshBasicMaterial({ color: 0xff6a4a }));
    under.position.y = 0.1;
    const gun = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.4), mat(0x22252f));
    gun.position.set(0, 0.18, -0.3);
    g.add(body, eye, under, gun);
    for (const [x, z] of [[-0.45, -0.45], [0.45, -0.45], [-0.45, 0.45], [0.45, 0.45]]) {
      const pod = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.06, 0.3), mat(0x5a6070));
      pod.position.set(x, 0.42, z);
      legs.push(pod);
      g.add(pod);
    }
  } else if (kind === 'brute') {
    // Heavy armoured charger with a glowing core that flares when it winds up.
    const core = new THREE.MeshBasicMaterial({ color: 0xff8a3a });
    const torso = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.9, 0.8), mat(0x4a3a34));
    torso.position.y = 1.35;
    const plate = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.5, 0.2), mat(0x2a2d38));
    plate.position.set(0, 1.45, -0.45);
    const c = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.3, 0.05), core);
    c.position.set(0, 1.45, -0.56);
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.4, 0.5), mat(0x2a2d38));
    head.position.set(0, 1.98, -0.2);
    g.add(torso, plate, c, head);
    for (const x of [-0.35, 0.35]) {
      const lg = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.9, 0.4).translate(0, -0.45, 0), mat(0x2a2d38));
      lg.position.set(x, 0.9, 0);
      legs.push(lg);
      g.add(lg);
    }
    for (const x of [-0.75, 0.75]) {
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.4, 1.1, 0.45).translate(0, -0.5, 0), mat(0x4a3a34));
      arm.position.set(x, 1.75, 0);
      legs.push(arm);
      g.add(arm);
    }
    g.userData.glow = core;
  } else if (kind === 'warden') {
    // Boss: hulking crystal golem.
    const crystal = new THREE.MeshBasicMaterial({ color: 0x58e0ff });
    const body = new THREE.Mesh(new THREE.BoxGeometry(1.5, 1.4, 1.0), mat(0x3a4a5c));
    body.position.y = 1.5;
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.7, 0.8), mat(0x2c3a4a));
    head.position.y = 2.5;
    const eye = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.12, 0.05), crystal);
    eye.position.set(0, 0.05, -0.42);
    head.add(eye);
    g.add(body, head);
    for (const [x, y, z, s] of [[-0.5, 2.3, 0.2, 0.5], [0.45, 2.4, 0.1, 0.6], [0, 2.4, 0.4, 0.45], [-0.2, 2.1, 0.5, 0.35]]) {
      const spike = new THREE.Mesh(new THREE.BoxGeometry(0.22, s, 0.22), crystal);
      spike.position.set(x, y + s / 2, z);
      spike.rotation.z = x * 0.4;
      g.add(spike);
    }
    for (const x of [-0.45, 0.45]) {
      const lg = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.85, 0.5).translate(0, -0.42, 0), mat(0x26323e));
      lg.position.set(x, 0.85, 0);
      legs.push(lg);
      g.add(lg);
    }
    for (const x of [-0.95, 0.95]) {
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.4, 1.3, 0.45).translate(0, -0.6, 0), mat(0x3a4a5c));
      arm.position.set(x, 2.1, 0);
      legs.push(arm);
      g.add(arm);
    }
  } else {
    // Stalker: tall, thin night hunter with glowing eyes.
    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.8, 0.35), mat(0x1c1f2a));
    torso.position.y = 1.25;
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.4, 0.45), mat(0x252a38));
    head.position.y = 1.85;
    const eyes = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.07, 0.05), new THREE.MeshBasicMaterial({ color: 0x5cffc8 }));
    eyes.position.set(0, 0.03, -0.24);
    head.add(eyes);
    g.add(torso, head);
    for (const x of [-0.14, 0.14]) {
      const lg = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.85, 0.16).translate(0, -0.425, 0), mat(0x14161e));
      lg.position.set(x, 0.85, 0);
      legs.push(lg);
      g.add(lg);
    }
    for (const x of [-0.34, 0.34]) {
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.9, 0.12).translate(0, -0.45, 0), mat(0x1c1f2a));
      arm.position.set(x, 1.6, 0);
      legs.push(arm);
      g.add(arm);
    }
  }
  g.traverse((o) => { if (o instanceof THREE.Mesh) o.castShadow = true; });
  return { group: g, legs };
}

export class CreatureView {
  readonly group = new THREE.Group();
  private entries = new Map<number, Entry>();
  /** Latest states by id (also used for client-side aiming). */
  states: CreatureVisual[] = [];

  /** Replace the known states (call when a new snapshot/sim step arrives). */
  set(states: CreatureVisual[]) {
    this.states = states;
    const now = performance.now();
    for (const s of states) {
      let e = this.entries.get(s.id);
      if (!e) {
        const { group, legs } = buildMesh(s.kind);
        group.position.set(s.x, s.y, s.z);
        e = { group, legs, phase: 0, target: new THREE.Vector3(s.x, s.y, s.z), yaw: s.yaw, last: new THREE.Vector3(s.x, s.y, s.z), seen: now, glow: group.userData.glow, kind: s.kind, flags: 0 };
        this.entries.set(s.id, e);
        this.group.add(group);
      }
      e.target.set(s.x, s.y, s.z);
      e.yaw = s.yaw;
      e.seen = now;
      e.group.scale.setScalar(s.hurt ? 1.12 : 1);
      e.flags = s.flags ?? 0;
    }
    for (const [id, e] of this.entries) if (e.seen !== now) this.remove(id);
  }

  /** Smoothly move meshes toward their latest state; `snap` for locally simulated creatures. */
  update(dt: number, snap: boolean) {
    for (const e of this.entries.values()) {
      if (snap) e.group.position.copy(e.target);
      else e.group.position.lerp(e.target, Math.min(1, dt * 12));
      let dy = e.yaw - e.group.rotation.y;
      dy = Math.atan2(Math.sin(dy), Math.cos(dy));
      e.group.rotation.y += dy * Math.min(1, dt * 10);
      const speed = e.group.position.distanceTo(e.last) / Math.max(dt, 1e-3);
      e.last.copy(e.group.position);
      e.phase += dt * Math.min(speed, 8) * 3;
      if (e.kind === 'drone') {
        e.legs.forEach((l, k) => { l.rotation.y += dt * (14 + k); });
        e.group.position.y += Math.sin(performance.now() / 300 + e.phase) * 0.003;
      } else e.legs.forEach((l, k) => { l.rotation.x = Math.sin(e.phase + k * Math.PI) * 0.5; });
      // Brute telegraph: core flares and the body crouches while winding up; dims when stunned.
      if (e.glow) {
        const wind = (e.flags & 2) !== 0, stun = (e.flags & 8) !== 0, charge = (e.flags & 4) !== 0;
        e.glow.color.setHex(wind ? (Math.floor(performance.now() / 80) % 2 ? 0xffffff : 0xff3a1a) : stun ? 0x404040 : charge ? 0xff3a1a : 0xff8a3a);
        e.group.rotation.x = wind ? 0.15 : charge ? 0.3 : 0;
      }
    }
  }

  /** Ray vs creature boxes using the rendered states. */
  raycast(origin: THREE.Vector3, dir: THREE.Vector3, maxDist: number): { id: number; distance: number } | null {
    const ray = new THREE.Ray(origin, dir);
    const box = new THREE.Box3();
    const hit = new THREE.Vector3();
    let best: { id: number; distance: number } | null = null;
    for (const s of this.states) {
      const e = this.entries.get(s.id);
      const p = e ? e.group.position : new THREE.Vector3(s.x, s.y, s.z);
      const spec = CREATURE_SPEC[s.kind];
      box.min.set(p.x - spec.w / 2, p.y, p.z - spec.w / 2);
      box.max.set(p.x + spec.w / 2, p.y + spec.h, p.z + spec.w / 2);
      if (ray.intersectBox(box, hit)) {
        const d = hit.distanceTo(origin);
        if (d <= maxDist && (!best || d < best.distance)) best = { id: s.id, distance: d };
      }
    }
    return best;
  }

  private remove(id: number) {
    const e = this.entries.get(id);
    if (!e) return;
    this.group.remove(e.group);
    e.group.traverse((o) => { if (o instanceof THREE.Mesh) { o.geometry.dispose(); (o.material as THREE.Material).dispose(); } });
    this.entries.delete(id);
  }

  dispose() {
    for (const id of [...this.entries.keys()]) this.remove(id);
  }
}
