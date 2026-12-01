import * as THREE from 'three';

/**
 * Lightweight glowing effects (additive, unlit, pooled lifetimes) for abilities and combat.
 * Everything is simple geometry so it stays cheap on low-end GPUs — no post-processing.
 */
interface Fx { obj: THREE.Object3D; life: number; max: number; update: (k: number) => void }

export class Vfx {
  readonly group = new THREE.Group();
  private list: Fx[] = [];
  private ringGeo = new THREE.RingGeometry(0.85, 1, 48);
  private sphereGeo = new THREE.SphereGeometry(1, 20, 14);
  private boltGeo = new THREE.SphereGeometry(0.16, 8, 6);
  private bolts = new Map<number, THREE.Mesh>();
  private boltMat = new THREE.MeshBasicMaterial({ color: 0xff5a4a, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, fog: false });

  private mat(color: number, opacity = 0.8) {
    return new THREE.MeshBasicMaterial({ color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
  }

  private add(obj: THREE.Object3D, life: number, update: (k: number) => void) {
    this.group.add(obj);
    this.list.push({ obj, life, max: life, update });
  }

  /** Expanding ground ring (slam, pulse, warden shockwave). */
  ring(x: number, y: number, z: number, radius: number, color: number, life = 0.45) {
    const m = new THREE.Mesh(this.ringGeo, this.mat(color));
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, y + 0.15, z);
    this.add(m, life, (k) => { m.scale.setScalar(0.3 + radius * (1 - k)); (m.material as THREE.MeshBasicMaterial).opacity = k * 0.9; });
  }

  /** Expanding sphere burst. */
  burst(x: number, y: number, z: number, radius: number, color: number, life = 0.35) {
    const m = new THREE.Mesh(this.sphereGeo, this.mat(color, 0.3));
    m.position.set(x, y, z);
    // Big bursts are fainter so they never white-out the screen when the camera is inside them.
    const peak = radius > 3 ? 0.14 : 0.35;
    this.add(m, life, (k) => { m.scale.setScalar(0.2 + radius * (1 - k)); (m.material as THREE.MeshBasicMaterial).opacity = k * peak; });
  }

  /** Streak between two points (dash trail, blink, tracers). */
  streak(a: THREE.Vector3, b: THREE.Vector3, color: number, life = 0.3, width = 0.25) {
    const len = a.distanceTo(b);
    if (len < 0.01) return;
    const m = new THREE.Mesh(new THREE.BoxGeometry(width, width, len), this.mat(color, 0.7));
    m.position.copy(a).add(b).multiplyScalar(0.5);
    m.lookAt(b);
    this.add(m, life, (k) => { (m.material as THREE.MeshBasicMaterial).opacity = k * 0.7; m.scale.x = m.scale.y = k; });
  }

  private beamGeo = new THREE.CylinderGeometry(1, 1, 1, 6, 1, true).rotateX(Math.PI / 2);
  /**
   * Energy-weapon shot: a glowing bolt (white-hot core in a coloured sheath) that races to the target,
   * leaving a thin fading trail. Two meshes per shot, sharing one geometry.
   */
  beam(from: THREE.Vector3, dir: THREE.Vector3, dist: number, color: number, speed = 160, thick = 1) {
    if (dist < 0.3) return;
    const glow = new THREE.Mesh(this.beamGeo, this.mat(color, 0.85));
    const core = new THREE.Mesh(this.beamGeo, this.mat(0xffffff, 0.95));
    const trail = new THREE.Mesh(this.beamGeo, this.mat(color, 0.35));
    const boltLen = Math.min(2.2, dist);
    const look = from.clone().add(dir);
    for (const m of [glow, core, trail]) { m.position.copy(from); m.lookAt(look); }
    glow.scale.set(0.07 * thick, 0.07 * thick, boltLen);
    core.scale.set(0.025 * thick, 0.025 * thick, boltLen * 0.9);
    const travel = dist / speed;
    const life = travel + 0.16;
    const g = new THREE.Group();
    g.add(glow, core, trail);
    this.add(g, life, (k) => {
      const t = (1 - k) * life;
      const head = Math.min(dist, t * speed);
      const tail = Math.max(0, head - boltLen);
      const mid = from.clone().addScaledVector(dir, (head + tail) / 2);
      glow.position.copy(mid); core.position.copy(mid);
      glow.scale.z = core.scale.z = Math.max(0.01, head - tail);
      const vis = t <= travel ? 1 : Math.max(0, 1 - (t - travel) / 0.16);
      (glow.material as THREE.MeshBasicMaterial).opacity = 0.85 * vis;
      (core.material as THREE.MeshBasicMaterial).opacity = 0.95 * vis;
      trail.position.copy(from).addScaledVector(dir, head / 2);
      trail.scale.set(0.018 * thick, 0.018 * thick, Math.max(0.01, head));
      (trail.material as THREE.MeshBasicMaterial).opacity = 0.35 * k;
    });
  }

  private sparkGeo = new THREE.BoxGeometry(0.05, 0.05, 0.22);
  /** Impact: a spray of hot sparks thrown out of the surface, a flash and a small puff of smoke. */
  impact(x: number, y: number, z: number, color: number, smoke = true, n = 8) {
    const g = new THREE.Group();
    const parts: { m: THREE.Mesh; v: THREE.Vector3 }[] = [];
    const mat = this.mat(color, 1);
    for (let i = 0; i < n; i++) {
      const m = new THREE.Mesh(this.sparkGeo, mat);
      const v = new THREE.Vector3().randomDirection().multiplyScalar(2.5 + Math.random() * 4);
      v.y = Math.abs(v.y) + 1;
      m.position.set(x, y, z);
      parts.push({ m, v });
      g.add(m);
    }
    let last = 1;
    this.add(g, 0.4, (k) => {
      const dt = (last - k) * 0.4; last = k;
      for (const p of parts) {
        p.v.y -= 14 * dt;
        p.m.position.addScaledVector(p.v, dt);
        p.m.lookAt(p.m.position.x + p.v.x, p.m.position.y + p.v.y, p.m.position.z + p.v.z);
      }
      mat.opacity = k;
    });
    this.burst(x, y, z, 0.35, 0xffffff, 0.08);
    if (smoke) {
      const s = new THREE.Mesh(this.sphereGeo, new THREE.MeshLambertMaterial({ color: 0x6a6a70, transparent: true, opacity: 0.22, depthWrite: false }));
      s.position.set(x, y, z);
      this.add(s, 0.9, (k) => { s.scale.setScalar(0.15 + (1 - k) * 0.55); s.position.y = y + (1 - k) * 0.6; (s.material as THREE.MeshLambertMaterial).opacity = 0.22 * k; });
    }
  }

  /** Bubble that follows a target while `active()` returns true (barrier). */
  bubble(target: () => THREE.Vector3, color: number, active: () => boolean) {
    const m = new THREE.Mesh(this.sphereGeo, this.mat(color, 0.18));
    m.scale.set(0.9, 1.15, 0.9);
    this.add(m, 9999, () => {
      m.position.copy(target()).add(new THREE.Vector3(0, 0.95, 0));
      if (!active()) this.kill(m);
    });
  }

  private kill(obj: THREE.Object3D) {
    const f = this.list.find((x) => x.obj === obj);
    if (f) f.life = 0;
  }

  private boltMats = new Map<number, THREE.Material>();
  /** One shared material per bolt colour (drone red, trooper orange, juggernaut violet). */
  private boltMatFor(color: number) {
    let m = this.boltMats.get(color);
    if (!m) { m = new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(1.6) }); this.boltMats.set(color, m); }
    return m;
  }

  /** Enemy projectiles (positions from the sim or server). */
  syncBolts(list: { id: number; x: number; y: number; z: number; color?: number }[]) {
    const seen = new Set<number>();
    for (const p of list) {
      seen.add(p.id);
      let m = this.bolts.get(p.id);
      if (!m) { m = new THREE.Mesh(this.boltGeo, p.color ? this.boltMatFor(p.color) : this.boltMat); this.bolts.set(p.id, m); this.group.add(m); }
      m.position.set(p.x, p.y, p.z);
    }
    for (const [id, m] of this.bolts) if (!seen.has(id)) { this.group.remove(m); this.bolts.delete(id); }
  }

  update(dt: number) {
    for (let i = this.list.length - 1; i >= 0; i--) {
      const f = this.list[i];
      f.life -= dt;
      const k = Math.max(0, f.life / f.max);
      if (f.life <= 0) {
        this.group.remove(f.obj);
        const m = f.obj as THREE.Mesh;
        if (m.isMesh) {
          if (m.geometry !== this.ringGeo && m.geometry !== this.sphereGeo) m.geometry?.dispose();
          (m.material as THREE.Material)?.dispose();
        } else f.obj.traverse((o) => { if ((o as THREE.Mesh).isMesh) ((o as THREE.Mesh).material as THREE.Material).dispose(); });
        this.list.splice(i, 1);
      } else f.update(k);
    }
  }

  dispose() {
    for (const f of this.list) f.life = 0;
    this.update(0);
    this.ringGeo.dispose(); this.sphereGeo.dispose(); this.beamGeo.dispose(); this.sparkGeo.dispose(); this.boltGeo.dispose(); this.boltMat.dispose();
  }
}
