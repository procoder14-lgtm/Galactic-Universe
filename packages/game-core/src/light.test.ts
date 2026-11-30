import { describe, expect, it } from 'vitest';
import { Block, CHUNK_SIZE, WORLD_HEIGHT } from '@galactic/shared';
import { World } from './world.js';
import { REGION, buildRegion, computeLight, paddedFromRegion, regionIndex } from './light.js';
import { meshChunk } from './mesher.js';

describe('voxel lighting', () => {
  // A solid slab from y=0..40 with a sealed room carved inside the centre chunk.
  const flat = () => {
    const region = new Uint8Array(REGION * REGION * WORLD_HEIGHT);
    for (let y = 0; y <= 40; y++) for (let z = 0; z < REGION; z++) for (let x = 0; x < REGION; x++) region[regionIndex(x, y, z)] = Block.Stone;
    for (let y = 20; y < 24; y++) for (let z = 20; z < 28; z++) for (let x = 20; x < 28; x++) region[regionIndex(x, y, z)] = Block.Air;
    return region;
  };

  it('open sky is fully lit, sealed caves are dark', () => {
    const l = computeLight(flat());
    expect(l.sky[regionIndex(24, 60, 24)]).toBe(15);
    expect(l.sky[regionIndex(24, 21, 24)]).toBe(0);
    expect(l.block[regionIndex(24, 21, 24)]).toBe(0);
  });

  it('a Star Lamp lights the cave, fading with distance', () => {
    const r = flat();
    r[regionIndex(20, 20, 20)] = Block.Lamp;
    const l = computeLight(r);
    expect(l.block[regionIndex(21, 20, 20)]).toBe(14);
    expect(l.block[regionIndex(24, 22, 22)]).toBe(15 - (4 + 2 + 2));
    expect(l.block[regionIndex(27, 23, 27)]).toBe(0); // 17 blocks away: out of range
  });

  it('sunlight spreads sideways into a cave opening', () => {
    const r = flat();
    for (let y = 24; y <= 40; y++) r[regionIndex(27, y, 24)] = Block.Air; // shaft to the surface
    const l = computeLight(r);
    expect(l.sky[regionIndex(27, 22, 24)]).toBe(15); // directly under the shaft
    expect(l.sky[regionIndex(22, 22, 24)]).toBe(10); // 5 blocks sideways
  });

  it('lights generated terrain and meshes fast enough for low-end devices', () => {
    const w = new World(77, 'verdania');
    for (let x = -1; x <= 1; x++) for (let z = -1; z <= 1; z++) w.ensureChunk(x, z);
    const t0 = performance.now();
    const region = buildRegion((cx, cz) => w.getChunk(cx, cz)?.blocks, 0, 0);
    const light = computeLight(region);
    const { padded, light: pl } = paddedFromRegion(region, light);
    const mesh = meshChunk(padded, pl);
    const ms = performance.now() - t0;
    expect(mesh.opaque.light.length / 2).toBe(mesh.opaque.positions.length / 3);
    // Region content must match the world exactly.
    expect(padded[1 + 18 + 18 * 18 * 31]).toBe(w.getBlock(0, 30, 0));
    console.log(`light+mesh one chunk: ${ms.toFixed(1)} ms`);
    expect(ms).toBeLessThan(400);
  });

  it('mesh without light data still works (full sky)', () => {
    const r = flat();
    const { padded } = paddedFromRegion(r);
    const m = meshChunk(padded);
    expect(m.opaque.light.every((v, i) => (i % 2 === 0 ? v === 255 : v === 0))).toBe(true);
  });
});
void CHUNK_SIZE;

import { buildLodTile } from './lod.js';
import { TerrainGenerator } from './terrain.js';
describe('distant LOD tiles', () => {
  it('match the terrain height function and face upward', () => {
    const gen = new TerrainGenerator(5, 'verdania');
    const t = buildLodTile(gen, 128, -256, 128, 8);
    const n = 17;
    expect(t.positions.length).toBe(n * n * 3);
    expect(t.indices.length).toBe(16 * 16 * 6);
    const h = gen.heightAt(128 + 8 * 3, -256 + 8 * 2);
    expect(t.positions[(3 + 2 * n) * 3 + 1]).toBe(Math.max(h, 32) + 1);
    for (let k = 1; k < t.normals.length; k += 3) expect(t.normals[k]).toBeGreaterThan(0);
  });
});
