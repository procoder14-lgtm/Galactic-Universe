/**
 * Shader pack configuration: four levels (Off / Lite / Fancy / Ultra) plus per-effect switches.
 * The level decides which effects are *available*; the switches let players turn any one off;
 * the governor can switch expensive ones off at run time if the frame rate suffers.
 */
export type ShaderLevel = 'off' | 'lite' | 'fancy' | 'ultra' | 'cinematic' | 'max';
export const SHADER_LEVELS: ShaderLevel[] = ['off', 'lite', 'fancy', 'ultra', 'cinematic', 'max'];
/** Display names ('max' is shown as its own "Ultra Pro Max" section in Settings). */
export const LEVEL_NAME: Record<ShaderLevel, string> = { off: 'Off', lite: 'Lite', fancy: 'Fancy', ultra: 'Ultra', cinematic: 'Cinematic', max: 'Ultra Pro Max' };

export type ShaderEffect =
  | 'grading' | 'sky' | 'fog' | 'water' | 'wet' | 'glow' | 'foliage' | 'variation' | 'traffic'   // Lite (in-material, ~free)
  | 'bloom' | 'shadows' | 'aa' | 'godrays'                               // Fancy (extra passes)
  | 'detail' | 'clouds'                                                  // Ultra
  | 'ao' | 'lens'                                                        // Cinematic
  | 'reflect' | 'skyart';                                                // Ultra Pro Max

export const EFFECT_INFO: Record<ShaderEffect, { label: string; level: ShaderLevel; hint: string }> = {
  grading: { label: 'Cinematic colour grading', level: 'lite', hint: 'Filmic contrast, warm highlights, cool shadows' },
  sky: { label: 'Sunlight, sunsets & night sky', level: 'lite', hint: 'Warm low sun, cool blue moonlit nights, moon and richer sky' },
  fog: { label: 'Atmospheric fog', level: 'lite', hint: 'Sun-tinted haze and low valley mist' },
  water: { label: 'Water reflections', level: 'lite', hint: 'Sky reflections, waves and sun glints' },
  wet: { label: 'Wet surfaces in rain', level: 'lite', hint: 'Darker, shiny ground and puddles while it rains' },
  glow: { label: 'Glowing lights', level: 'lite', hint: 'Brighter torches, crystals and lava with warmer light falloff' },
  foliage: { label: 'Foliage lighting', level: 'lite', hint: 'Sunlight through leaves and natural colour variation' },
  traffic: { label: 'Ships in the sky', level: 'lite', hint: 'A capital ship and fighter flights pass overhead now and then' },
  variation: { label: 'Texture variation', level: 'fancy', hint: 'Rotates and tints natural blocks so terrain does not repeat' },
  bloom: { label: 'Bloom', level: 'fancy', hint: 'Light sources and the sun glow softly (extra pass)' },
  shadows: { label: 'Soft shadows', level: 'fancy', hint: 'Sun and moon shadows (uses the most power)' },
  aa: { label: 'Anti-aliasing', level: 'fancy', hint: 'Smooths jagged edges (FXAA; SMAA on Ultra)' },
  godrays: { label: 'Light shafts', level: 'fancy', hint: 'Sun rays through trees and clouds' },
  detail: { label: 'Detailed block surfaces', level: 'ultra', hint: 'Normal, roughness and specular maps on every block' },
  clouds: { label: 'Enhanced clouds', level: 'ultra', hint: 'Two cloud layers, more clouds, sunset lighting' },
  ao: { label: 'Ambient occlusion (GTAO)', level: 'cinematic', hint: 'Soft contact shadows in corners, under trees and around creatures (heavy)' },
  reflect: { label: 'Mirror-like water', level: 'max', hint: 'Lakes and seas reflect the terrain, sky, ships and lights (renders the scene twice)' },
  skyart: { label: 'Golden-hour sky', level: 'max', hint: 'Painted, sunlit cloud banks and huge planets in the sky instead of block clouds' },
  lens: { label: 'Film lens', level: 'cinematic', hint: 'Vignette, fine film grain and slight lens fringing at the edges' },
};

export const EFFECTS = Object.keys(EFFECT_INFO) as ShaderEffect[];

/** Most expensive first: what the governor switches off when frames drop. */
export const DOWNGRADE_ORDER: ShaderEffect[] = ['reflect', 'ao', 'godrays', 'shadows', 'detail', 'bloom', 'clouds', 'aa'];

/** Effects that are on by default for a level on a given class of device. */
export function defaultOn(effect: ShaderEffect, touch: boolean): boolean {
  // Light shafts are off by default on tablets/phones (full-screen pass); everything else follows the level.
  if (effect === 'godrays' && touch) return false;
  return true;
}

export interface ShaderSettings {
  level: ShaderLevel;
  /** Per-effect overrides chosen by the player (missing = default). */
  toggles: Partial<Record<ShaderEffect, boolean>>;
}

const rank = (l: ShaderLevel) => SHADER_LEVELS.indexOf(l);

export interface ShaderFeatures {
  level: ShaderLevel;
  on: Record<ShaderEffect, boolean>;
}

/** Work out which effects run, from the level, the player's switches and anything the governor disabled. */
export function resolveFeatures(s: ShaderSettings, touch: boolean, disabled: ReadonlySet<ShaderEffect> = new Set()): ShaderFeatures {
  const on = {} as Record<ShaderEffect, boolean>;
  for (const e of EFFECTS) {
    const available = rank(s.level) >= rank(EFFECT_INFO[e].level) && s.level !== 'off';
    on[e] = available && (s.toggles[e] ?? defaultOn(e, touch)) && !disabled.has(e);
  }
  return { level: s.level, on };
}

/** Recommended level: Lite on tablets, phones and weak machines; Fancy on capable desktops. Never Ultra by default. */
export function recommendedShaderLevel(device: { touch: boolean; recommended: string; gpu: string }): ShaderLevel {
  if (device.touch) return 'lite';
  if (/swiftshader|llvmpipe|software/i.test(device.gpu)) return 'lite';
  return device.recommended === 'high' || device.recommended === 'ultra' ? 'fancy' : 'lite';
}

/** Whether these features need the post-processing chain (bloom, anti-aliasing or light shafts). */
export function postWanted(f: ShaderFeatures) { return f.on.bloom || f.on.aa || f.on.godrays || f.on.ao || f.on.lens; }

/** Cinematic or above: stronger bloom and rays, film lens. */
export const isCinematic = (l: ShaderLevel) => l === 'cinematic' || l === 'max';

/** True when the level is at least `min` (e.g. Cinematic counts as Ultra for shadow resolution). */
export function atLeast(level: ShaderLevel, min: ShaderLevel) { return rank(level) >= rank(min); }

/** A short signature for material program caching. */
export function featureKey(f: ShaderFeatures) {
  return EFFECTS.filter((e) => f.on[e]).join(',') || 'off';
}
