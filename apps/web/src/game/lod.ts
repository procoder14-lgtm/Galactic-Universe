import type { VoxelUniforms } from './lighting';
import type { ShaderFeatures } from './shaders/config';
import { GLSL_COMMON, fogFragment } from './shaders/glsl';
import * as THREE from 'three';
import { CHUNK_SIZE } from '@galactic/shared';
import type { ChunkManager } from './chunks';

/**
 * Renders coarse heightfield tiles out to `radius` blocks beyond the detailed voxel chunks.
 * Fragments inside the detailed (chunk-meshed) square are discarded in the shader, so the two
 * never overlap. Tiles are 128 blocks wide → only a handful of draw calls.
 */
export class LodManager {
  readonly group = new THREE.Group();
  readonly material: THREE.MeshLambertMaterial;
  private tiles = new Map<string, { mesh: THREE.Mesh | null }>();
  private uniforms = { uDetailMin: { value: new THREE.Vector2() }, uDetailMax: { value: new THREE.Vector2() } };
  static readonly TILE = 128;

  constructor(private chunks: ChunkManager, public radius: number, public step: number) {
    this.material = new THREE.MeshLambertMaterial({ vertexColors: true });
    this.material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, this.uniforms);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec2 vWorldXZ;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWorldXZ = (modelMatrix * vec4(position, 1.0)).xz;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec2 vWorldXZ;\nuniform vec2 uDetailMin;\nuniform vec2 uDetailMax;')
        .replace('void main() {', `void main() {
          if (vWorldXZ.x > uDetailMin.x && vWorldXZ.x < uDetailMax.x && vWorldXZ.y > uDetailMin.y && vWorldXZ.y < uDetailMax.y) discard;`);
    };
    this.material.customProgramCacheKey = () => 'voxel-lod';
  }

  /** Shader pack: give the distant terrain the same atmospheric fog as the chunks. */
  setFx(uniforms: VoxelUniforms, features: () => ShaderFeatures) {
    const base = this.material.onBeforeCompile;
    this.material.onBeforeCompile = (shader, r) => {
      base.call(this.material, shader, r);
      if (!features().on.fog) return;
      Object.assign(shader.uniforms, uniforms);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vWorldL;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWorldL = (modelMatrix * vec4(position, 1.0)).xyz;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>\nvarying vec3 vWorldL;\n${GLSL_COMMON}`)
        .replace('#include <fog_fragment>', fogFragment('vWorldL'));
    };
    this.material.customProgramCacheKey = () => `voxel-lod-${features().on.fog ? 'fog' : 'plain'}`;
  }

  update(px: number, pz: number) {
    const r = this.chunks.radius;
    const cx = Math.floor(px / CHUNK_SIZE), cz = Math.floor(pz / CHUNK_SIZE);
    // Slightly inset so there is never a gap at the seam while edge chunks are still meshing.
    this.uniforms.uDetailMin.value.set((cx - r) * CHUNK_SIZE + 0.5, (cz - r) * CHUNK_SIZE + 0.5);
    this.uniforms.uDetailMax.value.set((cx + r + 1) * CHUNK_SIZE - 0.5, (cz + r + 1) * CHUNK_SIZE - 0.5);
    this.group.visible = this.radius > 0;
    if (this.radius <= 0) return;

    const T = LodManager.TILE;
    const tr = Math.ceil(this.radius / T);
    const tx = Math.floor(px / T), tz = Math.floor(pz / T);
    const want = new Set<string>();
    const todo: [number, number, number][] = [];
    for (let dz = -tr; dz <= tr; dz++)
      for (let dx = -tr; dx <= tr; dx++) {
        const x0 = (tx + dx) * T, z0 = (tz + dz) * T;
        // Skip tiles entirely outside the LOD circle.
        const ddx = Math.max(x0 - px, 0, px - (x0 + T)), ddz = Math.max(z0 - pz, 0, pz - (z0 + T));
        if (ddx * ddx + ddz * ddz > this.radius * this.radius) continue;
        const key = `${x0},${z0}`;
        want.add(key);
        if (!this.tiles.has(key)) todo.push([x0, z0, ddx * ddx + ddz * ddz]);
      }
    // Fill in tiles gradually (nearest first) and only when chunk work is light, so LOD never delays the playable area.
    todo.sort((a, b) => a[2] - b[2]);
    if (this.chunks.inflight < 2 && todo.length) {
      const [x0, z0] = todo[0];
      const entry = { mesh: null as THREE.Mesh | null };
      this.tiles.set(`${x0},${z0}`, entry);
      this.chunks.requestLod(x0, z0, T, this.step, (m) => {
        if (this.tiles.get(`${x0},${z0}`) !== entry) return; // unloaded meanwhile
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.BufferAttribute(m.positions, 3));
        g.setAttribute('normal', new THREE.BufferAttribute(m.normals, 3, true));
        g.setAttribute('color', new THREE.BufferAttribute(m.colors, 3, true));
        g.setIndex(new THREE.BufferAttribute(m.indices, 1));
        g.computeBoundingSphere();
        const mesh = new THREE.Mesh(g, this.material);
        mesh.matrixAutoUpdate = false;
        mesh.updateMatrix();
        entry.mesh = mesh;
        this.group.add(mesh);
      });
    }
    for (const [key, t] of this.tiles) {
      if (want.has(key)) continue;
      if (t.mesh) { this.group.remove(t.mesh); t.mesh.geometry.dispose(); }
      this.tiles.delete(key);
    }
  }

  setRadius(radius: number, step: number) {
    if (step !== this.step) this.clear();
    this.radius = radius;
    this.step = step;
  }

  clear() {
    for (const t of this.tiles.values()) if (t.mesh) { this.group.remove(t.mesh); t.mesh.geometry.dispose(); }
    this.tiles.clear();
  }

  get tileCount() { return this.group.children.length; }

  dispose() {
    this.clear();
    this.material.dispose();
  }
}
