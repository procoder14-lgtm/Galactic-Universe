import { Block, SEA_LEVEL, blockDef } from '@galactic/shared';
import type { TerrainGenerator } from './terrain.js';

export interface LodMesh {
  positions: Float32Array;
  normals: Int8Array;
  colors: Uint8Array;
  indices: Uint32Array;
}

/**
 * Distant-terrain level of detail: a coarse heightfield for a square tile, sampled from the same
 * deterministic height function as real chunks (so it lines up with the terrain it stands in for).
 * Costs (size/step + 1)² height samples and no voxel data at all.
 */
export function buildLodTile(gen: TerrainGenerator, x0: number, z0: number, size: number, step: number): LodMesh {
  const n = size / step + 1;
  const p = gen.planet;
  const heights = new Float32Array(n * n);
  const water = new Uint8Array(n * n);
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const h = gen.heightAt(x0 + i * step, z0 + j * step);
      const wet = p.liquid !== Block.Air && h < SEA_LEVEL;
      heights[i + j * n] = (wet ? SEA_LEVEL : h) + 1;
      water[i + j * n] = wet ? 1 : 0;
    }
  const positions = new Float32Array(n * n * 3);
  const normals = new Int8Array(n * n * 3);
  const colors = new Uint8Array(n * n * 3);
  const surface = blockDef(p.surface), shore = blockDef(p.shore), rock = blockDef(p.rock), liquid = blockDef(p.liquid);
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const k = i + j * n;
      const h = heights[k];
      positions.set([x0 + i * step, h, z0 + j * step], k * 3);
      const hl = heights[Math.max(0, i - 1) + j * n], hr = heights[Math.min(n - 1, i + 1) + j * n];
      const hd = heights[i + Math.max(0, j - 1) * n], hu = heights[i + Math.min(n - 1, j + 1) * n];
      const nx = hl - hr, nz = hd - hu, ny = 2 * step;
      const len = Math.hypot(nx, ny, nz);
      normals.set([Math.round((nx / len) * 127), Math.round((ny / len) * 127), Math.round((nz / len) * 127)], k * 3);
      const slope = 1 - ny / len;
      let hex = water[k] ? liquid.top : h <= SEA_LEVEL + 2 && p.liquid !== Block.Air ? shore.top : slope > 0.45 ? rock.side : surface.top;
      if (p.id === 'rubra' && slope > 0.3) hex = rock.side;
      colors.set([(hex >> 16) & 255, (hex >> 8) & 255, hex & 255], k * 3);
    }
  const indices = new Uint32Array((n - 1) * (n - 1) * 6);
  let q = 0;
  for (let j = 0; j < n - 1; j++)
    for (let i = 0; i < n - 1; i++) {
      const a = i + j * n, b = a + 1, c = a + n, d = c + 1;
      indices.set([a, c, b, b, c, d], q);
      q += 6;
    }
  return { positions, normals, colors, indices };
}
