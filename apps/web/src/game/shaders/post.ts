import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js';
import { FXAAShader } from 'three/addons/shaders/FXAAShader.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { isCinematic, type ShaderFeatures } from './config';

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
 * Cinematic "film lens": a soft vignette, fine animated grain and a touch of chromatic fringing toward the
 * corners. Runs last, in display space. Original shader.
 */
const LensShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uTime: { value: 0 },
    uGrade: { value: 0 },
  },
  vertexShader: /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse; uniform float uTime; uniform float uGrade;
    varying vec2 vUv;
    float h(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    void main() {
      vec2 c = vUv - 0.5;
      float r2 = dot(c, c);
      vec2 off = c * r2 * 0.012;
      vec3 col = vec3(texture2D(tDiffuse, vUv + off).r, texture2D(tDiffuse, vUv).g, texture2D(tDiffuse, vUv - off).b);
      // Ultra Pro Max grade: richer saturation, warm highlights and teal-leaning shadows.
      float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(col, mix(vec3(l), col, 1.12) * mix(vec3(0.94, 0.98, 1.06), vec3(1.07, 1.0, 0.9), smoothstep(0.15, 0.75, l)), uGrade);
      col = mix(col, clamp(col, 0.0, 1.0) * clamp(col, 0.0, 1.0) * (3.0 - 2.0 * clamp(col, 0.0, 1.0)), 0.18 * uGrade); // contrast S-curve
      col *= mix(1.0, smoothstep(0.85, 0.18, r2 * 1.6), 0.55);
      float g = h(gl_FragCoord.xy + fract(uTime * 7.31) * 113.0) - 0.5;
      col += g * 0.035 * (1.0 - dot(col, vec3(0.33)));
      gl_FragColor = vec4(col, 1.0);
    }`,
};

/**
 * The Fancy/Ultra/Cinematic post-processing chain, built only with the effects that are on:
 * scene → light shafts → bloom → tone mapping/colour grading (OutputPass) → FXAA or SMAA.
 * Everything is guarded: if the device can't build it, the game keeps rendering directly.
 */
export class PostFX {
  private composer: EffectComposer;
  private godrays: ShaderPass | null = null;
  private bloom: UnrealBloomPass | null = null;
  private fxaa: ShaderPass | null = null;
  private smaa: SMAAPass | null = null;
  private gtao: GTAOPass | null = null;
  private lens: ShaderPass | null = null;
  private time = 0;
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
    if (f.on.ao) {
      // Ground-truth AO from three/addons: a normal+depth pre-pass, AO and a denoise. Tablets run it at half size.
      const gtao = new GTAOPass(scene, camera, size.x, size.y);
      gtao.updateGtaoMaterial({ radius: 1.6, distanceExponent: 1.5, thickness: 2, scale: 1.1, samples: touch ? 8 : 16 });
      gtao.blendIntensity = 0.85;
      if (touch) {
        const base = gtao.setSize.bind(gtao);
        gtao.setSize = (w: number, h: number) => base(Math.max(1, w >> 1), Math.max(1, h >> 1));
      }
      // Sky dome and clouds are far backdrops; AO on them only darkens cloud bellies, so hide them from it.
      const render = gtao.render.bind(gtao);
      const hidden: THREE.Object3D[] = [];
      gtao.render = (...a: Parameters<GTAOPass['render']>) => {
        for (const o of scene.children) if (o.userData.noAO && o.visible) { o.visible = false; hidden.push(o); }
        try { render(...a); } finally { for (const o of hidden) o.visible = true; hidden.length = 0; }
      };
      this.gtao = gtao;
      this.composer.addPass(gtao);
    }
    if (f.on.godrays) {
      this.godrays = new ShaderPass(GodRaysShader);
      this.composer.addPass(this.godrays);
    }
    if (f.on.bloom) {
      // Bloom at half resolution (cheap enough for tablets); only bright things glow.
      const cine = isCinematic(f.level);
      const max = f.level === 'max';
      this.bloom = new UnrealBloomPass(new THREE.Vector2(size.x / 2, size.y / 2), (touch ? 0.32 : 0.38) * (max ? 1.05 : cine ? 1.3 : 1), max ? 0.5 : cine ? 0.55 : 0.4, half ? (max ? 1.08 : cine ? 0.92 : 1.0) : 0.88);
      this.composer.addPass(this.bloom);
    }
    this.composer.addPass(new OutputPass());
    if (f.on.aa) {
      if ((f.level === 'ultra' || isCinematic(f.level)) && !touch) {
        this.smaa = new SMAAPass();
        this.composer.addPass(this.smaa);
      } else {
        this.fxaa = new ShaderPass(FXAAShader);
        this.composer.addPass(this.fxaa);
      }
    }
    if (f.on.lens) {
      this.lens = new ShaderPass(LensShader);
      this.lens.material.uniforms.uGrade.value = f.level === 'max' ? 1 : 0;
      this.composer.addPass(this.lens);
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
    this.time += dt;
    if (this.lens) this.lens.material.uniforms.uTime.value = this.time % 100;
    this.composer.render(dt);
  }

  dispose() {
    this.composer.dispose();
    this.target.dispose();
    this.bloom?.dispose();
    this.smaa?.dispose();
    this.gtao?.dispose();
    this.lens?.dispose();
  }
}
