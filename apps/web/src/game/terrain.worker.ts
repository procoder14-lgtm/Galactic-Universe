/// <reference lib="webworker" />
import { TerrainGenerator, meshChunk, type ChunkMesh } from '@galactic/game-core';
import type { PlanetId } from '@galactic/shared';

export type WorkerRequest =
  | { type: 'gen'; id: number; seed: number; planet: PlanetId; cx: number; cz: number }
  | { type: 'mesh'; id: number; padded: Uint8Array };

export type WorkerResponse =
  | { type: 'gen'; id: number; cx: number; cz: number; blocks: Uint8Array }
  | { type: 'mesh'; id: number; mesh: ChunkMesh };

let gen: TerrainGenerator | null = null;

function transferables(m: ChunkMesh): Transferable[] {
  return [m.opaque, m.translucent, m.emissive].flatMap((b) => [
    b.positions.buffer, b.normals.buffer, b.colors.buffer, b.uvs.buffer, b.indices.buffer,
  ]) as Transferable[];
}

self.onmessage = (e: MessageEvent<WorkerRequest>) => {
  const msg = e.data;
  if (msg.type === 'gen') {
    if (!gen || gen.seed !== msg.seed || gen.planetId !== msg.planet) gen = new TerrainGenerator(msg.seed, msg.planet);
    const blocks = gen.generate(msg.cx, msg.cz);
    const res: WorkerResponse = { type: 'gen', id: msg.id, cx: msg.cx, cz: msg.cz, blocks };
    (self as unknown as Worker).postMessage(res, [blocks.buffer]);
  } else {
    const mesh = meshChunk(msg.padded);
    const res: WorkerResponse = { type: 'mesh', id: msg.id, mesh };
    (self as unknown as Worker).postMessage(res, transferables(mesh));
  }
};
