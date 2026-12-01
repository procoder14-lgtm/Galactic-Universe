import * as THREE from 'three';
import { TEXTURES, type TextureName } from '@galactic/shared';
import { DETAIL_SIZE, upscaleLayer, type TextureDetail } from './textureDetail';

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

/** Tileable value noise (period 16) — gives clumpy, natural pixel art instead of salt-and-pepper speckle. */
function vnoise(seed: number, cell: number): (x: number, y: number) => number {
  const n = Math.round(S / cell);
  const r = rng(seed);
  const g = Array.from({ length: n * n }, () => r());
  const at = (i: number, j: number) => g[((j % n) + n) % n * n + ((i % n) + n) % n];
  return (x, y) => {
    const fx = x / cell, fy = y / cell, i = Math.floor(fx), j = Math.floor(fy);
    let u = fx - i, v = fy - j;
    u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
    return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v;
  };
}
/** Mix of two octaves plus a little per-pixel grain. */
function fbm(seed: number, grain = 0.18): (x: number, y: number) => number {
  const a = vnoise(seed, 4), b = vnoise(seed + 1, 2), r = rng(seed + 2);
  const px = Array.from({ length: S * S }, () => r());
  return (x, y) => a(x, y) * 0.55 + b(x, y) * 0.3 + px[y * S + x] * grain;
}
/** Map 0..1 onto a dark→light palette. */
const ramp = (pal: number[], t: number) => hex(pal[Math.max(0, Math.min(pal.length - 1, Math.floor(t * pal.length)))]);

// ── Natural ground ──
{
  const n = fbm(11, 0.32);
  const pal = [0x3f8424, 0x4a9a2c, 0x56a834, 0x60b43a, 0x6dc244, 0x7ccf4e];
  R.grass_top = (x, y) => ramp(pal, n(x, y) * 1.05 - 0.05);
}
{
  const n = fbm(12, 0.35), r = rng(14);
  const pebbles = new Set(Array.from({ length: 7 }, () => Math.floor(r() * 256)));
  const pal = [0x5a3c24, 0x6a472b, 0x775233, 0x845d3b, 0x936b46];
  R.dirt = (x, y) => (pebbles.has(y * S + x) ? hex(0x9a948a) : pebbles.has(y * S + x - 1) ? hex(0x6e6a62) : ramp(pal, n(x, y)));
}
{
  // Grass hangs over the dirt in a jagged fringe with a soft shadow line under it.
  const r = rng(13);
  const depth = Array.from({ length: S }, (_, x) => 2 + Math.floor(r() * 3) + (x % 5 === 0 ? 2 : 0));
  R.grass_side = (x, y) => {
    if (y < depth[x]) return shade(R.grass_top(x, y), y === depth[x] - 1 ? 0.85 : 1);
    if (y === depth[x]) return shade(R.dirt(x, y), 0.68);
    return R.dirt(x, y);
  };
}
R.stone = (() => {
  const n = fbm(21, 0.22), c = cells(22, 6);
  const pal = [0x66686c, 0x707276, 0x7b7d81, 0x86888c, 0x919397];
  return (x, y) => {
    const k = c(x, y);
    const base = ramp(pal, n(x, y));
    if (k.edge < 0.45 && k.v > 0.35) return shade(base, 0.74);            // hairline cracks
    if (k.edge < 0.9 && k.v > 0.35) return shade(base, 1.08);             // lit lip of the crack
    return base;
  };
})();
{
  const n = fbm(31, 0.3);
  R.sand = (x, y) => {
    const ripple = Math.sin((y + n(x, y) * 3) * 1.4) > 0.75;
    return shade(ramp([0xcbb57a, 0xd4c184, 0xdccb8e, 0xe6d69c, 0xeedfa8], n(x, y)), ripple ? 0.93 : 1);
  };
}
{
  const n = fbm(32, 0.3);
  R.red_sand = (x, y) => ramp([0xa84e28, 0xb85c32, 0xc8693a, 0xd47442, 0xdf8250], n(x, y));
}
R.red_rock = (() => {
  const n = fbm(33, 0.25);
  return (x, y) => {
    const layer = Math.floor((y + Math.round(Math.sin(x * 0.5) * 1.5)) / 4) % 3;
    return shade(ramp([0x7e3a22, 0x8c4229, 0x9c4a2e, 0xaa5536, 0xb8603e], n(x, y)), [0.86, 1, 1.1][layer]);
  };
})();
{
  const n = fbm(41, 0.2);
  R.snow = (x, y) => ramp([0xd6e2ee, 0xe4ecf5, 0xeef4fa, 0xf6f9fc, 0xffffff], n(x, y) * 0.9 + 0.15);
  const r = rng(42);
  const depth = Array.from({ length: S }, () => 2 + Math.floor(r() * 3));
  R.snow_side = (x, y) => (y < depth[x] ? R.snow(x, y) : y === depth[x] ? shade(R.dirt(x, y), 0.7) : R.dirt(x, y));
}
R.ice = (() => {
  const n = fbm(43, 0.15);
  return (x, y) => {
    const crack = (x * 3 + y * 5) % 17 === 0 || (x - y + 32) % 13 === 0 && n(x, y) > 0.5;
    const c = crack ? hex(0xe8f8ff) : ramp([0x88c4e6, 0x96cfee, 0xa8d8f0, 0xb8e2f6], n(x, y));
    return [c[0], c[1], c[2], crack ? 230 : 195];
  };
})();
// Water: two layers the shader scrolls against each other.
R.water = (() => {
  const n = fbm(51, 0.12);
  return (x, y) => {
    const v = n(x, y);
    const crest = Math.abs(Math.sin((x * 0.4 + y + v * 4) * 0.9)) > 0.93;
    const c = crest ? hex(0x7cb8ff) : ramp([0x1f58b8, 0x2662c4, 0x2d6ed0, 0x3478d8, 0x3c84e0], v);
    return [c[0], c[1], c[2], crest ? 200 : 165];
  };
})();
R.water_flow = (() => {
  const n = fbm(52, 0.1);
  return (x, y) => { const v = n(x, y); return Math.abs(Math.sin((y * 0.8 + v * 5) * 1.1)) > 0.9 ? [180, 220, 255, 110] : [0, 0, 0, 0]; };
})();
R.bedrock = (() => { const n = fbm(61, 0.5); return (x, y) => ramp([0x141418, 0x24242a, 0x34343a, 0x4a4a52, 0x5c5c66], n(x, y)); })();
R.basalt = (() => {
  const n = fbm(62, 0.25);
  return (x, y) => shade(ramp([0x2a282e, 0x343238, 0x3c3a40, 0x46444a], n(x, y)), x % 5 === 0 ? 0.75 : x % 5 === 1 ? 1.12 : 1);
})();
R.farmland = (x, y) => {
  const furrow = y % 4;
  return shade(R.dirt(x, y), furrow === 0 ? 0.55 : furrow === 1 ? 0.95 : 0.78);
};

// ── Wood & foliage ──
R.log_side = (() => {
  // Bark: vertical ridges with dark fissures and the odd knot.
  const n = vnoise(71, 2), r = rng(72);
  const fiss = Array.from({ length: S }, () => r());
  return (x, y) => {
    const wob = Math.round((n(x, y) - 0.5) * 2);
    const col = (x + wob + S) % S;
    if (fiss[col] < 0.22) return hex(0x3e2a16);
    if (Math.hypot(x - 10, y - 9) < 1.3) return hex(0x4a321a);
    const t = n(x * 2, y * 0.5) * 0.7 + fiss[col] * 0.3;
    return ramp([0x5a4022, 0x664a28, 0x6f5130, 0x7a5a36, 0x86643c], t);
  };
})();
R.log_top = (x, y) => {
  const d = Math.hypot(x - 7.5, y - 7.5);
  if (d > 6.9) return R.log_side(x, y);
  if (d > 6.0) return hex(0x5a4022);
  const ring = Math.floor(d * 1.25 + Math.sin(Math.atan2(y - 7.5, x - 7.5) * 3) * 0.3) % 2;
  return hex(d < 1.2 ? 0x8a6a3c : ring ? 0xb8955e : 0xa4824e);
};
R.leaves = (() => {
  // Fancy leaves: clumps of light and shadow with a few see-through gaps.
  const n = fbm(81, 0.35), r = rng(82);
  const holes = new Set(Array.from({ length: 14 }, () => Math.floor(r() * 256)));
  return (x, y) => {
    if (holes.has(y * S + x)) return CLEAR;
    const v = n(x, y);
    return ramp([0x1c4a16, 0x255e1c, 0x2f7024, 0x3a822b, 0x479232, 0x56a23c], v);
  };
})();
R.planks = (() => {
  const n = vnoise(91, 2), r = rng(92);
  const grain = Array.from({ length: S * 4 }, () => r());
  return (x, y) => {
    const board = Math.floor(y / 4), row = y % 4;
    if (row === 3) return hex(0x6a4a28);                                   // gap between boards
    const seam = (x + board * 5) % 16 === 0;
    if (seam) return hex(0x7a5830);
    if ((x + board * 5) % 16 === 2 && row === 1) return hex(0x5a3e20);      // nail
    const g = grain[board * S + x] < 0.18 ? 0.85 : 1;                       // grain streak
    return shade(ramp([0xa47a42, 0xb48a50, 0xc49a5c, 0xcfa668, 0xd8b070], n(x * 0.5, y) * 0.8 + (row === 0 ? 0.2 : 0)), g * (board % 2 ? 0.95 : 1.02));
  };
})();
R.tall_grass = (() => {
  const r = rng(101);
  const blades = Array.from({ length: 9 }, () => ({ x: 1 + Math.floor(r() * 14), h: 5 + Math.floor(r() * 10), lean: r() < 0.5 ? -1 : 1 }));
  return (x, y) => {
    for (const b of blades) {
      const top = 16 - b.h;
      if (y >= top) {
        const bx = b.x + (y < top + 3 ? b.lean * (y - top < 2 ? 1 : 0) : 0);
        if (x === bx) return hex(y < top + 2 ? 0x8fd85a : y < top + 5 ? 0x6cbc44 : y > 12 ? 0x357a20 : 0x4f9e30);
      }
    }
    return CLEAR;
  };
})();
const flower = (petal: number, centre: number): Px => (x, y) => {
  if (x === 7 && y >= 7) return hex(y > 12 ? 0x2f7a1e : 0x3f8a26);
  if ((x === 5 || x === 6) && y === 11) return hex(0x4f9a30);
  if ((x === 4) && y === 10) return hex(0x5aa838);
  if (x === 8 && y === 12) return hex(0x4f9a30);
  if (x === 9 && y === 11) return hex(0x5aa838);
  const dx = x - 7, dy = y - 4;
  if (dx === 0 && dy === 0) return hex(centre);
  const m = Math.abs(dx) + Math.abs(dy);
  if (m <= 2 && y <= 6 && y >= 2) return m === 2 ? shade(hex(petal), 0.75) : (dx < 0 || dy < 0) ? shade(hex(petal), 1.15) : hex(petal);
  return CLEAR;
};
R.red_flower = flower(0xe8403a, 0xffd040);
R.blue_flower = flower(0x58a8ff, 0xffffff);
R.wheat = (x, y) => {
  if (x % 3 === 1 && y > 3) return hex(y < 7 ? 0xe8cc58 : y > 12 ? 0x8a8a30 : 0xb8a040);
  if (x % 3 === 0 && y < 7 && y > 1) return hex(y % 2 ? 0xf0d868 : 0xd8b848);
  if (x % 3 === 2 && y < 6 && y > 2) return hex(0xc8a838);
  return CLEAR;
};
R.wheat_sprout = (x, y) => (x % 4 === 1 && y > 8 ? hex(y < 11 ? 0x7cc84a : 0x5aa834) : x % 4 === 2 && y > 10 && y < 13 ? hex(0x6ab040) : CLEAR);
R.fungus = (x, y) => (y > 9 && (x * 7 + y) % 5 < 2 ? hex(y < 11 ? 0xffe09a : y < 12 ? 0xffc46a : 0xe89a40) : CLEAR);

R.torch = (x, y) => {
  if ((x === 7 || x === 8) && y >= 6) return hex(x === 7 ? 0x8a6a42 : 0x6a4a28);
  if ((x === 7 || x === 8) && y === 5) return hex(0x3a2a1a);
  const dx = Math.abs(x - 7.5), dy = y - 3.5;
  if (dx < 1.6 && dy >= -2 && dy < 1.5) return hex(dx < 0.6 && dy > -1 ? 0xfffbe0 : dy < -1 ? 0xff7a20 : 0xffc040);
  return CLEAR;
};

R.chest_side = (x, y) => {
  if (x === 0 || x === 15 || y === 0 || y === 15) return hex(0x4a3018);
  if (y === 6) return hex(0x3a2410);                                        // lid seam
  if (x >= 7 && x <= 8 && y >= 5 && y <= 8) return hex(y === 7 ? 0x8a6a20 : 0xe8c050); // latch
  return shade(R.planks(x, y + 1), 0.82);
};
R.chest_top = (x, y) => (x === 0 || x === 15 || y === 0 || y === 15 ? hex(0x4a3018) : x === 1 || y === 1 ? hex(0xb08050) : shade(R.planks(y, x), 0.85));

// ── Futuristic building blocks (original designs) ──
R.tech_panel = (() => {
  const n = fbm(181, 0.12);
  return (x, y) => {
    if (y === 0 || y === 15) return hex(0x1a1e26);
    if (y === 1) return hex(0x5a6478);                                         // lit top edge
    if (x === 7 && y > 2 && y < 13) return hex(0x1e222c);                       // centre seam
    if ((x === 2 || x === 12) && (y === 3 || y === 12)) return hex(0x8a93a8);   // bolts
    if (y === 13 && x >= 3 && x <= 5) return hex(x === 4 ? 0x7cf0ff : 0x2a3a48); // status LEDs
    if (y === 13 && x === 10) return hex(0xff4a5a);
    const scratch = (x * 7 + y * 3) % 23 === 0;
    return shade(ramp([0x2e3440, 0x343a48, 0x3a4252, 0x424a5c], n(x, y)), scratch ? 1.25 : y < 7 ? 1.04 : 0.96);
  };
})();
R.tech_panel_top = (x, y) => {
  if (x % 8 === 0 || y % 8 === 0) return hex(0x1e222c);
  if ((x % 8 === 1 || y % 8 === 1)) return hex(0x4a5468);
  if ((x % 8 === 4) && (y % 8 === 4)) return hex(0x7cf0ff);
  return hex(((x >> 3) + (y >> 3)) % 2 ? 0x363c4a : 0x30364a);
};
R.light_strip = (x, y) => {
  if (y < 2 || y > 13) return hex(0x22262e);
  if (y === 2 || y === 13) return hex(0x5a6478);
  const core = y === 7 || y === 8;
  return hex(core ? (x % 4 === 0 ? 0x8ae4ff : 0xb8f4ff) : y === 6 || y === 9 ? 0x58c4ec : 0x1e5a80);
};
R.banner = (x, y) => {
  // Crimson banner with a gold border and an original eight-point "compass star" emblem.
  if (x === 0 || x === 15) return hex(0x5a1018);
  if (x === 1 || x === 14 || y === 0 || y === 15) return hex(0xd8a838);
  const dx = x - 7.5, dy = y - 7.5, r = Math.hypot(dx, dy), a = Math.atan2(dy, dx);
  const star = r < 2.2 + 3.2 * Math.pow(Math.abs(Math.cos(a * 4)), 6);
  if (star && r > 1.2) return hex(0xf4ead8);
  if (r <= 1.2) return hex(0xd8a838);
  if (Math.abs(r - 6) < 0.5) return hex(0xe8c8a8);
  return shade(hex(0xa01c2c), y % 2 ? 0.94 : 1.02);
};
R.framed_window = (x, y) => {
  if (x <= 1 || y <= 1 || x >= 14 || y >= 14) return hex(x === 0 || y === 0 ? 0x6a7488 : 0x3a4252, 255);
  if (x === 7 || x === 8) return hex(0x3a4252, 255);                          // mullion
  if ((x + y === 9 || x + y === 10) && x < 7) return [255, 255, 255, 150];    // glint
  if ((x + y === 22) && x > 8) return [255, 255, 255, 110];
  return [150, 200, 230, 60];
};

R.lava = (() => {
  // Molten rock: bright yellow-orange flow lines with darker cooling crust patches.
  const n = fbm(171, 0.15), c = vnoise(172, 4);
  return (x, y) => {
    const v = n(x, y), crust = c(x, y);
    if (crust > 0.72) return hex(crust > 0.82 ? 0x3a1408 : 0x6a2008);
    const flow = Math.abs(Math.sin((x * 0.6 + y + v * 5) * 0.8));
    return ramp([0xc83008, 0xe84a10, 0xff6a1a, 0xff8c2a, 0xffb84a, 0xffe08a], v * 0.6 + flow * 0.4);
  };
})();

// ── Ores: clumps with a dark rim and a bright highlight pixel, set into stone ──
const ore = (color: number, seed: number, glow = false): Px => {
  const r = rng(seed);
  const spots = new Map<number, number>();
  for (let k = 0; k < 5; k++) {
    const cx = 2 + Math.floor(r() * 12), cy = 2 + Math.floor(r() * 12);
    for (const [dx, dy, t] of [[0, 0, 2], [1, 0, 1], [0, 1, 1], [1, 1, 0], [-1, 0, 1], [0, -1, 2]]) if (r() < 0.85) spots.set((cy + dy) * S + cx + dx, t);
  }
  return (x, y) => {
    const t = spots.get(y * S + x);
    if (t !== undefined) return shade(hex(color), t === 2 ? (glow ? 1.35 : 1.3) : t === 1 ? 1 : 0.72);
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (spots.has((y + dy) * S + x + dx)) return shade(R.stone(x, y), glow ? 0.9 : 0.68);
    return R.stone(x, y);
  };
};
R.coal_ore = ore(0x2a2a2e, 111);
R.iron_ore = ore(0xd8a070, 112);
R.crystal_ore = ore(0x58e0ff, 113, true);

// ── Crafting table: tool-rack sides, saw-and-grid top ──
R.workbench_top = (x, y) => {
  if (x === 0 || y === 0 || x === 15 || y === 15) return hex(0x6a4a28);
  if (x === 1 || y === 1) return hex(0xd8b070);
  if ((x === 5 || x === 10) && y > 1 && y < 14) return hex(0x7a5830);  // grid lines
  if ((y === 5 || y === 10) && x > 1 && x < 14) return hex(0x7a5830);
  return R.planks(x, (y + 1) % 16);
};
R.workbench_side = (x, y) => {
  if (y < 3) return y === 2 ? hex(0x5a3e20) : hex(0xc49a5c);                  // table top lip
  // Hanging tools: a little saw and a hammer on the rack.
  if (y >= 4 && y <= 9 && x >= 2 && x <= 6) return y === 4 ? hex(0x6a4a28) : (x + y) % 2 ? hex(0xc8ccd2) : hex(0xa8acb2);
  if (x === 11 && y >= 4 && y <= 11) return hex(0x6a4a28);
  if (y >= 4 && y <= 5 && x >= 9 && x <= 13) return hex(0x8a8d91);
  if (x === 0 || x === 15) return hex(0x5a3e20);
  return R.log_side(x, y);
};

// ── Built & sci-fi ──
R.cobble = (() => {
  // Rounded stones: mortar gaps, a lit top-left edge and a shaded bottom-right edge on every stone.
  const c = cells(121, 9), n = fbm(122, 0.2);
  return (x, y) => {
    const k = c(x, y);
    if (k.edge < 0.6) return hex(0x3e4044);
    const base = hex([0x7a7c80, 0x6c6e72, 0x85878b, 0x626468][Math.floor(k.v * 4)]);
    const up = c(x, (y + S - 1) % S).id !== k.id || c((x + S - 1) % S, y).id !== k.id;
    const down = c(x, (y + 1) % S).id !== k.id || c((x + 1) % S, y).id !== k.id;
    return shade(base, (up ? 1.2 : down ? 0.78 : 1) * (0.92 + n(x, y) * 0.16));
  };
})();
R.glass = (x, y) => {
  if (x === 0 || y === 0 || x === 15 || y === 15) return hex(x === 15 || y === 15 ? 0xa8c8d8 : 0xe8f8ff, 240);
  if ((x + y === 6 || x + y === 7) && x > 1 && y > 1 && x < 8) return [255, 255, 255, 170];
  if (x + y === 20 && x > 9) return [255, 255, 255, 120];
  return [210, 238, 250, 38];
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
let detail: TextureDetail = 'classic';

/** Choose the texture detail (takes effect the next time the texture array is built, i.e. when a world opens). */
export function setTextureDetail(d: TextureDetail) {
  if (d === detail) return;
  detail = d;
  cached?.dispose();
  cached = null;
}
export function textureDetail() { return detail; }

/** The block texture array (one layer per name in shared/textures.ts; 16×16, 24×24 or 576×576 — see textureDetail.ts). */
export function blockTextureArray(): THREE.DataArrayTexture {
  if (cached) return cached;
  const size = DETAIL_SIZE[detail];
  const layer16 = new Uint8Array(S * S * 4);
  const data = new Uint8Array(size * size * 4 * TEXTURES.length);
  TEXTURES.forEach((name, i) => {
    paint(name, layer16, 0);
    data.set(upscaleLayer(layer16, size, name, i * 7919 + 13), i * size * size * 4);
  });
  const t = new THREE.DataArrayTexture(data, size, size, TEXTURES.length);
  // Pixel art stays crisp up close; HD is smoothly filtered.
  t.magFilter = detail === 'hd' ? THREE.LinearFilter : THREE.NearestFilter;
  t.minFilter = detail === 'hd' ? THREE.LinearMipmapLinearFilter : THREE.NearestMipmapLinearFilter; // no shimmer far away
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
