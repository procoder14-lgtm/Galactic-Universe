import { useState } from 'react';
import { OP_INFO, opReward, type OpType } from '@galactic/game-core';
import { itemDef } from '@galactic/shared';
import type { Game, Hud } from '../game/Game';

/** Optional operations: pick a type and difficulty. Free exploration continues if you never start one. */
export function OpsBoard({ game, hud, onStarted }: { game: Game; hud: Hud; onStarted?: () => void }) {
  const [diff, setDiff] = useState<1 | 2 | 3>(1);
  const active = game.op && game.op.status !== 'success' && game.op.status !== 'failed';
  if (hud.online) return <p className="hint">Operations are single-player for now.</p>;
  return (
    <div className="ops-board">
      {active && (
        <div className="banner">
          Active: <b>{OP_INFO[game.op!.type].name}</b> — {hud.op?.text}
          <button className="btn small danger" style={{ marginLeft: 8 }} onClick={() => game.abandonOperation()}>Abandon</button>
        </div>
      )}
      <div className="field">Difficulty
        <div className="seg">
          {(['Recruit', 'Veteran', 'Elite'] as const).map((n, i) => <button key={n} className={diff === i + 1 ? 'on' : ''} onClick={() => setDiff((i + 1) as 1 | 2 | 3)}>{n}</button>)}
        </div>
      </div>
      <ul className="missions">
        {(Object.keys(OP_INFO) as OpType[]).map((t) => {
          const r = opReward(t, diff, 1);
          return (
            <li key={t}>
              <b>{OP_INFO[t].icon} {OP_INFO[t].name}</b>
              <p className="hint">{OP_INFO[t].brief}</p>
              <p className="hint small">Reward: {r.credits}◈ · {r.xp} XP · {r.items.map((i) => `${i.count}× ${itemDef(i.item)?.name}`).join(', ')}{t === 'boss' ? ' · Rift Shards' : ' · chance of a Rift Shard'}</p>
              <button className="btn small primary" disabled={!!active} onClick={() => { game.startOperation(t, diff); onStarted?.(); }}>Launch</button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
