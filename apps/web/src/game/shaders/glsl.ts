import * as THREE from 'three';

/** GLSL shared by the voxel materials: environment uniforms and small helpers (original code). */
export const GLSL_COMMON = /* glsl */ `
  uniform vec3 uSunDir;
  uniform vec3 uSunCol;
  uniform vec3 uZenith;
  uniform vec3 uHorizon;
  uniform float uDay;
  uniform float uLowSun;
  uniform float uRain;

  float hash12(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }
  float vnoise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash12(i), hash12(i + vec2(1.0, 0.0)), f.x), mix(hash12(i + vec2(0.0, 1.0)), hash12(i + vec2(1.0, 1.0)), f.x), f.y);
  }
  /** Cheap analytic sky for reflections (matches the sky dome's gradient and sun). */
  vec3 skyColor(vec3 d) {
    float h = clamp(d.y, 0.0, 1.0);
    vec3 c = mix(uHorizon, uZenith, pow(h, 0.55));
    float s = max(dot(d, uSunDir), 0.0);
    c += uSunCol * (pow(s, 8.0) * 0.3 * uDay + pow(s, 64.0) * 0.4 * uDay);
    if (d.y < 0.0) c = mix(uHorizon, uHorizon * 0.55, clamp(-d.y * 3.0, 0.0, 1.0));
    return c;
  }
  void addWave(vec2 p, vec2 dir, float freq, float amp, float speed, float t, inout float dx, inout float dz) {
    float ph = dot(dir, p) * freq + t * speed;
    float c = cos(ph) * freq * amp;
    dx += dir.x * c; dz += dir.y * c;
  }
  /** Water surface normal from travelling sine waves (more, finer waves with FX_WATER_HQ). */
  vec3 waterNormal(vec2 p, float t) {
    float dx = 0.0, dz = 0.0;
    addWave(p, normalize(vec2(1.0, 0.35)), 0.55, 0.12, 1.3, t, dx, dz);
    addWave(p, normalize(vec2(-0.4, 1.0)), 0.9, 0.07, 1.7, t, dx, dz);
    addWave(p, normalize(vec2(0.7, -0.8)), 1.6, 0.035, 2.3, t, dx, dz);
    #ifdef FX_WATER_HQ
    addWave(p, normalize(vec2(-0.9, -0.3)), 2.7, 0.022, 3.1, t, dx, dz);
    addWave(p, normalize(vec2(0.2, 0.95)), 4.1, 0.012, 3.9, t, dx, dz);
    float n = vnoise(p * 3.0 + t * 0.6) - 0.5;
    dx += n * 0.08; dz -= n * 0.06;
    #endif
    return normalize(vec3(-dx, 1.0, -dz));
  }
`;

/**
 * Atmospheric fog: the original distance fog, plus aerial-perspective haze, sun-tinted in-scattering
 * when looking toward a low sun, and low-lying mist at dawn, dusk and night.
 */
export function fogFragment(worldVar: string) {
  return /* glsl */ `
  #ifdef USE_FOG
  {
    vec3 fv = ${worldVar} - cameraPosition;
    float fd = max(length(fv), 0.001);
    float ff = smoothstep(fogNear, fogFar, fd);
    float haze = 1.0 - exp(-fd * 0.0032);
    float mist = (1.0 - smoothstep(30.0, 50.0, ${worldVar}.y)) * (1.0 - exp(-fd * 0.02)) * (0.08 + 0.3 * uLowSun + 0.12 * (1.0 - uDay));
    float sunAmt = pow(max(dot(fv / fd, uSunDir), 0.0), 6.0);
    vec3 fc = mix(fogColor, uSunCol * 1.05, sunAmt * (0.35 + 0.35 * uLowSun) * uDay);
    float total = clamp(max(ff, haze * 0.22 + mist), 0.0, 1.0);
    gl_FragColor.rgb = mix(gl_FragColor.rgb, fc, total);
  }
  #endif`;
}

let gradingInstalled = false;

/**
 * Cinematic colour grading as Three's "custom" tone mapping, so it applies to every material (and to
 * the final post-processing pass when bloom is on): soft highlight shoulder (keeps HDR glow from
 * clipping), filmic contrast, a little extra saturation and split toning (cool shadows, warm highlights).
 */
export function installGrading() {
  if (gradingInstalled) return;
  const chunk = THREE.ShaderChunk.tonemapping_pars_fragment;
  const target = 'vec3 CustomToneMapping( vec3 color ) { return color; }';
  if (!chunk.includes(target)) return; // three changed: grading simply stays off
  THREE.ShaderChunk.tonemapping_pars_fragment = chunk.replace(target, /* glsl */ `
  vec3 CustomToneMapping( vec3 color ) {
    color *= toneMappingExposure;
    vec3 k = vec3(0.72);
    vec3 over = max(color - k, 0.0);
    color = min(color, k) + (1.0 - k) * (1.0 - exp(-over / (1.0 - k)));
    color = clamp(color, 0.0, 1.0);
    color = mix(color, color * color * (3.0 - 2.0 * color), 0.38);
    float l = dot(color, vec3(0.2126, 0.7152, 0.0722));
    color = mix(vec3(l), color, 1.24);
    color *= mix(vec3(0.93, 0.97, 1.07), vec3(1.07, 1.01, 0.9), smoothstep(0.15, 0.85, l));
    return clamp(color, 0.0, 1.0);
  }`);
  gradingInstalled = true;
}
