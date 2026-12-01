import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js';
import { FXAAShader } from 'three/addons/shaders/FXAAShader.js';
import type { ShaderFeatures } from './config';

/**
 * Light shafts ("god rays"): a short radial blur toward the sun of only the brightest pixels near it,
 * so sunlight streams through gaps in leaves, terrain and clouds. Original shader.
 */
const GodRaysShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uSun: { value: new THREE.Vector2(0.5, 0.5) },
    uStrength: { value: 0 },
    uColor: { value: new THREE.Color(1, 0.9, 0.7) },
  },
  vertexShader: /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse; uniform vec2 uSun; uniform float uStrength; uniform vec3 uColor;
    varying vec2 vUv;
    const int N = 28;
    void main() {
      vec4 base = texture2D(tDiffuse, vUv);
      if (uStrength <= 0.001) { gl_FragColor = base; return; }
      vec2 delta = (vUv - uSun) / float(N) * 0.85;
      vec2 uv = vUv;
      float decay = 1.0;
      vec3 acc = vec3(0.0);
      for (int i = 0; i < N; i++) {
        uv -= delta;
        vec3 s = texture2D(tDiffuse, uv).rgb;
        float b = max(dot(s, vec3(0.299, 0.587, 0.114)) - 0.8, 0.0) * 5.0;
        b *= smoothstep(0.55, 0.0, distance(uv, uSun));
        acc += s * b * decay;
        decay *= 0.94;
      }
      gl_FragColor = vec4(base.rgb + acc / float(N) * uStrength * uColor, base.a);
    }`,
};

/**
 * The Fancy/Ultra post-processing chain, built only with the effects that are on:
 * scene → light shafts → bloom → tone mapping/colour grading (OutputPass) → FXAA or SMAA.
 * Everything is guarded: if the device can't build it, the game keeps rendering directly.
 */
export class PostFX {
  private composer: EffectComposer;
  private godrays: ShaderPass | null = null;
  private bloom: UnrealBloomPass | null = null;
  private fxaa: ShaderPass | null = null;
  private smaa: SMAAPass | null = null;
  private target: THREE.WebGLRenderTarget;

  constructor(private renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera, f: ShaderFeatures, touch: boolean) {
    const size = renderer.getSize(new THREE.Vector2());
    const pr = renderer.getPixelRatio();
    // HDR buffer when the GPU can render to half floats (so lights can be brighter than white and bloom);
    // plain 8-bit otherwise.
    const ext = renderer.extensions;
    const half = ext.has('EXT_color_buffer_half_float') || ext.has('EXT_color_buffer_float');
    this.target = new THREE.WebGLRenderTarget(size.x * pr, size.y * pr, { type: half ? THREE.HalfFloatType : THREE.UnsignedByteType });
    this.composer = new EffectComposer(renderer, this.target);
    this.composer.setPixelRatio(pr);
    this.composer.setSize(size.x, size.y);
    this.composer.addPass(new RenderPass(scene, camera));
    if (f.on.godrays) {
      this.godrays = new ShaderPass(GodRaysShader);
      this.composer.addPass(this.godrays);
    }
    if (f.on.bloom) {
      // Bloom at half resolution (cheap enough for tablets); only bright things glow.
      this.bloom = new UnrealBloomPass(new THREE.Vector2(size.x / 2, size.y / 2), touch ? 0.32 : 0.38, 0.4, half ? 1.0 : 0.88);
      this.composer.addPass(this.bloom);
    }
    this.composer.addPass(new OutputPass());
    if (f.on.aa) {
      if (f.level === 'ultra' && !touch) {
        this.smaa = new SMAAPass();
        this.composer.addPass(this.smaa);
      } else {
        this.fxaa = new ShaderPass(FXAAShader);
        this.composer.addPass(this.fxaa);
      }
    }
    this.setSize(size.x, size.y);
  }

  setSize(w: number, h: number) {
    const pr = this.renderer.getPixelRatio();
    this.composer.setPixelRatio(pr);
    this.composer.setSize(w, h);
    if (this.fxaa) (this.fxaa.material.uniforms.resolution.value as THREE.Vector2).set(1 / (w * pr), 1 / (h * pr));
  }

  /** Per-frame inputs for light shafts: sun position on screen and how strongly to draw them. */
  setSun(screen: THREE.Vector2 | null, strength: number, color: THREE.Color) {
    if (!this.godrays) return;
    const u = this.godrays.material.uniforms;
    u.uStrength.value = screen ? strength : 0;
    if (screen) (u.uSun.value as THREE.Vector2).copy(screen);
    (u.uColor.value as THREE.Color).copy(color);
  }

  render(dt: number) {
    this.composer.render(dt);
  }

  dispose() {
    this.composer.dispose();
    this.target.dispose();
    this.bloom?.dispose();
    this.smaa?.dispose();
  }
}
