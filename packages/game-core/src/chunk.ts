import { CHUNK_SIZE, CHUNK_VOLUME, WORLD_HEIGHT } from '@galactic/shared';

/** Index layout: x + z * 16 + y * 256 (vertical slices are contiguous). */
export function blockIndex(x: number, y: number, z: number): number {
  return x + z * CHUNK_SIZE + y * CHUNK_SIZE * CHUNK_SIZE;
}

export function chunkKey(cx: number, cz: number): string {
  return `${cx},${cz}`;
}

export function parseChunkKey(key: string): [number, number] {
  const [a, b] = key.split(',');
  return [Number(a), Number(b)];
}

export function worldToChunk(v: number): number {
  return Math.floor(v / CHUNK_SIZE);
}

export function mod(n: number, m: number): number {
  return ((n % m) + m) % m;
}

export class Chunk {
  readonly blocks: Uint8Array;
  /** Bumped on every edit so renderers know to re-mesh. */
  version = 0;

  constructor(
    readonly cx: number,
    readonly cz: number,
    blocks?: Uint8Array,
  ) {
    this.blocks = blocks ?? new Uint8Array(CHUNK_VOLUME);
  }

  get(x: number, y: number, z: number): number {
    if (y < 0 || y >= WORLD_HEIGHT) return 0;
    return this.blocks[blockIndex(x, y, z)];
  }

  set(x: number, y: number, z: number, id: number): void {
    if (y < 0 || y >= WORLD_HEIGHT) return;
    this.blocks[blockIndex(x, y, z)] = id;
    this.version++;
  }
}
