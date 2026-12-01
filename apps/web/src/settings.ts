import type { Settings } from './game/Game';
import { detectDevice } from './game/quality';
import { recommendedShaderLevel } from './game/shaders/config';

const KEY = 'galactic.settings.v1';

export function defaultSettings(): Settings {
  const dev = detectDevice();
  return {
    quality: dev.recommended,
    sensitivity: dev.touch ? 1.6 : 1,
    volume: 0.6,
    fov: 75,
    autoJump: dev.touch,
    fpsCap30: dev.recommended === 'low',
    showStats: false,
    invertY: false,
    touchControls: 'auto',
    name: `Explorer${Math.floor(Math.random() * 900 + 100)}`,
    serverUrl: '',
    uiScale: 1,
    distantTerrain: true,
    shaders: { level: recommendedShaderLevel(dev), toggles: {} },
  };
}

/** Settings are small and needed synchronously at start-up, so they live in localStorage. */
export function loadSettings(): Settings {
  const d = defaultSettings();
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return { ...d, ...JSON.parse(raw) };
  } catch { /* private mode etc. */ }
  return d;
}

export function storeSettings(s: Settings) {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* ignore */ }
}
