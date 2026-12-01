import * as THREE from 'three';
import type { Sky } from '../effects';
import type { VoxelUniforms } from '../lighting';

const WARM = new THREE.Color(0xffa060);
const MOON = new THREE.Color(0x9ab4ff);
const WHITE = new THREE.Color(0xffffff);
const GROUND_DAY = new THREE.Color(0x8a7a60);
const GROUND_NIGHT = new THREE.Color(0x141c30);
const tmp = new THREE.Vector3();
const tmpC = new THREE.Color();

export interface EnvInput {
  sky: Sky;
  sun: THREE.DirectionalLight;
  hemi: THREE.HemisphereLight;
  renderer: THREE.WebGLRenderer;
  u: VoxelUniforms;
  planetSun: THREE.Color;
  rain: number;        // 0..1 rain intensity (0 for snow)
  raining: boolean;
  realistic: boolean;  // shader-pack sunlight/sunset/night lighting
  player: THREE.Vector3;
  /** Shadow frustum half-size and map size, for texel-snapping (0 = no shadows). */
  shadowHalf: number;
  shadowMap: number;
}

/**
 * Per-frame environment lighting. With `realistic` off it reproduces the original lighting exactly;
 * on, the sun turns warm and golden near the horizon, a cool blue moon lights the night (and casts
 * shadows), ambient light takes the sky's colour, and exposure adapts to day and night.
 */
export function updateEnvironment(o: EnvInput) {
  const { sky, sun, hemi, u } = o;
  const d = sky.daylight;
  const sd = sky.sunDirection(tmp);
  let dir = sd;
  if (!o.realistic) {
    sun.color.copy(o.planetSun);
    sun.intensity = 1.8 * d * (o.raining ? 0.5 : 1);
    hemi.intensity = 0.45 + 1.35 * d;
    o.renderer.toneMappingExposure = 1;
    u.uSunCol.value.copy(sky.sunColor);
  } else {
    const low = sky.lowSun;
    if (sd.y < -0.04) {
      // Night: the moon (opposite the sun) takes over as the light, cool and dim.
      dir = tmp.copy(sd).negate();
      sun.color.copy(MOON);
      sun.intensity = 0.34 * (1 - d) * (o.raining ? 0.5 : 1);
    } else {
      sun.color.copy(o.planetSun).lerp(WARM, 0.12 + low * 0.7); // always a touch golden, much more at sunset
      sun.intensity = 2.0 * d * (o.raining ? 0.45 : 1) * (1 - low * 0.15);
    }
    hemi.color.copy(sky.zenith).lerp(WHITE, 0.35 + 0.25 * d);
    hemi.groundColor.copy(GROUND_NIGHT).lerp(GROUND_DAY, d);
    hemi.intensity = 0.6 + 1.15 * d;
    o.renderer.toneMappingExposure = 1.1 + 0.3 * (1 - d);
    u.uSunCol.value.copy(sd.y < -0.04 ? tmpC.copy(MOON).multiplyScalar(0.35) : sky.sunColor);
  }
  // Keep the light (and its shadow camera) centred on the player, snapped to shadow-map texels so
  // shadows don't shimmer as you walk.
  const p = o.player;
  let tx = p.x, ty = p.y, tz = p.z;
  if (o.shadowHalf > 0 && o.shadowMap > 0) {
    const texel = (o.shadowHalf * 2) / o.shadowMap;
    tx = Math.round(tx / texel) * texel; ty = Math.round(ty / texel) * texel; tz = Math.round(tz / texel) * texel;
  }
  sun.target.position.set(tx, ty, tz);
  sun.position.set(tx + dir.x * 80, ty + dir.y * 80, tz + dir.z * 80);
  sun.target.updateMatrixWorld();

  u.uSunDir.value.copy(dir).normalize();
  u.uZenith.value.copy(sky.zenith);
  u.uHorizon.value.copy(sky.horizon);
  u.uDay.value = d;
  u.uLowSun.value = sky.lowSun;
  u.uRain.value += (o.rain - u.uRain.value) * 0.02; // surfaces get wet (and dry) gradually
}
