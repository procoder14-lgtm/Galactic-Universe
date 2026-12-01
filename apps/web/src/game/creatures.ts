import * as THREE from 'three';
import { CREATURE_SPEC, MACHINE_KINDS, type CreatureKind } from '@galactic/game-core';
import { animate, F, type AnimState } from './creatures/animate';
import { buildModel, type Archetype } from './creatures/models';
import { createRig, disposeRig, type Rig } from './creatures/rig';

/** Render-side view of a creature (from the local sim or a server snapshot). */
export interface CreatureVisual {
  id: number; kind: CreatureKind; x: number; y: number; z: number; yaw: number; hurt: boolean;
  flags?: number;
  /** health 0–100 % */
  hp?: number;
  variant?: number;
}

export type CreatureSoundEvent = 'step' | 'attack' | 'hurt' | 'death' | 'idle' | 'alert';

interface Entry {
  rig: Rig; arch: Archetype; kind: CreatureKind; variant: number;
  target: THREE.Vector3; yaw: number; last: THREE.Vector3; seen: number;
  speed: number; phase: number; flags: number; prevFlags: number;
  attack: number; hurt: number; hp: number;
  lookYaw: number; lookPitch: number; turn: number; lastYaw: number; vy: number;
  idleT: number; seed: number; frame: number; acc: number;
  bar: THREE.Sprite | null; barT: number; barHp: number;
}

interface Dying { e: Entry; t: number; machine: boolean }

const GAIT: Record<Archetype, number> = { quad: 3.2, hexapod: 4, biped: 2.7, golem: 2.1, hover: 0, roller: 0, treads: 2, manta: 0, fish: 0, hopper: 2.4 };
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/**
 * Draws creatures, mobs and droids: individual voxel models, procedural animation (gaits, idles,
 * eating, sleeping, attacks, hit reactions, looking at you and at each other), health bars and damage
 * numbers, death animations, and sound cues. Distant creatures animate less often (animation LOD).
 */
export class CreatureView {
  readonly group = new THREE.Group();
  private entries = new Map<number, Entry>();
  private dying: Dying[] = [];
  private popups: { s: THREE.Sprite; t: number }[] = [];
  /** Latest states by id (also used for client-side aiming). */
  states: CreatureVisual[] = [];
  /** Sound hook (set by the game): what happened, to which kind, how far from the listener. */
  onSound?: (kind: CreatureKind, ev: CreatureSoundEvent, dist: number) => void;
  private viewer = new THREE.Vector3();

  /** Replace the known states (call when a new snapshot/sim step arrives). */
  set(states: CreatureVisual[]) {
    this.states = states;
    const now = performance.now();
    for (const s of states) {
      let e = this.entries.get(s.id);
      const variant = s.variant ?? 0;
      if (!e || e.kind !== s.kind || e.variant !== variant) {
        if (e) this.remove(s.id);
        const model = buildModel(s.kind, variant);
        const rig = createRig(model, `${s.kind}:${variant}`);
        rig.root.position.set(s.x, s.y, s.z);
        rig.root.rotation.y = s.yaw;
        e = {
          rig, arch: model.arch, kind: s.kind, variant,
          target: new THREE.Vector3(s.x, s.y, s.z), yaw: s.yaw, last: new THREE.Vector3(s.x, s.y, s.z), seen: now,
          speed: 0, phase: Math.random() * 6, flags: 0, prevFlags: 0, attack: 0, hurt: 0, hp: s.hp ?? 100,
          lookYaw: 0, lookPitch: 0, turn: 0, lastYaw: s.yaw, vy: 0, idleT: 5 + Math.random() * 15, seed: (s.id * 1.618) % 10, frame: s.id, acc: 0,
          bar: null, barT: 0, barHp: -1,
        };
        this.entries.set(s.id, e);
        this.group.add(rig.root);
      }
      e.target.set(s.x, s.y, s.z);
      e.yaw = s.yaw;
      e.seen = now;
      e.flags = (s.flags ?? 0) | (s.hurt ? F.HURT : 0);
      const hp = s.hp ?? 100;
      if (hp < e.hp - 0.5) this.hit(e, e.hp - hp);
      e.hp = hp;
    }
    for (const [id, e] of this.entries) if (e.seen !== now) this.remove(id);
  }

  /** Damage taken: flinch, sound, floating number, health bar. */
  private hit(e: Entry, pct: number) {
    e.hurt = 1;
    e.barT = 4;
    const dmg = Math.max(1, Math.round((pct / 100) * CREATURE_SPEC[e.kind].health));
    this.popup(e, `-${dmg}`);
    this.onSound?.(e.kind, 'hurt', e.rig.root.position.distanceTo(this.viewer));
  }

  /** A creature died: play its death animation instead of vanishing. */
  kill(id: number) {
    const e = this.entries.get(id);
    if (!e) return;
    this.entries.delete(id);
    e.bar?.removeFromParent();
    this.dying.push({ e, t: 0, machine: MACHINE_KINDS.has(e.kind) });
    this.onSound?.(e.kind, 'death', e.rig.root.position.distanceTo(this.viewer));
  }

  /** Smoothly move meshes toward their latest state and animate them; `snap` for locally simulated creatures. */
  update(dt: number, snap: boolean, viewer?: THREE.Vector3) {
    if (viewer) this.viewer.copy(viewer);
    const t = performance.now() / 1000;
    for (const e of this.entries.values()) {
      const root = e.rig.root;
      const prevY = root.position.y;
      if (snap) root.position.copy(e.target);
      else root.position.lerp(e.target, Math.min(1, dt * 12));
      let dy = wrap(e.yaw - root.rotation.y);
      root.rotation.y += dy * Math.min(1, dt * 10);
      dy = wrap(root.rotation.y - e.lastYaw);
      e.turn += (dy / Math.max(dt, 1e-3) - e.turn) * Math.min(1, dt * 6);
      e.lastYaw = root.rotation.y;
      const moved = Math.hypot(root.position.x - e.last.x, root.position.z - e.last.z);
      e.speed += (Math.min(moved / Math.max(dt, 1e-3), 12) - e.speed) * Math.min(1, dt * 8);
      e.vy = (root.position.y - prevY) / Math.max(dt, 1e-3);
      e.last.copy(root.position);
      const prevPhase = e.phase;
      e.phase += dt * e.speed * GAIT[e.arch];
      e.attack = Math.max(0, e.attack - dt / 0.45);
      e.hurt = Math.max(0, e.hurt - dt * 2.5);
      const dist = root.position.distanceTo(this.viewer);

      // Rising edges of simulation flags → animation + sound cues.
      const rise = (b: number) => (e.flags & b) !== 0 && (e.prevFlags & b) === 0;
      if (rise(F.ATTACK)) { e.attack = 1; if (dist < 28) this.onSound?.(e.kind, 'attack', dist); }
      if (rise(F.HURT) && e.hurt < 0.5) e.hurt = 1;
      if (rise(F.ENGAGED) && dist < 30) this.onSound?.(e.kind, 'alert', dist);
      e.prevFlags = e.flags;
      // Footsteps (one per stride) and idle vocalisations, only when close.
      if (dist < 14 && e.speed > 0.8 && GAIT[e.arch] > 0 && Math.floor(prevPhase / Math.PI) !== Math.floor(e.phase / Math.PI)) this.onSound?.(e.kind, 'step', dist);
      e.idleT -= dt;
      if (e.idleT <= 0) { e.idleT = 8 + Math.random() * 16; if (dist < 22 && (e.flags & F.SLEEP) === 0) this.onSound?.(e.kind, 'idle', dist); }

      // Where to look: at you if you're close, else at another nearby creature, else glance around.
      let lookYaw = Math.sin(t * 0.4 + e.seed) * 0.5, lookPitch = 0;
      const target = dist < 10 ? this.viewer : this.nearestOther(e, 6);
      if (target) {
        const want = Math.atan2(-(target.x - root.position.x), -(target.z - root.position.z));
        lookYaw = Math.max(-1.1, Math.min(1.1, wrap(want - root.rotation.y)));
        const h = CREATURE_SPEC[e.kind].h;
        lookPitch = Math.max(-0.5, Math.min(0.5, Math.atan2((target.y + (target === this.viewer ? 0 : 0.5)) - (root.position.y + h * 0.85), Math.max(1, Math.hypot(target.x - root.position.x, target.z - root.position.z))) * 0.8));
      }
      e.lookYaw += (lookYaw - e.lookYaw) * Math.min(1, dt * 4);
      e.lookPitch += (lookPitch - e.lookPitch) * Math.min(1, dt * 4);

      // Animation LOD: far creatures animate every 2nd/4th frame.
      e.frame++;
      e.acc += dt;
      const every = dist > 48 ? 4 : dist > 26 ? 2 : 1;
      if (e.frame % every === 0) {
        const s: AnimState = {
          kind: e.kind, t, dt: e.acc, speed: e.speed, phase: e.phase, flags: e.flags, attack: e.attack, hurt: e.hurt,
          lookYaw: e.lookYaw, lookPitch: e.lookPitch, turn: e.turn, airborne: Math.abs(e.vy) > 2.5 && e.arch !== 'hover' && e.arch !== 'manta', seed: e.seed,
        };
        animate(e.rig, e.arch, s);
        e.acc = 0;
      }
      this.updateBar(e, dt);
    }
    this.updateDying(dt);
    this.updatePopups(dt);
  }

  private nearestOther(e: Entry, r: number): THREE.Vector3 | null {
    let best: THREE.Vector3 | null = null, bd = r;
    for (const o of this.entries.values()) {
      if (o === e) continue;
      const d = o.rig.root.position.distanceTo(e.rig.root.position);
      if (d < bd) { bd = d; best = o.rig.root.position; }
    }
    return best;
  }

  // ── health bars & damage numbers ──
  private updateBar(e: Entry, dt: number) {
    e.barT -= dt;
    const show = e.hp < 100 && (e.barT > 0 || (e.kind === 'warden' && (e.flags & F.ENGAGED) !== 0));
    if (!show) { if (e.bar) e.bar.visible = false; return; }
    if (!e.bar) {
      const cv = document.createElement('canvas');
      cv.width = 64; cv.height = 8;
      const mat = new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(cv), depthTest: false, transparent: true, toneMapped: false });
      e.bar = new THREE.Sprite(mat);
      e.bar.scale.set(1.1, 0.14, 1);
      e.bar.renderOrder = 20;
      e.bar.userData.canvas = cv;
      e.rig.root.add(e.bar);
      e.bar.position.y = CREATURE_SPEC[e.kind].h + 0.35;
    }
    e.bar.visible = true;
    if (Math.round(e.hp) !== e.barHp) {
      e.barHp = Math.round(e.hp);
      const cv = e.bar.userData.canvas as HTMLCanvasElement;
      const g = cv.getContext('2d')!;
      g.fillStyle = 'rgba(0,0,0,0.65)'; g.fillRect(0, 0, 64, 8);
      const hostile = CREATURE_SPEC[e.kind].hostile;
      g.fillStyle = (e.flags & F.OWNED) ? '#58e0ff' : hostile ? (e.hp > 50 ? '#ff6a4a' : '#ff3a3a') : '#7cf07c';
      g.fillRect(1, 1, Math.max(0, Math.round(62 * e.hp / 100)), 6);
      (e.bar.material.map as THREE.CanvasTexture).needsUpdate = true;
    }
  }

  private popup(e: Entry, text: string) {
    const cv = document.createElement('canvas');
    cv.width = 64; cv.height = 32;
    const g = cv.getContext('2d')!;
    g.font = 'bold 22px system-ui, sans-serif';
    g.textAlign = 'center';
    g.lineWidth = 4;
    g.strokeStyle = 'rgba(0,0,0,0.8)';
    g.strokeText(text, 32, 24);
    g.fillStyle = MACHINE_KINDS.has(e.kind) ? '#ffd04a' : '#ffffff';
    g.fillText(text, 32, 24);
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(cv), depthTest: false, transparent: true, toneMapped: false }));
    s.scale.set(0.8, 0.4, 1);
    s.renderOrder = 21;
    s.position.copy(e.rig.root.position);
    s.position.y += CREATURE_SPEC[e.kind].h + 0.6;
    s.position.x += (Math.random() - 0.5) * 0.4;
    this.group.add(s);
    this.popups.push({ s, t: 0 });
    if (this.popups.length > 12) this.dropPopup(0);
  }

  private dropPopup(i: number) {
    const p = this.popups[i];
    this.group.remove(p.s);
    p.s.material.map?.dispose();
    p.s.material.dispose();
    this.popups.splice(i, 1);
  }

  private updatePopups(dt: number) {
    for (let i = this.popups.length - 1; i >= 0; i--) {
      const p = this.popups[i];
      p.t += dt;
      p.s.position.y += dt * 1.2;
      p.s.material.opacity = Math.max(0, 1 - p.t / 0.9);
      if (p.t > 0.9) this.dropPopup(i);
    }
  }

  // ── death animations ──
  private updateDying(dt: number) {
    for (let i = this.dying.length - 1; i >= 0; i--) {
      const d = this.dying[i];
      d.t += dt;
      const root = d.e.rig.root;
      const k = Math.min(1, d.t / 0.45);
      const ease = k * k * (3 - 2 * k);
      if (d.machine) {
        // Machines spark, jolt, then slump forward and power down.
        root.rotation.x = ease * 0.9;
        root.position.x += (Math.random() - 0.5) * 0.02 * (1 - k);
        d.e.rig.glow.color.setScalar(d.t < 0.6 ? (Math.floor(d.t * 20) % 2 ? 1.5 : 0.2) : Math.max(0, 1 - (d.t - 0.6) * 2));
      } else {
        // Creatures tip over and sink.
        root.rotation.z = ease * 1.45;
        root.position.y -= dt * 0.25 * k;
      }
      d.e.rig.lam.emissive.setRGB(0.4 * (1 - k), 0.05, 0.03);
      if (d.t > 0.9) root.scale.setScalar(Math.max(0.01, 1 - (d.t - 0.9) / 0.4));
      if (d.t > 1.3) {
        this.group.remove(root);
        disposeRig(d.e.rig);
        this.dying.splice(i, 1);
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
      if (!e) continue;
      const p = e.rig.root.position;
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

  /** Position of a creature's mesh (for effects). */
  position(id: number): THREE.Vector3 | null {
    return this.entries.get(id)?.rig.root.position ?? null;
  }

  private remove(id: number) {
    const e = this.entries.get(id);
    if (!e) return;
    this.group.remove(e.rig.root);
    if (e.bar) { e.bar.material.map?.dispose(); e.bar.material.dispose(); }
    disposeRig(e.rig);
    this.entries.delete(id);
  }

  dispose() {
    for (const id of [...this.entries.keys()]) this.remove(id);
    for (const d of this.dying) { this.group.remove(d.e.rig.root); disposeRig(d.e.rig); }
    this.dying = [];
    while (this.popups.length) this.dropPopup(0);
  }
}
