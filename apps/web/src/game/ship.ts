import * as THREE from 'three';

/** Ship collision box (blocks) and flight tuning. */
export const SHIP = { width: 3.4, height: 1.6, maxSpeedLow: 22, maxSpeedHigh: 48, accel: 26, drag: 1.4, vertical: 12 } as const;

/**
 * Original blocky starship ("Corsair" class): layered hull with panel seams, framed canopy, side intakes,
 * swept wings with nav lights and wing-root cannons, twin angled tail fins and two engines with glowing
 * nozzle rings and additive exhaust plumes. The plumes are returned as `flames`: their z-scale is the throttle.
 * ~45 boxes in a handful of shared materials, so it stays cheap.
 */
export function buildShipMesh(): { group: THREE.Group; flames: THREE.Mesh[] } {
  const g = new THREE.Group();
  const hull = new THREE.MeshLambertMaterial({ color: 0xdfe6f0 });
  const hull2 = new THREE.MeshLambertMaterial({ color: 0xb8c2d2 });
  const dark = new THREE.MeshLambertMaterial({ color: 0x323a4c });
  const accent = new THREE.MeshLambertMaterial({ color: 0x2a8fd8 });
  const warn = new THREE.MeshLambertMaterial({ color: 0xe8a830 });
  const glass = new THREE.MeshLambertMaterial({ color: 0x7fd8f8, transparent: true, opacity: 0.72 });
  const glow = new THREE.MeshBasicMaterial({ color: new THREE.Color(0x7cf0ff).multiplyScalar(1.5) });
  const red = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xff3030).multiplyScalar(1.5) });
  const green = new THREE.MeshBasicMaterial({ color: new THREE.Color(0x40ff70).multiplyScalar(1.5) });
  const geo = new THREE.BoxGeometry(1, 1, 1);
  const box = (w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number, shadow = true) => {
    const mesh = new THREE.Mesh(geo, m);
    mesh.scale.set(w, h, d);
    mesh.position.set(x, y, z);
    mesh.castShadow = shadow;
    g.add(mesh);
    return mesh;
  };
  const both = (fn: (s: number) => void) => { fn(-1); fn(1); };

  // Fuselage: main body, darker belly, dorsal spine and panel seams.
  box(1.6, 0.8, 4.2, hull, 0, 0.9, 0);
  box(1.4, 0.25, 3.8, hull2, 0, 0.42, 0.1);
  box(0.5, 0.25, 2.4, hull2, 0, 1.4, 0.9);
  for (const z of [-1.2, 0.2, 1.4]) box(1.62, 0.82, 0.04, dark, 0, 0.9, z, false);
  // Nose with a sensor tip and warning chevrons.
  box(1.2, 0.6, 1.2, hull, 0, 0.82, -2.4);
  box(0.8, 0.4, 0.5, hull2, 0, 0.8, -3.1);
  box(0.18, 0.18, 0.4, dark, 0, 0.8, -3.5);
  both((s) => box(0.06, 0.2, 0.5, warn, s * 0.61, 0.95, -2.4, false));
  // Canopy with frame.
  box(1.1, 0.5, 1.4, glass, 0, 1.5, -0.9, false);
  box(1.14, 0.08, 1.44, dark, 0, 1.76, -0.9, false);
  box(0.08, 0.54, 0.08, dark, 0, 1.5, -1.6, false);
  // Stripe and side intakes.
  box(1.7, 0.12, 2.2, accent, 0, 1.33, 0.9);
  both((s) => { box(0.3, 0.45, 1.0, dark, s * 0.92, 0.85, -0.6); box(0.05, 0.3, 0.8, hull2, s * 1.08, 0.85, -0.6, false); });
  // Wings: main plane, accent stripe, tips with nav lights, root cannons.
  box(4.8, 0.15, 1.6, hull, 0, 0.75, 0.7);
  both((s) => {
    box(1.6, 0.16, 0.3, accent, s * 1.6, 0.76, 0.25, false);
    box(0.15, 0.7, 1.0, accent, s * 2.35, 1.05, 1.1);
    box(0.12, 0.12, 0.12, s < 0 ? red : green, s * 2.44, 1.38, 0.6, false);
    box(0.16, 0.16, 1.5, dark, s * 1.1, 0.6, -0.4);       // cannon barrel
    box(0.26, 0.26, 0.5, hull2, s * 1.1, 0.6, 0.25);      // cannon housing
  });
  // Twin angled tail fins.
  both((s) => { const f = box(0.12, 0.9, 1.0, hull, s * 0.45, 1.65, 1.7); f.rotation.z = s * -0.35; });
  box(0.13, 0.12, 0.6, red, 0, 1.36, 2.05, false);
  // Engines: pods, nozzle rings and exhaust plumes (pivoted at the nozzle so they stretch backwards).
  const flames: THREE.Mesh[] = [];
  const plumeGeo = new THREE.ConeGeometry(0.24, 1, 10, 1, true).rotateX(-Math.PI / 2).translate(0, 0, 0.5);
  const plumeMat = new THREE.MeshBasicMaterial({ color: 0x7cf0ff, transparent: true, opacity: 0.75, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  const coreMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false });
  for (const x of [-0.55, 0.55]) {
    box(0.66, 0.66, 1.0, dark, x, 0.85, 2.35);
    box(0.7, 0.7, 0.1, hull2, x, 0.85, 1.9, false);
    box(0.5, 0.5, 0.06, glow, x, 0.85, 2.87, false);
    const plume = new THREE.Mesh(plumeGeo, plumeMat);
    plume.position.set(x, 0.85, 2.9);
    const core = new THREE.Mesh(plumeGeo, coreMat);
    core.scale.set(0.45, 0.45, 0.6);
    plume.add(core);
    g.add(plume);
    flames.push(plume);
  }
  // Landing skids with feet.
  both((s) => { box(0.12, 0.45, 2.6, dark, s * 0.7, 0.22, 0); box(0.3, 0.06, 0.5, dark, s * 0.7, 0.0, -1.0, false); box(0.3, 0.06, 0.5, dark, s * 0.7, 0.0, 1.0, false); });
  return { group: g, flames };
}
