import * as THREE from 'three';

/**
 * Voxel rigs: each body part is a set of boxes merged into ONE mesh (plus one for glowing bits), so a
 * detailed creature costs a handful of draw calls. Geometry is cached per kind/variant/part and shared
 * by every creature of that kind; only the two materials are per-creature (for hurt flashes and glow).
 * Faces get baked shading and a little per-box colour noise, which reads as texture on voxel models.
 */
export interface BoxDef {
  /** size */ s: [number, number, number];
  /** centre, relative to the part's pivot */ p: [number, number, number];
  /** colour */ c: number;
  /** HDR glow intensity (unlit, blooms with Fancy shaders) */ g?: number;
  /** rotation (euler, radians) */ r?: [number, number, number];
}
export interface PartDef { name: string; pivot: [number, number, number]; parent?: string; boxes: BoxDef[] }
export interface ModelDef { parts: PartDef[]; machine: boolean }

export interface Rig {
  root: THREE.Group;
  /** Pivot groups by part name ("root" is always there). */
  parts: Record<string, THREE.Object3D>;
  /** Rest rotations/positions so animations are applied relative to them. */
  rest: Record<string, { p: THREE.Vector3; r: THREE.Euler }>;
  lam: THREE.MeshLambertMaterial;
  glow: THREE.MeshBasicMaterial;
}

const FACES: { n: [number, number, number]; shade: number; v: [number, number, number][] }[] = [
  { n: [0, 1, 0], shade: 1.06, v: [[-1, 1, 1], [1, 1, 1], [1, 1, -1], [-1, 1, -1]] },
  { n: [0, -1, 0], shade: 0.7, v: [[-1, -1, -1], [1, -1, -1], [1, -1, 1], [-1, -1, 1]] },
  { n: [1, 0, 0], shade: 0.88, v: [[1, -1, 1], [1, -1, -1], [1, 1, -1], [1, 1, 1]] },
  { n: [-1, 0, 0], shade: 0.88, v: [[-1, -1, -1], [-1, -1, 1], [-1, 1, 1], [-1, 1, -1]] },
  { n: [0, 0, 1], shade: 0.94, v: [[-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]] },
  { n: [0, 0, -1], shade: 0.94, v: [[1, -1, -1], [-1, -1, -1], [-1, 1, -1], [1, 1, -1]] },
];

function hash(i: number) { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); }

function mergeBoxes(boxes: BoxDef[], glow: boolean): THREE.BufferGeometry | null {
  const list = boxes.filter((b) => !!b.g === glow);
  if (!list.length) return null;
  const pos: number[] = [], nor: number[] = [], col: number[] = [], idx: number[] = [];
  const m = new THREE.Matrix4(), e = new THREE.Euler(), q = new THREE.Quaternion(), v = new THREE.Vector3(), n = new THREE.Vector3();
  const nm = new THREE.Matrix3();
  list.forEach((b, bi) => {
    e.set(...(b.r ?? [0, 0, 0]));
    q.setFromEuler(e);
    m.compose(new THREE.Vector3(...b.p), q, new THREE.Vector3(b.s[0] / 2, b.s[1] / 2, b.s[2] / 2));
    nm.setFromMatrix4(new THREE.Matrix4().makeRotationFromQuaternion(q));
    const cr = ((b.c >> 16) & 255) / 255, cg = ((b.c >> 8) & 255) / 255, cb = (b.c & 255) / 255;
    const noise = 0.94 + hash(bi + b.c * 0.001) * 0.12;
    for (const f of FACES) {
      const base = pos.length / 3;
      n.set(...f.n).applyMatrix3(nm).normalize();
      const k = glow ? (b.g ?? 1) : f.shade * noise;
      for (const c of f.v) {
        v.set(...c).applyMatrix4(m);
        pos.push(v.x, v.y, v.z);
        nor.push(n.x, n.y, n.z);
        col.push(cr * k, cg * k, cb * k);
      }
      idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeBoundingSphere();
  return g;
}

const geoCache = new Map<string, { lam: THREE.BufferGeometry | null; glow: THREE.BufferGeometry | null }>();

/** Build a rig instance from a model definition (geometry cached under `key`). */
export function createRig(def: ModelDef, key: string): Rig {
  const root = new THREE.Group();
  const lam = new THREE.MeshLambertMaterial({ vertexColors: true });
  const glow = new THREE.MeshBasicMaterial({ vertexColors: true });
  const parts: Record<string, THREE.Object3D> = { root };
  const rest: Rig['rest'] = {};
  // Pivots are written in model space; children are placed relative to their parent's pivot.
  const world = new Map<string, [number, number, number]>([['root', [0, 0, 0]]]);
  for (const pd of def.parts) {
    const ck = `${key}:${pd.name}`;
    let cached = geoCache.get(ck);
    if (!cached) { cached = { lam: mergeBoxes(pd.boxes, false), glow: mergeBoxes(pd.boxes, true) }; geoCache.set(ck, cached); }
    const pivot = new THREE.Group();
    pivot.name = pd.name;
    const pw = world.get(pd.parent ?? 'root') ?? [0, 0, 0];
    world.set(pd.name, pd.pivot);
    pivot.position.set(pd.pivot[0] - pw[0], pd.pivot[1] - pw[1], pd.pivot[2] - pw[2]);
    if (cached.lam) { const mesh = new THREE.Mesh(cached.lam, lam); mesh.castShadow = true; pivot.add(mesh); }
    if (cached.glow) pivot.add(new THREE.Mesh(cached.glow, glow));
    (parts[pd.parent ?? 'root'] ?? root).add(pivot);
    parts[pd.name] = pivot;
    rest[pd.name] = { p: pivot.position.clone(), r: pivot.rotation.clone() };
  }
  return { root, parts, rest, lam, glow };
}

/** Dispose only the per-instance materials (geometry is shared and cached). */
export function disposeRig(r: Rig) {
  r.lam.dispose();
  r.glow.dispose();
}

// ── tiny helpers for model definitions ──
export const box = (sx: number, sy: number, sz: number, px: number, py: number, pz: number, c: number, extra: Partial<BoxDef> = {}): BoxDef =>
  ({ s: [sx, sy, sz], p: [px, py, pz], c, ...extra });
export const glowBox = (sx: number, sy: number, sz: number, px: number, py: number, pz: number, c: number, g = 1.6, extra: Partial<BoxDef> = {}): BoxDef =>
  ({ s: [sx, sy, sz], p: [px, py, pz], c, g, ...extra });
/** Mirror boxes across X (for symmetric details). */
export const mirror = (b: BoxDef[]): BoxDef[] => [...b, ...b.filter((x) => Math.abs(x.p[0]) > 1e-4).map((x) => ({ ...x, p: [-x.p[0], x.p[1], x.p[2]] as [number, number, number], r: x.r ? [x.r[0], -x.r[1], -x.r[2]] as [number, number, number] : undefined }))];
export const shadeHex = (c: number, f: number) => {
  const m = (v: number) => Math.max(0, Math.min(255, Math.round(f >= 1 ? v + (255 - v) * (f - 1) : v * f)));
  return (m((c >> 16) & 255) << 16) | (m((c >> 8) & 255) << 8) | m(c & 255);
};
