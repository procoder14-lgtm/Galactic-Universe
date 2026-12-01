import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * Ambient sky traffic: a huge capital ship that drifts slowly across the sky now and then, and small flights
 * of fighters that streak past. Purely decorative (no gameplay, not networked). All designs are original:
 * the "Bastion" carrier is a long armoured spine with a split prow, dorsal command towers and a three-engine
 * stern; the "Dart" fighter is a slim pod with forward-swept blade wings.
 * Each model is merged into one lit mesh plus one glow mesh, so the whole system is a few draw calls.
 */

type Part = [w: number, h: number, d: number, x: number, y: number, z: number, color: number];

const HAZE = new THREE.Color(0xa8bcd4);
/** Merge boxes into one geometry with per-vertex colour. `shade` bakes simple top-lit face shading and a
 *  little blue atmospheric haze, so far-off ships read well with an unlit material (no dependence on scene lights). */
function merged(parts: Part[], shade = false): THREE.BufferGeometry {
  const geos = parts.map(([w, h, d, x, y, z, hex]) => {
    const b = new THREE.BoxGeometry(w, h, d).toNonIndexed();
    b.translate(x, y, z);
    const col = new THREE.Color(hex);
    const n = b.getAttribute('position').count;
    const nor = b.getAttribute('normal');
    const arr = new Float32Array(n * 3);
    const c = new THREE.Color();
    for (let i = 0; i < n; i++) {
      c.copy(col);
      if (shade) {
        const ny = nor.getY(i), nx = nor.getX(i);
        c.multiplyScalar(ny > 0.5 ? 1.05 : ny < -0.5 ? 0.5 : nx > 0.5 ? 0.82 : nx < -0.5 ? 0.7 : 0.76).lerp(HAZE, 0.22);
      }
      arr.set([c.r, c.g, c.b], i * 3);
    }
    b.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    b.deleteAttribute('uv');
    return b;
  });
  const g = mergeGeometries(geos)!;
  for (const x of geos) x.dispose();
  return g;
}

/** Bastion-class carrier, ~110 blocks long, nose toward −Z. */
function carrierParts(): { hull: Part[]; glow: Part[] } {
  const A = 0x8a929e, B = 0x6c7482, C = 0x4a505c, D = 0xa8b0bc;
  const hull: Part[] = [
    // Spine and armoured belly, stepped toward the stern.
    [14, 8, 70, 0, 0, 0, A], [20, 6, 40, 0, -5, 12, B], [26, 10, 22, 0, 1, 34, A],
    [10, 6, 30, 0, 6, 10, D],
    // Split prow: two long forward prongs with a gap between them.
    [5, 6, 34, -6, 0, -50, A], [5, 6, 34, 6, 0, -50, A], [3, 3, 8, -6, 0, -70, B], [3, 3, 8, 6, 0, -70, B],
    [16, 4, 6, 0, -1, -33, C],
    // Flank armour plates and hangar bays.
    [3, 6, 50, -9, -1, 4, B], [3, 6, 50, 9, -1, 4, B], [1, 3, 14, -10.6, -2, -6, C], [1, 3, 14, 10.6, -2, -6, C],
    // Dorsal command towers and sensor masts.
    [8, 7, 10, 0, 12, 22, D], [12, 3, 4, 0, 16, 20, A], [2, 9, 2, -4, 17, 25, C], [2, 6, 2, 4, 16, 25, C],
    [6, 4, 8, 0, 9, -8, D], [4, 3, 4, 0, 12, -8, A],
    // Turret blisters along the spine.
    ...[-24, -12, 0, 14].flatMap((z): Part[] => [[3, 2, 3, -5, 4.5, z, C], [3, 2, 3, 5, 4.5, z, C]]),
    // Engine block.
    [24, 12, 8, 0, 0, 47, C],
  ];
  const glow: Part[] = [
    [6, 6, 1, -8, 0, 51.2, 0x7cd8ff], [7, 7, 1, 0, 0, 51.2, 0x9ae8ff], [6, 6, 1, 8, 0, 51.2, 0x7cd8ff],
    // Window strips and running lights.
    [0.6, 0.6, 40, -7.2, 2, 0, 0xffe0a0], [0.6, 0.6, 40, 7.2, 2, 0, 0xffe0a0],
    [8.2, 0.8, 0.6, 0, 13, 16.8, 0xffe8b0], [1, 1, 1, -6, 3.6, -67, 0xff4040], [1, 1, 1, 6, 3.6, -67, 0x40ff70],
  ];
  return { hull, glow };
}

/** Dart fighter, ~4 blocks, nose toward −Z. */
function fighterParts(): { hull: Part[]; glow: Part[] } {
  const A = 0x9aa2b0, C = 0x3a404c, R = 0xb04030;
  const hull: Part[] = [
    [0.9, 0.7, 3.2, 0, 0, 0, A], [0.6, 0.5, 0.9, 0, 0.1, -1.9, C],
    [3.6, 0.12, 1.0, 0, 0, 0.3, A], [0.4, 0.14, 1.4, -1.7, 0, -0.3, R], [0.4, 0.14, 1.4, 1.7, 0, -0.3, R],
    [0.1, 0.7, 0.8, 0, 0.5, 1.2, C],
  ];
  const glow: Part[] = [[0.5, 0.4, 0.2, 0, 0, 1.65, 0xffa060], [0.5, 0.25, 0.3, 0, 0.35, -1.0, 0x80d0ff]];
  return { hull, glow };
}

const hullMat = new THREE.MeshBasicMaterial({ vertexColors: true, fog: false });
function model(parts: { hull: Part[]; glow: Part[] }) {
  const g = new THREE.Group();
  const hull = new THREE.Mesh(merged(parts.hull, true), hullMat);
  const glow = new THREE.Mesh(merged(parts.glow), new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, toneMapped: false }));
  g.add(hull, glow);
  g.userData.noAO = true;
  return g;
}

interface Flyer { obj: THREE.Object3D; from: THREE.Vector3; dir: THREE.Vector3; speed: number; t: number; dur: number }

export class SkyTraffic {
  readonly group = new THREE.Group();
  private carrierProto = model(carrierParts());
  private fighterProto = model(fighterParts());
  private flyers: Flyer[] = [];
  private nextCarrier: number;
  private nextFighters: number;
  private rnd: () => number;

  constructor(seed = 1, private reach = 260) {
    let s = (seed % 2147483646) + 1;
    this.rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    this.group.userData.noAO = true;
    this.nextCarrier = 20 + this.rnd() * 40;
    this.nextFighters = 8 + this.rnd() * 20;
  }

  /** Fit flight paths inside the camera's far plane. */
  setReach(far: number) { this.reach = Math.max(140, far * 0.8); }

  private launch(obj: THREE.Object3D, cam: THREE.Vector3, alt: number, speed: number, offset = 0) {
    // A straight pass across the sky: enter on one side of the player, leave on the other.
    const a = this.rnd() * Math.PI * 2;
    const side = (this.rnd() - 0.5) * this.reach * 0.7 + offset;
    const dir = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
    const perp = new THREE.Vector3(-dir.z, 0, dir.x);
    const from = cam.clone().addScaledVector(dir, -this.reach).addScaledVector(perp, side);
    from.y = cam.y + alt;
    obj.position.copy(from);
    obj.lookAt(from.clone().sub(dir)); // models face −Z, lookAt points +Z at the target: look backwards
    this.group.add(obj);
    this.flyers.push({ obj, from, dir, speed, t: 0, dur: (this.reach * 2) / speed });
  }

  update(dt: number, cam: THREE.Vector3, daylight = 1) {
    hullMat.color.setScalar(0.18 + 0.82 * daylight); // hulls darken at night; window and engine lights don't
    this.nextCarrier -= dt;
    this.nextFighters -= dt;
    if (this.nextCarrier <= 0) {
      this.nextCarrier = 150 + this.rnd() * 200;
      const c = this.carrierProto.clone();
      c.scale.setScalar(0.9 + this.rnd() * 0.3);
      this.launch(c, cam, 95 + this.rnd() * 40, 7 + this.rnd() * 3);
    }
    if (this.nextFighters <= 0) {
      this.nextFighters = 25 + this.rnd() * 45;
      const n = 2 + Math.floor(this.rnd() * 3);
      const lead = this.fighterProto.clone();
      this.launch(lead, cam, 40 + this.rnd() * 30, 42 + this.rnd() * 10);
      const L = this.flyers[this.flyers.length - 1];
      for (let i = 1; i < n; i++) {
        // Wingmen in a loose V behind the leader.
        const w = this.fighterProto.clone();
        const perp = new THREE.Vector3(-L.dir.z, 0, L.dir.x);
        const from = L.from.clone().addScaledVector(L.dir, -4 * i).addScaledVector(perp, (i % 2 ? 1 : -1) * 4 * Math.ceil(i / 2)).add(new THREE.Vector3(0, i * 0.8, 0));
        w.position.copy(from);
        w.quaternion.copy(L.obj.quaternion);
        this.group.add(w);
        this.flyers.push({ obj: w, from, dir: L.dir.clone(), speed: L.speed, t: 0, dur: L.dur + 0.3 });
      }
    }
    for (let i = this.flyers.length - 1; i >= 0; i--) {
      const f = this.flyers[i];
      f.t += dt;
      f.obj.position.copy(f.from).addScaledVector(f.dir, f.t * f.speed);
      if (f.t > f.dur) { this.group.remove(f.obj); this.flyers.splice(i, 1); }
    }
  }

  /** Start a carrier pass right away (used by screenshots and the "spawn traffic" debug hook). */
  summon(cam: THREE.Vector3) { this.nextCarrier = 0; this.nextFighters = 0; this.update(0, cam); }

  dispose() {
    this.group.clear();
    for (const p of [this.carrierProto, this.fighterProto]) p.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); } });
  }
}
