import { Block, CHUNK_SIZE, SEA_LEVEL, WORLD_HEIGHT, type PlanetId } from '@galactic/shared';
import { blockIndex } from './chunk.js';
import { hash3 } from './noise.js';

/**
 * Natural structures (original designs): cabins, villages, watchtowers, ruins, wells, desert pyramids,
 * crashed ships, glowcap shrines, igloos and buried dungeons, all with loot chests.
 *
 * The world is divided into 64×64 regions. Each region may hold one structure at a seeded spot,
 * so generation is deterministic: every chunk, on the client or the server, can work out which
 * structures overlap it and stamp only its own blocks. Structures sit on levelled foundations
 * and clear the space inside them.
 */
export type StructureKind =
  | 'cabin' | 'village' | 'tower' | 'ruins' | 'well' | 'pyramid' | 'wreck' | 'shrine' | 'igloo' | 'dungeon';

const REGION = 64;
const MARGIN = 18; // max reach of a structure from its anchor

const KINDS: Record<PlanetId, [StructureKind, number][]> = {
  verdania: [['cabin', 3], ['village', 2], ['tower', 2], ['ruins', 2], ['well', 1], ['dungeon', 2]],
  glacius: [['igloo', 3], ['tower', 2], ['ruins', 2], ['cabin', 1], ['dungeon', 2]],
  rubra: [['pyramid', 3], ['wreck', 3], ['ruins', 2], ['dungeon', 2]],
  umbra: [['shrine', 3], ['wreck', 2], ['ruins', 1], ['dungeon', 2]],
  pyra: [['wreck', 3], ['ruins', 2], ['shrine', 1], ['dungeon', 3]],
  thalassa: [['cabin', 3], ['village', 1], ['tower', 2], ['well', 1], ['ruins', 1], ['dungeon', 1]],
  helios: [],
};

export interface StructureSite { kind: StructureKind; x: number; z: number; rot: number }

/** The structure in a region (or null). Pure function of seed + planet + region. */
export function regionStructure(seed: number, planet: PlanetId, rx: number, rz: number, heightAt: (x: number, z: number) => number): StructureSite | null {
  const table = KINDS[planet];
  if (!table?.length) return null;
  const s = seed ^ 0x2f6b1d3;
  if (hash3(s, rx, 7, rz) > 0.55) return null; // ~55% of regions hold something
  const x = rx * REGION + MARGIN + Math.floor(hash3(s, rx, 1, rz) * (REGION - 2 * MARGIN));
  const z = rz * REGION + MARGIN + Math.floor(hash3(s, rx, 2, rz) * (REGION - 2 * MARGIN));
  if (Math.hypot(x, z) < 70) return null; // keep the spawn area and outpost clear
  const total = table.reduce((a, [, w]) => a + w, 0);
  let r = hash3(s, rx, 3, rz) * total;
  let kind = table[0][0];
  for (const [k, w] of table) { if (r < w) { kind = k; break; } r -= w; }
  const h = heightAt(x, z);
  if (kind !== 'dungeon' && h <= SEA_LEVEL + 1 && planet !== 'rubra' && planet !== 'umbra') return null; // no houses in the sea
  return { kind, x, z, rot: Math.floor(hash3(s, rx, 4, rz) * 4) };
}

/** Half-size of each structure's footprint (trees and flora keep out of it). */
export const STRUCTURE_RADIUS: Record<StructureKind, number> = {
  cabin: 5, village: 16, tower: 4, ruins: 7, well: 3, pyramid: 10, wreck: 7, shrine: 6, igloo: 6, dungeon: 0,
};

/** Is (x, z) inside (or right next to) a structure footprint? */
export function inStructure(sites: StructureSite[], x: number, z: number, pad = 2) {
  for (const s of sites) { const r = STRUCTURE_RADIUS[s.kind] + pad; if (r > pad && Math.abs(x - s.x) <= r && Math.abs(z - s.z) <= r) return true; }
  return false;
}

/** Every structure whose footprint can touch chunk (cx, cz). */
export function structuresNearChunk(seed: number, planet: PlanetId, cx: number, cz: number, heightAt: (x: number, z: number) => number): StructureSite[] {
  const ox = cx * CHUNK_SIZE, oz = cz * CHUNK_SIZE;
  const out: StructureSite[] = [];
  for (let rz = Math.floor((oz - MARGIN) / REGION); rz <= Math.floor((oz + CHUNK_SIZE + MARGIN) / REGION); rz++)
    for (let rx = Math.floor((ox - MARGIN) / REGION); rx <= Math.floor((ox + CHUNK_SIZE + MARGIN) / REGION); rx++) {
      const site = regionStructure(seed, planet, rx, rz, heightAt);
      if (site && site.x + MARGIN >= ox && site.x - MARGIN < ox + CHUNK_SIZE && site.z + MARGIN >= oz && site.z - MARGIN < oz + CHUNK_SIZE) out.push(site);
    }
  return out;
}

/** Writes into one chunk's block array, clipped to that chunk. Coordinates are relative to the site and rotated. */
class Stamp {
  constructor(
    private out: Uint8Array, private ox: number, private oz: number,
    readonly site: StructureSite, readonly heightAt: (x: number, z: number) => number, readonly seed: number,
  ) {}
  /** Rotate a local (x, z) offset by the site's rotation. */
  private w(x: number, z: number): [number, number] {
    switch (this.site.rot) {
      case 1: return [this.site.x - z, this.site.z + x];
      case 2: return [this.site.x - x, this.site.z - z];
      case 3: return [this.site.x + z, this.site.z - x];
      default: return [this.site.x + x, this.site.z + z];
    }
  }
  set(x: number, y: number, z: number, id: number) {
    const [wx, wz] = this.w(x, z);
    const lx = wx - this.ox, lz = wz - this.oz;
    if (lx < 0 || lz < 0 || lx >= CHUNK_SIZE || lz >= CHUNK_SIZE || y < 1 || y >= WORLD_HEIGHT) return;
    this.out[blockIndex(lx, y, lz)] = id;
  }
  get(x: number, y: number, z: number): number {
    const [wx, wz] = this.w(x, z);
    const lx = wx - this.ox, lz = wz - this.oz;
    if (lx < 0 || lz < 0 || lx >= CHUNK_SIZE || lz >= CHUNK_SIZE || y < 0 || y >= WORLD_HEIGHT) return -1;
    return this.out[blockIndex(lx, y, lz)];
  }
  box(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, id: number) {
    for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) this.set(x, y, z, id);
  }
  /** Ground height at a local column. */
  ground(x: number, z: number) { const [wx, wz] = this.w(x, z); return this.heightAt(wx, wz); }
  /** Level a footprint at `floorY`: solid foundation below, air above (up to `clear` blocks). */
  pad(x0: number, z0: number, x1: number, z1: number, floorY: number, clear: number, fill: number) {
    for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
      const g = this.ground(x, z);
      for (let y = Math.min(g, floorY - 1); y < floorY; y++) this.set(x, y, z, fill);
      for (let y = floorY; y <= floorY + clear; y++) this.set(x, y, z, Block.Air);
    }
  }
  rnd(k: number, a = 0, b = 0) { const [wx, wz] = this.w(a, b); return hash3(this.seed ^ 0x51a7, wx, k, wz); }
}

// ───────────────────────── designs ─────────────────────────

function cabin(s: Stamp, dx = 0, dz = 0, snowy = false) {
  const y = s.ground(dx, dz) + 1;
  s.pad(dx - 3, dz - 3, dx + 3, dz + 3, y, 8, Block.Cobble);
  s.box(dx - 3, y - 1, dz - 3, dx + 3, y - 1, dz + 3, Block.Planks);                       // floor
  for (let h = 0; h < 4; h++) {
    for (let i = -3; i <= 3; i++) {
      const corner = Math.abs(i) === 3;
      for (const [x, z] of [[i, -3], [i, 3], [-3, i], [3, i]]) s.set(dx + x, y + h, dz + z, corner && (Math.abs(x) === 3 && Math.abs(z) === 3) ? Block.Log : Block.Planks);
    }
  }
  // Windows and a door on the front (−z) side.
  for (const [x, z] of [[-3, 0], [3, 0], [0, 3], [-2, -3], [2, -3]]) s.set(dx + x, y + 2, dz + z, Block.Glass);
  s.set(dx, y, dz - 3, Block.Air); s.set(dx, y + 1, dz - 3, Block.Air);
  // Stepped roof.
  for (let k = 0; k < 4; k++) s.box(dx - 4 + k, y + 4 + k, dz - 4 + k, dx + 4 - k, y + 4 + k, dz + 4 - k, snowy && k === 0 ? Block.Snow : k === 3 ? Block.Log : Block.Planks);
  s.box(dx - 2, y + 4, dz - 2, dx + 2, y + 5, dz + 2, Block.Air);
  s.box(dx - 2, y + 4, dz - 2, dx + 2, y + 4, dz + 2, Block.Air);
  // Furniture: crafting table, chest, torches.
  s.set(dx - 2, y, dz + 2, Block.Workbench);
  s.set(dx + 2, y, dz + 2, Block.Chest);
  s.set(dx + 2, y, dz - 2, Block.Torch);
  s.set(dx - 2, y, dz - 2, Block.Torch);
}

function well(s: Stamp, dx = 0, dz = 0) {
  const y = s.ground(dx, dz) + 1;
  s.pad(dx - 2, dz - 2, dx + 2, dz + 2, y, 6, Block.Cobble);
  for (let x = -2; x <= 2; x++) for (let z = -2; z <= 2; z++) {
    const ring = Math.abs(x) === 2 || Math.abs(z) === 2;
    if (ring) s.set(dx + x, y, dz + z, Block.Cobble);
    else for (let d = 0; d < 4; d++) s.set(dx + x, y - 1 - d, dz + z, d === 3 ? Block.Cobble : Block.Water);
  }
  for (const [x, z] of [[-2, -2], [2, -2], [-2, 2], [2, 2]]) s.box(dx + x, y + 1, dz + z, dx + x, y + 3, dz + z, Block.Log);
  s.box(dx - 2, y + 4, dz - 2, dx + 2, y + 4, dz + 2, Block.Planks);
  s.set(dx, y + 5, dz, Block.Lamp);
}

function village(s: Stamp) {
  well(s, 0, 0);
  const houses: [number, number][] = [[11, 0], [-11, 0], [0, 11], [0, -11]];
  for (const [i, [x, z]] of houses.entries()) {
    if (i === 3 && s.rnd(9) < 0.5) continue;
    cabin(s, x, z);
    // Cobble path from the well to each door.
    const steps = Math.max(Math.abs(x), Math.abs(z));
    for (let k = 3; k < steps - 3; k++) {
      const px = Math.sign(x) * k, pz = Math.sign(z) * k;
      const g = s.ground(px, pz);
      s.set(px, g, pz, Block.Cobble);
      s.set(px, g + 1, pz, Block.Air);
    }
  }
  // Farm plot.
  const fy = s.ground(-6, 6) + 1;
  s.pad(-8, 4, -4, 8, fy, 3, Block.Dirt);
  for (let x = -8; x <= -4; x++) for (let z = 4; z <= 8; z++) {
    if (x === -6) { s.set(x, fy - 1, z, Block.Water); continue; }
    s.set(x, fy - 1, z, Block.Farmland);
    s.set(x, fy, z, Block.Wheat);
  }
}

function tower(s: Stamp) {
  const y = s.ground(0, 0) + 1;
  const H = 14;
  s.pad(-3, -3, 3, 3, y, H + 3, Block.Cobble);
  for (let h = 0; h < H; h++) for (let i = -2; i <= 2; i++)
    for (const [x, z] of [[i, -2], [i, 2], [-2, i], [2, i]]) s.set(x, y + h, z, s.rnd(h * 7 + i, x, z) < 0.15 ? Block.Stone : Block.Cobble);
  s.set(0, y, -2, Block.Air); s.set(0, y + 1, -2, Block.Air);
  for (let h = 3; h < H; h += 4) { s.set(0, y + h, 2, Block.Glass); s.set(2, y + h, 0, Block.Glass); s.set(-2, y + h, 0, Block.Glass); }
  // Spiral stair of single steps around the inside (auto-jump climbs it).
  const ring: [number, number][] = [[-1, -1], [0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0]];
  for (let h = 0; h < H - 1; h++) { const [x, z] = ring[(h + 2) % 8]; s.set(x, y + h, z, Block.Planks); }
  // Top platform with battlements, torches and a chest.
  s.box(-3, y + H, -3, 3, y + H, 3, Block.Planks);
  const [hx, hz] = ring[(H - 1 + 2) % 8];
  s.set(hx, y + H, hz, Block.Air);
  for (let i = -3; i <= 3; i += 2) for (const [x, z] of [[i, -3], [i, 3], [-3, i], [3, i]]) s.set(x, y + H + 1, z, Block.Cobble);
  s.set(-2, y + H + 1, -2, Block.Torch); s.set(2, y + H + 1, 2, Block.Torch);
  s.set(2, y + H + 1, -2, Block.Chest);
}

function ruins(s: Stamp, stone: number, accent: number) {
  const y = s.ground(0, 0) + 1;
  s.pad(-6, -6, 6, 6, y, 6, stone);
  // Broken walls of a square hall, crumbled by height noise.
  for (let i = -6; i <= 6; i++) for (const [x, z] of [[i, -6], [i, 6], [-6, i], [6, i]]) {
    const hgt = Math.floor(s.rnd(1, x, z) * 5);
    for (let h = 0; h < hgt; h++) s.set(x, y + h, z, s.rnd(h, x, z) < 0.3 ? accent : stone);
  }
  // Pillars, a cracked floor and scattered blocks.
  for (const [x, z] of [[-3, -3], [3, -3], [-3, 3], [3, 3]]) {
    const hgt = 2 + Math.floor(s.rnd(2, x, z) * 5);
    s.box(x, y, z, x, y + hgt, z, stone);
  }
  for (let x = -5; x <= 5; x++) for (let z = -5; z <= 5; z++) if (s.rnd(3, x, z) < 0.55) s.set(x, y - 1, z, accent);
  s.set(0, y, 0, Block.Chest);
  s.set(1, y, 0, Block.Torch);
}

function pyramid(s: Stamp) {
  const y = s.ground(0, 0);
  s.pad(-9, -9, 9, 9, y + 1, 12, Block.RedRock);
  for (let k = 0; k <= 9; k++) {
    const r = 9 - k;
    for (let x = -r; x <= r; x++) for (let z = -r; z <= r; z++) {
      const edge = Math.abs(x) === r || Math.abs(z) === r;
      if (edge || k === 0) s.set(x, y + 1 + k, z, (x + z + k) % 5 === 0 ? Block.RedSand : Block.RedRock);
    }
  }
  // Inner chamber, entrance tunnel, treasure.
  s.box(-3, y + 2, -3, 3, y + 4, 3, Block.Air);
  s.box(0, y + 2, -9, 0, y + 3, -3, Block.Air);
  for (const [x, z] of [[-3, -3], [3, -3], [-3, 3], [3, 3]]) s.set(x, y + 2, z, Block.Torch);
  s.set(-1, y + 2, 3, Block.Chest); s.set(1, y + 2, 3, Block.Chest);
  s.set(0, y + 2, 3, Block.RedCrystal);
  s.set(0, y + 10, 0, Block.Lamp);
}

function wreck(s: Stamp) {
  const y = s.ground(0, 0);
  // Crater, then a crashed hull nose-down along +z.
  for (let x = -6; x <= 6; x++) for (let z = -8; z <= 8; z++) {
    const d = Math.hypot(x / 6, z / 8);
    if (d > 1) continue;
    const g = s.ground(x, z);
    const dip = Math.round((1 - d) * 3);
    for (let yy = g - dip + 1; yy <= g + 6; yy++) s.set(x, yy, z, Block.Air);
    if (s.rnd(5, x, z) < 0.25) s.set(x, g - dip, z, Block.Basalt);
  }
  const by = y - 2;
  for (let z = -6; z <= 6; z++) {
    const half = z > 3 ? 6 - z : 2;
    const tilt = Math.floor((z + 6) / 5);
    for (let x = -half; x <= half; x++) for (let h = 0; h <= 3; h++) {
      const shell = Math.abs(x) === half || h === 0 || h === 3 || Math.abs(z) === 6;
      const yy = by + h + tilt;
      if (shell) s.set(x, yy, z, s.rnd(h + 11, x, z) < 0.12 ? Block.Air : (h === 3 && Math.abs(x) <= 1 && z > 2) ? Block.Glass : (x + z) % 4 === 0 ? Block.DarkAlloy : Block.MetalPlate);
      else s.set(x, yy, z, Block.Air);
    }
  }
  s.box(-1, by + 1, -6, 1, by + 2, -6, Block.Air);             // breached hatch
  s.set(-1, by + 1, 0, Block.SupplyCrate); s.set(1, by + 1, -1, Block.Chest);
  s.set(0, by + 1, 2, Block.Lamp);
  for (const [x, z] of [[-4, -4], [3, 5], [5, -2]]) s.set(x, s.ground(x, z) + 1, z, Block.Conduit); // scattered debris
}

function shrine(s: Stamp) {
  const y = s.ground(0, 0) + 1;
  s.pad(-5, -5, 5, 5, y, 9, Block.Basalt);
  for (let x = -5; x <= 5; x++) for (let z = -5; z <= 5; z++) if (Math.hypot(x, z) <= 5.2) s.set(x, y - 1, z, (x + z) % 3 === 0 ? Block.AlienMoss : Block.Basalt);
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2, x = Math.round(Math.cos(a) * 4), z = Math.round(Math.sin(a) * 4);
    s.box(x, y, z, x, y + 3, z, Block.Basalt);
    s.set(x, y + 4, z, Block.AlienCap);
  }
  s.box(-1, y, -1, 1, y, 1, Block.DarkAlloy);
  s.set(0, y + 1, 0, Block.CrystalOre);
  s.set(0, y + 2, 0, Block.Lamp);
  s.set(0, y, 2, Block.Chest);
}

function igloo(s: Stamp) {
  const y = s.ground(0, 0) + 1;
  s.pad(-5, -5, 5, 5, y, 6, Block.Snow);
  for (let x = -5; x <= 5; x++) for (let z = -5; z <= 5; z++) for (let h = 0; h <= 5; h++) {
    const d = Math.hypot(x, h * 1.1, z);
    if (d <= 5 && d > 4) s.set(x, y + h, z, Block.Snow);
    else if (d <= 4) s.set(x, y + h, z, Block.Air);
  }
  s.box(0, y, -6, 0, y + 1, -4, Block.Air);
  s.box(-1, y - 1, -1, 1, y - 1, 1, Block.Ice);
  s.set(2, y, 2, Block.Chest); s.set(-2, y, 2, Block.Torch); s.set(2, y, -1, Block.Workbench);
}

function dungeon(s: Stamp) {
  const g = s.ground(0, 0);
  const y = Math.max(6, g - 20);
  s.box(-5, y - 1, -5, 5, y + 4, 5, Block.Cobble);
  s.box(-4, y, -4, 4, y + 3, 4, Block.Air);
  for (let x = -4; x <= 4; x++) for (let z = -4; z <= 4; z++) if (s.rnd(6, x, z) < 0.3) s.set(x, y - 1, z, Block.Stone);
  for (const [x, z] of [[-4, -4], [4, -4], [-4, 4], [4, 4]]) s.set(x, y, z, Block.Torch);
  s.set(0, y, 4, Block.Chest); s.set(-4, y, 0, Block.Chest); s.set(4, y, 0, Block.SupplyCrate);
  // A narrow shaft to the surface, capped with a mossy-stone marker.
  for (let yy = y + 4; yy <= g; yy++) s.set(0, yy, -4, Block.Air);
  s.set(1, g + 1, -4, Block.Cobble); s.set(-1, g + 1, -4, Block.Cobble); s.set(0, g + 1, -3, Block.Cobble);
  s.set(1, g + 2, -4, Block.Torch);
}

/** Stamp every structure that overlaps this chunk. */
export function placeStructures(out: Uint8Array, cx: number, cz: number, seed: number, planet: PlanetId, heightAt: (x: number, z: number) => number) {
  for (const site of structuresNearChunk(seed, planet, cx, cz, heightAt)) {
    const s = new Stamp(out, cx * CHUNK_SIZE, cz * CHUNK_SIZE, site, heightAt, seed);
    switch (site.kind) {
      case 'cabin': cabin(s, 0, 0, planet === 'glacius'); break;
      case 'village': village(s); break;
      case 'tower': tower(s); break;
      case 'ruins': planet === 'rubra' ? ruins(s, Block.RedRock, Block.Basalt) : planet === 'umbra' ? ruins(s, Block.Basalt, Block.DarkAlloy) : planet === 'glacius' ? ruins(s, Block.Ice, Block.Cobble) : ruins(s, Block.Cobble, Block.Stone); break;
      case 'well': well(s); break;
      case 'pyramid': pyramid(s); break;
      case 'wreck': wreck(s); break;
      case 'shrine': shrine(s); break;
      case 'igloo': igloo(s); break;
      case 'dungeon': dungeon(s); break;
    }
  }
}

/** Loot from a structure chest (deterministic per chest position). */
export function chestLoot(x: number, y: number, z: number): { item: string; count: number }[] {
  const table: [string, number, number][] = [
    ['bread', 2, 4], ['apple', 1, 3], ['iron_ingot', 1, 4], ['coal', 2, 6], ['torch', 4, 8], ['arrow', 4, 10],
    ['star_crystal', 1, 2], ['energy_cell', 2, 4], ['cooked_meat', 1, 3], ['plant_fiber', 2, 5], ['seeds', 2, 5],
  ];
  const out: { item: string; count: number }[] = [];
  for (let k = 0; k < 4; k++) {
    const [item, lo, hi] = table[Math.floor(hash3(0x10c7, x + k * 31, y, z) * table.length)];
    out.push({ item, count: lo + Math.floor(hash3(0x10c8, x, y + k, z) * (hi - lo + 1)) });
  }
  const r = hash3(0x10c9, x, y, z);
  // Rare treasure.
  if (r < 0.03) out.push({ item: 'photon_saber', count: 1 });
  else if (r < 0.08) out.push({ item: 'katana', count: 1 });
  else if (r < 0.15) out.push({ item: 'bow', count: 1 });
  else if (r < 0.18) out.push({ item: 'droid_rollo', count: 1 });
  else if (r < 0.26) out.push({ item: 'kunai', count: 6 });
  return out;
}
