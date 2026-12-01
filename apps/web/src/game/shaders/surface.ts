import * as THREE from 'three';
import { TEXTURES, type TextureName } from '@galactic/shared';
import { blockTextureArray } from '../blockTextures';

/**
 * Ultra shaders: per-pixel surface maps for every block texture, generated from the pixel art itself
 * (no downloads). One RGBA texel per pixel: RG = normal (tangent-space XY), B = roughness, A = specular.
 * Height comes from brightness, so mortar lines, bark ridges, ore clumps and plank seams get relief.
 */
interface SurfaceSpec { bump: number; rough: number; spec: number }

const SPEC: Partial<Record<TextureName, SurfaceSpec>> = {
  water: { bump: 0, rough: 0.05, spec: 1 }, water_flow: { bump: 0, rough: 0.05, spec: 1 },
  glass: { bump: 0, rough: 0.05, spec: 1 }, ice: { bump: 0.6, rough: 0.12, spec: 0.9 },
  metal_plate: { bump: 1.2, rough: 0.3, spec: 0.85 }, dark_alloy: { bump: 1.2, rough: 0.32, spec: 0.8 },
  lab_tile: { bump: 0.8, rough: 0.25, spec: 0.7 }, conduit: { bump: 1, rough: 0.3, spec: 0.8 },
  fabricator_top: { bump: 1, rough: 0.35, spec: 0.7 }, fabricator_side: { bump: 1.5, rough: 0.6, spec: 0.4 },
  reactor: { bump: 0.5, rough: 0.2, spec: 0.9 }, power_core: { bump: 0.5, rough: 0.2, spec: 0.9 }, beacon: { bump: 0.5, rough: 0.3, spec: 0.7 },
  cobble: { bump: 3.2, rough: 0.85, spec: 0.25 }, stone: { bump: 2.2, rough: 0.82, spec: 0.25 }, bedrock: { bump: 3, rough: 0.9, spec: 0.15 },
  basalt: { bump: 2.4, rough: 0.8, spec: 0.3 }, red_rock: { bump: 2, rough: 0.85, spec: 0.2 },
  log_side: { bump: 3, rough: 0.85, spec: 0.15 }, log_top: { bump: 1.6, rough: 0.8, spec: 0.15 },
  planks: { bump: 1.8, rough: 0.72, spec: 0.25 }, workbench_top: { bump: 1.8, rough: 0.7, spec: 0.25 }, workbench_side: { bump: 2, rough: 0.75, spec: 0.2 },
  chest_top: { bump: 1.8, rough: 0.7, spec: 0.3 }, chest_side: { bump: 1.8, rough: 0.7, spec: 0.3 }, crate: { bump: 1.8, rough: 0.75, spec: 0.2 },
  dirt: { bump: 1.6, rough: 0.95, spec: 0.05 }, farmland: { bump: 2, rough: 0.95, spec: 0.05 },
  grass_top: { bump: 1.4, rough: 0.85, spec: 0.2 }, grass_side: { bump: 1.6, rough: 0.9, spec: 0.1 },
  sand: { bump: 1, rough: 0.95, spec: 0.12 }, red_sand: { bump: 1, rough: 0.95, spec: 0.1 },
  snow: { bump: 0.8, rough: 0.55, spec: 0.45 }, snow_side: { bump: 1.2, rough: 0.7, spec: 0.3 },
  leaves: { bump: 1.6, rough: 0.6, spec: 0.35 }, alien_moss_top: { bump: 1.4, rough: 0.7, spec: 0.3 }, alien_moss_side: { bump: 1.6, rough: 0.8, spec: 0.2 },
  alien_cap: { bump: 1.2, rough: 0.4, spec: 0.5 }, alien_stem: { bump: 1.4, rough: 0.6, spec: 0.3 },
  coal_ore: { bump: 2.4, rough: 0.7, spec: 0.35 }, iron_ore: { bump: 2.4, rough: 0.6, spec: 0.5 }, crystal_ore: { bump: 2.4, rough: 0.4, spec: 0.7 },
  red_crystal: { bump: 1.5, rough: 0.15, spec: 1 }, lava: { bump: 1.5, rough: 0.6, spec: 0.3 }, lamp: { bump: 0.5, rough: 0.3, spec: 0.5 },
};
const DEFAULT: SurfaceSpec = { bump: 1.6, rough: 0.85, spec: 0.15 };

let cached: THREE.DataArrayTexture | null = null;
let cachedFor: THREE.DataArrayTexture | null = null;

export function surfaceTextureArray(): THREE.DataArrayTexture {
  const atlas = blockTextureArray();
  if (cached && cachedFor === atlas) return cached;
  cached?.dispose();
  cachedFor = atlas;
  const src = atlas.image.data as Uint8Array;
  const S = atlas.image.width;
  const N = TEXTURES.length;
  // Higher-resolution textures have gentler per-pixel slopes: scale the bump so relief stays similar.
  const bumpScale = Math.pow(S / 16, 0.75);
  const out = new Uint8Array(S * S * 4 * N);
  for (let l = 0; l < N; l++) {
    const spec = SPEC[TEXTURES[l]] ?? DEFAULT;
    const base = l * S * S * 4;
    const h = (x: number, y: number) => {
      const i = base + (((y + S) % S) * S + ((x + S) % S)) * 4;
      return ((src[i] * 0.299 + src[i + 1] * 0.587 + src[i + 2] * 0.114) / 255) * (src[i + 3] / 255);
    };
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      // Sobel gradient of brightness (wraps, so tiles stay seamless).
      const dx = (h(x + 1, y - 1) + 2 * h(x + 1, y) + h(x + 1, y + 1)) - (h(x - 1, y - 1) + 2 * h(x - 1, y) + h(x - 1, y + 1));
      const dy = (h(x - 1, y + 1) + 2 * h(x, y + 1) + h(x + 1, y + 1)) - (h(x - 1, y - 1) + 2 * h(x, y - 1) + h(x + 1, y - 1));
      const nx = Math.max(-1, Math.min(1, -dx * spec.bump * 0.34 * bumpScale));
      const ny = Math.max(-1, Math.min(1, -dy * spec.bump * 0.34 * bumpScale));
      const lum = h(x, y);
      const o = base + (y * S + x) * 4;
      out[o] = Math.round((nx * 0.5 + 0.5) * 255);
      out[o + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      // Raised bits are a little smoother and shinier than the grooves between them.
      out[o + 2] = Math.round(Math.max(0.02, Math.min(1, spec.rough + (0.5 - lum) * 0.12)) * 255);
      out[o + 3] = Math.round(Math.max(0, Math.min(1, spec.spec * (0.7 + lum * 0.6))) * 255);
    }
  }
  const t = new THREE.DataArrayTexture(out, S, S, N);
  t.magFilter = S > 64 ? THREE.LinearFilter : THREE.NearestFilter;
  t.minFilter = S > 64 ? THREE.LinearMipmapLinearFilter : THREE.NearestMipmapLinearFilter;
  t.generateMipmaps = true;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.NoColorSpace;
  t.needsUpdate = true;
  cached = t;
  return t;
}
