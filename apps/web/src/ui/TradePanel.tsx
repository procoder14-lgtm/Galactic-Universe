import { useState } from 'react';
import { ITEMS, itemDef, type TradeItem } from '@galactic/shared';
import type { Game, Hud } from '../game/Game';
import { ItemIcon } from './ItemIcon';

const fmt = (l: TradeItem[]) => (l.length ? l.map((i) => `${i.count}× ${itemDef(i.item)?.name}`).join(', ') : 'nothing');

/** Player-to-player trading. The server validates and swaps both inventories atomically. */
export function TradePanel({ game, hud, onClose }: { game: Game; hud: Hud; onClose: () => void }) {
  const [to, setTo] = useState(hud.players[0]?.id ?? '');
  const [give, setGive] = useState<TradeItem[]>([]);
  const [want, setWant] = useState<TradeItem[]>([]);
  const [wantItem, setWantItem] = useState('iron_ingot');
  const [wantCount, setWantCount] = useState(1);
  const owned = new Map<string, number>();
  for (const s of hud.inventory) if (s) owned.set(s.item, (owned.get(s.item) ?? 0) + s.count);

  const bump = (list: TradeItem[], item: string, d: number, max = 999) => {
    const cur = list.find((x) => x.item === item)?.count ?? 0;
    const n = Math.max(0, Math.min(max, cur + d));
    const rest = list.filter((x) => x.item !== item);
    return n ? [...rest, { item, count: n }] : rest;
  };

  return (
    <div className="modal-backdrop" onPointerDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="panel" role="dialog" aria-label="Trade">
        <div className="inv-head"><h2>Trade</h2><button className="btn small" onClick={onClose} aria-label="Close">✕</button></div>

        {hud.tradeOffers.length > 0 && (
          <fieldset>
            <legend>Offers for you</legend>
            <ul className="missions">
              {hud.tradeOffers.map((o) => (
                <li key={o.id}>
                  <b>{o.from}</b> offers <b>{fmt(o.give)}</b> for <b>{fmt(o.want)}</b>
                  <div className="row" style={{ marginTop: 6 }}>
                    <button className="btn small primary" onClick={() => game.respondTrade(o.id, true)}>Accept</button>
                    <button className="btn small" onClick={() => game.respondTrade(o.id, false)}>Decline</button>
                  </div>
                </li>
              ))}
            </ul>
          </fieldset>
        )}

        {hud.players.length === 0 ? <p className="hint">No other players in this room right now.</p> : (
          <>
            <label className="select">Trade with
              <select value={to} onChange={(e) => setTo(e.target.value)}>
                {hud.players.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </label>
            <h3>You give <span className="hint small">(tap your items)</span></h3>
            <div className="inv-grid">
              {[...owned].map(([item, n]) => {
                const g = give.find((x) => x.item === item)?.count ?? 0;
                return (
                  <button key={item} className={`slot ${g ? 'picked' : ''}`} onClick={() => setGive(bump(give, item, 1, n))} onContextMenu={(e) => { e.preventDefault(); setGive(bump(give, item, -1)); }} aria-label={`Give ${itemDef(item)?.name}`}>
                    <ItemIcon item={item} count={g || undefined} />
                  </button>
                );
              })}
            </div>
            {give.length > 0 && <button className="btn small" onClick={() => setGive([])}>Clear</button>}
            <h3>You want</h3>
            <div className="row">
              <select className="inline-input" value={wantItem} onChange={(e) => setWantItem(e.target.value)} aria-label="Item wanted">
                {Object.values(ITEMS).map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
              <input className="inline-input" style={{ maxWidth: 90 }} type="number" min={1} max={999} value={wantCount} onChange={(e) => setWantCount(Math.max(1, Math.min(999, Number(e.target.value) || 1)))} aria-label="Count wanted" />
              <button className="btn small" onClick={() => setWant(bump(want, wantItem, wantCount))}>Add</button>
            </div>
            <p className="hint">Offer: <b>{fmt(give)}</b> for <b>{fmt(want)}</b> {want.length > 0 && <button className="link" onClick={() => setWant([])}>clear wants</button>}</p>
            <button className="btn primary" disabled={!to || (!give.length && !want.length)} onClick={() => { game.sendTrade(to, give, want); setGive([]); setWant([]); }}>Send offer</button>
          </>
        )}
      </div>
    </div>
  );
}
