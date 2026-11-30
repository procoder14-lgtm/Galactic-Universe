import * as THREE from 'three';

/**
 * Patches a Lambert material so it uses the baked per-vertex voxel light:
 *  - sky light scales the normal scene lighting (so caves are dark, day/night still works),
 *  - block light (lamps, crystals) adds warm light that is independent of time of day.
 * A small floor keeps pitch-black caves readable.
 */
export function applyVoxelLighting(mat: THREE.MeshLambertMaterial, uniforms: { uNight: { value: number } }) {
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uNight = uniforms.uNight;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 light;\nvarying float vSky;\nvarying float vBlock;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vSky = pow(0.82, (1.0 - light.x) * 15.0) * step(0.03, light.x);
        vBlock = pow(0.84, (1.0 - light.y) * 15.0) * step(0.03, light.y);`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uNight;\nvarying float vSky;\nvarying float vBlock;')
      .replace('#include <opaque_fragment>', `
        float caveFloor = 0.045;
        outgoingLight = outgoingLight * max(vSky, caveFloor) + diffuseColor.rgb * vBlock * vec3(1.0, 0.86, 0.62) * (0.85 + 0.35 * uNight);
        #include <opaque_fragment>`);
  };
  mat.customProgramCacheKey = () => 'voxel-light';
}
