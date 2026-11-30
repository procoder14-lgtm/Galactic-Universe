import { useState } from 'react';
import { TRADE_PRICES, availableMissions, canComplete, missionDef, objectiveProgress } from '@galactic/game-core';
import { itemDef } from '@galactic/shared';
import type { Game, Hud } from '../game/Game';
import { ItemIcon } from './ItemIcon';
import { OpsBoard } from './OpsBoard';

export function NpcPanel({ game, hud, onClose }: { game: Game; hud: Hud; onClose: () => void }) {
  const [tab, setTab] = useState<'missions' | 'trade' | 'ops'>('missions');
  void hud; // re-render on HUD updates (inventory/missions change)
  const m = game.missions;
  const avail = availableMissions(m);
  const counts = new Map<string, number>();
  for (const s of game.inventory.slots) if (s) counts.set(s.item, (counts.get(s.item) ?? 0) + s.count);

  return (
    <div className="modal-backdrop" onPointerDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="panel npc" role="dialog" aria-label="Quartermaster Vex">
        <div className="inv-head">
          <div>
            <h2>Quartermaster Vex</h2>
            <p className="hint">“Outposts don't run themselves, explorer. Lend a hand and I'll make it worth your while.”</p>
          </div>
          <button className="btn small" onClick={onClose} aria-label="Close">✕</button>
        </div>
        <div className="row spread">
          <div className="seg">
            <button className={tab === 'missions' ? 'on' : ''} onClick={() => setTab('missions')}>Missions</button>
            <button className={tab === 'trade' ? 'on' : ''} onClick={() => setTab('trade')}>Trade</button>
            <button className={tab === 'ops' ? 'on' : ''} onClick={() => setTab('ops')}>Operations</button>
          </div>
          <span className="chip good">◈ {m.credits} credits</span>
        </div>

        {tab === 'missions' && (
          <>
            <h3>Active</h3>
            {m.active.length === 0 && <p className="hint">No active missions.</p>}
            <ul className="missions">
              {m.active.map((a) => {
                const def = missionDef(a.id)!;
                const prog = objectiveProgress(a, game.inventory);
                const done = canComplete(m, a.id, game.inventory);
                return (
                  <li key={a.id}>
                    <b>{def.title}</b>
                    <ul>{def.objectives.map((o, i) => <li key={i} className={prog[i] >= o.count ? 'done' : ''}>{prog[i] >= o.count ? '✓' : '○'} {o.label} ({prog[i]}/{o.count})</li>)}</ul>
                    <button className="btn small primary" disabled={!done} onClick={() => game.completeMission(a.id)}>{done ? `Hand in · +${def.reward.credits}◈` : 'In progress'}</button>
                  </li>
                );
              })}
            </ul>
            <h3>Available</h3>
            {avail.length === 0 && <p className="hint">Nothing new right now — finish your active missions to unlock more.</p>}
            <ul className="missions">
              {avail.map((d) => (
                <li key={d.id}>
                  <b>{d.title}</b>
                  <p className="hint">{d.brief}</p>
                  <p className="hint small">Reward: {d.reward.credits}◈{(d.reward.items ?? []).map((r) => ` · ${r.count}× ${itemDef(r.item)?.name}`).join('')}</p>
                  <button className="btn small primary" onClick={() => game.acceptMission(d.id)}>Accept</button>
                </li>
              ))}
            </ul>
            <p className="hint small">Completed: {m.completed.length ? m.completed.map((id) => missionDef(id)?.title).join(', ') : 'none yet'}</p>
          </>
        )}

        {tab === 'ops' && <OpsBoard game={game} hud={hud} onStarted={onClose} />}
        {tab === 'trade' && (
          <ul className="recipes">
            {Object.entries(TRADE_PRICES).map(([item, p]) => (
              <li key={item} className="ok">
                <ItemIcon item={item} count={counts.get(item)} />
                <div className="r-text"><b>{itemDef(item)?.name}</b><small>You have {counts.get(item) ?? 0}</small></div>
                {p.buy !== undefined && <button className="btn small primary" disabled={m.credits < p.buy} onClick={() => game.trade('buy', item)}>Buy {p.buy}◈</button>}
                {p.sell !== undefined && <button className="btn small" disabled={!counts.get(item)} onClick={() => game.trade('sell', item)}>Sell {p.sell}◈</button>}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
