import * as THREE from 'three';
import { TEX } from '@galactic/shared';
import type { ShaderFeatures } from './shaders/config';
import { featureKey } from './shaders/config';
import { GLSL_COMMON, fogFragment } from './shaders/glsl';

const f = (n: number) => `${n}.0`;

/** Textures that look natural rotated/mirrored per block (bitmask over texture-array layers). */
const VARY: (keyof typeof TEX)[] = ['grass_top', 'grass_side', 'dirt', 'stone', 'sand', 'red_sand', 'snow', 'snow_side', 'cobble', 'coal_ore', 'iron_ore', 'crystal_ore', 'bedrock', 'basalt', 'alien_moss_top', 'alien_moss_side', 'red_rock', 'leaves', 'ice'];
const VARY_MASK = [0, 0, 0, 0];
for (const n of VARY) { const i = TEX[n]; VARY_MASK[i >> 5] |= 1 << (i & 31); }
const VARY_GLSL = `bool varies(float lyr) {
  uint i = uint(lyr + 0.5);
  uint w = i < 32u ? ${VARY_MASK[0] >>> 0}u : i < 64u ? ${VARY_MASK[1] >>> 0}u : i < 96u ? ${VARY_MASK[2] >>> 0}u : ${VARY_MASK[3] >>> 0}u;
  return ((w >> (i & 31u)) & 1u) == 1u;
}`;
const isLayer = (v: string, ...ids: number[]) => ids.map((id) => `abs(${v} - ${f(id)}) < 0.5`).join(' || ');

/** Uniforms shared by every voxel material (updated once per frame by the game). */
export interface VoxelUniforms {
  uNight: { value: number };
  uTime: { value: number };
  uHeld: { value: THREE.Vector4 };
  uHeldColor: { value: THREE.Color };
  // Environment (shader pack)
  uSunDir: { value: THREE.Vector3 };
  uSunCol: { value: THREE.Color };
  uZenith: { value: THREE.Color };
  uHorizon: { value: THREE.Color };
  uDay: { value: number };
  uLowSun: { value: number };
  uRain: { value: number };
  uSurface: { value: THREE.DataArrayTexture | null };
  // Ultra Pro Max planar water reflection.
  uReflTex: { value: THREE.Texture | null };
  uReflMat: { value: THREE.Matrix4 };
  uReflY: { value: number };
  uReflPass: { value: number };
}

export function newVoxelUniforms(): VoxelUniforms {
  return {
    uNight: { value: 0 }, uTime: { value: 0 }, uHeld: { value: new THREE.Vector4(0, 0, 0, 0) }, uHeldColor: { value: new THREE.Color(0, 0, 0) },
    uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uSunCol: { value: new THREE.Color(1, 0.95, 0.85) },
    uZenith: { value: new THREE.Color(0x3a70c8) }, uHorizon: { value: new THREE.Color(0xc4e0f8) },
    uDay: { value: 1 }, uLowSun: { value: 0 }, uRain: { value: 0 }, uSurface: { value: null },
    uReflTex: { value: null }, uReflMat: { value: new THREE.Matrix4() }, uReflY: { value: 33 }, uReflPass: { value: 0 },
  };
}

/** Feature defines for the GLSL (one compiled program per combination actually used). */
function defines(fx: ShaderFeatures, kind: string): string {
  const d: string[] = [];
  const on = fx.on;
  if (on.fog) d.push('FX_FOG');
  if (on.water && kind === 'translucent') d.push('FX_WATER');
  if (on.water && on.detail && kind === 'translucent') d.push('FX_WATER_HQ');
  if (on.wet && kind === 'opaque') d.push('FX_WET');
  if (on.glow) d.push('FX_GLOW');
  if (on.foliage) d.push('FX_FOLIAGE');
  if (on.detail && kind !== 'emissive') d.push('FX_DETAIL');
  if (on.bloom) d.push('FX_HDR');
  if (on.variation) d.push('FX_VARIATION');
  if (on.reflect && on.water && kind === 'translucent') d.push('FX_REFLECT');
  return d.map((x) => `#define ${x}\n`).join('');
}

/**
 * Chunk material patch (the heart of the shader pack):
 *  - samples the block texture array (layer + world-aligned UVs per vertex; texels tile per block),
 *    with alpha cut-out for plants and alpha blending for water/glass/ice,
 *  - applies baked voxel light: sky light scales scene lighting (dark caves, day/night),
 *    block light (lamps, crystals, lava) adds warm light independent of time of day,
 *  - wind, water animation, held light (always on, as before),
 *  - plus optional shader-pack effects switched by `#define`s: atmospheric fog, water reflections,
 *    wet surfaces, glow, foliage light, and on Ultra per-pixel normal/roughness/specular detail.
 * Emissive blocks (lamps, conduits, lava…) are textured but unlit.
 */
export function applyVoxelMaterial(
  mat: THREE.MeshLambertMaterial | THREE.MeshBasicMaterial,
  atlas: THREE.DataArrayTexture,
  uniforms: VoxelUniforms,
  kind: 'opaque' | 'translucent' | 'emissive',
  features: () => ShaderFeatures,
) {
  const lit = kind !== 'emissive';
  const cut = kind === 'translucent' ? '0.02' : '0.5';
  mat.onBeforeCompile = (shader) => {
    const fx = features();
    Object.assign(shader.uniforms, uniforms);
    shader.uniforms.uAtlas = { value: atlas };
    const defs = defines(fx, kind);
    shader.vertexShader = defs + shader.vertexShader
      .replace('#include <common>', `#include <common>
        uniform float uTime;
        varying vec3 vWorld;
        varying vec3 vWN;
        attribute vec2 tuv;
        attribute float layer;
        varying vec2 vTexUv;
        varying float vLayer;
        ${lit ? 'attribute vec2 light;\nvarying float vSky;\nvarying float vBlock;' : ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vTexUv = tuv;
        vLayer = layer;
        vWN = normal;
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

    shader.fragmentShader = defs + shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform highp sampler2DArray uAtlas;
        #ifdef FX_DETAIL
        uniform highp sampler2DArray uSurface;
        #endif
        uniform float uNight;
        uniform float uTime;
        uniform vec4 uHeld;
        uniform vec3 uHeldColor;
        varying vec3 vWorld;
        varying vec3 vWN;
        varying vec2 vTexUv;
        varying float vLayer;
        ${lit ? 'varying float vSky;\nvarying float vBlock;' : ''}
        ${GLSL_COMMON}
        ${VARY_GLSL}
        #ifdef FX_REFLECT
        uniform sampler2D uReflTex; uniform mat4 uReflMat; uniform float uReflY; uniform float uReflPass;
        #endif`)
      .replace('#include <map_fragment>', `
        float lyr = floor(vLayer + 0.5);
        vec2 tuv2 = vTexUv;
        bool water = ${isLayer('lyr', TEX.water)};
        bool lava = ${isLayer('lyr', TEX.lava)};
        bool leafy = ${isLayer('lyr', TEX.leaves, TEX.tall_grass, TEX.red_flower, TEX.blue_flower, TEX.wheat, TEX.wheat_sprout, TEX.alien_cap)};
        if (water) tuv2 += abs(vWN.y) < 0.5 ? vec2(0.0, uTime * 1.1) : vec2(uTime * 0.035, uTime * 0.05); // sides fall like a waterfall
        if (lava) tuv2 += vec2(uTime * 0.012, -uTime * 0.02);
        vec3 nW = normalize(vWN);
        float cellTint = 1.0;
        #ifdef FX_VARIATION
        vec2 gdx = dFdx(tuv2), gdy = dFdy(tuv2);
        // Per-block variety: rotate (tops) or mirror (sides) natural textures and nudge their brightness,
        // so a field of grass or a cliff of stone doesn't repeat the same tile. textureGrad keeps mips seamless.
        if (varies(lyr)) {
          vec3 cell = floor(vWorld - nW * 0.01);
          float hv = hash12(cell.xz * 1.37 + cell.y * 7.13);
          vec2 base = floor(tuv2), fu = tuv2 - base;
          if (abs(nW.y) > 0.5) {
            int r = int(hv * 4.0);
            if (r == 1) { fu = vec2(fu.y, 1.0 - fu.x); gdx = vec2(gdx.y, -gdx.x); gdy = vec2(gdy.y, -gdy.x); }
            else if (r == 2) { fu = 1.0 - fu; gdx = -gdx; gdy = -gdy; }
            else if (r == 3) { fu = vec2(1.0 - fu.y, fu.x); gdx = vec2(-gdx.y, gdx.x); gdy = vec2(-gdy.y, gdy.x); }
          } else if (hv > 0.5) { fu.x = 1.0 - fu.x; gdx.x = -gdx.x; gdy.x = -gdy.x; }
          tuv2 = base + fu;
          cellTint = 0.94 + 0.12 * hash12(cell.zx + 3.1 + cell.y);
        }
        #endif
        #ifdef FX_VARIATION
        vec4 texel = textureGrad(uAtlas, vec3(tuv2, lyr), gdx, gdy);
        texel.rgb *= cellTint;
        #else
        vec4 texel = texture(uAtlas, vec3(tuv2, lyr));
        #endif
        vec3 V = normalize(vWorld - cameraPosition);
        float waterF = 0.0; vec3 waterRefl = vec3(0.0); float glint = 0.0; float wet = 0.0; float rough = 0.9; float specK = 0.0;
        if (water) {
          // A second, faster layer of ripples drifting the other way + a moving glint.
          vec4 flow = texture(uAtlas, vec3(vTexUv * 0.8 + vec2(-uTime * 0.07, uTime * 0.025), ${f(TEX.water_flow)}));
          texel.rgb = mix(texel.rgb, flow.rgb, flow.a * 0.7);
          #ifndef FX_WATER
          float g0 = pow(max(0.0, sin(vWorld.x * 1.3 + uTime * 1.7) * sin(vWorld.z * 1.1 - uTime * 1.3)), 12.0);
          texel.rgb += g0 * 0.35;
          #endif
          texel.a = min(1.0, texel.a + flow.a * 0.25);
          #ifdef FX_WATER
          // Wave normal from a few travelling sine waves (more on Ultra), then Fresnel sky reflection + sun glint.
          vec3 wn = nW;
          if (nW.y > 0.5) wn = waterNormal(vWorld.xz, uTime);
          if (abs(nW.y) < 0.5) {
            // Waterfall faces: bright foam streaks rushing down.
            float along = dot(vWorld.xz, abs(nW.x) > 0.5 ? vec2(0.0, 1.0) : vec2(1.0, 0.0));
            float foam = vnoise(vec2(along * 7.0, vWorld.y * 0.35 + uTime * 2.2)) * 0.7 + vnoise(vec2(along * 13.0, vWorld.y * 0.6 + uTime * 3.1)) * 0.3;
            texel.rgb = mix(texel.rgb * 1.08, vec3(0.9, 0.96, 1.0), smoothstep(0.45, 0.75, foam) * 0.75);
            texel.a = max(texel.a, 0.8);
          }
          ${lit ? `if (uRain > 0.01 && nW.y > 0.5) {
            // Rain: expanding ripple rings, one per small cell with a random phase.
            vec2 rc = vWorld.xz * 1.2;
            vec2 ci = floor(rc);
            float ph = fract(uTime * 0.9 + hash12(ci));
            float rr = length(fract(rc) - 0.5 - (vec2(hash12(ci + 1.7), hash12(ci + 4.1)) - 0.5) * 0.4);
            float ring = smoothstep(0.07, 0.0, abs(rr - ph * 0.45)) * (1.0 - ph) * uRain;
            texel.rgb += ring * 0.8;
            wn = normalize(wn + vec3(ring * 0.4, 0.0, ring * 0.4));
          }` : ''}
          vec3 R = reflect(V, wn);
          float fres = 0.02 + 0.98 * pow(1.0 - max(dot(-V, wn), 0.0), 5.0);
          waterF = mix(0.25, 0.92, fres);
          waterRefl = skyColor(R);
          #ifdef FX_REFLECT
          if (uReflPass > 0.5) discard; // water itself never appears in its own reflection
          // Ultra Pro Max: all water is deep, clear and glassy (dark teal body, mostly mirror); sea-level water
          // mirrors the actual scene below, other water (ponds, rivers, falls) reflects the sky.
          texel.rgb = mix(texel.rgb, vec3(0.02, 0.09, 0.12), nW.y > 0.5 ? 0.8 : 0.35);
          waterF = mix(0.55, 0.97, fres);
          if (nW.y > 0.5 && abs(vWorld.y - uReflY) < 0.7) {
            // Mirror image of the scene, rippled by the wave normal.
            vec4 rp = uReflMat * vec4(vWorld.x + wn.x * 0.45, uReflY, vWorld.z + wn.z * 0.45, 1.0);
            vec2 ruv = rp.xy / rp.w;
            if (all(greaterThan(ruv, vec2(0.002))) && all(lessThan(ruv, vec2(0.998)))) {
              waterRefl = texture(uReflTex, ruv).rgb;
              waterF = mix(0.6, 0.97, fres);
            }
          }
          #endif
          glint = pow(max(dot(R, uSunDir), 0.0), 260.0) * 5.0 + pow(max(dot(R, uSunDir), 0.0), 40.0) * 0.25;
          texel.rgb *= vec3(0.75, 0.88, 0.95);
          texel.a = mix(texel.a, 0.94, fres * 0.7);
          #endif
        }
        if (texel.a < ${cut}) discard;
        ${kind === 'emissive' ? `
        texel.rgb *= 0.9 + 0.1 * sin(uTime * 2.3 + vWorld.x * 0.7 + vWorld.y * 0.5 + vWorld.z * 0.6);
        if (lava) texel.rgb *= 1.0 + 0.25 * sin(uTime * 1.7 + vWorld.x * 0.9 + vWorld.z * 0.7);
        #ifdef FX_GLOW
        texel.rgb *= 1.25;
        #endif
        #ifdef FX_HDR
        // Over-bright small light sources so bloom catches them (tone mapping keeps them in range).
        // Lava covers big areas, so it only gets a gentle lift — otherwise whole caves would white out.
        texel.rgb *= 1.0 + (lava ? 0.12 : 0.7) * smoothstep(0.6, 0.95, max(texel.r, max(texel.g, texel.b)));
        #endif` : ''}
        #ifdef FX_FOLIAGE
        if (leafy) {
          // Natural colour variation per block so forests are not one flat green.
          float hv = hash12(floor(vWorld.xz) + floor(vWorld.y) * 7.13);
          texel.rgb *= vec3(0.9 + 0.18 * hv, 0.93 + 0.12 * (1.0 - hv), 0.9 + 0.08 * hv);
        }
        #endif
        #ifdef FX_DETAIL
        // Ultra: per-pixel normal + roughness + specular from the procedural surface maps.
        #ifdef FX_VARIATION
        vec4 surf = textureGrad(uSurface, vec3(tuv2, lyr), gdx, gdy);
        #else
        vec4 surf = texture(uSurface, vec3(tuv2, lyr));
        #endif
        rough = surf.b; specK = surf.a;
        if (!leafy) {
          vec3 T = abs(nW.x) > 0.5 ? vec3(0.0, 0.0, 1.0) : vec3(1.0, 0.0, 0.0);
          vec3 B = abs(nW.y) > 0.5 ? vec3(0.0, 0.0, 1.0) : vec3(0.0, 1.0, 0.0);
          vec2 d2 = (surf.rg * 2.0 - 1.0) * 0.9;
          nW = normalize(nW + T * d2.x + B * d2.y);
        }
        #endif
        #ifdef FX_WET
        ${lit ? `if (uRain > 0.01) { // uniform branch: costs nothing in dry weather
          wet = uRain * smoothstep(0.5, 0.9, nW.y) * smoothstep(0.55, 0.9, vSky) * (leafy ? 0.4 : 1.0);
          texel.rgb *= 1.0 - 0.3 * wet;
        }` : ''}
        #endif
        diffuseColor *= texel;`);

    if (kind !== 'emissive') {
      // Ultra: feed the perturbed normal into the Lambert lights (view space).
      shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        #ifdef FX_DETAIL
        normal = normalize((viewMatrix * vec4(nW, 0.0)).xyz);
        #endif`);
    }

    if (lit) {
      shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
        float caveFloor = 0.045;
        #ifdef FX_GLOW
        // Hotter, warmer falloff near light sources.
        vec3 blockLight = diffuseColor.rgb * (vBlock * 0.8 + vBlock * vBlock * 0.6) * vec3(1.0, 0.8, 0.52) * (0.85 + 0.35 * uNight);
        #else
        vec3 blockLight = diffuseColor.rgb * vBlock * vec3(1.0, 0.86, 0.62) * (0.85 + 0.35 * uNight);
        #endif
        outgoingLight = outgoingLight * max(vSky, caveFloor) + blockLight;
        // Hand-held light (torch, photon saber…): smooth falloff around the player, strongest in the dark.
        if (uHeld.w > 0.0) {
          float hd = distance(vWorld, uHeld.xyz);
          float hl = pow(clamp(1.0 - hd / uHeld.w, 0.0, 1.0), 1.7);
          float dark = 1.0 - clamp(max(vSky, vBlock) * (1.0 - uNight * 0.85), 0.0, 1.0);
          outgoingLight += diffuseColor.rgb * uHeldColor * hl * (0.25 + 0.95 * dark);
        }
        #ifdef FX_FOLIAGE
        // Sunlight shining through leaves and grass when you look toward the sun.
        if (leafy) outgoingLight += diffuseColor.rgb * uSunCol * pow(max(dot(V, uSunDir), 0.0), 3.0) * 0.6 * vSky * uDay;
        #endif
        #ifdef FX_DETAIL
        {
          vec3 Rd = reflect(V, nW);
          float ndl = max(dot(nW, uSunDir), 0.0);
          float shin = mix(256.0, 12.0, rough);
          outgoingLight += uSunCol * pow(max(dot(Rd, uSunDir), 0.0), shin) * specK * (1.0 - rough) * 2.2 * ndl * vSky * uDay;
        }
        #endif
        #ifdef FX_WET
        if (wet > 0.01) {
          float puddle = smoothstep(0.5, 0.72, vnoise(vWorld.xz * 0.35));
          vec3 Rw = reflect(V, nW);
          float fw = (0.04 + 0.96 * pow(1.0 - max(dot(-V, nW), 0.0), 5.0)) * (0.35 + 0.65 * puddle) * wet;
          outgoingLight = mix(outgoingLight, skyColor(Rw) * vSky, clamp(fw, 0.0, 0.85));
          outgoingLight += uSunCol * pow(max(dot(Rw, uSunDir), 0.0), 90.0) * wet * vSky * 0.6;
        }
        #endif
        #ifdef FX_WATER
        if (water) {
          outgoingLight = mix(outgoingLight, waterRefl * max(vSky, 0.06), waterF * (0.35 + 0.65 * vSky));
          outgoingLight += uSunCol * glint * vSky * uDay;
        }
        #endif
        #include <opaque_fragment>`);
    }
    if (fx.on.fog) shader.fragmentShader = shader.fragmentShader.replace('#include <fog_fragment>', fogFragment('vWorld'));
  };
  mat.customProgramCacheKey = () => `voxel-${kind}-${featureKey(features())}`;
}
