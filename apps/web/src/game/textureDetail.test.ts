import { describe, expect, it } from 'vitest';
import { upscaleLayer } from './textureDetail';

function checker(alphaHoles = false) {
  const d = new Uint8Array(16 * 16 * 4);
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
    const o = (y * 16 + x) * 4, on = ((x >> 2) + (y >> 2)) % 2;
    d[o] = on ? 200 : 60; d[o + 1] = on ? 150 : 90; d[o + 2] = 40; d[o + 3] = alphaHoles && x % 5 === 2 ? 0 : 255;
  }
  return d;
}

describe('texture detail upscaler', () => {
  it('produces 24×24 (576 pixels per face) and 576×576 layers', () => {
    expect(upscaleLayer(checker(), 24, 'stone', 1).length).toBe(24 * 24 * 4);
    expect(upscaleLayer(checker(), 576, 'stone', 1).length).toBe(576 * 576 * 4);
  });

  it('HD stays seamless across the tile edge and keeps cut-out alpha crisp', () => {
    const n = 576, d = upscaleLayer(checker(true), n, 'leaves', 3);
    // Opposite edges continue into each other (wrap): compare the last and first columns' colour step
    // with a typical step inside the tile.
    let edge = 0, inner = 0, rows = 0;
    for (let y = 0; y < n; y += 7) {
      const L = (y * n + (n - 1)) * 4, F = (y * n) * 4, I0 = (y * n + 143) * 4, I1 = (y * n + 144) * 4; // an internal boundary of the same kind (source x 3 → 4)
      if (!d[L + 3] || !d[F + 3] || !d[I0 + 3] || !d[I1 + 3]) continue;
      edge += Math.abs(d[L] - d[F]); inner += Math.abs(d[I0] - d[I1]); rows++;
    }
    expect(rows).toBeGreaterThan(10);
    expect(Math.abs(edge / rows - inner / rows)).toBeLessThan(12);
    for (let i = 3; i < d.length; i += 4) expect(d[i] === 0 || d[i] === 255).toBe(true);
  });
});
