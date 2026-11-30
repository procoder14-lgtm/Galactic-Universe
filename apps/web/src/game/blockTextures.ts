import * as THREE from 'three';
import { TEXTURES, type TextureName } from '@galactic/shared';

/**
 * Original 16×16 pixel-art block textures, drawn procedurally at start-up (no image downloads,
 * ~47 KB of GPU memory as one texture array). Each recipe paints with a small palette and a seeded
 * random generator so the result is crisp, deterministic pixel art.
 */
const S = 16;
type RGBA = [number, number, number, number];
type Px = (x: number, y: number) => RGBA;

const hex = (h: number, a = 255): RGBA => [(h >> 16) & 255, (h >> 8) & 255, h & 255, a];
const shade = (c: RGBA, k: number): RGBA => [Math.min(255, c[0] * k), Math.min(255, c[1] * k), Math.min(255, c[2] * k), c[3]];
const CLEAR: RGBA = [0, 0, 0, 0];

function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => ((s = Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x6d2b79f5 >>> 0), (s >>> 8) / 16777216);
}

/** Pick from a palette with a random generator (stable per pixel). */
function speckle(pal: number[], seed: number, weights?: number[]): Px {
  const r = rng(seed);
  const grid: RGBA[] = [];
  const w = weights ?? pal.map(() => 1);
  const tot = w.reduce((a, b) => a + b, 0);
  for (let i = 0; i < S * S; i++) {
    let t = r() * tot, k = 0;
    while (t > w[k]) { t -= w[k]; k++; }
    grid.push(hex(pal[Math.min(k, pal.length - 1)]));
  }
  return (x, y) => grid[y * S + x];
}

function cells(seed: number, n: number) {
  const r = rng(seed);
  const pts = Array.from({ length: n }, () => [r() * S, r() * S, r()]);
  // Wrap-around Voronoi so the texture tiles seamlessly.
  return (x: number, y: number) => {
    let best = 1e9, second = 1e9, id = 0;
    pts.forEach(([px, py], i) => {
      for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) {
        const d = (x + 0.5 - px - ox) ** 2 + (y + 0.5 - py - oy) ** 2;
        if (d < best) { second = best; best = d; id = i; } else if (d < second) second = d;
      }
    });
    return { id, edge: Math.sqrt(second) - Math.sqrt(best), v: pts[id][2] };
  };
}

const R: Record<TextureName, Px> = {} as Record<TextureName, Px>;

// ── Natural ground ──
const grassPal = [0x4c9a2c, 0x58aa34, 0x64b63c, 0x6fc244, 0x438a28];
R.grass_top = speckle(grassPal, 11, [3, 4, 3, 1.2, 1.5]);
const dirt = speckle([0x6e4b2f, 0x7b5636, 0x86603e, 0x5f4027, 0x8f6a46], 12, [3, 3, 2, 2, 0.6]);
R.dirt = (x, y) => (rng(x * 31 + y * 7 + 5)() < 0.04 ? hex(0x8c8a84) : dirt(x, y));
{
  const r = rng(13);
  const depth = Array.from({ length: S }, () => 3 + Math.floor(r() * 3));
  R.grass_side = (x, y) => (y < depth[x] ? R.grass_top(x, y) : y === depth[x] && r() < 0.5 ? shade(R.grass_top(x, y), 0.75) : R.dirt(x, y));
}
R.stone = (() => {
  const base = speckle([0x7c7e82, 0x87898d, 0x717377, 0x929498], 21, [3, 3, 2, 1.5]);
  const c = cells(22, 7);
  return (x, y) => { const k = c(x, y); return k.edge < 0.55 ? shade(base(x, y), 0.8) : base(x, y); };
})();
R.sand = speckle([0xdccb8e, 0xd4c184, 0xe6d69c, 0xcbb67a], 31, [3, 3, 2, 1.5]);
R.red_sand = speckle([0xc8693a, 0xbd6034, 0xd47442, 0xae552c], 32, [3, 3, 2, 1.2]);
R.red_rock = (() => {
  const s = speckle([0x9c4a2e, 0x914429, 0xa65233, 0x853d24], 33);
  return (x, y) => { const band = Math.floor((y + (x > 8 ? 1 : 0)) / 4) % 2; return shade(s(x, y), band ? 0.88 : 1.04); };
})();
R.snow = speckle([0xf4f8fc, 0xeaf1f8, 0xffffff, 0xdfe8f2], 41, [3, 3, 2, 1]);
{
  const r = rng(42);
  const depth = Array.from({ length: S }, () => 2 + Math.floor(r() * 3));
  R.snow_side = (x, y) => (y < depth[x] ? R.snow(x, y) : R.dirt(x, y));
}
R.ice = (() => {
  const s = speckle([0xa8d8f0, 0x9ccfea, 0xb8e2f6], 43);
  return (x, y) => { const c = s(x, y); const streak = (x + y * 2) % 11 === 0; return [...(streak ? shade(c, 1.15) : c).slice(0, 3), 200] as RGBA; };
})();
R.water = (() => {
  const s = speckle([0x2f6fd0, 0x3478d8, 0x2a66c4], 51);
  return (x, y) => { const wave = (y + Math.round(Math.sin(x * 0.8) * 1.2)) % 6 === 0; const c = wave ? hex(0x5d9cf0) : s(x, y); return [c[0], c[1], c[2], 170]; };
})();
R.bedrock = speckle([0x2a2a2e, 0x3c3c42, 0x18181c, 0x50505a], 61, [3, 2, 2, 1]);
R.basalt = (() => {
  const s = speckle([0x3c3a40, 0x34323a, 0x45434a, 0x2c2a30], 62);
  return (x, y) => shade(s(x, y), x % 5 === 0 ? 0.8 : 1);
})();
R.farmland = (x, y) => (y % 4 === 0 ? shade(R.dirt(x, y), 0.62) : shade(R.dirt(x, y), 0.82));

// ── Wood & foliage ──
R.log_side = (() => {
  const s = speckle([0x6b4f2c, 0x5e4426, 0x775a34, 0x523b20], 71);
  const r = rng(72);
  const dark = Array.from({ length: S }, () => r() < 0.3);
  return (x, y) => shade(s(x, y), dark[x] ? 0.78 : 1);
})();
R.log_top = (x, y) => {
  const d = Math.hypot(x - 7.5, y - 7.5);
  if (d > 6.6) return R.log_side(x, y);
  return hex(Math.floor(d) % 2 ? 0xb08d58 : 0x9c7a48);
};
R.leaves = speckle([0x2f6e22, 0x3a8229, 0x28601d, 0x449030, 0x1f501a], 81, [3, 3, 2, 1.2, 1]);
R.planks = (() => {
  const s = speckle([0xc49a5c, 0xb88e52, 0xcfa668, 0xae8448], 91);
  return (x, y) => {
    const board = Math.floor(y / 4);
    if (y % 4 === 3) return hex(0x7a5a32);
    const seam = (x + board * 6) % 16 === 0;
    return seam ? hex(0x8a6a40) : shade(s(x, y), board % 2 ? 0.95 : 1.03);
  };
})();
R.tall_grass = (() => {
  const r = rng(101);
  const blades = Array.from({ length: 7 }, () => ({ x: 1 + Math.floor(r() * 14), h: 6 + Math.floor(r() * 9), lean: r() < 0.5 ? -1 : 1 }));
  return (x, y) => {
    for (const b of blades) {
      const top = 16 - b.h;
      if (y >= top) {
        const bx = b.x + (y < top + 3 ? b.lean * (y - top < 2 ? 1 : 0) : 0);
        if (x === bx) return hex(y < top + 3 ? 0x7cc84a : y > 12 ? 0x3f8a26 : 0x5aa834);
      }
    }
    return CLEAR;
  };
})();
const flower = (petal: number, centre: number): Px => (x, y) => {
  if (x === 7 && y >= 8) return hex(0x3f8a26);
  if ((x === 5 || x === 6) && y === 11) return hex(0x4f9a30);
  if (x === 8 && y === 12) return hex(0x4f9a30);
  const dx = x - 7, dy = y - 5;
  if (dx === 0 && dy === 0) return hex(centre);
  if (Math.abs(dx) + Math.abs(dy) <= 2 && y <= 7) return Math.abs(dx) + Math.abs(dy) === 2 ? shade(hex(petal), 0.8) : hex(petal);
  return CLEAR;
};
R.red_flower = flower(0xe8403a, 0xffd040);
R.blue_flower = flower(0x58a8ff, 0xffffff);
R.wheat = (x, y) => (x % 3 === 1 && y > 2 ? hex(y < 6 ? 0xe8cc58 : 0xc8b040) : x % 3 === 0 && y < 6 && y > 1 ? hex(0xd8c050) : CLEAR);
R.wheat_sprout = (x, y) => (x % 4 === 1 && y > 8 ? hex(0x6ab040) : CLEAR);
R.fungus = (x, y) => (y > 9 && (x * 7 + y) % 5 < 2 ? hex(y < 12 ? 0xffc46a : 0xe89a40) : CLEAR);

// ── Ores ──
const ore = (color: number, seed: number, glow = false): Px => {
  const r = rng(seed);
  const spots = new Set<number>();
  for (let k = 0; k < 4; k++) {
    const cx = 2 + Math.floor(r() * 12), cy = 2 + Math.floor(r() * 12);
    for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1], [-1, 0]]) if (r() < 0.8) spots.add((cy + dy) * S + cx + dx);
  }
  return (x, y) => (spots.has(y * S + x) ? shade(hex(color), glow ? 1 : 0.9 + ((x + y) % 2) * 0.15) : R.stone(x, y));
};
R.coal_ore = ore(0x222226, 111);
R.iron_ore = ore(0xd8a070, 112);
R.crystal_ore = ore(0x58e0ff, 113, true);

// ── Built & sci-fi ──
R.cobble = (() => {
  const c = cells(121, 9);
  return (x, y) => { const k = c(x, y); return k.edge < 0.7 ? hex(0x4e5054) : hex([0x7a7c80, 0x6c6e72, 0x85878b, 0x606266][Math.floor(k.v * 4)]); };
})();
R.glass = (x, y) => {
  if (x === 0 || y === 0 || x === 15 || y === 15) return hex(0xdff4ff, 235);
  if ((x + y === 6 || x + y === 7) && x > 1 && y > 1) return [255, 255, 255, 160];
  return [210, 238, 250, 45];
};
R.metal_plate = (x, y) => {
  const edge = x === 0 || y === 0 || x === 15 || y === 15;
  const rivet = (x === 2 || x === 13) && (y === 2 || y === 13);
  if (rivet) return hex(0xe8eef4);
  if (edge) return hex(0x8a929c);
  return hex(((x >> 2) + (y >> 2)) % 2 ? 0xb9c2cc : 0xb0b9c3);
};
R.lamp = (x, y) => {
  if (x === 0 || y === 0 || x === 15 || y === 15) return hex(0x9a8a5a);
  const d = Math.hypot(x - 7.5, y - 7.5);
  return hex(d < 3 ? 0xfffbe0 : d < 6 ? 0xfff1a8 : 0xffe680);
};
R.fabricator_top = (x, y) => {
  if (x < 2 || y < 2 || x > 13 || y > 13) return hex(0x5c6470);
  if (x === 7 || y === 7) return hex(0x58e0ff);
  return hex((x + y) % 4 === 0 ? 0x2a3a48 : 0x1e2c38);
};
R.fabricator_side = (x, y) => (y === 2 || y === 3 ? hex(0x5c6470) : y === 3 && x % 4 === 1 ? hex(0x58e0ff) : x >= 6 && x <= 9 && y >= 6 && y <= 9 ? hex(0x58e0ff) : R.planks(x, y));
R.alien_moss_top = (() => {
  const s = speckle([0x8a4fd0, 0x7a44bc, 0x9a5ce0, 0x6a3aa8], 131);
  const r = rng(132);
  const glow = new Set(Array.from({ length: 6 }, () => Math.floor(r() * 256)));
  return (x, y) => (glow.has(y * S + x) ? hex(0xff7ad8) : s(x, y));
})();
{
  const r = rng(133);
  const depth = Array.from({ length: S }, () => 2 + Math.floor(r() * 3));
  R.alien_moss_side = (x, y) => (y < depth[x] ? R.alien_moss_top(x, y) : R.basalt(x, y));
}
R.dark_alloy = (x, y) => {
  if (x === 0 || y === 0) return hex(0x16181e);
  if (x === 15 || y === 15) return hex(0x3a3e4a);
  if ((x === 3 && y === 3) || (x === 12 && y === 12)) return hex(0xff4a5a);
  return hex(y === 8 ? 0x1e2028 : (x + y) % 7 === 0 ? 0x30333e : 0x2a2d38);
};
R.conduit = (x, y) => (y >= 6 && y <= 9 ? hex(y === 7 || y === 8 ? 0xffd0d8 : 0xff4a5a) : R.dark_alloy(x, y));
R.lab_tile = (x, y) => (x % 8 === 0 || y % 8 === 0 ? hex(0xb8c0ca) : hex(((x >> 3) + (y >> 3)) % 2 ? 0xeef2f7 : 0xe4e9f0));
R.reactor = (x, y) => { const d = Math.hypot(x - 7.5, y - 7.5); return hex(d < 2.5 ? 0xffffff : d < 5 ? 0x9ff6ff : (x + y) % 2 ? 0x4ad8f0 : 0x3ac0d8); };
R.beacon = (x, y) => { const d = Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5)); return hex(d < 3 ? 0xe8ffd8 : d < 6 ? 0x9cff7a : 0x5a9a48); };
R.alien_stem = (x, y) => shade(hex(0xd8b8c8), x % 3 === 0 ? 0.85 : 1 - ((y * 5 + x) % 7) * 0.02);
R.alien_cap = (() => {
  const s = speckle([0xc23a7a, 0xb03070, 0xd04888], 141);
  const r = rng(142);
  const spots = Array.from({ length: 4 }, () => [1 + r() * 14, 1 + r() * 14, 1 + r() * 1.5]);
  return (x, y) => (spots.some(([sx, sy, sr]) => Math.hypot(x - sx, y - sy) < sr) ? hex(0xffb0e0) : s(x, y));
})();
R.red_crystal = (x, y) => { const f = (Math.floor((x + y) / 4) + Math.floor((x - y + 16) / 5)) % 3; return hex([0xff5a3a, 0xe8442c, 0xffa070][f]); };
R.power_core = (x, y) => { const d = Math.abs(x - 7.5) + Math.abs(y - 7.5); return hex(d < 3 ? 0xffffff : d < 6 ? 0xff7ac0 : d < 8 ? 0xff3a8a : 0x5a1a38); };
R.crate = (x, y) => {
  if (x === 0 || y === 0 || x === 15 || y === 15 || x === 1 || y === 14) return hex(0x3a4a30);
  if (x === y || x === 15 - y) return hex(0x4a5a40);
  if (y === 7 && x > 5 && x < 10) return hex(0xffc040);
  return hex((y % 4 === 0) ? 0x50603f : 0x5a6a50);
};
R.missing = (x, y) => hex(((x >> 2) + (y >> 2)) % 2 ? 0xff00ff : 0x000000);

/** Paint one texture into RGBA (row 0 = bottom, as GL expects; recipes are drawn top-down). */
function paint(name: TextureName, out: Uint8Array, offset: number) {
  const f = R[name] ?? R.missing;
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      const c = f(x, y);
      out.set(c, offset + ((S - 1 - y) * S + x) * 4);
    }
}

let cached: THREE.DataArrayTexture | null = null;

/** The block texture array (one 16×16 layer per name in shared/textures.ts). */
export function blockTextureArray(): THREE.DataArrayTexture {
  if (cached) return cached;
  const data = new Uint8Array(S * S * 4 * TEXTURES.length);
  TEXTURES.forEach((name, i) => paint(name, data, i * S * S * 4));
  const t = new THREE.DataArrayTexture(data, S, S, TEXTURES.length);
  t.magFilter = THREE.NearestFilter;
  t.minFilter = THREE.NearestMipmapLinearFilter; // crisp up close, no shimmer far away
  t.generateMipmaps = true;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.NoColorSpace;
  t.needsUpdate = true;
  cached = t;
  return t;
}

const urls = new Map<string, string>();
/** Data URL of one texture (for inventory icons). Rendered 4× with crisp pixels. */
export function textureDataUrl(name: TextureName): string {
  const hit = urls.get(name);
  if (hit) return hit;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d')!;
  const img = g.createImageData(S, S);
  const f = R[name] ?? R.missing;
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) img.data.set(f(x, y), (y * S + x) * 4);
  g.putImageData(img, 0, 0);
  const url = c.toDataURL();
  urls.set(name, url);
  return url;
}
