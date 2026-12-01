import { describe, expect, it } from 'vitest';
import { Block, PLANETS, SEA_LEVEL } from '@galactic/shared';
import { World } from './world.js';
import { SPAWN_TABLE } from './creature-specs.js';

function census(planet: 'pyra' | 'thalassa', seed: number) {
  const w = new World(seed, planet);
  const count = new Map<number, number>();
  for (let cx = -3; cx <= 3; cx++) for (let cz = -3; cz <= 3; cz++) {
    const c = w.ensureChunk(cx, cz);
    for (let x = 0; x < 16; x++) for (let z = 0; z < 16; z++) {
      const b = c.blocks[x + z * 16 + SEA_LEVEL * 256];
      count.set(b, (count.get(b) ?? 0) + 1);
    }
  }
  return { w, count };
}

describe('new planets', () => {
  it('Pyra is basalt with lava seas, Thalassa is mostly ocean with islands', () => {
    for (const seed of [1, 42, 777]) {
      const pyra = census('pyra', seed);
      expect(pyra.count.get(Block.Lava) ?? 0).toBeGreaterThan(0);
      expect(pyra.count.get(Block.Water) ?? 0).toBe(0);
      const th = census('thalassa', seed);
      const total = [...th.count.values()].reduce((a, b) => a + b, 0);
      expect((th.count.get(Block.Water) ?? 0) / total).toBeGreaterThan(0.4);
    }
  });

  it('players spawn on dry land and both planets have creatures and a star-map entry', () => {
    for (const id of ['pyra', 'thalassa'] as const) {
      const w = new World(5, id);
      const s = w.findSpawn();
      const below = w.getBlock(Math.floor(s.x), Math.floor(s.y) - 1, Math.floor(s.z));
      expect(below).not.toBe(Block.Lava);
      expect(below).not.toBe(Block.Water);
      expect(SPAWN_TABLE[id].day.length).toBeGreaterThan(0);
      expect(PLANETS[id].orbit).toBeGreaterThan(0);
    }
  });
});
