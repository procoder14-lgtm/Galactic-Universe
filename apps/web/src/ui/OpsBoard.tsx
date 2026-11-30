import { useState } from 'react';
import { OP_INFO, opReward, type OpType } from '@galactic/game-core';
import { itemDef } from '@galactic/shared';
import type { Game, Hud } from '../game/Game';

/** Optional operations: pick a type and difficulty. Free exploration continues if you never start one. */
export function OpsBoard({ game, hud, onStarted }: { game: Game; hud: Hud; onStarted?: () => void }) {
  const [diff, setDiff] = useState<1 | 2 | 3>(1);
  const cur = hud.online ? game.mpOp : game.op;
  const active = !!cur && cur.status !== 'success' && cur.status !== 'failed';
  return (
    <div className="ops-board">
      {active && (
        <div className="banner">
          Active: <b>{OP_INFO[cur!.type as OpType].name}</b> — {hud.op?.text}
          <button className="btn small danger" style={{ marginLeft: 8 }} onClick={() => game.abandonOperation()}>Abandon</button>
        </div>
      )}
      {hud.online && <p className="hint">Squad operation: everyone in this room takes part and every member is rewarded. Waves scale with squad size. Elite assaults are a citadel siege.</p>}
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
              <p className="hint">{t === 'assault' && diff === 3 ? 'Siege a massive enemy citadel: fight up its tiers and destroy three power cores.' : OP_INFO[t].brief}</p>
              <p className="hint small">Reward: {r.credits}◈ · {r.xp} XP · {r.items.map((i) => `${i.count}× ${itemDef(i.item)?.name}`).join(', ')}{t === 'boss' ? ' · Rift Shards' : ' · chance of a Rift Shard'}</p>
              <button className="btn small primary" disabled={!!active} onClick={() => { game.startOperation(t, diff); onStarted?.(); }}>Launch</button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
