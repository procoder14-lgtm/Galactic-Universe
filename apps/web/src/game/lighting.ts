import * as THREE from 'three';
import { TEX } from '@galactic/shared';

const f = (n: number) => `${n}.0`;
const isLayer = (v: string, ...ids: number[]) => ids.map((id) => `abs(${v} - ${f(id)}) < 0.5`).join(' || ');

/**
 * Chunk material patch:
 *  - samples the block texture array (layer + world-aligned UVs per vertex; texels tile per block),
 *    with alpha cut-out for plants and alpha blending for water/glass/ice,
 *  - applies baked voxel light: sky light scales scene lighting (dark caves, day/night),
 *    block light (lamps, crystals) adds warm light independent of time of day.
 * Emissive blocks (lamps, conduits…) are textured but unlit.
 */
export function applyVoxelMaterial(
  mat: THREE.MeshLambertMaterial | THREE.MeshBasicMaterial,
  atlas: THREE.DataArrayTexture,
  uniforms: { uNight: { value: number }; uTime: { value: number }; uHeld: { value: THREE.Vector4 }; uHeldColor: { value: THREE.Color } },
  kind: 'opaque' | 'translucent' | 'emissive',
) {
  const lit = kind !== 'emissive';
  const cut = kind === 'translucent' ? '0.02' : '0.5';
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uNight = uniforms.uNight;
    shader.uniforms.uTime = uniforms.uTime;
    shader.uniforms.uHeld = uniforms.uHeld;
    shader.uniforms.uHeldColor = uniforms.uHeldColor;
    shader.uniforms.uAtlas = { value: atlas };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        uniform float uTime;
        varying vec3 vWorld;
        attribute vec2 tuv;
        attribute float layer;
        varying vec2 vTexUv;
        varying float vLayer;
        ${lit ? 'attribute vec2 light;\nvarying float vSky;\nvarying float vBlock;' : ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vTexUv = tuv;
        vLayer = layer;
        vec3 wp = (modelMatrix * vec4(transformed, 1.0)).xyz;
        vWorld = wp;
        // Wind: plants sway from the root (top vertices only), leaves rustle gently. World-space phase
        // keeps shared corners together so no cracks open between blocks.
        float gust = 0.55 + 0.45 * sin(uTime * 0.37 + wp.x * 0.05 + wp.z * 0.04);
        if (${isLayer('layer', TEX.tall_grass, TEX.red_flower, TEX.blue_flower, TEX.wheat, TEX.wheat_sprout, TEX.fungus)}) {
          float k = tuv.y * gust * 0.11;
          transformed.x += sin(uTime * 1.9 + wp.x * 0.7 + wp.z * 0.3) * k;
          transformed.z += cos(uTime * 1.6 + wp.z * 0.6 + wp.x * 0.2) * k * 0.7;
        } else if (${isLayer('layer', TEX.leaves)}) {
          transformed.x += sin(uTime * 1.3 + wp.y * 1.7 + wp.z * 0.9) * 0.025 * gust;
          transformed.y += cos(uTime * 1.1 + wp.x * 1.3) * 0.015 * gust;
        } else if (${isLayer('layer', TEX.water)}) {
          // Gentle swell; every water vertex at the same spot moves together, so faces stay joined.
          transformed.y += (sin(uTime * 1.4 + wp.x * 0.8) + cos(uTime * 1.1 + wp.z * 0.9)) * 0.025 - 0.08;
        }
        ${lit ? `vSky = pow(0.82, (1.0 - light.x) * 15.0) * step(0.03, light.x);
        vBlock = pow(0.84, (1.0 - light.y) * 15.0) * step(0.03, light.y);` : ''}`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform highp sampler2DArray uAtlas;
        uniform float uNight;
        uniform float uTime;
        uniform vec4 uHeld;
        uniform vec3 uHeldColor;
        varying vec3 vWorld;
        varying vec2 vTexUv;
        varying float vLayer;
        ${lit ? 'varying float vSky;\nvarying float vBlock;' : ''}`)
      .replace('#include <map_fragment>', `
        float lyr = floor(vLayer + 0.5);
        vec2 tuv2 = vTexUv;
        bool water = ${isLayer('lyr', TEX.water)};
        if (water) tuv2 += vec2(uTime * 0.035, uTime * 0.05);
        vec4 texel = texture(uAtlas, vec3(tuv2, lyr));
        if (water) {
          // A second, faster layer of ripples drifting the other way + a moving glint.
          vec4 flow = texture(uAtlas, vec3(vTexUv * 0.8 + vec2(-uTime * 0.07, uTime * 0.025), ${f(TEX.water_flow)}));
          texel.rgb = mix(texel.rgb, flow.rgb, flow.a * 0.7);
          float glint = pow(max(0.0, sin(vWorld.x * 1.3 + uTime * 1.7) * sin(vWorld.z * 1.1 - uTime * 1.3)), 12.0);
          texel.rgb += glint * 0.35;
          texel.a = min(1.0, texel.a + flow.a * 0.25);
        }
        if (texel.a < ${cut}) discard;
        ${kind === 'emissive' ? 'texel.rgb *= 0.9 + 0.1 * sin(uTime * 2.3 + vWorld.x * 0.7 + vWorld.y * 0.5 + vWorld.z * 0.6);' : ''}
        diffuseColor *= texel;`);
    if (lit) {
      shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
        float caveFloor = 0.045;
        outgoingLight = outgoingLight * max(vSky, caveFloor) + diffuseColor.rgb * vBlock * vec3(1.0, 0.86, 0.62) * (0.85 + 0.35 * uNight);
        // Hand-held light (torch, photon saber…): smooth falloff around the player, strongest in the dark.
        if (uHeld.w > 0.0) {
          float hd = distance(vWorld, uHeld.xyz);
          float hl = pow(clamp(1.0 - hd / uHeld.w, 0.0, 1.0), 1.7);
          float dark = 1.0 - clamp(max(vSky, vBlock) * (1.0 - uNight * 0.85), 0.0, 1.0);
          outgoingLight += diffuseColor.rgb * uHeldColor * hl * (0.25 + 0.95 * dark);
        }
        #include <opaque_fragment>`);
    }
  };
  mat.customProgramCacheKey = () => `voxel-${kind}`;
}
