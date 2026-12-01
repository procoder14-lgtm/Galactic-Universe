import { Block, CHUNK_SIZE, WORLD_HEIGHT, isSolid, type PlanetId } from '@galactic/shared';
import { Chunk, blockIndex, chunkKey, mod, worldToChunk } from './chunk.js';
import { TerrainGenerator } from './terrain.js';

export type EditMap = Map<string, Map<number, number>>;

/**
 * Sparse voxel world: generated chunks are cached, and every player modification is kept in an
 * edit map (chunkKey → blockIndex → blockId). Saves and network sync only ever store edits.
 */
export class World {
  readonly chunks = new Map<string, Chunk>();
  readonly edits: EditMap = new Map();
  readonly generator: TerrainGenerator;
  /** Called after a block changes (used by renderers to queue re-meshing). */
  onBlockChanged?: (x: number, y: number, z: number, id: number) => void;

  constructor(
    readonly seed: number,
    readonly planet: PlanetId,
  ) {
    this.generator = new TerrainGenerator(seed, planet);
  }

  getChunk(cx: number, cz: number): Chunk | undefined {
    return this.chunks.get(chunkKey(cx, cz));
  }

  /** Insert generated chunk data and re-apply any saved edits for it. */
  addChunk(cx: number, cz: number, blocks: Uint8Array): Chunk {
    const chunk = new Chunk(cx, cz, blocks);
    const e = this.edits.get(chunkKey(cx, cz));
    if (e) for (const [idx, id] of e) chunk.blocks[idx] = id;
    this.chunks.set(chunkKey(cx, cz), chunk);
    return chunk;
  }

  /** Synchronously generate (server and tests). The browser uses workers instead. */
  ensureChunk(cx: number, cz: number): Chunk {
    return this.getChunk(cx, cz) ?? this.addChunk(cx, cz, this.generator.generate(cx, cz));
  }

  unloadChunk(cx: number, cz: number): void {
    this.chunks.delete(chunkKey(cx, cz));
  }

  /** Returns -1 when the chunk is not loaded. */
  getBlock(x: number, y: number, z: number): number {
    if (y < 0) return Block.Bedrock;
    if (y >= WORLD_HEIGHT) return Block.Air;
    const c = this.getChunk(worldToChunk(x), worldToChunk(z));
    if (!c) return -1;
    return c.get(mod(x, CHUNK_SIZE), y, mod(z, CHUNK_SIZE));
  }

  setBlock(x: number, y: number, z: number, id: number): boolean {
    if (y < 0 || y >= WORLD_HEIGHT) return false;
    const cx = worldToChunk(x);
    const cz = worldToChunk(z);
    const c = this.getChunk(cx, cz);
    if (!c) return false;
    const lx = mod(x, CHUNK_SIZE);
    const lz = mod(z, CHUNK_SIZE);
    c.set(lx, y, lz, id);
    const key = chunkKey(cx, cz);
    let e = this.edits.get(key);
    if (!e) this.edits.set(key, (e = new Map()));
    e.set(blockIndex(lx, y, lz), id);
    this.onBlockChanged?.(x, y, z, id);
    return true;
  }

  /** Unloaded chunks count as solid so players never fall through ungenerated terrain. */
  solidAt(x: number, y: number, z: number): boolean {
    const b = this.getBlock(x, y, z);
    return b === -1 ? true : isSolid(b);
  }

  /** Topmost solid block (or liquid surface) + 1 in a loaded column, or -1 if the chunk is missing. */
  surfaceY(x: number, z: number): number {
    if (!this.getChunk(worldToChunk(x), worldToChunk(z))) return -1;
    for (let y = WORLD_HEIGHT - 1; y >= 0; y--) {
      const b = this.getBlock(x, y, z);
      if (b !== Block.Air && (isSolid(b) || b === Block.Water || b === Block.Lava)) return y + 1;
    }
    return 1;
  }

  /** Find a dry spawn column near the origin. Generates chunks synchronously. */
  findSpawn(): { x: number; y: number; z: number } {
    for (let r = 0; r < 64; r += 4) {
      for (let a = 0; a < 8; a++) {
        const x = Math.round(Math.cos((a / 8) * Math.PI * 2) * r);
        const z = Math.round(Math.sin((a / 8) * Math.PI * 2) * r);
        this.ensureChunk(worldToChunk(x), worldToChunk(z));
        const y = this.surfaceY(x, z);
        const below = this.getBlock(x, y - 1, z);
        if (below !== Block.Water && below !== Block.Lava && below !== Block.Leaves && below !== Block.Ice) {
          return { x: x + 0.5, y, z: z + 0.5 };
        }
      }
    }
    return { x: 0.5, y: this.surfaceY(0, 0), z: 0.5 };
  }

  /** Serialise edits compactly: { "cx,cz": [idx, id, idx, id, ...] }. */
  exportEdits(): Record<string, number[]> {
    const out: Record<string, number[]> = {};
    for (const [key, m] of this.edits) {
      const arr: number[] = [];
      for (const [idx, id] of m) arr.push(idx, id);
      if (arr.length) out[key] = arr;
    }
    return out;
  }

  importEdits(data: Record<string, number[]>): void {
    this.edits.clear();
    for (const key of Object.keys(data)) {
      const arr = data[key];
      const m = new Map<number, number>();
      for (let i = 0; i + 1 < arr.length; i += 2) m.set(arr[i], arr[i + 1]);
      this.edits.set(key, m);
    }
  }
}
