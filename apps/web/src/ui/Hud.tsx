import { itemDef } from '@galactic/shared';
import { missionDef, objectiveProgress } from '@galactic/game-core';
import type { Game, Hud as HudState, Settings } from '../game/Game';
import { ItemIcon } from './ItemIcon';

function Bar({ value, max, kind, label }: { value: number; max: number; kind: string; label: string }) {
  return (
    <div className={`bar ${kind}`} role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={max} aria-valuenow={Math.round(value)}>
      <div style={{ width: `${(value / max) * 100}%` }} />
      <span>{label} {Math.ceil(value)}</span>
    </div>
  );
}

export function Hud({ hud, game, settings }: { hud: HudState; game: Game; settings: Settings }) {
  const selected = hud.inventory[hud.selected];
  return (
    <div className={`hud ${hud.underwater ? 'underwater' : ''}`}>
      <div className="crosshair" aria-hidden />
      <div className="top-left">
        {hud.online && <span className={`chip ${hud.online.status}`}>● {hud.online.status === 'connected' ? `Online · ${hud.online.players} player${hud.online.players === 1 ? '' : 's'}` : hud.online.status}</span>}
        {hud.piloting && <span className="chip good">🚀 {hud.piloting.speed} b/s · altitude {hud.piloting.altitude} · climb above 118 for orbit</span>}
        <span className="chip">{hud.timeLabel} · {hud.weather}{hud.mode === 'creative' ? ' · Creative' : ''}{hud.flying ? ' · Flying' : ''}</span>
        {settings.showStats && (
          <span className="chip mono">{hud.fps} FPS · res {Math.round(hud.renderScale * 100)}% · {hud.stats.chunks} chunks · {(hud.stats.triangles / 1000).toFixed(0)}k tris · {hud.stats.drawCalls} draws · {hud.stats.lodTiles} LOD · {hud.pos.join(', ')}</span>
        )}
      </div>
      {game.missions.active.length > 0 && (
        <div className="mission-tracker" aria-label="Active missions">
          {game.missions.active.map((a) => {
            const def = missionDef(a.id)!;
            const prog = objectiveProgress(a, game.inventory);
            return (
              <div key={a.id}>
                <b>{def.title}</b>
                {def.objectives.map((o, i) => <div key={i} className={prog[i] >= o.count ? 'done' : ''}>{prog[i] >= o.count ? '✓' : '○'} {o.label} {prog[i]}/{o.count}</div>)}
              </div>
            );
          })}
        </div>
      )}
      {hud.target && <div className="target-name">{hud.target}</div>}
      <div className="toasts" aria-live="polite">
        {hud.toasts.map((t) => <div key={t.id} className={`toast ${t.kind}`}>{t.text}</div>)}
      </div>
      <div className="bottom">
        {hud.mode === 'survival' && (
          <div className="vitals">
            <Bar value={hud.vitals.health} max={20} kind="health" label="Health" />
            <Bar value={hud.vitals.hunger} max={20} kind="hunger" label="Food" />
            <Bar value={hud.vitals.stamina} max={100} kind="stamina" label="Stamina" />
          </div>
        )}
        {selected && <div className="held-name">{itemDef(selected.item)?.name}</div>}
        <div className="hotbar" role="toolbar" aria-label="Hotbar">
          {hud.inventory.slice(0, 9).map((s, i) => (
            <button key={i} className={`slot ${i === hud.selected ? 'sel' : ''}`} aria-label={`Slot ${i + 1}${s ? `: ${itemDef(s.item)?.name} ×${s.count}` : ' empty'}`}
              onPointerDown={(e) => { e.stopPropagation(); game.selectSlot(i); }}>
              {s && <ItemIcon item={s.item} count={s.count} />}
              <span className="key">{i + 1}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
