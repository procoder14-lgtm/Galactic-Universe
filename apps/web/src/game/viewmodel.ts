import * as THREE from 'three';
import { itemDef } from '@galactic/shared';

/**
 * First-person held-item models built from boxes (original designs, no textures).
 * Weapons get bespoke silhouettes with glowing parts; blocks/materials fall back to a small cube.
 */
const glow = (c: number) => new THREE.MeshBasicMaterial({ color: c });
const lam = (c: number) => new THREE.MeshLambertMaterial({ color: c });

function part(g: THREE.Group, w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
  mesh.position.set(x, y, z);
  g.add(mesh);
  return mesh;
}

export function buildViewModel(item: string | null): THREE.Group {
  const g = new THREE.Group();
  const def = item ? itemDef(item) : undefined;
  if (!def) return g;
  switch (item) {
    case 'blaster': {
      // Plasma Blaster: panelled body, top rail, glowing side emblem, finned muzzle.
      const body = lam(0x34384c), dark = lam(0x1e2130), trim = lam(0x5a6078);
      part(g, 0.13, 0.15, 0.46, body, 0, 0, 0);
      part(g, 0.135, 0.02, 0.44, dark, 0, 0.03, 0);            // panel seam
      part(g, 0.08, 0.04, 0.34, trim, 0, 0.095, -0.02);         // top rail
      part(g, 0.1, 0.1, 0.16, dark, 0, 0.01, -0.3);             // barrel shroud
      for (const z of [-0.26, -0.31, -0.36]) part(g, 0.115, 0.115, 0.015, trim, 0, 0.01, z); // fins
      part(g, 0.06, 0.06, 0.03, glow(0xffb070), 0, 0.01, -0.395); // muzzle glow
      part(g, 0.09, 0.22, 0.09, dark, 0, -0.16, 0.13);           // grip
      part(g, 0.1, 0.05, 0.12, trim, 0, -0.06, 0.05);            // trigger guard
      for (const sx of [-1, 1]) {
        part(g, 0.02, 0.07, 0.07, glow(0x58e0ff), 0.07 * sx, 0.0, -0.06); // side emblems (both sides)
        part(g, 0.02, 0.03, 0.03, glow(0xffffff), 0.075 * sx, 0.0, -0.06);
      }
      part(g, 0.14, 0.03, 0.12, glow(0xff7a4a), 0, -0.065, -0.12); // energy cell
      break;
    }
    case 'arc_rifle': {
      // Arc Rifle: long frame, scope, exposed cyan coils, stock.
      const body = lam(0x2c3350), dark = lam(0x181c2c), trim = lam(0x4a5470);
      part(g, 0.11, 0.13, 0.7, body, 0, 0, -0.05);
      part(g, 0.115, 0.02, 0.68, dark, 0, -0.025, -0.05);
      part(g, 0.05, 0.05, 0.32, dark, 0, 0.02, -0.55);           // barrel
      for (let k = 0; k < 5; k++) part(g, 0.08, 0.08, 0.025, glow(0x58e0ff), 0, 0.02, -0.42 - k * 0.05); // coils
      part(g, 0.06, 0.06, 0.2, trim, 0, 0.12, -0.05);            // scope
      part(g, 0.05, 0.05, 0.01, glow(0x9ff0ff), 0, 0.12, -0.155);
      part(g, 0.1, 0.18, 0.08, dark, 0, -0.14, 0.12);            // grip
      part(g, 0.1, 0.12, 0.2, body, 0, -0.02, 0.36);             // stock
      part(g, 0.12, 0.03, 0.46, glow(0x58e0ff), 0, 0.075, -0.05);
      break;
    }
    case 'energy_blade': {
      part(g, 0.06, 0.06, 0.2, lam(0x30344a), 0, 0, 0.12);
      part(g, 0.12, 0.03, 0.04, lam(0x8a93a8), 0, 0, 0.01);
      part(g, 0.045, 0.045, 0.75, glow(0xb89cff), 0, 0, -0.38);
      part(g, 0.08, 0.08, 0.75, new THREE.MeshBasicMaterial({ color: 0x7a5cff, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false }), 0, 0, -0.38);
      g.rotation.x = 0.5;
      break;
    }
    default: {
      if (def.kind === 'tool') {
        part(g, 0.05, 0.05, 0.5, lam(0x8a6a42), 0, 0, 0);
        part(g, 0.36, 0.07, 0.07, lam(def.color), 0, 0, -0.24);
        g.rotation.x = 0.6;
      } else part(g, 0.22, 0.22, 0.22, lam(def.color), 0, 0, 0);
    }
  }
  // Weapons are modelled at a comfortable size, then scaled so they never dominate a small screen.
  if (def.kind === 'weapon') g.scale.setScalar(item === 'energy_blade' ? 0.75 : 0.55);
  return g;
}

export function disposeViewModel(g: THREE.Group) {
  g.traverse((o) => { if (o instanceof THREE.Mesh) { o.geometry.dispose(); (o.material as THREE.Material).dispose(); } });
}
