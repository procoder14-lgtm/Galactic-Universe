import * as THREE from 'three';
import { FACE_LAYER, TEXTURES, itemDef, type WeaponStyle } from '@galactic/shared';
import { extrudedItem } from './itemSprites';
import { textureDataUrl } from './blockTextures';

/**
 * First-person held items (original designs). Guns, sabers, katana and bow get bespoke 3D models with
 * glowing parts; swords, tools, food and materials are extruded from their pixel-art sprite (the classic
 * block-game look); blocks are little textured cubes. `poseViewModel` animates them per weapon style.
 */
const glow = (c: number) => new THREE.MeshBasicMaterial({ color: c });
const lam = (c: number) => new THREE.MeshLambertMaterial({ color: c });
const halo = (c: number, o = 0.35) => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: o, blending: THREE.AdditiveBlending, depthWrite: false });

function part(g: THREE.Object3D, w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
  mesh.position.set(x, y, z);
  g.add(mesh);
  return mesh;
}
function cyl(g: THREE.Object3D, r: number, len: number, m: THREE.Material, x: number, y: number, z: number, seg = 10) {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, seg), m);
  mesh.rotation.x = Math.PI / 2;
  mesh.position.set(x, y, z);
  g.add(mesh);
  return mesh;
}

function saber(g: THREE.Group, color: number) {
  // Hilt: ribbed grip, emitter shroud, activation stud, pommel.
  const steel = lam(0xc8ccd4), dark = lam(0x24262c);
  cyl(g, 0.034, 0.26, steel, 0, 0, 0.12);
  for (let k = 0; k < 5; k++) cyl(g, 0.037, 0.018, dark, 0, 0, 0.04 + k * 0.035);
  cyl(g, 0.042, 0.06, steel, 0, 0, -0.03);
  cyl(g, 0.03, 0.02, dark, 0, 0, -0.065);
  part(g, 0.02, 0.025, 0.03, glow(color), 0.035, 0, 0.0);
  cyl(g, 0.038, 0.03, dark, 0, 0, 0.26);
  // Blade: white-hot core, coloured body, soft additive glow.
  const blade = new THREE.Group();
  blade.name = 'blade';
  cyl(blade, 0.014, 0.95, glow(0xffffff), 0, 0, -0.55, 8);
  cyl(blade, 0.026, 0.96, halo(color, 0.75), 0, 0, -0.55, 10);
  cyl(blade, 0.05, 1.0, halo(color, 0.25), 0, 0, -0.56, 12);
  g.add(blade);
  g.rotation.x = 0.55;
}

function katana(g: THREE.Group) {
  const steel = lam(0xe6eef6), edge = lam(0xffffff), wrap = lam(0x26264a), gold = lam(0xd8a838);
  // Curved blade from segments.
  for (let i = 0; i < 12; i++) {
    const t = i / 12, z = -0.06 - t * 0.78, y = Math.sin(t * Math.PI * 0.5) * 0.06;
    const s = part(g, 0.012, 0.04 - t * 0.012, 0.075, steel, 0, y, z);
    s.rotation.x = -t * 0.18;
    part(g, 0.006, 0.008, 0.075, edge, 0, y - 0.02 + t * 0.006, z);
  }
  part(g, 0.008, 0.02, 0.05, edge, 0, 0.065, -0.86).rotation.x = -0.5; // kissaki
  cyl(g, 0.05, 0.015, gold, 0, 0, -0.03, 12);                          // tsuba
  part(g, 0.028, 0.045, 0.24, wrap, 0, 0, 0.1);                         // tsuka
  for (let k = 0; k < 5; k++) part(g, 0.03, 0.02, 0.012, lam(0xe8e8f0), 0, 0, 0.01 + k * 0.045);
  part(g, 0.032, 0.05, 0.02, gold, 0, 0, 0.23);
  g.rotation.x = 0.5;
}

function bow(g: THREE.Group) {
  const wood = lam(0x8a5a30), grip = lam(0x3a2a1a);
  const limb = new THREE.Group();
  for (let i = -6; i <= 6; i++) {
    const t = i / 6, y = t * 0.36, z = -Math.cos(t * 1.25) * 0.09 + 0.09;
    const s = part(limb, 0.03, 0.065, 0.03, Math.abs(i) <= 1 ? grip : wood, 0, y, z);
    s.rotation.x = t * 0.9;
  }
  g.add(limb);
  // String (moves when drawing) and a nocked arrow.
  const string = new THREE.Group();
  string.name = 'string';
  const top = new THREE.Vector3(0, 0.36, 0.09 - Math.cos(1.25) * 0.09), bot = top.clone().setY(-0.36);
  const geo = new THREE.BufferGeometry().setFromPoints([top, new THREE.Vector3(0, 0, top.z), bot]);
  string.add(new THREE.Line(geo, new THREE.LineBasicMaterial({ color: 0xe8e8e8 })));
  string.userData.geo = geo;
  string.userData.restZ = top.z;
  g.add(string);
  const arrow = new THREE.Group();
  arrow.name = 'arrow';
  part(arrow, 0.01, 0.01, 0.55, lam(0xb08a5a), 0, 0, -0.2);
  part(arrow, 0.025, 0.025, 0.05, lam(0xb8bcc4), 0, 0, -0.49);
  part(arrow, 0.002, 0.04, 0.07, lam(0x7ac040), 0, 0, 0.05);
  arrow.position.z = top.z;
  g.add(arrow);
  g.rotation.z = -0.25;
}

function gun(g: THREE.Group, style: WeaponStyle) {
  if (style === 'blaster') {
    const body = lam(0x34384c), dark = lam(0x1e2130), trim = lam(0x5a6078);
    part(g, 0.13, 0.15, 0.46, body, 0, 0, 0);
    part(g, 0.135, 0.02, 0.44, dark, 0, 0.03, 0);
    part(g, 0.08, 0.04, 0.34, trim, 0, 0.095, -0.02);
    part(g, 0.1, 0.1, 0.16, dark, 0, 0.01, -0.3);
    for (const z of [-0.26, -0.31, -0.36]) part(g, 0.115, 0.115, 0.015, trim, 0, 0.01, z);
    part(g, 0.06, 0.06, 0.03, glow(0xffb070), 0, 0.01, -0.395);
    part(g, 0.09, 0.22, 0.09, dark, 0, -0.16, 0.13);
    part(g, 0.1, 0.05, 0.12, trim, 0, -0.06, 0.05);
    for (const sx of [-1, 1]) { part(g, 0.02, 0.07, 0.07, glow(0x58e0ff), 0.07 * sx, 0, -0.06); part(g, 0.02, 0.03, 0.03, glow(0xffffff), 0.075 * sx, 0, -0.06); }
    part(g, 0.14, 0.03, 0.12, glow(0xff7a4a), 0, -0.065, -0.12);
    g.userData.muzzle = new THREE.Vector3(0, 0.01, -0.42);
  } else if (style === 'rifle') {
    const body = lam(0x2c3350), dark = lam(0x181c2c), trim = lam(0x4a5470);
    part(g, 0.11, 0.13, 0.7, body, 0, 0, -0.05);
    part(g, 0.115, 0.02, 0.68, dark, 0, -0.025, -0.05);
    part(g, 0.05, 0.05, 0.32, dark, 0, 0.02, -0.55);
    for (let k = 0; k < 5; k++) part(g, 0.08, 0.08, 0.025, glow(0x58e0ff), 0, 0.02, -0.42 - k * 0.05);
    part(g, 0.06, 0.06, 0.2, trim, 0, 0.12, -0.05);
    part(g, 0.05, 0.05, 0.01, glow(0x9ff0ff), 0, 0.12, -0.155);
    part(g, 0.1, 0.18, 0.08, dark, 0, -0.14, 0.12);
    part(g, 0.1, 0.12, 0.2, body, 0, -0.02, 0.36);
    part(g, 0.12, 0.03, 0.46, glow(0x58e0ff), 0, 0.075, -0.05);
    g.userData.muzzle = new THREE.Vector3(0, 0.02, -0.72);
  } else if (style === 'pistol') {
    const body = lam(0x4a5a78), dark = lam(0x1e2433);
    part(g, 0.09, 0.11, 0.3, body, 0, 0, -0.02);
    part(g, 0.095, 0.03, 0.28, lam(0x7a8aa8), 0, 0.055, -0.02);
    cyl(g, 0.025, 0.08, dark, 0, 0.01, -0.2);
    part(g, 0.075, 0.18, 0.08, dark, 0, -0.12, 0.08).rotation.x = -0.25;
    part(g, 0.1, 0.02, 0.18, glow(0x6ad0ff), 0, -0.02, -0.04);
    part(g, 0.03, 0.03, 0.02, glow(0x6ad0ff), 0, 0.01, -0.245);
    g.userData.muzzle = new THREE.Vector3(0, 0.01, -0.26);
  } else if (style === 'scatter') {
    const body = lam(0x5a4a3a), dark = lam(0x22201c), brass = lam(0xc8a048);
    part(g, 0.15, 0.16, 0.42, body, 0, 0, 0);
    for (const sx of [-0.035, 0.035]) cyl(g, 0.032, 0.3, dark, sx, 0.02, -0.33);
    for (const sx of [-0.035, 0.035]) cyl(g, 0.02, 0.01, glow(0xffc04a), sx, 0.02, -0.485);
    part(g, 0.16, 0.04, 0.2, brass, 0, -0.07, -0.18);
    part(g, 0.1, 0.2, 0.1, dark, 0, -0.16, 0.12);
    part(g, 0.12, 0.12, 0.22, body, 0, -0.03, 0.3);
    part(g, 0.155, 0.03, 0.1, glow(0xffc04a), 0, 0.05, 0.02);
    g.userData.muzzle = new THREE.Vector3(0, 0.02, -0.5);
  } else {
    // Rail sniper: long rail barrel, big scope with glowing lens, bipod, skeleton stock.
    const body = lam(0x34443a), dark = lam(0x161c18), trim = lam(0x5a6a5a);
    part(g, 0.09, 0.12, 0.55, body, 0, 0, 0);
    part(g, 0.04, 0.04, 0.6, dark, 0, 0.02, -0.55);
    part(g, 0.07, 0.015, 0.55, glow(0x9aff6a), 0, 0.045, -0.55);
    cyl(g, 0.045, 0.3, dark, 0, 0.12, -0.02, 12);
    cyl(g, 0.05, 0.02, trim, 0, 0.12, -0.17, 12);
    cyl(g, 0.038, 0.005, glow(0x9aff6a), 0, 0.12, -0.18, 12);
    part(g, 0.02, 0.06, 0.02, trim, 0, 0.075, -0.05);
    part(g, 0.08, 0.17, 0.07, dark, 0, -0.13, 0.12);
    part(g, 0.04, 0.12, 0.25, trim, 0, -0.02, 0.38);
    part(g, 0.08, 0.16, 0.04, dark, 0, -0.04, 0.5);
    for (const sx of [-1, 1]) part(g, 0.015, 0.14, 0.015, trim, sx * 0.03, -0.07, -0.6).rotation.z = sx * 0.3;
    g.userData.muzzle = new THREE.Vector3(0, 0.02, -0.86);
  }
}

function energyBlade(g: THREE.Group) {
  part(g, 0.06, 0.06, 0.2, lam(0x30344a), 0, 0, 0.12);
  part(g, 0.12, 0.03, 0.04, lam(0x8a93a8), 0, 0, 0.01);
  const blade = new THREE.Group();
  blade.name = 'blade';
  part(blade, 0.045, 0.045, 0.75, glow(0xb89cff), 0, 0, -0.38);
  part(blade, 0.08, 0.08, 0.75, halo(0x7a5cff), 0, 0, -0.38);
  g.add(blade);
  g.rotation.x = 0.5;
}

const texLoader = new THREE.TextureLoader();
function blockCube(g: THREE.Group, block: number) {
  const mats = [1, 1, 0, 2, 1, 1].map((f) => {
    const t = texLoader.load(textureDataUrl(TEXTURES[FACE_LAYER[block * 3 + f]]));
    t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter; t.colorSpace = THREE.SRGBColorSpace;
    return new THREE.MeshLambertMaterial({ map: t, transparent: true, alphaTest: 0.3 });
  });
  const m = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.24, 0.24), mats);
  m.rotation.y = 0.75;
  g.add(m);
}

function torch(g: THREE.Group) {
  part(g, 0.045, 0.045, 0.42, lam(0x8a6a42), 0, 0, 0.05);
  part(g, 0.06, 0.06, 0.06, lam(0x3a2a1a), 0, 0, -0.17);
  const flame = new THREE.Group();
  flame.name = 'flame';
  part(flame, 0.07, 0.07, 0.09, glow(0xffc040), 0, 0, -0.22);
  part(flame, 0.035, 0.035, 0.06, glow(0xfffbe0), 0, 0, -0.23);
  part(flame, 0.1, 0.1, 0.12, halo(0xff8a30, 0.3), 0, 0, -0.23);
  g.add(flame);
  g.rotation.x = 1.15;
}

export function buildViewModel(item: string | null): THREE.Group {
  const g = new THREE.Group();
  const def = item ? itemDef(item) : undefined;
  if (!def || !item) return g;
  const style = def.style;
  if (style === 'saber') saber(g, def.glow ?? 0x58c8ff);
  else if (item === 'energy_blade') energyBlade(g);
  else if (style === 'katana') katana(g);
  else if (item === 'torch') torch(g);
  else if (style === 'bow') bow(g);
  else if (style && ['blaster', 'rifle', 'pistol', 'scatter', 'sniper'].includes(style)) gun(g, style);
  else if (def.kind === 'block' && def.places !== undefined) blockCube(g, def.places);
  else {
    // Classic extruded sprite, held diagonally like a tool.
    const big = def.kind === 'tool' || style === 'sword' || style === 'kunai';
    const e = extrudedItem(item, style === 'kunai' ? 0.26 : big ? 0.34 : 0.24);
    e.rotation.set(0, -1.05, 0);
    if (big) { e.rotation.z = 0.1; e.position.set(0.02, 0.06, -0.06); g.rotation.x = 0.1; } else e.position.set(0, 0.04, -0.08);
    g.add(e);
  }
  if (style === 'sniper') g.scale.setScalar(0.42);
  else if (def.kind === 'weapon' && (style === 'blaster' || style === 'rifle' || style === 'pistol' || style === 'scatter')) g.scale.setScalar(0.55);
  else if (style === 'saber' || item === 'energy_blade' || style === 'katana') g.scale.setScalar(0.65);
  else if (style === 'bow') g.scale.setScalar(0.5);
  else if (item === 'torch') g.scale.setScalar(0.6);
  // Muzzle flash sprite (hidden until a shot).
  if (g.userData.muzzle) {
    const flash = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.22), halo(def.glow ?? 0xffc080, 0.9));
    flash.name = 'flash';
    flash.position.copy(g.userData.muzzle as THREE.Vector3);
    flash.visible = false;
    g.add(flash);
  }
  return g;
}

export interface PoseState {
  item: string | null;
  /** 0..1 progress through the current attack (1 = just started), 0 = idle. */
  attack: number;
  /** Alternates each swing so slashes go left/right. */
  alt: boolean;
  /** Horizontal speed (for walk bob). */
  speed: number;
  /** 0..1 raise-into-view after switching items. */
  equip: number;
  /** Aiming down a scope. */
  scoped: boolean;
  time: number;
}

/** Position and animate the held item for the current frame. */
export function poseViewModel(holder: THREE.Object3D, s: PoseState) {
  const def = s.item ? itemDef(s.item) : undefined;
  const style = def?.style;
  const walk = Math.min(1, s.speed / 5);
  const t = s.time;
  // Walk figure-eight + idle breathing.
  const bx = Math.sin(t * 5.2) * 0.012 * walk;
  const by = -Math.abs(Math.cos(t * 5.2)) * 0.018 * walk + Math.sin(t * 1.4) * 0.004;
  const drop = (1 - s.equip) * 0.35;
  const a = s.attack; // 1 → 0
  const swing = a > 0 ? Math.sin((1 - a) * Math.PI) : 0;
  const side = s.alt ? -1 : 1;
  const g = holder.children[0] as THREE.Group | undefined;
  const flash = g?.getObjectByName('flash');
  if (flash) { flash.visible = a > 0.7; flash.rotation.z = t * 20; }
  const flame = g?.getObjectByName('flame');
  if (flame) flame.scale.setScalar(1 + Math.sin(t * 17) * 0.08 + Math.sin(t * 29) * 0.05);
  const blade = g?.getObjectByName('blade');
  if (blade) {
    // Blades hum: a tiny flicker in thickness.
    const f = 1 + Math.sin(t * 40) * 0.04 + Math.sin(t * 13) * 0.03;
    blade.scale.set(f, f, 1);
  }

  if (style === 'sniper' && s.scoped) {
    holder.position.set(0, -0.12 + by * 0.2, -0.3);
    holder.rotation.set(a * 0.15, 0, 0);
    holder.visible = false;
    return;
  }
  holder.visible = true;
  switch (style) {
    case 'saber':
    case 'blade':
    case 'katana': {
      // Big diagonal slashes, alternating direction.
      const k = style === 'katana' ? 1.15 : 1;
      holder.position.set(0.34 + bx - swing * 0.32 * side * k, -0.3 + by - drop + swing * 0.12, -0.55 - swing * 0.15);
      holder.rotation.set(-swing * 1.1, 0.15 + swing * 0.5 * side, swing * 1.3 * side * k);
      break;
    }
    case 'bow': {
      holder.position.set(0.22 + bx, -0.2 + by - drop, -0.55);
      holder.rotation.set(0, 0.1, -0.15);
      const str = g?.getObjectByName('string');
      const arrow = g?.getObjectByName('arrow');
      // Draw back while the shot charges, then snap forward.
      const pull = a > 0.6 ? 0 : a > 0 ? Math.min(1, (0.6 - a) / 0.4) * 0.18 : 0.18;
      if (str) {
        const geo = str.userData.geo as THREE.BufferGeometry;
        const p = geo.getAttribute('position') as THREE.BufferAttribute;
        p.setZ(1, (str.userData.restZ as number) + pull);
        p.needsUpdate = true;
      }
      if (arrow) { arrow.visible = a < 0.6; arrow.position.z = (str?.userData.restZ as number ?? 0) + pull; }
      break;
    }
    case 'kunai': {
      // Throw: wind back, then flick forward.
      const throwK = a > 0.5 ? (1 - a) * 2 : a * 2;
      holder.position.set(0.32 + bx, -0.28 + by - drop + throwK * 0.12, -0.5 + (a > 0.5 ? throwK * 0.15 : -throwK * 0.25));
      holder.rotation.set(-throwK * 0.9, 0.5, 0);
      if (g) g.visible = a < 0.45 || a > 0.9;
      break;
    }
    case 'blaster':
    case 'rifle':
    case 'pistol':
    case 'scatter':
    case 'sniper': {
      // Recoil: kick back and up, settle.
      const kick = a * a * (style === 'scatter' || style === 'sniper' ? 1.8 : 1);
      holder.position.set(0.24 + bx, -0.24 + by - drop + kick * 0.03, -0.5 + kick * 0.09);
      holder.rotation.set(kick * 0.35, 0.04, bx * 2);
      break;
    }
    default: {
      // Tools, swords and items: the classic chop.
      holder.position.set(0.36 + bx, -0.32 + by - drop - swing * 0.3, -0.55 - swing * 0.2);
      holder.rotation.set(-swing * 1.5, def?.kind === 'block' ? 0.2 : 0.6, 0);
    }
  }
}

export function disposeViewModel(g: THREE.Group) {
  g.traverse((o) => {
    if (o instanceof THREE.Mesh || o instanceof THREE.Line) {
      o.geometry.dispose();
      const ms = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of ms) { (m as THREE.MeshLambertMaterial).map?.dispose(); m.dispose(); }
    }
  });
}
