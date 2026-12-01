import type { Settings } from '../game/Game';
import { PRESETS, detectDevice, type QualityPreset } from '../game/quality';
import { EFFECTS, EFFECT_INFO, LEVEL_NAME, SHADER_LEVELS, defaultOn, recommendedShaderLevel, type ShaderEffect, type ShaderLevel } from '../game/shaders/config';

const device = detectDevice();
const recShader = recommendedShaderLevel(device);
const LEVEL_TEXT: Record<ShaderLevel, string> = {
  off: 'The original look. Fastest.',
  lite: 'Cinematic colour, warm sunsets, blue moonlit nights, haze, reflective water, wet rain, glowing lights and leaves lit by the sun. Almost free — recommended for iPad and low-end computers.',
  fancy: 'Lite + bloom, soft sun and moon shadows, anti-aliasing and light shafts. Needs a decent GPU.',
  ultra: 'Fancy + detailed block surfaces (normal, roughness and specular maps), sharper shadows, SMAA, two cloud layers and advanced water. For strong desktops.',
  max: 'Everything in Cinematic, plus mirror-like water that reflects the world, painted golden-hour cloud banks, huge planets in the sky, a richer colour grade and the strongest bloom and light shafts. Gaming PCs only.',
  cinematic: 'Ultra + ambient occlusion, stronger bloom and light shafts, and a film lens (vignette, grain). For screenshots and gaming PCs — never chosen automatically.',
};
const rank = (l: ShaderLevel) => SHADER_LEVELS.indexOf(l);

/** The game's live shader state (effects switched off by the governor this session). */
export interface ShaderStatus { level?: string; reduced?: string[] }

export function SettingsPanel({ settings, onChange, onClose, status }: { settings: Settings; onChange: (s: Settings) => void; onClose: () => void; status?: ShaderStatus }) {
  const set = <K extends keyof Settings>(k: K, v: Settings[K]) => onChange({ ...settings, [k]: v });
  const q = PRESETS[settings.quality];
  const sh = settings.shaders ?? { level: recShader, toggles: {} };
  const setShaders = (v: Settings['shaders']) => onChange({ ...settings, shaders: v });
  const heavyOnWeak = device.recommended === 'low' && (settings.quality === 'high' || settings.quality === 'ultra');
  return (
    <div className="panel settings" role="dialog" aria-label="Settings">
      <h2>Settings</h2>
      <fieldset>
        <legend>Graphics</legend>
        <div className="seg" role="radiogroup" aria-label="Graphics preset">
          {(Object.keys(PRESETS) as QualityPreset[]).map((p) => (
            <button key={p} role="radio" aria-checked={settings.quality === p} className={settings.quality === p ? 'on' : ''} onClick={() => set('quality', p)}>
              {p[0].toUpperCase() + p.slice(1)}{p === device.recommended ? ' ★' : ''}
            </button>
          ))}
        </div>
        <p className="hint">
          View distance {q.renderDistance} chunks · shadows {q.shadows ? 'on' : 'off'} · target {settings.fpsCap30 ? 30 : q.targetFps} FPS.
          ★ = recommended for this device. Resolution adapts automatically to keep the game smooth.
        </p>
        {heavyOnWeak && <p className="warn">This device may struggle with {settings.quality}. Shadows and long view distances use a lot of memory — if the game reloads or stutters, choose Low.</p>}
        {!device.webgl2 && <p className="warn">WebGL 2 is not available in this browser; the game cannot render here.</p>}
        {q.antialias && <p className="hint">Anti-aliasing changes apply the next time you open a world.</p>}
        <div className="field">Texture detail (pixels on each block face)
          <div className="seg" role="radiogroup" aria-label="Texture detail">
            {([['classic', 'Classic 16×16'], ['sharp', 'Sharp 24×24'], ['hd', 'HD 576×576']] as const).map(([v, label]) => (
              <button key={v} role="radio" aria-checked={(settings.textureDetail ?? 'classic') === v} className={(settings.textureDetail ?? 'classic') === v ? 'on' : ''}
                disabled={v === 'hd' && device.touch} onClick={() => set('textureDetail', v)}>{label}{v === 'hd' && device.touch ? ' (PC only)' : ''}</button>
            ))}
          </div>
        </div>
        <p className="hint">Texture detail applies the next time you open a world. HD uses about 110 MB of graphics memory and takes a few seconds to prepare, so it is for PCs; tablets use Sharp at most.</p>
        <label className="toggle"><input type="checkbox" checked={settings.distantTerrain} onChange={(e) => set('distantTerrain', e.target.checked)} /> Distant terrain (low-detail horizon out to {q.lodRadius} blocks)</label>
        <label className="toggle"><input type="checkbox" checked={settings.fpsCap30} onChange={(e) => set('fpsCap30', e.target.checked)} /> Cap at 30 FPS (saves battery, keeps tablets cool)</label>
        <label className="toggle"><input type="checkbox" checked={settings.showMinimap !== false} onChange={(e) => set('showMinimap', e.target.checked)} /> Minimap and compass</label>
        <label className="toggle"><input type="checkbox" checked={settings.showStats} onChange={(e) => set('showStats', e.target.checked)} /> Show performance stats</label>
        <label className="range">Field of view <span>{settings.fov}°</span>
          <input type="range" min={55} max={100} value={settings.fov} onChange={(e) => set('fov', Number(e.target.value))} /></label>
      </fieldset>
      <fieldset className={`upm ${sh.level === 'max' ? 'active' : ''}`}>
        <legend>✦ Ultra Pro Max</legend>
        <p className="hint">{LEVEL_TEXT.max}</p>
        <button className={`btn ${sh.level === 'max' ? '' : 'primary'} upm-btn`} aria-pressed={sh.level === 'max'}
          onClick={() => setShaders({ ...sh, level: sh.level === 'max' ? (rank(recShader) >= rank('fancy') ? 'ultra' : recShader) : 'max' })}>
          {sh.level === 'max' ? 'Ultra Pro Max is ON — turn off' : 'Turn on Ultra Pro Max'}
        </button>
        {sh.level === 'max' && device.touch && <p className="warn">Tablets and phones will struggle with Ultra Pro Max (the world is drawn twice for the water reflections). If it gets slow, the game switches the heaviest effects off by itself.</p>}
      </fieldset>
      <fieldset>
        <legend>Shaders</legend>
        <div className="seg" role="radiogroup" aria-label="Shader level">
          {SHADER_LEVELS.filter((l) => l !== 'max').map((l) => (
            <button key={l} role="radio" aria-checked={sh.level === l} className={sh.level === l ? 'on' : ''} onClick={() => setShaders({ ...sh, level: l })}>
              {LEVEL_NAME[l]}{l === recShader ? ' ★' : ''}
            </button>
          ))}
        </div>
        <p className="hint">{LEVEL_TEXT[sh.level]} Shaders are separate from the graphics preset above.</p>
        {rank(sh.level) > rank(recShader) && <p className="warn">This is above what we recommend for this device. If it gets slow, the game switches the heaviest effects off by itself.</p>}
        {status?.reduced && status.reduced.length > 0 && (
          <p className="warn">To keep the game smooth, these were switched off: {status.reduced.map((e) => EFFECT_INFO[e as ShaderEffect]?.label ?? e).join(', ')}. Changing a setting here resets this.</p>
        )}
        {sh.level !== 'off' && (
          <div className="fx-list">
            {EFFECTS.map((e) => {
              const avail = rank(sh.level) >= rank(EFFECT_INFO[e].level);
              const on = sh.toggles[e] ?? defaultOn(e, device.touch);
              return (
                <label key={e} className={`toggle ${avail ? '' : 'dim'}`} title={EFFECT_INFO[e].hint}>
                  <input type="checkbox" disabled={!avail} checked={avail && on} onChange={(ev) => setShaders({ ...sh, toggles: { ...sh.toggles, [e]: ev.target.checked } })} />
                  {' '}{EFFECT_INFO[e].label}{!avail && <small> ({LEVEL_NAME[EFFECT_INFO[e].level]})</small>}
                  <small className="fx-hint">{EFFECT_INFO[e].hint}</small>
                </label>
              );
            })}
          </div>
        )}
      </fieldset>
      <fieldset>
        <legend>Controls</legend>
        <label className="range">Look sensitivity <span>{settings.sensitivity.toFixed(1)}</span>
          <input type="range" min={0.2} max={4} step={0.1} value={settings.sensitivity} onChange={(e) => set('sensitivity', Number(e.target.value))} /></label>
        <label className="toggle"><input type="checkbox" checked={settings.invertY} onChange={(e) => set('invertY', e.target.checked)} /> Invert vertical look</label>
        <label className="toggle"><input type="checkbox" checked={settings.autoJump} onChange={(e) => set('autoJump', e.target.checked)} /> Auto step-up onto blocks</label>
        <label className="select">Touch controls
          <select value={settings.touchControls} onChange={(e) => set('touchControls', e.target.value as Settings['touchControls'])}>
            <option value="auto">Automatic</option><option value="on">Always show</option><option value="off">Hide</option>
          </select></label>
      </fieldset>
      <fieldset>
        <legend>Audio &amp; interface</legend>
        <label className="range">Volume <span>{Math.round(settings.volume * 100)}%</span>
          <input type="range" min={0} max={1} step={0.05} value={settings.volume} onChange={(e) => set('volume', Number(e.target.value))} /></label>
        <label className="range">Interface size <span>{Math.round(settings.uiScale * 100)}%</span>
          <input type="range" min={0.8} max={1.5} step={0.05} value={settings.uiScale} onChange={(e) => set('uiScale', Number(e.target.value))} /></label>
      </fieldset>
      <p className="hint small">Device: {device.cores} cores{device.memoryGB ? ` · ${device.memoryGB} GB` : ''} · {device.gpu}</p>
      <button className="btn primary" onClick={onClose}>Done</button>
    </div>
  );
}
