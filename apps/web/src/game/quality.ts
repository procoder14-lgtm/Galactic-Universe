export type QualityPreset = 'low' | 'medium' | 'high' | 'ultra';

export interface QualitySettings {
  renderDistance: number; // chunks
  /** Distant heightfield terrain radius in blocks (0 = off) and its sample spacing. */
  lodRadius: number;
  lodStep: number;
  maxPixelRatio: number;
  shadows: boolean;
  shadowMapSize: number;
  antialias: boolean;
  particles: number;
  clouds: boolean;
  stars: boolean;
  weather: boolean;
  creatures: number;
  targetFps: number;
  workers: number;
  meshBudgetMs: number;
}

export const PRESETS: Record<QualityPreset, QualitySettings> = {
  low: { renderDistance: 3, lodRadius: 192, lodStep: 8, maxPixelRatio: 1, shadows: false, shadowMapSize: 0, antialias: false, particles: 24, clouds: false, stars: true, weather: false, creatures: 3, targetFps: 30, workers: 2, meshBudgetMs: 3 },
  medium: { renderDistance: 5, lodRadius: 288, lodStep: 8, maxPixelRatio: 1.25, shadows: false, shadowMapSize: 0, antialias: false, particles: 80, clouds: true, stars: true, weather: true, creatures: 6, targetFps: 60, workers: 2, meshBudgetMs: 4 },
  high: { renderDistance: 7, lodRadius: 384, lodStep: 4, maxPixelRatio: 1.5, shadows: true, shadowMapSize: 1024, antialias: true, particles: 160, clouds: true, stars: true, weather: true, creatures: 8, targetFps: 60, workers: 2, meshBudgetMs: 6 },
  ultra: { renderDistance: 9, lodRadius: 512, lodStep: 4, maxPixelRatio: 2, shadows: true, shadowMapSize: 2048, antialias: true, particles: 300, clouds: true, stars: true, weather: true, creatures: 12, targetFps: 60, workers: 3, meshBudgetMs: 8 },
};

export interface DeviceProfile {
  touch: boolean;
  iPadOrIPhone: boolean;
  cores: number;
  memoryGB: number | undefined;
  recommended: QualityPreset;
  webgl2: boolean;
  gpu: string;
}

export function detectDevice(): DeviceProfile {
  const nav = navigator as Navigator & { deviceMemory?: number };
  const touch = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
  // iPadOS reports itself as "MacIntel" with touch support.
  const iPadOrIPhone = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const cores = navigator.hardwareConcurrency || 2;
  const memoryGB = nav.deviceMemory;
  let gpu = 'unknown';
  let webgl2 = false;
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2');
    webgl2 = !!gl;
    if (gl) {
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      gpu = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : String(gl.getParameter(gl.RENDERER));
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    }
  } catch { /* ignore */ }
  const software = /swiftshader|llvmpipe|software/i.test(gpu);
  let recommended: QualityPreset = 'medium';
  if (iPadOrIPhone || software || cores <= 4 || (memoryGB !== undefined && memoryGB <= 4)) recommended = 'low';
  else if (touch) recommended = 'low';
  else if (cores >= 8 && (memoryGB === undefined || memoryGB >= 8) && !/intel/i.test(gpu)) recommended = 'high';
  return { touch, iPadOrIPhone, cores, memoryGB, recommended, webgl2, gpu };
}

/** Adjusts render resolution to hold the target frame rate. */
export class DynamicResolution {
  scale = 1;
  private frames = 0;
  private elapsed = 0;
  fps = 0;

  constructor(public target: number, public min = 0.5, public max = 1) {}

  /** Returns true when the scale changed. */
  update(dt: number): boolean {
    this.frames++;
    this.elapsed += dt;
    if (this.elapsed < 1) return false;
    this.fps = this.frames / this.elapsed;
    this.frames = 0;
    this.elapsed = 0;
    const old = this.scale;
    if (this.fps < this.target * 0.9) this.scale = Math.max(this.min, this.scale - 0.1);
    else if (this.fps > this.target * 1.25 && this.scale < this.max) this.scale = Math.min(this.max, this.scale + 0.05);
    return old !== this.scale;
  }
}
