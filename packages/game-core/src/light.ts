import { BLOCKS, Block, CHUNK_SIZE, WORLD_HEIGHT } from '@galactic/shared';
import { PAD, PAD_H, padIndex } from './mesher.js';

/**
 * Voxel light propagation (sky light + block light, levels 0–15), computed in a worker for a
 * 3×3-chunk region so light can flow in from neighbouring chunks (a lamp's light reaches 14 blocks).
 *
 * Sky light: straight down columns at full strength, then flood-fills sideways/down into caves,
 * losing 1 level per block. Block light: flood-fill from emissive blocks.
 * Leaves, water and ice let light through but absorb one extra level.
 */
export const REGION = CHUNK_SIZE * 3;
const RR = REGION * REGION;
export const regionIndex = (x: number, y: number, z: number) => x + z * REGION + y * RR;

/** 0 = opaque, 1 = clear, 2 = clear but absorbs one extra level. */
const PASS = new Uint8Array(256);
const EMIT = new Uint8Array(256);
for (const def of Object.values(BLOCKS)) {
  const absorbing = def.id === Block.Leaves || def.id === Block.Water || def.id === Block.Ice;
  PASS[def.id] = def.id === Block.Air || def.plant || def.id === Block.Glass ? 1 : absorbing ? 2 : !def.solid || def.transparent ? 1 : 0;
}
PASS[Block.Air] = 1;
EMIT[Block.Lamp] = 15;
EMIT[Block.Torch] = 14;
EMIT[Block.Lava] = 15;
EMIT[Block.LightStrip] = 12;
EMIT[Block.CrystalOre] = 7;
EMIT[Block.Conduit] = 12;
EMIT[Block.Reactor] = 15;
EMIT[Block.Beacon] = 14;
EMIT[Block.AlienCap] = 9;
EMIT[Block.RedCrystal] = 10;
EMIT[Block.PowerCore] = 13;

export interface LightVolume { sky: Uint8Array; block: Uint8Array }

/** Copy the 3×3 chunks around (cx, cz) into one region array. Missing chunks are left as air. */
export function buildRegion(
  getChunkBlocks: (cx: number, cz: number) => Uint8Array | undefined,
  cx: number, cz: number,
  out = new Uint8Array(RR * WORLD_HEIGHT),
): Uint8Array {
  const S = CHUNK_SIZE, SS = S * S;
  for (let dz = -1; dz <= 1; dz++)
    for (let dx = -1; dx <= 1; dx++) {
      const src = getChunkBlocks(cx + dx, cz + dz);
      const ox = (dx + 1) * S, oz = (dz + 1) * S;
      for (let y = 0; y < WORLD_HEIGHT; y++)
        for (let z = 0; z < S; z++) {
          const di = ox + (oz + z) * REGION + y * RR;
          if (!src) { out.fill(0, di, di + S); continue; }
          const si = z * S + y * SS;
          out.set(src.subarray(si, si + S), di);
        }
    }
  return out;
}

export function computeLight(region: Uint8Array): LightVolume {
  const N = RR * WORLD_HEIGHT;
  const sky = new Uint8Array(N);
  const block = new Uint8Array(N);
  const queue = new Int32Array(N);
  const top = new Int16Array(RR); // first cell (from the top) that is not fully clear

  // 1. Direct sunlight down each column.
  for (let i = 0; i < RR; i++) {
    let y = WORLD_HEIGHT - 1;
    for (; y >= 0; y--) {
      const idx = i + y * RR;
      if (PASS[region[idx]] !== 1) break;
      sky[idx] = 15;
    }
    top[i] = y;
  }
  // 2. Seed the flood-fill only with sunlit cells next to shadow (keeps the queue small).
  let head = 0, tail = 0;
  for (let z = 0; z < REGION; z++)
    for (let x = 0; x < REGION; x++) {
      const ci = x + z * REGION;
      let maxTop = top[ci];
      if (x > 0) maxTop = Math.max(maxTop, top[ci - 1]);
      if (x < REGION - 1) maxTop = Math.max(maxTop, top[ci + 1]);
      if (z > 0) maxTop = Math.max(maxTop, top[ci - REGION]);
      if (z < REGION - 1) maxTop = Math.max(maxTop, top[ci + REGION]);
      for (let y = top[ci] + 1; y <= maxTop + 1 && y < WORLD_HEIGHT; y++) queue[tail++] = ci + y * RR;
    }
  flood(region, sky, queue, head, tail);

  // 3. Block light from emitters.
  head = 0; tail = 0;
  for (let i = 0; i < N; i++) {
    const e = EMIT[region[i]];
    if (e) { block[i] = e; queue[tail++] = i; }
  }
  flood(region, block, queue, head, tail);
  return { sky, block };
}

function flood(region: Uint8Array, light: Uint8Array, queue: Int32Array, head: number, tail: number): void {
  const N = queue.length;
  while (head !== tail) {
    const i = queue[head];
    head = (head + 1) % N;
    const l = light[i];
    if (l <= 1) continue;
    const x = i % REGION;
    const z = Math.floor(i / REGION) % REGION;
    const y = Math.floor(i / RR);
    for (let k = 0; k < 6; k++) {
      let n: number;
      if (k === 0) { if (x === 0) continue; n = i - 1; }
      else if (k === 1) { if (x === REGION - 1) continue; n = i + 1; }
      else if (k === 2) { if (z === 0) continue; n = i - REGION; }
      else if (k === 3) { if (z === REGION - 1) continue; n = i + REGION; }
      else if (k === 4) { if (y === 0) continue; n = i - RR; }
      else { if (y === WORLD_HEIGHT - 1) continue; n = i + RR; }
      const p = PASS[region[n]];
      if (!p) continue;
      const nl = l - (p === 2 ? 2 : 1);
      if (nl > light[n]) {
        light[n] = nl;
        queue[tail] = n;
        tail = (tail + 1) % N;
      }
    }
  }
}

/**
 * Extract the mesher's padded block volume plus matching padded light volumes for the centre chunk.
 * Above the world is full sky; below is bedrock.
 */
export function paddedFromRegion(region: Uint8Array, light?: LightVolume): { padded: Uint8Array; light?: LightVolume } {
  const padded = new Uint8Array(PAD * PAD * PAD_H);
  const ps = light ? new Uint8Array(PAD * PAD * PAD_H) : undefined;
  const pb = light ? new Uint8Array(PAD * PAD * PAD_H) : undefined;
  const S = CHUNK_SIZE;
  for (let y = -1; y <= WORLD_HEIGHT; y++)
    for (let z = -1; z <= S; z++)
      for (let x = -1; x <= S; x++) {
        const pi = padIndex(x, y, z);
        if (y < 0) { padded[pi] = Block.Bedrock; continue; }
        if (y >= WORLD_HEIGHT) { if (ps) ps[pi] = 15; continue; }
        const ri = regionIndex(x + S, y, z + S);
        padded[pi] = region[ri];
        if (ps && pb && light) { ps[pi] = light.sky[ri]; pb[pi] = light.block[ri]; }
      }
  return { padded, light: ps && pb ? { sky: ps, block: pb } : undefined };
}
