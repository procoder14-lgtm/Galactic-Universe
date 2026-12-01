import * as THREE from 'three';
import { itemDef } from '@galactic/shared';

/**
 * 16×16 pixel-art item sprites drawn from simple shapes (original art, generated in code — zero downloads).
 * Every sprite gets an automatic dark outline and is used both for inventory icons and for the
 * Minecraft-style extruded 3D items held in first person.
 */
type Px = (number | null)[];
const N = 16;

const shade = (c: number, f: number) => {
  const r = (c >> 16) & 255, g = (c >> 8) & 255, b = c & 255;
  const m = (v: number) => Math.max(0, Math.min(255, Math.round(f >= 1 ? v + (255 - v) * (f - 1) : v * f)));
  return (m(r) << 16) | (m(g) << 8) | m(b);
};

class Canvas16 {
  px: Px = new Array(N * N).fill(null);
  /** Pixels that glow (rendered unlit in 3D). */
  glow = new Set<number>();
  set(x: number, y: number, c: number, glow = false) {
    x = Math.round(x); y = Math.round(y);
    if (x < 0 || y < 0 || x >= N || y >= N) return;
    this.px[y * N + x] = c;
    if (glow) this.glow.add(y * N + x); else this.glow.delete(y * N + x);
  }
  get(x: number, y: number) { return x < 0 || y < 0 || x >= N || y >= N ? null : this.px[y * N + x]; }
  line(x0: number, y0: number, x1: number, y1: number, c: number, glow = false) {
    const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
    for (let i = 0; i <= steps; i++) this.set(x0 + ((x1 - x0) * i) / steps, y0 + ((y1 - y0) * i) / steps, c, glow);
  }
  rect(x0: number, y0: number, x1: number, y1: number, c: number, glow = false) {
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) this.set(x, y, c, glow);
  }
  disc(cx: number, cy: number, rx: number, ry: number, c: number | ((x: number, y: number, u: number, v: number) => number | null), glow = false) {
    for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++)
      for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
        const u = (x - cx) / rx, v = (y - cy) / ry;
        if (u * u + v * v > 1) continue;
        const col = typeof c === 'number' ? c : c(x, y, u, v);
        if (col !== null) this.set(x, y, col, glow);
      }
  }
  poly(pts: [number, number][], c: number | ((x: number, y: number) => number), glow = false) {
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      let inside = false;
      for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
        const [xi, yi] = pts[i], [xj, yj] = pts[j];
        if ((yi > y + 0.5) !== (yj > y + 0.5) && x + 0.5 < ((xj - xi) * (y + 0.5 - yi)) / (yj - yi) + xi) inside = !inside;
      }
      if (inside) this.set(x, y, typeof c === 'number' ? c : c(x, y), glow);
    }
  }
  /** Dark outline around everything (the classic item look). */
  outline(skipGlow = true) {
    const add: [number, number, number][] = [];
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      if (this.get(x, y) !== null) continue;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const n = this.get(x + dx, y + dy);
        if (n !== null && !(skipGlow && this.glow.has((y + dy) * N + x + dx))) { add.push([x, y, shade(n, 0.32)]); break; }
      }
    }
    for (const [x, y, c] of add) this.set(x, y, c);
  }
}

// ───────────────────────── recipes ─────────────────────────

function sword(c: Canvas16, blade: number, guard = 0x8a6a42, grip = 0x5a3a20) {
  c.line(5, 10, 13, 2, blade);
  c.line(6, 10, 13, 3, shade(blade, 0.72));
  c.line(5, 9, 12, 2, shade(blade, 1.35));
  c.set(14, 1, shade(blade, 1.5));
  c.line(2, 8, 7, 13, guard);
  c.line(3, 8, 7, 12, shade(guard, 1.25));
  c.line(4, 12, 2, 14, grip);
  c.line(5, 12, 3, 14, shade(grip, 0.8));
  c.set(1, 15, guard);
  c.outline();
}

function katana(c: Canvas16) {
  const steel = 0xdfe8f0;
  // Gently curved blade.
  const pts: [number, number][] = [];
  for (let i = 0; i <= 10; i++) { const t = i / 10; pts.push([6 + t * 8.5, 9 - t * 8 + Math.sin(t * Math.PI) * 1.1]); }
  for (let i = 0; i < pts.length - 1; i++) {
    c.line(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1], steel);
    c.line(pts[i][0], pts[i][1] + 1, pts[i + 1][0], pts[i + 1][1] + 1, i < 9 ? 0x9aa4b0 : steel);
  }
  c.set(14, 1, 0xffffff);
  c.disc(5, 10, 1.6, 1.6, 0xd8a838); // tsuba
  c.set(5, 10, 0x8a6a20);
  for (let i = 0; i < 4; i++) c.set(4 - i, 11 + i, i % 2 ? 0xe8e8f0 : 0x2a2a48); // wrapped handle
  for (let i = 0; i < 3; i++) c.set(3 - i, 11 + i, 0x1a1a30);
  c.set(0, 15, 0xd8a838);
  c.outline();
}

function saber(c: Canvas16, glow: number) {
  // Glow halo, then the white-hot core.
  for (let i = 0; i <= 8; i++) {
    const x = 6 + i, y = 9 - i;
    c.set(x, y - 1, shade(glow, 0.85), true); c.set(x + 1, y, shade(glow, 0.85), true);
    c.set(x, y, 0xffffff, true);
  }
  c.set(15, 0, shade(glow, 1.4), true);
  // Hilt: emitter, grip with ridges, pommel.
  c.line(5, 10, 2, 13, 0xb8c0cc);
  c.line(4, 10, 1, 13, 0x6a7280);
  c.set(5, 11, 0x30343c); c.set(3, 12, 0x30343c);
  c.set(6, 10, 0x30343c);
  c.set(4, 11, glow, true);
  c.set(1, 14, 0x30343c); c.set(0, 15, 0x30343c);
  c.outline();
}

function pick(c: Canvas16, head: number, drill = false) {
  c.line(2, 13, 11, 4, 0x8a6a42);
  c.line(3, 13, 11, 5, 0x6a4a28);
  if (drill) {
    c.poly([[8, 3], [14, 1], [12, 7]], (x, y) => ((x + y) % 3 ? head : shade(head, 1.4)), true);
    c.rect(7, 5, 9, 7, 0x6a7280);
  } else {
    c.line(4, 2, 10, 2, head); c.line(4, 3, 9, 3, shade(head, 0.75));
    c.line(10, 2, 13, 5, head); c.line(13, 5, 13, 11, head); c.line(12, 6, 12, 10, shade(head, 0.75));
    c.set(10, 3, shade(head, 1.3)); c.set(11, 3, head); c.set(11, 4, head); c.set(12, 4, head);
  }
  c.outline();
}

function hoe(c: Canvas16) {
  c.line(2, 13, 11, 4, 0x8a6a42);
  c.line(3, 13, 11, 5, 0x6a4a28);
  c.line(8, 2, 12, 2, 0xb0b4ba); c.line(9, 3, 12, 3, 0x80848a); c.set(12, 4, 0x80848a);
  c.outline();
}

function bow(c: Canvas16) {
  for (let a = -Math.PI / 2; a <= 0.001; a += 0.05) {
    const x = 3 + 10.5 * Math.cos(a), y = 13 + 10.5 * Math.sin(a);
    c.set(x, y, 0x9a6a3a);
    c.set(x - Math.cos(a), y - Math.sin(a), 0x6a4520);
  }
  c.line(3, 3, 13, 13, 0xe8e8e8);
  c.disc(10.3, 5.7, 1.3, 1.3, 0x4a3a2a);
  c.set(3, 2, 0xd8d0c0); c.set(14, 13, 0xd8d0c0);
  c.outline();
}

function arrow(c: Canvas16) {
  c.line(3, 12, 12, 3, 0x9a7a52);
  c.poly([[11, 2], [15, 0], [13, 4]], 0xb8bcc4);
  c.set(13, 1, 0xffffff);
  c.line(1, 12, 3, 14, 0xe8e8e8); c.line(2, 11, 4, 13, 0x7ac040); c.set(1, 14, 0xe8e8e8);
  c.outline();
}

function kunai(c: Canvas16) {
  c.poly([[8, 8], [11, 2], [15, 0], [13, 4], [8, 7]], (x, y) => (x - y > 9 ? 0xc8d0dc : 0x8a93a8));
  c.line(9, 7, 14, 1, 0xe8f0ff);
  c.line(4, 11, 7, 8, 0x3a2a3a); c.set(5, 10, 0xd84a4a); c.set(6, 9, 0x3a2a3a);
  c.disc(2.2, 13.2, 1.8, 1.8, (x, y) => (Math.hypot(x - 2.2, y - 13.2) > 0.9 ? 0x8a93a8 : null));
  c.outline();
}

function gun(c: Canvas16, kind: 'pistol' | 'blaster' | 'rifle' | 'scatter' | 'sniper', body: number, glow: number) {
  const dark = shade(body, 0.55), light = shade(body, 1.35);
  if (kind === 'pistol') {
    c.rect(3, 5, 12, 8, body); c.line(3, 5, 12, 5, light); c.rect(12, 6, 14, 7, dark);
    c.rect(4, 9, 6, 13, dark); c.rect(7, 9, 8, 10, dark);
    c.line(5, 7, 10, 7, glow, true); c.set(14, 6, glow, true);
  } else if (kind === 'blaster') {
    c.rect(2, 4, 11, 8, body); c.line(2, 4, 11, 4, light); c.rect(11, 5, 14, 7, dark);
    for (const x of [11, 13]) c.rect(x, 4, x, 8, shade(body, 0.8));
    c.rect(3, 9, 5, 13, dark); c.rect(6, 9, 8, 10, 0xff7a4a, true);
    c.rect(5, 5, 7, 6, glow, true); c.set(15, 6, glow, true);
  } else if (kind === 'rifle') {
    c.rect(0, 6, 4, 9, dark); c.rect(4, 5, 12, 8, body); c.line(4, 5, 12, 5, light); c.rect(12, 6, 15, 7, dark);
    for (let x = 9; x <= 14; x += 2) c.set(x, 6, glow, true);
    c.rect(6, 3, 9, 4, dark); c.set(9, 3, 0x9ff0ff, true);
    c.rect(6, 9, 7, 12, dark); c.line(5, 7, 10, 7, glow, true);
  } else if (kind === 'scatter') {
    c.rect(1, 6, 4, 9, dark); c.rect(4, 4, 11, 9, body); c.line(4, 4, 11, 4, light);
    c.rect(11, 4, 15, 6, dark); c.rect(11, 7, 15, 9, dark); c.set(15, 5, glow, true); c.set(15, 8, glow, true);
    c.rect(6, 10, 8, 13, dark); c.rect(7, 6, 9, 7, glow, true);
  } else {
    c.rect(0, 7, 3, 10, dark); c.rect(3, 7, 10, 9, body); c.line(3, 7, 10, 7, light);
    c.line(10, 8, 15, 8, dark); c.set(15, 7, dark);
    c.rect(4, 4, 9, 5, 0x2a2e38); c.set(4, 4, 0x9aff6a, true); c.set(9, 4, 0xc8ffb0, true); c.rect(6, 6, 7, 6, 0x2a2e38);
    c.rect(5, 10, 6, 12, dark); c.line(11, 9, 12, 12, dark); c.line(12, 9, 13, 12, dark);
    c.line(4, 8, 9, 8, glow, true);
  }
  c.outline();
}

function apple(c: Canvas16) {
  c.disc(8, 9.5, 5.5, 5, (_x, _y, u, v) => (u < -0.3 && v < -0.2 && u * u + v * v > 0.25 ? 0xff7a6a : u + v > 0.7 ? 0xa01a18 : 0xe02a28));
  c.set(6, 7, 0xffd0c8); c.set(5, 8, 0xffb0a0);
  c.line(8, 3, 8, 5, 0x6a4a28);
  c.line(9, 3, 11, 2, 0x4aa030); c.set(10, 3, 0x3a8a28);
  c.outline();
}

function steak(c: Canvas16, cooked: boolean) {
  const base = cooked ? 0x9a5a30 : 0xd85a5a, dark = cooked ? 0x6a3a1a : 0xa83a3a, fat = cooked ? 0xd8a870 : 0xf8e0e0;
  c.disc(8, 8.5, 6, 4.8, (x, y, u, v) => (u * u + v * v > 0.62 ? fat : (cooked && (x + y) % 4 === 0) ? dark : u + v > 0.6 ? dark : base));
  if (!cooked) { c.line(5, 7, 9, 9, fat); c.set(10, 7, fat); }
  c.rect(2, 7, 3, 9, 0xf0e8d8); c.set(1, 7, 0xf0e8d8); c.set(1, 9, 0xf0e8d8); // bone
  c.outline();
}

function fish(c: Canvas16, cooked: boolean) {
  const base = cooked ? 0xd89a50 : 0x8ab8d8, dark = cooked ? 0x9a5a20 : 0x4a7aa8, belly = cooked ? 0xf0c890 : 0xe8f4ff;
  c.disc(7, 8, 5.5, 3.2, (_x, _y, u, v) => (v > 0.35 ? belly : (cooked && Math.abs(u * 3 % 1) < 0.2) ? dark : v < -0.5 ? dark : base));
  for (let i = 0; i < 4; i++) { c.set(12 + Math.min(i, 2), 8 - i, dark); c.set(12 + Math.min(i, 2), 8 + i, dark); c.set(12, 8 - i + 1, base); c.set(12, 8 + i - 1, base); }
  c.set(4, 7, 0x101018); c.set(3, 9, dark);
  if (cooked) for (const x of [6, 8, 10]) c.set(x, 6, 0x6a3a10);
  c.outline();
}

function bread(c: Canvas16) {
  c.disc(8, 9, 6.8, 4, (_x, _y, _u, v) => (v < -0.3 ? 0xe8b060 : v > 0.5 ? 0x9a6020 : 0xc88a40));
  for (const x of [5, 8, 11]) { c.set(x, 7, 0xffe0a0); c.set(x + 1, 8, 0xffe0a0); }
  c.outline();
}

function ration(c: Canvas16) {
  c.rect(3, 3, 12, 13, 0x8aa8c8); c.rect(3, 3, 12, 4, 0xc8d8e8); c.rect(3, 12, 12, 13, 0x6a88a8);
  c.rect(5, 6, 10, 9, 0xf0f4f8); c.rect(6, 7, 9, 8, 0xe85a4a);
  for (let x = 3; x <= 12; x += 2) c.set(x, 2, 0xc8d8e8);
  c.outline();
}

function wheat(c: Canvas16) {
  for (const [x0, x1] of [[6, 4], [8, 8], [10, 12]]) {
    c.line(x0, 14, x1, 5, 0x9a8a30);
    for (let y = 2; y <= 6; y++) { c.set(x1 - 1 + (y % 2), y, 0xe8c850); c.set(x1 + (y % 2), y, 0xd8b040); }
  }
  c.line(5, 11, 11, 11, 0xc8a040);
  c.outline();
}

function seeds(c: Canvas16) {
  for (const [x, y] of [[5, 6], [9, 5], [7, 9], [11, 9], [4, 11], [9, 12]]) { c.set(x, y, 0x7aa040); c.set(x + 1, y, 0x5a8030); c.set(x, y + 1, 0x4a7020); }
  c.outline();
}

function crystal(c: Canvas16, base: number) {
  // Three hexagonal prisms with lit and shaded facets, rooted in a dark rock.
  const prism = (cx: number, top: number, w: number) => {
    for (let y = top; y <= 13; y++) for (let x = cx - w; x <= cx + w; x++) {
      const tip = y < top + w + 1 && Math.abs(x - cx) > y - top;
      if (tip) continue;
      c.set(x, y, x < cx ? shade(base, 1.45) : x === cx ? base : shade(base, 0.7), true);
    }
    c.set(cx - 1, top + 2, 0xffffff, true);
  };
  prism(5, 5, 2); prism(11, 4, 2); prism(8, 1, 2);
  c.rect(3, 13, 13, 14, 0x3a3640);
  c.outline();
}

function shard(c: Canvas16, base: number) {
  c.poly([[4, 14], [6, 6], [10, 1], [12, 7], [11, 14]], (x, y) => (x + y < 14 ? shade(base, 1.4) : x - y > 0 ? shade(base, 0.7) : base), true);
  c.line(7, 9, 10, 3, 0xffe0c8, true);
  c.outline();
}

function orb(c: Canvas16, base: number) {
  c.disc(8, 8, 4.5, 4.5, (_x, _y, u, v) => (u * u + v * v < 0.2 ? 0xffffff : u + v < -0.3 ? shade(base, 1.4) : base), true);
  for (let a = 0; a < Math.PI * 2; a += 0.15) c.set(8 + Math.cos(a) * 6.4, 8 + Math.sin(a) * 2.4, 0x8a93a8);
  c.outline();
}

function ingot(c: Canvas16, base: number) {
  c.poly([[2, 11], [4, 6], [13, 6], [14, 11]], (_x, y) => (y === 6 || y === 7 ? shade(base, 1.25) : y > 9 ? shade(base, 0.75) : base));
  c.line(5, 7, 10, 7, 0xffffff);
  c.outline();
}

function lump(c: Canvas16, base: number, spots?: number) {
  c.disc(8, 8.5, 5.5, 4.8, (x, y, u, v) => {
    if (spots && (x * 7 + y * 3) % 5 === 0) return spots;
    return u + v < -0.6 ? shade(base, 1.6) : u + v > 0.6 ? shade(base, 0.7) : base;
  });
  c.set(10, 5, base === 0x2a2a2a ? 0x6a6a70 : shade(base, 1.6));
  c.outline();
}

function cell(c: Canvas16) {
  c.rect(5, 3, 10, 13, 0x2a3a34); c.rect(6, 5, 9, 12, 0x7cf0a0, true); c.rect(7, 2, 8, 2, 0xb0b8c0);
  c.rect(6, 5, 6, 12, 0xc8ffd8, true); c.line(5, 8, 10, 8, 0x2a3a34);
  c.outline();
}

function plasteel(c: Canvas16) {
  for (let i = 0; i < 3; i++) { c.rect(2 + i, 9 - i * 3, 12 + i, 10 - i * 3, i === 2 ? 0xb0b8c8 : 0x8a93a8); c.line(2 + i, 9 - i * 3, 12 + i, 9 - i * 3, 0xd0d8e8); }
  c.outline();
}

function stick(c: Canvas16) { c.line(3, 13, 12, 4, 0x8a6a42); c.line(4, 13, 12, 5, 0x6a4a28); c.outline(); }

function fiber(c: Canvas16) {
  for (let a = 0; a < Math.PI * 5; a += 0.12) { const r = 1 + a * 0.33; c.set(8 + Math.cos(a) * r, 8 + Math.sin(a) * r * 0.8, (Math.floor(a * 3) % 2) ? 0x9ac860 : 0x7aa040); }
  c.outline();
}

function ship(c: Canvas16) {
  c.poly([[1, 10], [8, 4], [15, 10], [8, 12]], (_x, y) => (y < 8 ? 0xeef2f8 : 0xb8c4d4));
  c.rect(6, 6, 9, 8, 0x58e0ff, true);
  c.set(2, 11, 0xff8a3a, true); c.set(14, 11, 0xff8a3a, true);
  c.outline();
}

function droid(c: Canvas16, kind: string) {
  if (kind === 'rollo') {
    c.disc(8, 10, 4.8, 4.8, (_x, _y, u, v) => (Math.abs(u) < 0.25 || Math.abs(v) < 0.25 ? 0xe8eef4 : u + v < -0.4 ? 0x6ad8c8 : 0x3ab0a0));
    c.disc(8, 4, 2.5, 1.8, 0xe8eef4); c.set(8, 4, 0x1a2a3a); c.set(9, 4, 0x58e0ff, true);
  } else if (kind === 'tinker') {
    c.rect(4, 4, 11, 10, 0xe8b040); c.rect(4, 4, 11, 4, 0xffd070); c.rect(5, 6, 10, 7, 0x2a2a3a); c.set(6, 6, 0x58e0ff, true); c.set(9, 6, 0x58e0ff, true);
    c.rect(3, 11, 12, 13, 0x3a3a44); for (let x = 3; x <= 12; x += 2) c.set(x, 12, 0x6a6a74);
    c.line(12, 5, 14, 3, 0x8a93a8);
  } else if (kind === 'medic') {
    c.disc(8, 7, 4.5, 4.5, (_x, _y, u, v) => (u + v < -0.5 ? 0xffffff : 0xe0e6ee));
    c.rect(7, 4, 8, 9, 0xe84a5a); c.rect(5, 6, 10, 7, 0xe84a5a);
    c.rect(6, 12, 9, 13, 0x7cf0ff, true);
  } else if (kind === 'porter') {
    c.rect(4, 5, 11, 11, 0xd88a3a); c.rect(4, 5, 11, 5, 0xffb060); c.rect(6, 3, 9, 5, 0x3a3a44); c.set(7, 4, 0x9aff6a, true);
    c.rect(2, 7, 3, 10, 0x8a93a8); c.rect(12, 7, 13, 10, 0x8a93a8);
    c.rect(5, 12, 6, 14, 0x3a3a44); c.rect(9, 12, 10, 14, 0x3a3a44);
  } else {
    c.poly([[3, 6], [13, 6], [8, 13]], (x, _y) => (x < 8 ? 0x9aa8ff : 0x6a7ae0));
    c.rect(4, 3, 12, 6, 0x4a5ac0); c.disc(8, 5, 1.6, 1.2, 0xff4a4a, true);
    c.line(5, 15, 11, 15, 0x7cf0ff, true);
  }
  c.outline();
}

function draw(item: string): Canvas16 {
  const c = new Canvas16();
  const d = itemDef(item);
  switch (item) {
    case 'wood_sword': sword(c, 0xc49a5c); break;
    case 'stone_sword': sword(c, 0x9a9da2); break;
    case 'iron_sword': sword(c, 0xe8ecf2, 0xa8a8b0); break;
    case 'katana': katana(c); break;
    case 'energy_blade': case 'photon_saber': case 'photon_saber_crimson': case 'photon_saber_violet': saber(c, d?.glow ?? 0x58c8ff); break;
    case 'stone_pick': pick(c, 0x9a9da2); break;
    case 'iron_pick': pick(c, 0xe0e4ea); break;
    case 'crystal_drill': pick(c, 0x58e0ff, true); break;
    case 'hoe': hoe(c); break;
    case 'bow': bow(c); break;
    case 'arrow': arrow(c); break;
    case 'kunai': kunai(c); break;
    case 'pulse_pistol': gun(c, 'pistol', 0x5a6a88, 0x6ad0ff); break;
    case 'blaster': gun(c, 'blaster', 0x44485c, 0xffb070); break;
    case 'arc_rifle': gun(c, 'rifle', 0x3a4260, 0x58e0ff); break;
    case 'scatter_gun': gun(c, 'scatter', 0x5a4a3a, 0xffc04a); break;
    case 'rail_sniper': gun(c, 'sniper', 0x3a4a3a, 0x9aff6a); break;
    case 'apple': apple(c); break;
    case 'raw_meat': steak(c, false); break;
    case 'cooked_meat': steak(c, true); break;
    case 'raw_fish': fish(c, false); break;
    case 'cooked_fish': fish(c, true); break;
    case 'bread': bread(c); break;
    case 'ration': ration(c); break;
    case 'wheat': wheat(c); break;
    case 'seeds': seeds(c); break;
    case 'star_crystal': crystal(c, 0x48c8f0); break;
    case 'rift_shard': shard(c, 0xff6a3a); break;
    case 'neuro_core': orb(c, 0xff5ab0); break;
    case 'iron_ingot': ingot(c, 0xd8dce2); break;
    case 'coal': lump(c, 0x2a2a2a); break;
    case 'iron_ore': lump(c, 0x8a8d91, 0xd8a070); break;
    case 'energy_cell': cell(c); break;
    case 'plasteel': plasteel(c); break;
    case 'stick': stick(c); break;
    case 'plant_fiber': fiber(c); break;
    case 'starship': ship(c); break;
    case 'droid_rollo': droid(c, 'rollo'); break;
    case 'droid_tinker': droid(c, 'tinker'); break;
    case 'droid_sentry': droid(c, 'sentry'); break;
    case 'droid_medic': droid(c, 'medic'); break;
    case 'droid_porter': droid(c, 'porter'); break;
    default: c.disc(8, 8, 5, 5, d?.color ?? 0xff00ff); c.outline();
  }
  return c;
}

const cache = new Map<string, Canvas16>();
const urls = new Map<string, string>();
const sprite = (item: string) => {
  let c = cache.get(item);
  if (!c) { c = draw(item); cache.set(item, c); }
  return c;
};

/** PNG data URL for an item icon. */
export function itemSpriteUrl(item: string): string {
  let u = urls.get(item);
  if (u) return u;
  const c = sprite(item);
  const cv = document.createElement('canvas');
  cv.width = cv.height = N;
  const ctx = cv.getContext('2d')!;
  const img = ctx.createImageData(N, N);
  c.px.forEach((col, i) => {
    if (col === null) return;
    img.data[i * 4] = (col >> 16) & 255; img.data[i * 4 + 1] = (col >> 8) & 255; img.data[i * 4 + 2] = col & 255; img.data[i * 4 + 3] = 255;
  });
  ctx.putImageData(img, 0, 0);
  u = cv.toDataURL();
  urls.set(item, u);
  return u;
}

/**
 * Extrude the sprite into a thin 3D slab (one box per pixel, hidden faces skipped) — the held-item look.
 * Glowing pixels go into a second, unlit mesh so blades and crystals shine in the dark.
 */
export function extrudedItem(item: string, size = 0.5, depth = 1 / 16): THREE.Group {
  const c = sprite(item);
  const g = new THREE.Group();
  const s = size / N;
  const build = (glow: boolean) => {
    const pos: number[] = [], col: number[] = [], nrm: number[] = [];
    const filled = (x: number, y: number) => c.get(x, y) !== null;
    const quad = (v: number[][], n: number[], k: number, f: number) => {
      const r = ((k >> 16) & 255) / 255 * f, gg = ((k >> 8) & 255) / 255 * f, b = (k & 255) / 255 * f;
      for (const i of [0, 1, 2, 0, 2, 3]) { pos.push(...v[i]); nrm.push(...n); col.push(r, gg, b); }
    };
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const k = c.get(x, y);
      if (k === null || c.glow.has(y * N + x) !== glow) continue;
      const x0 = (x - N / 2) * s, x1 = x0 + s, y1 = (N / 2 - y) * s, y0 = y1 - s, z0 = -depth * size / 2, z1 = depth * size / 2;
      quad([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], [0, 0, 1], k, 1);
      quad([[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]], [0, 0, -1], k, 0.8);
      if (!filled(x, y - 1)) quad([[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]], [0, 1, 0], k, 1.1);
      if (!filled(x, y + 1)) quad([[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], [0, -1, 0], k, 0.6);
      if (!filled(x - 1, y)) quad([[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], [-1, 0, 0], k, 0.75);
      if (!filled(x + 1, y)) quad([[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]], [1, 0, 0], k, 0.85);
    }
    if (!pos.length) return;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.add(new THREE.Mesh(geo, glow ? new THREE.MeshBasicMaterial({ vertexColors: true }) : new THREE.MeshLambertMaterial({ vertexColors: true })));
  };
  build(false);
  build(true);
  return g;
}
