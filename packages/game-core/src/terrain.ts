import { Block, CHUNK_SIZE, CHUNK_VOLUME, PLANETS, SEA_LEVEL, WORLD_HEIGHT, type PlanetId } from '@galactic/shared';
import { blockIndex } from './chunk.js';
import { SimplexNoise, hash3 } from './noise.js';
import { inStructure, placeStructures, structuresNearChunk } from './worldgen-structures.js';

/**
 * Deterministic terrain generator. Given the same seed + planet, client and server produce
 * identical chunks, so only player edits need to be saved or sent over the network.
 */
export class TerrainGenerator {
  private noise: SimplexNoise;
  private caveNoise: SimplexNoise;
  private detail: SimplexNoise;

  constructor(
    readonly seed: number,
    readonly planetId: PlanetId,
  ) {
    this.noise = new SimplexNoise(seed);
    this.caveNoise = new SimplexNoise(seed ^ 0x5bd1e995);
    this.detail = new SimplexNoise(seed ^ 0x1b873593);
  }

  get planet() {
    return PLANETS[this.planetId];
  }

  heightAt(x: number, z: number): number {
    const p = this.planet;
    const continent = this.noise.fbm2(x / 220, z / 220, 3);
    const hills = this.noise.fbm2(x / 60 + 100, z / 60 - 100, 4);
    let h = p.baseHeight + continent * p.heightScale * 0.8 + hills * p.heightScale * 0.45;
    if (p.id === 'rubra') {
      // Mesas: terrace the height for a plateau look.
      const mesa = this.detail.noise2(x / 90, z / 90);
      if (mesa > 0.35) h += 14 * Math.min(1, (mesa - 0.35) * 5);
      h = Math.floor(h / 4) * 4 + (h % 4) * 0.25;
    }
    return Math.max(4, Math.min(WORLD_HEIGHT - 12, Math.floor(h)));
  }

  /**
   * Caves, in three layers:
   *  - two networks of winding "spaghetti" tunnels at different scales,
   *  - big open caverns deep down,
   *  - entrances: in some areas tunnels break through to the surface.
   * `entrance` is the per-column surface-opening factor (see caveColumn).
   */
  private isCave(x: number, y: number, z: number, surface: number, entrance: boolean): boolean {
    if (y < 3) return false;
    const top = entrance ? surface + 1 : surface - 3;
    if (y > top) return false;
    const n = this.caveNoise.noise3(x / 28, y / 18, z / 28);
    if (Math.abs(n) < 0.165) {
      const n2 = this.caveNoise.noise3(x / 28 + 50, y / 18 + 50, z / 28 + 50);
      if (Math.abs(n2) < 0.23) return true;
    }
    const m = this.caveNoise.noise3(x / 52 + 200, y / 26, z / 52 - 200);
    if (Math.abs(m) < 0.105) {
      const m2 = this.caveNoise.noise3(x / 52 - 300, y / 26 + 90, z / 52 + 300);
      if (Math.abs(m2) < 0.18) return true;
    }
    // Caverns: large chambers, flatter floors (y squashed), kept well below the surface.
    if (y > 5 && y < surface - 8) {
      const c = this.detail.noise3(x / 64, y / 22, z / 64);
      if (c > 0.25) return true;
    }
    return false;
  }

  /**
   * Ravines: long, narrow, deep V-shaped cuts following the zero line of a 2D noise field, only where a
   * second mask allows (so they are scattered, not everywhere). Returns the ravine bottom y, or -1.
   */
  ravineBottom(x: number, z: number, surface: number): number {
    if (surface <= SEA_LEVEL + 2 || x * x + z * z < 56 * 56) return -1; // keep the spawn and outpost safe
    const mask = this.detail.noise2(x / 260 + 40, z / 260 - 40);
    if (mask < -0.1) return -1;
    const r = Math.abs(this.detail.noise2(x / 120 - 700, z / 120 + 700));
    const width = 0.03 + 0.02 * this.detail.noise2(x / 50, z / 50 + 9);
    if (r >= width) return -1;
    const depth = 22 + Math.floor(20 * (0.5 + 0.5 * this.caveNoise.noise2(x / 80, z / 80)));
    const centre = 1 - r / width; // 1 at the middle of the ravine, 0 at the rim
    return Math.max(4, surface - Math.floor(depth * Math.sqrt(centre)));
  }

  /** Does this column get a cave entrance (tunnels allowed to break the surface)? */
  private caveColumn(x: number, z: number): boolean {
    return this.caveNoise.noise2(x / 90 - 55, z / 90 + 55) > 0.45;
  }

  generate(cx: number, cz: number): Uint8Array {
    if (this.planet.kind === 'station') return generateStation(cx, cz);
    const out = new Uint8Array(CHUNK_VOLUME);
    const p = this.planet;
    const ox = cx * CHUNK_SIZE;
    const oz = cz * CHUNK_SIZE;
    const heights = new Int16Array(CHUNK_SIZE * CHUNK_SIZE);
    const sites = structuresNearChunk(this.seed, this.planetId, cx, cz, (x, z) => this.heightAt(x, z));

    for (let lz = 0; lz < CHUNK_SIZE; lz++) {
      for (let lx = 0; lx < CHUNK_SIZE; lx++) {
        const x = ox + lx;
        const z = oz + lz;
        const h = this.heightAt(x, z);
        heights[lx + lz * CHUNK_SIZE] = h;
        const beach = h <= SEA_LEVEL + 1 && p.liquid !== Block.Air;
        const inSite = sites.length > 0 && inStructure(sites, x, z, 3);
        const entrance = !beach && !inSite && this.caveColumn(x, z);
        const ravine = inSite ? -1 : this.ravineBottom(x, z, h);
        for (let y = 0; y < WORLD_HEIGHT; y++) {
          let id: number = Block.Air;
          if (y === 0) id = Block.Bedrock;
          else if (y < h - 3) id = p.rock;
          else if (y < h) id = beach ? p.shore : p.subsurface;
          else if (y === h) id = beach ? p.shore : p.surface;
          else if (y <= SEA_LEVEL && p.liquid !== Block.Air) id = p.liquid;

          if (id === p.rock) {
            const r = hash3(this.seed, x, y, z);
            if (r < 0.012 && y < 60) id = Block.CoalOre;
            else if (r < 0.018 && y < 40) id = p.id === 'rubra' ? Block.IronOre : r < 0.016 ? Block.IronOre : id;
            else if (r < 0.0195 && y < 22) id = Block.CrystalOre;
            if (p.id === 'rubra' && r > 0.985 && y < 50) id = Block.IronOre;
          }
          if (id !== Block.Air && id !== Block.Bedrock && id !== p.liquid && ((ravine >= 0 && y >= ravine) || this.isCave(x, y, z, h, entrance))) {
            // Deep caves (and the floors of Rubra's ravines) hold glowing lava pools.
            id = y <= 8 || (p.id === 'rubra' && ravine >= 0 && y <= ravine + 1 && y < h - 10) ? Block.Lava : Block.Air;
          }
          out[blockIndex(lx, y, lz)] = id;
        }
        // Ground cover: tall grass and flowers on grassy columns (sparse, cheap crossed quads).
        if (!beach && p.surface === Block.Grass && h + 1 < WORLD_HEIGHT && out[blockIndex(lx, h, lz)] === Block.Grass) {
          const r = hash3(this.seed ^ 0x51ed270b, x, h, z);
          if (r < 0.14) out[blockIndex(lx, h + 1, lz)] = r < 0.008 ? Block.RedFlower : r < 0.015 ? Block.BlueFlower : Block.TallGrass;
        }
      }
    }

    if (p.treeChance > 0) this.placeTrees(out, cx, cz);
    this.placeFlora(out, cx, cz);
    placeStructures(out, cx, cz, this.seed, this.planetId, (x, z) => this.heightAt(x, z));
    return out;
  }

  /** Trees can overlap chunk borders, so we scan a margin and write only in-chunk blocks. */
  private placeTrees(out: Uint8Array, cx: number, cz: number) {
    const p = this.planet;
    const ox = cx * CHUNK_SIZE;
    const oz = cz * CHUNK_SIZE;
    const sites = structuresNearChunk(this.seed, this.planetId, cx, cz, (x, z) => this.heightAt(x, z));
    for (let tz = -2; tz < CHUNK_SIZE + 2; tz++) {
      for (let tx = -2; tx < CHUNK_SIZE + 2; tx++) {
        const x = ox + tx;
        const z = oz + tz;
        if (hash3(this.seed ^ 0x7f4a7c15, x, 0, z) > p.treeChance) continue;
        if (sites.length && inStructure(sites, x, z)) continue;
        if (this.ravineBottom(x, z, this.heightAt(x, z)) >= 0) continue; // no trees floating over ravines
        const h = this.heightAt(x, z);
        if (h <= SEA_LEVEL + 1) continue;
        const trunk = 4 + Math.floor(hash3(this.seed, x, 1, z) * 3);
        const put = (bx: number, by: number, bz: number, id: number, onlyAir: boolean) => {
          const lx = bx - ox;
          const lz = bz - oz;
          if (lx < 0 || lz < 0 || lx >= CHUNK_SIZE || lz >= CHUNK_SIZE || by >= WORLD_HEIGHT) return;
          const idx = blockIndex(lx, by, lz);
          if (onlyAir && out[idx] !== Block.Air) return;
          out[idx] = id;
        };
        const leaves = p.id === 'glacius' ? Block.Snow : Block.Leaves;
        const top = h + trunk;
        for (let dy = -2; dy <= 1; dy++) {
          const r = dy >= 0 ? 1 : 2;
          for (let dx = -r; dx <= r; dx++) {
            for (let dz = -r; dz <= r; dz++) {
              if (Math.abs(dx) === r && Math.abs(dz) === r && hash3(this.seed, x + dx, top + dy, z + dz) < 0.5) continue;
              put(x + dx, top + dy, z + dz, leaves, true);
            }
          }
        }
        for (let y = h + 1; y <= top; y++) put(x, y, z, Block.Log, false);
        put(x, h, z, Block.Dirt, false);
      }
    }
  }

  /**
   * Finds a dry, tree-free spawn column near the origin using only the height function
   * (no chunk generation — cheap enough for the main thread on low-end devices).
   */
  findSpawnColumn(): { x: number; y: number; z: number } {
    const p = this.planet;
    if (p.kind === 'station') return { x: 0.5, y: STATION_DECK + 1, z: 6.5 };
    for (let r = 0; r < 160; r += 3) {
      const steps = Math.max(1, Math.floor(r * 0.8));
      for (let a = 0; a < steps; a++) {
        const x = Math.round(Math.cos((a / steps) * Math.PI * 2) * r);
        const z = Math.round(Math.sin((a / steps) * Math.PI * 2) * r);
        const h = this.heightAt(x, z);
        if (p.liquid !== Block.Air && h <= SEA_LEVEL + 1) continue;
        if (this.ravineBottom(x, z, h) >= 0 || this.caveColumn(x, z)) continue;
        let tree = false;
        for (let dz = -2; dz <= 2 && !tree; dz++)
          for (let dx = -2; dx <= 2; dx++)
            if (p.treeChance > 0 && hash3(this.seed ^ 0x7f4a7c15, x + dx, 0, z + dz) <= p.treeChance) { tree = true; break; }
        if (!tree) return { x: x + 0.5, y: h + 1, z: z + 0.5 };
      }
    }
    return { x: 0.5, y: this.spawnHeight(0, 0), z: 0.5 };
  }

  /**
   * Alien flora per planet (deterministic, may cross chunk borders like trees):
   * Umbra — giant glowcap mushrooms + spore tufts; Rubra — ember-crystal spires and rock needles;
   * Glacius — ice spikes. Kept sparse so meshes stay cheap.
   */
  private placeFlora(out: Uint8Array, cx: number, cz: number) {
    const p = this.planet;
    if (p.id === 'verdania' || p.kind === 'station') return;
    const ox = cx * CHUNK_SIZE, oz = cz * CHUNK_SIZE;
    const put = (bx: number, by: number, bz: number, id: number, onlyAir = true) => {
      const lx = bx - ox, lz = bz - oz;
      if (lx < 0 || lz < 0 || lx >= CHUNK_SIZE || lz >= CHUNK_SIZE || by < 1 || by >= WORLD_HEIGHT) return;
      const idx = blockIndex(lx, by, lz);
      if (onlyAir && out[idx] !== Block.Air) return;
      out[idx] = id;
    };
    const M = 5; // margin: largest feature radius
    const sites = structuresNearChunk(this.seed, this.planetId, cx, cz, (x, z) => this.heightAt(x, z));
    for (let tz = -M; tz < CHUNK_SIZE + M; tz++)
      for (let tx = -M; tx < CHUNK_SIZE + M; tx++) {
        const x = ox + tx, z = oz + tz;
        if (sites.length && inStructure(sites, x, z, 4)) continue;
        const r = hash3(this.seed ^ 0x2545f491, x, 7, z);
        const r2 = hash3(this.seed ^ 0x68e31da4, x, 3, z);
        if (p.id === 'umbra') {
          if (r < 0.0035) {
            const h = this.heightAt(x, z);
            const stem = 6 + Math.floor(r2 * 7), capR = 2 + Math.floor(r2 * 3);
            for (let y = h + 1; y <= h + stem; y++) put(x, y, z, Block.AlienStem);
            for (let dy = 0; dy <= 1; dy++) {
              const rr = capR - dy;
              for (let dz = -rr; dz <= rr; dz++) for (let dx = -rr; dx <= rr; dx++)
                if (dx * dx + dz * dz <= rr * rr + 1) put(x + dx, h + stem + dy, z + dz, Block.AlienCap);
            }
          } else if (r < 0.04 && tx >= 0 && tz >= 0 && tx < CHUNK_SIZE && tz < CHUNK_SIZE) {
            const h = this.heightAt(x, z);
            put(x, h + 1, z, Block.Fungus);
          }
        } else if (p.id === 'rubra') {
          if (r < 0.0025) {
            // Leaning rock needle with a crystal tip.
            const h = this.heightAt(x, z), height = 10 + Math.floor(r2 * 14);
            const lean = (hash3(this.seed, x, 9, z) - 0.5) * 0.25;
            for (let y = 0; y < height; y++) {
              const rad = Math.max(0, Math.floor(2.4 * (1 - y / height)));
              const sx = Math.round(x + lean * y), sz = Math.round(z + lean * y * 0.5);
              for (let dz = -rad; dz <= rad; dz++) for (let dx = -rad; dx <= rad; dx++)
                if (dx * dx + dz * dz <= rad * rad) put(sx + dx, h + 1 + y, sz + dz, y >= height - 2 ? Block.RedCrystal : Block.RedRock);
            }
          } else if (r < 0.006) {
            const h = this.heightAt(x, z), height = 2 + Math.floor(r2 * 4);
            for (let y = 1; y <= height; y++) put(x, h + y, z, Block.RedCrystal);
          }
        } else if (p.id === 'glacius') {
          if (r < 0.003) {
            const h = this.heightAt(x, z), height = 5 + Math.floor(r2 * 9);
            for (let y = 0; y < height; y++) {
              const rad = Math.floor(1.6 * (1 - y / height));
              for (let dz = -rad; dz <= rad; dz++) for (let dx = -rad; dx <= rad; dx++) if (Math.abs(dx) + Math.abs(dz) <= rad) put(x + dx, h + 1 + y, z + dz, Block.Ice);
            }
          }
        }
      }
  }

  /** A safe spawn height (top solid block + 1) at the given column. */
  spawnHeight(x: number, z: number): number {
    return Math.max(this.heightAt(x, z), SEA_LEVEL) + 2;
  }
}

// ───────────────────────── Helios Station ─────────────────────────

export const STATION_DECK = 48;
const STATION_R = 22;

/**
 * Deterministic station layout centred on the origin: a circular deck with a glass dome over the
 * hub, lit walkways, a Fabricator, and a landing pad on the east side. Everything else is vacuum.
 */
export function generateStation(cx: number, cz: number): Uint8Array {
  const out = new Uint8Array(CHUNK_VOLUME);
  const ox = cx * CHUNK_SIZE, oz = cz * CHUNK_SIZE;
  if (Math.abs(ox) > 64 || Math.abs(oz) > 64) return out;
  for (let lz = 0; lz < CHUNK_SIZE; lz++)
    for (let lx = 0; lx < CHUNK_SIZE; lx++) {
      const x = ox + lx, z = oz + lz;
      const r = Math.hypot(x + 0.5, z + 0.5);
      const pad = x >= 24 && x <= 38 && Math.abs(z) <= 7;
      const bridge = x >= STATION_R - 1 && x < 24 && Math.abs(z) <= 2;
      if (r <= STATION_R || pad || bridge) {
        const edge = r > STATION_R - 1.2 && !bridge;
        out[blockIndex(lx, STATION_DECK - 1, lz)] = (Math.floor(x / 3) + Math.floor(z / 3)) % 2 === 0 ? Block.MetalPlate : Block.Basalt;
        out[blockIndex(lx, STATION_DECK - 2, lz)] = Block.MetalPlate;
        if (pad && (Math.abs(z) === 7 || x === 38)) out[blockIndex(lx, STATION_DECK, lz)] = (x + z) % 4 === 0 ? Block.Lamp : Block.MetalPlate;
        if (edge && !pad) {
          out[blockIndex(lx, STATION_DECK, lz)] = Block.MetalPlate;
          out[blockIndex(lx, STATION_DECK + 1, lz)] = Block.Glass;
          if ((x * 7 + z * 3) % 9 === 0) out[blockIndex(lx, STATION_DECK + 2, lz)] = Block.Lamp;
        }
      }
      // Glass dome over the hub (radius 9).
      if (r <= 9) {
        const h = Math.round(Math.sqrt(Math.max(0, 81 - r * r)));
        out[blockIndex(lx, STATION_DECK + 4 + h, lz)] = r < 1 ? Block.Lamp : Block.Glass;
      }
      if (Math.abs(r - 9) < 0.6 && !(Math.abs(z) <= 1 || Math.abs(x) <= 1))
        for (let y = 0; y < 4; y++) out[blockIndex(lx, STATION_DECK + y, lz)] = Block.Glass;
      if (x === -4 && z === -4) out[blockIndex(lx, STATION_DECK, lz)] = Block.CraftingTable;
      if ((x === 5 || x === -5) && (z === 5 || z === -5)) { out[blockIndex(lx, STATION_DECK, lz)] = Block.MetalPlate; out[blockIndex(lx, STATION_DECK + 1, lz)] = Block.Lamp; }
    }
  return out;
}
