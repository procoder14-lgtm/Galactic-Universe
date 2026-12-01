import * as THREE from 'three';
import { CHUNK_SIZE } from '@galactic/shared';
import { World, buildRegion, chunkKey, mod, worldToChunk, type ChunkMesh, type MeshBuffers } from '@galactic/game-core';
import type { WorkerRequest, WorkerResponse } from './terrain.worker';

interface ChunkRender {
  meshes: THREE.Mesh[];
  meshedVersion: number;
  pending: boolean;
  dirty: boolean;
}

/**
 * Streams chunks around the player: generation and greedy meshing both run in Web Workers, so the
 * main thread only copies data and uploads geometry. Chunks outside the radius are unloaded
 * (generated data is dropped; player edits live in World.edits and survive).
 */
export class ChunkManager {
  readonly group = new THREE.Group();
  private workers: Worker[] = [];
  private busy: number[] = [];
  private renders = new Map<string, ChunkRender>();
  private requested = new Set<string>();
  private nextId = 1;
  private meshCallbacks = new Map<number, (m: ChunkMesh) => void>();
  private genQueue: [number, number][] = [];
  private center = { cx: Infinity, cz: Infinity };
  loadedCount = 0;

  constructor(
    readonly world: World,
    private materials: { opaque: THREE.Material; translucent: THREE.Material; emissive: THREE.Material },
    public radius: number,
    workerCount: number,
    private castShadows: boolean,
  ) {
    for (let i = 0; i < Math.max(1, workerCount); i++) {
      const w = new Worker(new URL('./terrain.worker.ts', import.meta.url), { type: 'module' });
      w.onmessage = (e: MessageEvent<WorkerResponse>) => this.onWorkerMessage(i, e.data);
      this.workers.push(w);
      this.busy.push(0);
    }
    world.onBlockChanged = (x, _y, z) => this.markDirtyAt(x, z);
  }

  private pickWorker(): number {
    let best = 0;
    for (let i = 1; i < this.workers.length; i++) if (this.busy[i] < this.busy[best]) best = i;
    return best;
  }

  private post(msg: WorkerRequest, transfer: Transferable[] = []) {
    const i = this.pickWorker();
    this.busy[i]++;
    this.workers[i].postMessage(msg, transfer);
  }

  /** Run a LOD job on the shared worker pool (keeps one pool → bounded memory and threads). */
  requestLod(x0: number, z0: number, size: number, step: number, cb: (m: import('@galactic/game-core').LodMesh) => void) {
    const id = this.nextId++;
    this.lodCallbacks.set(id, cb);
    this.post({ type: 'lod', id, seed: this.world.seed, planet: this.world.planet, x0, z0, size, step });
  }

  /** Jobs still queued in workers (LOD waits until chunk work is light). */
  get inflight() { return this.busy.reduce((a, b) => a + b, 0); }

  private lodCallbacks = new Map<number, (m: import('@galactic/game-core').LodMesh) => void>();

  private onWorkerMessage(i: number, msg: WorkerResponse) {
    this.busy[i]--;
    if (msg.type === 'lod') {
      const cb = this.lodCallbacks.get(msg.id);
      this.lodCallbacks.delete(msg.id);
      cb?.(msg.mesh);
      return;
    }
    if (msg.type === 'gen') {
      const key = chunkKey(msg.cx, msg.cz);
      if (!this.requested.has(key)) return; // unloaded while generating
      this.world.addChunk(msg.cx, msg.cz, msg.blocks);
      this.loadedCount = this.world.chunks.size;
      // This chunk and its neighbours may now be meshable.
      for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) this.markDirty(msg.cx + dx, msg.cz + dz);
    } else {
      const cb = this.meshCallbacks.get(msg.id);
      this.meshCallbacks.delete(msg.id);
      cb?.(msg.mesh);
    }
  }

  markDirty(cx: number, cz: number) {
    const r = this.renders.get(chunkKey(cx, cz));
    if (r) r.dirty = true;
    else if (this.world.getChunk(cx, cz)) this.renders.set(chunkKey(cx, cz), { meshes: [], meshedVersion: -1, pending: false, dirty: true });
  }

  private markDirtyAt(x: number, z: number) {
    const cx = worldToChunk(x), cz = worldToChunk(z);
    this.markDirty(cx, cz);
    // Light from an edit can travel 14 blocks, so neighbours within reach are re-lit too.
    const lx = mod(x, CHUNK_SIZE), lz = mod(z, CHUNK_SIZE);
    const R = 14;
    const nx = lx < R ? -1 : 0, px = lx > CHUNK_SIZE - 1 - R ? 1 : 0;
    const nz = lz < R ? -1 : 0, pz = lz > CHUNK_SIZE - 1 - R ? 1 : 0;
    for (let dx = nx; dx <= px; dx++) for (let dz = nz; dz <= pz; dz++) if (dx || dz) this.markDirty(cx + dx, cz + dz);
  }

  private neighboursLoaded(cx: number, cz: number) {
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) if (!this.world.getChunk(cx + dx, cz + dz)) return false;
    return true;
  }

  /** Call every frame with the player's position. */
  update(px: number, pz: number, budgetMs: number) {
    const cx = worldToChunk(px), cz = worldToChunk(pz);
    if (cx !== this.center.cx || cz !== this.center.cz) {
      this.center = { cx, cz };
      this.rebuildQueue();
      this.unloadFar();
    }
    // Keep a few generation jobs in flight per worker.
    const inflight = this.busy.reduce((a, b) => a + b, 0);
    let slots = this.workers.length * 3 - inflight;
    while (slots-- > 0 && this.genQueue.length) {
      const [gx, gz] = this.genQueue.shift()!;
      const key = chunkKey(gx, gz);
      if (this.requested.has(key)) continue;
      this.requested.add(key);
      this.post({ type: 'gen', id: this.nextId++, seed: this.world.seed, planet: this.world.planet, cx: gx, cz: gz });
    }
    // Dispatch dirty meshes, nearest first, within a main-thread time budget.
    const start = performance.now();
    const dirty: [string, ChunkRender, number][] = [];
    for (const [key, r] of this.renders) {
      if (!r.dirty || r.pending) continue;
      const [x, z] = key.split(',').map(Number);
      dirty.push([key, r, (x - cx) ** 2 + (z - cz) ** 2]);
    }
    dirty.sort((a, b) => a[2] - b[2]);
    for (const [key, r] of dirty) {
      if (performance.now() - start > budgetMs) break;
      const [x, z] = key.split(',').map(Number);
      if (Math.max(Math.abs(x - cx), Math.abs(z - cz)) > this.radius) continue;
      if (!this.neighboursLoaded(x, z)) continue;
      this.requestMesh(x, z, r);
    }
  }

  private requestMesh(cx: number, cz: number, r: ChunkRender) {
    const chunk = this.world.getChunk(cx, cz)!;
    r.dirty = false;
    r.pending = true;
    const version = chunk.version;
    const region = buildRegion((x, z) => this.world.getChunk(x, z)?.blocks, cx, cz); // transferred to the worker
    const id = this.nextId++;
    this.meshCallbacks.set(id, (mesh) => {
      r.pending = false;
      if (!this.renders.has(chunkKey(cx, cz))) return;
      this.applyMesh(cx, cz, r, mesh);
      r.meshedVersion = version;
    });
    this.post({ type: 'mesh', id, region, lighting: true }, [region.buffer]);
  }

  private applyMesh(cx: number, cz: number, r: ChunkRender, mesh: ChunkMesh) {
    for (const m of r.meshes) { this.group.remove(m); m.geometry.dispose(); }
    r.meshes = [];
    const add = (buf: MeshBuffers, mat: THREE.Material, kind: string) => {
      if (buf.indices.length === 0) return;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(buf.positions, 3));
      g.setAttribute('normal', new THREE.BufferAttribute(buf.normals, 3, true));
      g.setAttribute('color', new THREE.BufferAttribute(buf.colors, 3, true));
      g.setAttribute('tuv', new THREE.BufferAttribute(buf.uvs, 2));
      g.setAttribute('light', new THREE.BufferAttribute(buf.light, 2, true));
      g.setAttribute('layer', new THREE.BufferAttribute(buf.layer, 1));
      g.setIndex(new THREE.BufferAttribute(buf.indices, 1));
      g.computeBoundingSphere();
      const m = new THREE.Mesh(g, mat);
      m.position.set(cx * CHUNK_SIZE, 0, cz * CHUNK_SIZE);
      m.matrixAutoUpdate = false;
      m.updateMatrix();
      m.name = kind;
      if (kind === 'opaque') { m.castShadow = this.castShadows; m.receiveShadow = this.castShadows; }
      if (kind === 'translucent') m.renderOrder = 1;
      this.group.add(m);
      r.meshes.push(m);
    };
    add(mesh.opaque, this.materials.opaque, 'opaque');
    add(mesh.emissive, this.materials.emissive, 'emissive');
    add(mesh.translucent, this.materials.translucent, 'translucent');
  }

  /** Turn shadow casting/receiving on or off for all terrain (shader pack can change this at run time). */
  setShadows(on: boolean) {
    this.castShadows = on;
    for (const r of this.renders.values()) for (const m of r.meshes) if (m.name === 'opaque') { m.castShadow = on; m.receiveShadow = on; }
  }

  private rebuildQueue() {
    const { cx, cz } = this.center;
    const R = this.radius + 1; // generate one ring beyond the visible radius for meshing borders
    const q: [number, number, number][] = [];
    for (let dx = -R; dx <= R; dx++)
      for (let dz = -R; dz <= R; dz++) {
        const key = chunkKey(cx + dx, cz + dz);
        if (!this.requested.has(key)) q.push([cx + dx, cz + dz, dx * dx + dz * dz]);
      }
    q.sort((a, b) => a[2] - b[2]);
    this.genQueue = q.map(([x, z]) => [x, z]);
  }

  private unloadFar() {
    const { cx, cz } = this.center;
    const R = this.radius + 2;
    for (const key of [...this.requested]) {
      const [x, z] = key.split(',').map(Number);
      if (Math.max(Math.abs(x - cx), Math.abs(z - cz)) <= R) continue;
      this.requested.delete(key);
      this.world.unloadChunk(x, z);
      const r = this.renders.get(key);
      if (r) {
        for (const m of r.meshes) { this.group.remove(m); m.geometry.dispose(); }
        this.renders.delete(key);
      }
    }
    this.loadedCount = this.world.chunks.size;
  }

  /** True once the chunks immediately around the player are meshed. */
  isReadyAround(px: number, pz: number): boolean {
    const cx = worldToChunk(px), cz = worldToChunk(pz);
    for (let dx = -1; dx <= 1; dx++)
      for (let dz = -1; dz <= 1; dz++) {
        const r = this.renders.get(chunkKey(cx + dx, cz + dz));
        if (!r || r.meshedVersion < 0) return false;
      }
    return true;
  }

  setRadius(r: number) {
    this.radius = r;
    this.center = { cx: Infinity, cz: Infinity };
  }

  stats() {
    let tris = 0;
    for (const r of this.renders.values()) for (const m of r.meshes) tris += (m.geometry.index?.count ?? 0) / 3;
    return { chunks: this.world.chunks.size, meshed: this.renders.size, triangles: tris };
  }

  dispose() {
    for (const w of this.workers) w.terminate();
    for (const r of this.renders.values()) for (const m of r.meshes) m.geometry.dispose();
    this.renders.clear();
    this.world.onBlockChanged = undefined;
  }
}
