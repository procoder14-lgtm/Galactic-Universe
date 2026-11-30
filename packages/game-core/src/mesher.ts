import { Block, CHUNK_SIZE, FACE_LAYER, TRANSLUCENT, WORLD_HEIGHT, blockDef, faceVisible } from '@galactic/shared';

/**
 * Greedy voxel mesher with per-vertex ambient occlusion.
 *
 * Input is a padded volume: (CHUNK_SIZE + 2)² × (WORLD_HEIGHT + 2), so faces on the chunk border
 * can see their neighbours. Faces are merged into larger quads when block id and AO match,
 * which cuts vertex counts by roughly 3–10× on natural terrain.
 */
export const PAD = CHUNK_SIZE + 2;
export const PAD_H = WORLD_HEIGHT + 2;
export const padIndex = (x: number, y: number, z: number) => x + 1 + (z + 1) * PAD + (y + 1) * PAD * PAD;

export interface MeshBuffers {
  positions: Float32Array;
  normals: Int8Array;
  colors: Uint8Array;
  uvs: Float32Array;
  /** Per-vertex [sky, block] light, 0–255 (normalised in the shader). */
  light: Uint8Array;
  /** Per-vertex texture-array layer (see shared/textures.ts). */
  layer: Uint8Array;
  indices: Uint32Array;
}

export interface ChunkMesh {
  opaque: MeshBuffers;
  translucent: MeshBuffers;
  emissive: MeshBuffers;
}

class Builder {
  pos: number[] = [];
  nor: number[] = [];
  col: number[] = [];
  uv: number[] = [];
  lt: number[] = [];
  ly: number[] = [];
  idx: number[] = [];
  vcount = 0;
  build(): MeshBuffers {
    return {
      positions: new Float32Array(this.pos),
      normals: new Int8Array(this.nor),
      colors: new Uint8Array(this.col),
      uvs: new Float32Array(this.uv),
      light: new Uint8Array(this.lt),
      layer: new Uint8Array(this.ly),
      indices: new Uint32Array(this.idx),
    };
  }
}

const AO_CURVE = [0.5, 0.68, 0.84, 1];
// Mild directional face shading on top of scene lighting, by face direction index.
const FACE_SHADE = [0.9, 0.9, 1, 0.72, 0.95, 0.95]; // +x -x +y -y +z -z

function occludes(id: number): boolean {
  if (id === Block.Air) return false;
  const d = blockDef(id);
  return d.solid && !d.transparent;
}

/** 6 face directions: [axis, sign]. */
const DIRS: [number, 1 | -1][] = [
  [0, 1], [0, -1], [1, 1], [1, -1], [2, 1], [2, -1],
];

export interface PaddedLight { sky: Uint8Array; block: Uint8Array }

export function meshChunk(padded: Uint8Array, light?: PaddedLight): ChunkMesh {
  const builders = { opaque: new Builder(), translucent: new Builder(), emissive: new Builder() };
  const dims = [CHUNK_SIZE, WORLD_HEIGHT, CHUNK_SIZE];
  const get = (x: number, y: number, z: number) => padded[padIndex(x, y, z)];

  // Vertical extent with any blocks, so empty sky slices are skipped quickly.
  let maxY = 0;
  for (let y = WORLD_HEIGHT - 1; y >= 0 && maxY === 0; y--) {
    for (let z = 0; z < CHUNK_SIZE && maxY === 0; z++)
      for (let x = 0; x < CHUNK_SIZE; x++) if (get(x, y, z) !== Block.Air) { maxY = y + 1; break; }
  }

  const p = [0, 0, 0];
  const n = [0, 0, 0];
  const mask = new Int32Array(Math.max(CHUNK_SIZE * WORLD_HEIGHT, CHUNK_SIZE * CHUNK_SIZE));
  const lmask = new Int32Array(mask.length);
  // Smooth light: average the (non-opaque) cells touching a vertex in the face plane.
  const sampleLight = (qx: number, qy: number, qz: number, u: number, v: number, su: number, sv: number): number => {
    if (!light) return 0x0f; // full sky, no block light
    let s = 0, b = 0, n = 0;
    for (let k = 0; k < 4; k++) {
      const c = [qx, qy, qz];
      if (k & 1) c[u] += su;
      if (k & 2) c[v] += sv;
      const pi = padIndex(c[0], c[1], c[2]);
      if (k > 0 && occludes(padded[pi])) continue;
      s += light.sky[pi]; b += light.block[pi]; n++;
    }
    return (Math.round(s / n) & 15) | ((Math.round(b / n) & 15) << 4);
  };

  for (let f = 0; f < 6; f++) {
    const [d, s] = DIRS[f];
    const u = (d + 1) % 3;
    const v = (d + 2) % 3;
    const du = d === 1 ? CHUNK_SIZE : u === 1 ? Math.min(maxY + 1, WORLD_HEIGHT) : CHUNK_SIZE;
    const dv = v === 1 ? Math.min(maxY + 1, WORLD_HEIGHT) : CHUNK_SIZE;
    const layers = d === 1 ? Math.min(maxY + 1, WORLD_HEIGHT) : dims[d];
    n[0] = n[1] = n[2] = 0;
    n[d] = s;

    for (let layer = 0; layer < layers; layer++) {
      // Build the face mask for this layer.
      let m = 0;
      for (let j = 0; j < dv; j++) {
        for (let i = 0; i < du; i++, m++) {
          p[d] = layer; p[u] = i; p[v] = j;
          const a = get(p[0], p[1], p[2]);
          mask[m] = 0;
          if (a === Block.Air || blockDef(a).plant) continue;
          const b = get(p[0] + n[0], p[1] + n[1], p[2] + n[2]);
          if (!faceVisible(a, b)) continue;
          // AO from the 8 cells around the neighbour cell in the face plane.
          const qx = p[0] + n[0], qy = p[1] + n[1], qz = p[2] + n[2];
          const occ = (ou: number, ov: number) => {
            const c = [qx, qy, qz];
            c[u] += ou; c[v] += ov;
            return occludes(get(c[0], c[1], c[2])) ? 1 : 0;
          };
          const ao = (s1: number, s2: number, c: number) => (s1 && s2 ? 0 : 3 - (s1 + s2 + c));
          const l = occ(-1, 0), r = occ(1, 0), dn = occ(0, -1), up = occ(0, 1);
          const a00 = ao(l, dn, occ(-1, -1));
          const a10 = ao(r, dn, occ(1, -1));
          const a11 = ao(r, up, occ(1, 1));
          const a01 = ao(l, up, occ(-1, 1));
          mask[m] = (a | (a00 << 8) | (a10 << 10) | (a11 << 12) | (a01 << 14)) + 1;
          lmask[m] = sampleLight(qx, qy, qz, u, v, -1, -1) | (sampleLight(qx, qy, qz, u, v, 1, -1) << 8)
            | (sampleLight(qx, qy, qz, u, v, 1, 1) << 16) | (sampleLight(qx, qy, qz, u, v, -1, 1) << 24);
        }
      }

      // Greedy merge.
      m = 0;
      for (let j = 0; j < dv; j++) {
        for (let i = 0; i < du; ) {
          const val = mask[m];
          if (!val) { i++; m++; continue; }
          const lv = lmask[m];
          let w = 1;
          while (i + w < du && mask[m + w] === val && lmask[m + w] === lv) w++;
          let h = 1;
          outer: while (j + h < dv) {
            for (let k = 0; k < w; k++) if (mask[m + k + h * du] !== val || lmask[m + k + h * du] !== lv) break outer;
            h++;
          }
          emitQuad(builders, f, d, u, v, s, layer, i, j, w, h, val - 1, lv);
          for (let hh = 0; hh < h; hh++) for (let k = 0; k < w; k++) mask[m + k + hh * du] = 0;
          i += w; m += w;
        }
      }
    }
  }

  // Plants: two crossed quads.
  for (let y = 0; y < maxY; y++)
    for (let z = 0; z < CHUNK_SIZE; z++)
      for (let x = 0; x < CHUNK_SIZE; x++) {
        const id = get(x, y, z);
        if (id !== Block.Air && blockDef(id).plant) {
          const pi = padIndex(x, y, z);
          emitPlant(blockDef(id).emissive ? builders.emissive : builders.opaque, x, y, z, id, light ? light.sky[pi] : 15, light ? light.block[pi] : 0);
        }
      }

  return {
    opaque: builders.opaque.build(),
    translucent: builders.translucent.build(),
    emissive: builders.emissive.build(),
  };
}


function emitQuad(
  builders: { opaque: Builder; translucent: Builder; emissive: Builder },
  f: number, d: number, u: number, v: number, s: number,
  layer: number, i: number, j: number, w: number, h: number, packed: number, lightPacked: number,
) {
  const id = packed & 255;
  const ao = [(packed >> 8) & 3, (packed >> 10) & 3, (packed >> 12) & 3, (packed >> 14) & 3];
  const def = blockDef(id);
  const b = def.emissive ? builders.emissive : TRANSLUCENT.has(id) ? builders.translucent : builders.opaque;
  const tex = FACE_LAYER[id * 3 + (f === 2 ? 0 : f === 3 ? 2 : 1)];
  const plane = layer + (s > 0 ? 1 : 0);
  const corners: [number, number][] = [[i, j], [i + w, j], [i + w, j + h], [i, j + h]];
  const base = b.vcount;
  for (let c = 0; c < 4; c++) {
    const pos = [0, 0, 0];
    pos[d] = plane;
    pos[u] = corners[c][0];
    pos[v] = corners[c][1];
    b.pos.push(pos[0], pos[1], pos[2]);
    const nn = [0, 0, 0];
    nn[d] = s * 127;
    b.nor.push(nn[0], nn[1], nn[2]);
    // Colour now only carries shading (AO + face direction); the texture carries the material.
    const k = Math.round((def.emissive ? 1 : AO_CURVE[ao[c]] * FACE_SHADE[f]) * 255);
    b.col.push(k, k, k);
    // World-aligned UVs in block units (the texture array repeats per block): side faces map V to height
    // so grass fringes and log bark stand upright; top/bottom use x/z.
    const uu = d === 0 ? pos[2] : pos[0];
    const vv = d === 1 ? pos[2] : pos[1];
    b.uv.push(uu, vv);
    b.ly.push(tex);
    const lc = (lightPacked >>> (c * 8)) & 255;
    b.lt.push((lc & 15) * 17, (lc >> 4) * 17);
  }
  b.vcount += 4;
  // Flip the diagonal when AO is anisotropic to avoid lighting seams.
  const flip = ao[0] + ao[2] < ao[1] + ao[3];
  const tri = s > 0
    ? flip ? [1, 2, 3, 1, 3, 0] : [0, 1, 2, 0, 2, 3]
    : flip ? [1, 3, 2, 1, 0, 3] : [0, 2, 1, 0, 3, 2];
  for (const t of tri) b.idx.push(base + t);
}

function emitPlant(b: Builder, x: number, y: number, z: number, id: number, sky: number, blk: number) {
  const tex = FACE_LAYER[id * 3 + 1];
  const height = id === Block.WheatSprout ? 0.6 : 1;
  const quads = [
    [[x + 0.15, z + 0.15], [x + 0.85, z + 0.85]],
    [[x + 0.85, z + 0.15], [x + 0.15, z + 0.85]],
  ];
  for (const [[x0, z0], [x1, z1]] of quads) {
    for (const side of [1, -1]) {
      const base = b.vcount;
      const vs = [[x0, y, z0], [x1, y, z1], [x1, y + height, z1], [x0, y + height, z0]];
      vs.forEach((vv, c) => {
        b.pos.push(vv[0], vv[1], vv[2]);
        b.nor.push(0, 127, 0);
        const k = c >= 2 ? 255 : 200;
        b.col.push(k, k, k);
        b.uv.push(c === 1 || c === 2 ? 1 : 0, c >= 2 ? 1 : 0);
        b.ly.push(tex);
        b.lt.push(sky * 17, blk * 17);
      });
      b.vcount += 4;
      const tri = side > 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2];
      for (const t of tri) b.idx.push(base + t);
    }
  }
}

/** Copy a chunk plus a one-block border from its neighbours into a padded volume. */
export function buildPadded(
  getChunkBlocks: (cx: number, cz: number) => Uint8Array | undefined,
  cx: number,
  cz: number,
  out = new Uint8Array(PAD * PAD * PAD_H),
): Uint8Array {
  out.fill(0);
  const S = CHUNK_SIZE;
  const SS = S * S;
  for (let dz = -1; dz <= 1; dz++) {
    for (let dx = -1; dx <= 1; dx++) {
      const src = getChunkBlocks(cx + dx, cz + dz);
      if (!src) continue;
      const x0 = dx === -1 ? S - 1 : 0, x1 = dx === 1 ? 1 : S;
      const z0 = dz === -1 ? S - 1 : 0, z1 = dz === 1 ? 1 : S;
      for (let y = 0; y < WORLD_HEIGHT; y++) {
        for (let z = z0; z < z1; z++) {
          const pz = z + dz * S;
          if (pz < -1 || pz > S) continue;
          for (let x = x0; x < x1; x++) {
            const px = x + dx * S;
            if (px < -1 || px > S) continue;
            out[padIndex(px, y, pz)] = src[x + z * S + y * SS];
          }
        }
      }
    }
  }
  // Bottom padding behaves as bedrock so the world's underside is never drawn.
  for (let i = 0; i < PAD * PAD; i++) out[i] = Block.Bedrock;
  return out;
}
