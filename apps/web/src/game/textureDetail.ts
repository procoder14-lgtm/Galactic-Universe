/**
 * Texture detail levels: the original 16×16 pixel art is upscaled at start-up into sharper or high-definition
 * versions, so every block keeps its look but gains resolution:
 *  - Sharp (24×24 = 576 pixels per face): Scale3x (EPX) edge-aware pixel-art upscale to 48, then resampled to 24 —
 *    crisp pixels, smoother diagonals and outlines, plus a faint per-pixel shade jitter.
 *  - HD (576×576 per face): Scale3x twice (144), smooth bilinear to 576 with premultiplied alpha (no dark fringes on
 *    leaves and plants), then seamless fine "material grain" (fbm value noise) per texture type.
 * All tiles stay seamless (every step wraps around the edges). Pure CPU, done once when a world opens.
 */
export type TextureDetail = 'classic' | 'sharp' | 'hd';
export const DETAIL_SIZE: Record<TextureDetail, number> = { classic: 16, sharp: 24, hd: 576 };

type Img = { w: number; d: Uint8Array };

const eq = (d: Uint8Array, a: number, b: number) => d[a] === d[b] && d[a + 1] === d[b + 1] && d[a + 2] === d[b + 2] && d[a + 3] === d[b + 3];

/** Scale3x / EPX3 on a tiling RGBA image (wraps at the edges). */
function scale3x(src: Img): Img {
  const n = src.w, m = n * 3, out = new Uint8Array(m * m * 4), s = src.d;
  const at = (x: number, y: number) => ((((y + n) % n) * n) + ((x + n) % n)) * 4;
  const put = (ox: number, oy: number, from: number) => { const o = (oy * m + ox) * 4; out[o] = s[from]; out[o + 1] = s[from + 1]; out[o + 2] = s[from + 2]; out[o + 3] = s[from + 3]; };
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const A = at(x - 1, y - 1), B = at(x, y - 1), C = at(x + 1, y - 1), D = at(x - 1, y), E = at(x, y), F = at(x + 1, y), G = at(x - 1, y + 1), H = at(x, y + 1), I = at(x + 1, y + 1);
    let e: number[];
    if (!eq(s, B, H) && !eq(s, D, F)) {
      e = [
        eq(s, D, B) ? D : E, (eq(s, D, B) && !eq(s, E, C)) || (eq(s, B, F) && !eq(s, E, A)) ? B : E, eq(s, B, F) ? F : E,
        (eq(s, D, B) && !eq(s, E, G)) || (eq(s, D, H) && !eq(s, E, A)) ? D : E, E, (eq(s, B, F) && !eq(s, E, I)) || (eq(s, H, F) && !eq(s, E, C)) ? F : E,
        eq(s, D, H) ? D : E, (eq(s, D, H) && !eq(s, E, I)) || (eq(s, H, F) && !eq(s, E, G)) ? H : E, eq(s, H, F) ? F : E,
      ];
    } else e = [E, E, E, E, E, E, E, E, E];
    for (let k = 0; k < 9; k++) put(x * 3 + (k % 3), y * 3 + Math.floor(k / 3), e[k]);
  }
  return { w: m, d: out };
}

function hash(x: number, y: number, s: number) {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(s, 2147483647);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Seamless value noise with integer period `p` (cells). */
function noise(x: number, y: number, p: number, s: number) {
  const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  const g = (i: number, j: number) => hash(((i % p) + p) % p, ((j % p) + p) % p, s);
  return (g(xi, yi) * (1 - u) + g(xi + 1, yi) * u) * (1 - v) + (g(xi, yi + 1) * (1 - u) + g(xi + 1, yi + 1) * u) * v;
}

export interface Material { grain: number; streak?: boolean; glow?: boolean }
/** How much fine surface grain each kind of texture gets in HD. */
export function materialOf(name: string): Material {
  if (/lava|lamp|light_strip|reactor|beacon|power_core|crystal(?!_ore)|conduit|torch/.test(name)) return { grain: 0.03, glow: true };
  if (/metal|alloy|tech|fabricator|lab_tile|window|glass|crate|banner|workbench/.test(name)) return { grain: 0.035 };
  if (/planks|log|wood/.test(name)) return { grain: 0.09, streak: true };
  if (/water|ice/.test(name)) return { grain: 0.03 };
  return { grain: 0.1 }; // stone, dirt, sand, grass, ores, moss, leaves, snow…
}

/** Upscale one 16×16 tiling RGBA layer to the requested size. */
export function upscaleLayer(src16: Uint8Array, size: number, name: string, seed: number): Uint8Array {
  if (size === 16) return src16;
  const base: Img = { w: 16, d: src16 };
  if (size === 24) {
    const big = scale3x(base); // 48
    const out = new Uint8Array(24 * 24 * 4);
    for (let y = 0; y < 24; y++) for (let x = 0; x < 24; x++) {
      const i = ((y * 2 + 1) * 48 + (x * 2 + 1)) * 4, o = (y * 24 + x) * 4;
      const j = 1 + (hash(x, y, seed) - 0.5) * 0.06;
      out[o] = Math.min(255, big.d[i] * j); out[o + 1] = Math.min(255, big.d[i + 1] * j); out[o + 2] = Math.min(255, big.d[i + 2] * j); out[o + 3] = big.d[i + 3];
    }
    return out;
  }
  // HD
  const mid = scale3x(scale3x(base)); // 144
  const n = mid.w, d = mid.d, out = new Uint8Array(size * size * 4);
  const mat = materialOf(name);
  let binary = true;
  for (let i = 3; i < src16.length; i += 4) if (src16[i] !== 0 && src16[i] !== 255) { binary = false; break; }
  const k = n / size;
  for (let y = 0; y < size; y++) {
    const sy = (y + 0.5) * k - 0.5, y0 = Math.floor(sy), fy = sy - y0;
    const r0 = ((y0 % n) + n) % n, r1 = (r0 + 1) % n;
    for (let x = 0; x < size; x++) {
      const sx = (x + 0.5) * k - 0.5, x0 = Math.floor(sx), fx = sx - x0;
      const c0 = ((x0 % n) + n) % n, c1 = (c0 + 1) % n;
      const a = (r0 * n + c0) * 4, b = (r0 * n + c1) * 4, c = (r1 * n + c0) * 4, e = (r1 * n + c1) * 4;
      const w00 = (1 - fx) * (1 - fy), w10 = fx * (1 - fy), w01 = (1 - fx) * fy, w11 = fx * fy;
      const al = (d[a + 3] * w00 + d[b + 3] * w10 + d[c + 3] * w01 + d[e + 3] * w11);
      const o = (y * size + x) * 4;
      if (al < 1) { out[o + 3] = 0; continue; }
      // Premultiplied bilinear (transparent neighbours don't darken edges).
      let r = (d[a] * d[a + 3] * w00 + d[b] * d[b + 3] * w10 + d[c] * d[c + 3] * w01 + d[e] * d[e + 3] * w11) / al;
      let g = (d[a + 1] * d[a + 3] * w00 + d[b + 1] * d[b + 3] * w10 + d[c + 1] * d[c + 3] * w01 + d[e + 1] * d[e + 3] * w11) / al;
      let bl = (d[a + 2] * d[a + 3] * w00 + d[b + 2] * d[b + 3] * w10 + d[c + 2] * d[c + 3] * w01 + d[e + 2] * d[e + 3] * w11) / al;
      // Seamless material grain: three octaves (fine to coarse), stretched along the grain for wood.
      const u = x / size, v = y / size;
      const gx = mat.streak ? u * 6 : u * 48, gy = mat.streak ? v * 96 : v * 48;
      const det = noise(gx, gy, mat.streak ? 6 : 48, seed) * 0.5 + noise(gx * 2, gy * 2, mat.streak ? 12 : 96, seed + 1) * 0.3 + noise(u * 192, v * 192, 192, seed + 2) * 0.2 - 0.5;
      const m = 1 + det * 2 * mat.grain;
      r *= m; g *= m; bl *= m;
      out[o] = Math.max(0, Math.min(255, r)); out[o + 1] = Math.max(0, Math.min(255, g)); out[o + 2] = Math.max(0, Math.min(255, bl));
      out[o + 3] = binary ? (al > 127 ? 255 : 0) : Math.round(al);
    }
  }
  return out;
}
