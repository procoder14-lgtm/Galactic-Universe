import * as THREE from 'three';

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
  uniforms: { uNight: { value: number } },
  kind: 'opaque' | 'translucent' | 'emissive',
) {
  const lit = kind !== 'emissive';
  const cut = kind === 'translucent' ? '0.02' : '0.5';
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uNight = uniforms.uNight;
    shader.uniforms.uAtlas = { value: atlas };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        attribute vec2 tuv;
        attribute float layer;
        varying vec2 vTexUv;
        varying float vLayer;
        ${lit ? 'attribute vec2 light;\nvarying float vSky;\nvarying float vBlock;' : ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vTexUv = tuv;
        vLayer = layer;
        ${lit ? `vSky = pow(0.82, (1.0 - light.x) * 15.0) * step(0.03, light.x);
        vBlock = pow(0.84, (1.0 - light.y) * 15.0) * step(0.03, light.y);` : ''}`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform highp sampler2DArray uAtlas;
        uniform float uNight;
        varying vec2 vTexUv;
        varying float vLayer;
        ${lit ? 'varying float vSky;\nvarying float vBlock;' : ''}`)
      .replace('#include <map_fragment>', `
        vec4 texel = texture(uAtlas, vec3(vTexUv, floor(vLayer + 0.5)));
        if (texel.a < ${cut}) discard;
        diffuseColor *= texel;`);
    if (lit) {
      shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
        float caveFloor = 0.045;
        outgoingLight = outgoingLight * max(vSky, caveFloor) + diffuseColor.rgb * vBlock * vec3(1.0, 0.86, 0.62) * (0.85 + 0.35 * uNight);
        #include <opaque_fragment>`);
    }
  };
  mat.customProgramCacheKey = () => `voxel-${kind}`;
}
