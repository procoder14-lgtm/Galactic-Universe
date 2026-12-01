import { itemDef } from '@galactic/shared';
import { missionDef, objectiveProgress } from '@galactic/game-core';
import type { Game, Hud as HudState, Settings } from '../game/Game';
import { ItemIcon } from './ItemIcon';
import { Minimap } from './Minimap';

const ABILITY_ICONS: Record<string, string> = { dash: '»', veil: '◐', barrier: '⬡', slam: '⤓', blink: '✦', pulse: '◎', restore: '✚' };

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
    <div className={`hud ${hud.underwater ? 'underwater' : ''} ${hud.cinematic ? 'in-cinematic' : ''} ${settings.showMinimap !== false ? 'has-map' : ''}`}>
      {settings.showMinimap !== false && <Minimap game={game} />}
      {hud.scoped ? <div className="scope-overlay" aria-hidden><i /></div> : <div className="crosshair" aria-hidden />}
      <div className="top-left">
        {hud.online && <span className={`chip ${hud.online.status}`}>● {hud.online.status === 'connected' ? `Online · ${hud.online.players} player${hud.online.players === 1 ? '' : 's'}` : hud.online.status}</span>}
        {hud.piloting && <span className="chip good">🚀 {hud.piloting.speed} b/s · altitude {hud.piloting.altitude} · climb above 118 for orbit</span>}
        {hud.exo && <span className="chip">Rank {hud.exo.rank} · {hud.exo.xp}/{hud.exo.xpNext} XP{hud.exo.points ? ` · ${hud.exo.points} pt` : ''}{hud.exo.veiled ? ' · Veiled' : ''}</span>}
        <span className="chip">{hud.timeLabel} · {hud.weather}{hud.mode === 'creative' ? ' · Creative' : ''}{hud.flying ? ' · Flying' : ''}</span>
        {settings.showStats && (
          <span className="chip mono">{hud.fps} FPS · res {Math.round(hud.renderScale * 100)}% · {hud.stats.chunks} chunks · {(hud.stats.triangles / 1000).toFixed(0)}k tris · {hud.stats.drawCalls} draws · {hud.stats.lodTiles} LOD · {hud.pos.join(', ')}</span>
        )}
      </div>
      {hud.boss && !hud.cinematic && (
        <div className="boss-bar" role="meter" aria-label={`${hud.boss.name} health`} aria-valuenow={hud.boss.hp} aria-valuemax={hud.boss.max}>
          <b>{hud.boss.name}</b>
          <div className="track"><div style={{ width: `${(hud.boss.hp / hud.boss.max) * 100}%` }} /></div>
        </div>
      )}
      {hud.op && (
        <div className={`op-tracker ${hud.op.status}`} role="status">
          <b>{hud.op.icon} {hud.op.name}</b>
          <div>{hud.op.text}{hud.op.distance !== null ? ` · ${hud.op.distance} m` : ''}</div>
        </div>
      )}
      {hud.op?.marker && (
        <div className={`op-marker ${hud.op.marker.edge ? 'edge' : ''}`} style={{ left: `${hud.op.marker.x * 100}%`, top: `${hud.op.marker.y * 100}%` }} aria-hidden>
          ◆<span>{hud.op.distance} m</span>
        </div>
      )}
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
        {hud.exo && (
          <div className="exo-bar">
            <div className="abilities" role="toolbar" aria-label="Abilities">
              {hud.exo.abilities.map((a, i) => {
                const ready = a.cooldown <= 0 && hud.exo.energy >= a.cost;
                return (
                  <button key={a.id} className={`ability ${ready ? 'ready' : ''}`} title={`${a.name} (rank ${a.rank}) — ${a.cost} energy`}
                    aria-label={`${a.name}, ${a.cost} energy${a.cooldown > 0 ? `, ${a.cooldown.toFixed(1)} seconds cooldown` : ''}`}
                    onPointerDown={(e) => { e.stopPropagation(); game.useAbility(i as 0 | 1 | 2); }}>
                    <span className="ab-icon">{ABILITY_ICONS[a.id]}</span>
                    {a.cooldown > 0 && <span className="cd" style={{ height: `${(a.cooldown / a.maxCooldown) * 100}%` }} />}
                    <span className="key">{['Z', 'X', 'R'][i]}</span>
                  </button>
                );
              })}
            </div>
            <div className="exo-meters">
              <Bar value={hud.exo.shield + hud.exo.overshield} max={Math.max(1, hud.exo.maxShield + hud.exo.overshield)} kind={hud.exo.overshield > 0 ? 'shield over' : 'shield'} label="Shield" />
              <Bar value={hud.exo.energy} max={hud.exo.maxEnergy} kind="energy" label="Energy" />
            </div>
          </div>
        )}
        {hud.mode === 'survival' && (
          <div className="vitals">
            <Bar value={hud.vitals.health} max={20} kind="health" label="Health" />
            <Bar value={hud.vitals.hunger} max={20} kind="hunger" label="Food" />
            <Bar value={hud.vitals.stamina} max={100} kind="stamina" label="Stamina" />
          </div>
        )}
        {selected && <div className="held-name">{itemDef(selected.item)?.name}</div>}
        <div className="hotbar" role="toolbar" aria-label="Hotbar">
          {(() => {
            const off = hud.inventory[36];
            return (
              <button className="slot offhand" aria-label={`Left hand${off ? `: ${itemDef(off.item)?.name} ×${off.count}` : ' empty'} — tap to swap hands`}
                title="Left hand (F to swap)" onPointerDown={(e) => { e.stopPropagation(); game.swapHands(); }}>
                {off && <ItemIcon item={off.item} count={off.count} />}
                <span className="key">L</span>
              </button>
            );
          })()}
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
