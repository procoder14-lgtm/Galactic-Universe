import * as THREE from 'three';

/** Ship collision box (blocks) and flight tuning. */
export const SHIP = { width: 3.4, height: 1.6, maxSpeedLow: 22, maxSpeedHigh: 48, accel: 26, drag: 1.4, vertical: 12 } as const;

/** Original blocky starship model: hull, cockpit canopy, swept wings, twin glowing engines, skids. */
export function buildShipMesh(): { group: THREE.Group; flames: THREE.Mesh[] } {
  const g = new THREE.Group();
  const hull = new THREE.MeshLambertMaterial({ color: 0xdfe6f0 });
  const dark = new THREE.MeshLambertMaterial({ color: 0x3a4458 });
  const accent = new THREE.MeshLambertMaterial({ color: 0x2a8fd8 });
  const glass = new THREE.MeshLambertMaterial({ color: 0x9fe8ff, transparent: true, opacity: 0.7 });
  const glow = new THREE.MeshBasicMaterial({ color: 0x7cf0ff });
  const box = (w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    g.add(mesh);
    return mesh;
  };
  box(1.6, 0.8, 4.2, hull, 0, 0.9, 0);            // fuselage
  box(1.2, 0.6, 1.2, hull, 0, 0.8, -2.4);         // nose
  box(1.1, 0.5, 1.4, glass, 0, 1.5, -0.9);        // canopy
  box(1.7, 0.12, 2.2, accent, 0, 1.33, 0.9);      // stripe
  box(4.8, 0.15, 1.6, hull, 0, 0.75, 0.7);        // main wing
  box(0.15, 0.7, 1.0, accent, -2.35, 1.05, 1.1);  // wing tips
  box(0.15, 0.7, 1.0, accent, 2.35, 1.05, 1.1);
  box(0.12, 0.9, 1.0, hull, 0, 1.6, 1.7);         // tail fin
  const flames: THREE.Mesh[] = [];
  for (const x of [-0.55, 0.55]) {
    box(0.6, 0.6, 0.9, dark, x, 0.85, 2.35);      // engine pods
    const f = box(0.42, 0.42, 0.2, glow, x, 0.85, 2.85);
    flames.push(f);
  }
  for (const x of [-0.7, 0.7]) box(0.12, 0.45, 2.6, dark, x, 0.22, 0); // landing skids
  return { group: g, flames };
}
