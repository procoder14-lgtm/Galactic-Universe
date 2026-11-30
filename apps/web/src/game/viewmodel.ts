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
      part(g, 0.12, 0.14, 0.5, lam(0x3a3f55), 0, 0, 0);
      part(g, 0.09, 0.09, 0.22, lam(0x2a2d40), 0, 0.02, -0.34);
      part(g, 0.1, 0.2, 0.09, lam(0x2a2d40), 0, -0.14, 0.12);
      part(g, 0.13, 0.05, 0.26, glow(0xff7a4a), 0, 0.08, -0.02);
      part(g, 0.06, 0.06, 0.02, glow(0xffd0a0), 0, 0.02, -0.46);
      break;
    }
    case 'arc_rifle': {
      part(g, 0.11, 0.13, 0.72, lam(0x2c3350), 0, 0, -0.05);
      part(g, 0.06, 0.06, 0.3, lam(0x1e2238), 0, 0.03, -0.55);
      part(g, 0.1, 0.18, 0.08, lam(0x1e2238), 0, -0.14, 0.15);
      part(g, 0.12, 0.04, 0.5, glow(0x58e0ff), 0, 0.085, -0.05);
      part(g, 0.04, 0.04, 0.32, glow(0x58e0ff), 0.065, 0, -0.1);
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
