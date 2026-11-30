import { useState } from 'react';
import { ITEMS, RECIPES, itemDef } from '@galactic/shared';
import type { Game, Hud } from '../game/Game';
import { ItemIcon } from './ItemIcon';

export function InventoryPanel({ hud, game, onClose }: { hud: Hud; game: Game; onClose: () => void }) {
  const [pick, setPick] = useState<number | null>(null);
  const counts = new Map<string, number>();
  for (const s of hud.inventory) if (s) counts.set(s.item, (counts.get(s.item) ?? 0) + s.count);
  const can = (r: (typeof RECIPES)[number]) => (!r.station || hud.nearStation) && Object.entries(r.inputs).every(([i, n]) => (counts.get(i) ?? 0) >= n);

  const clickSlot = (i: number) => {
    if (pick === null) { if (hud.inventory[i]) setPick(i); return; }
    if (pick !== i) game.swapSlots(pick, i);
    setPick(null);
  };

  return (
    <div className="modal-backdrop" onPointerDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="panel inventory" role="dialog" aria-label="Inventory">
        <div className="inv-head">
          <h2>Inventory</h2>
          <button className="btn small" onClick={onClose} aria-label="Close inventory">✕</button>
        </div>
        <p className="hint">Tap an item, then another slot to move it. Slots 1–9 are your hotbar.</p>
        <div className="inv-grid">
          {hud.inventory.map((s, i) => (
            <button key={i} className={`slot ${i < 9 ? 'hot' : ''} ${pick === i ? 'picked' : ''} ${i === hud.selected ? 'sel' : ''}`} onClick={() => clickSlot(i)}
              aria-label={s ? `${itemDef(s.item)?.name} ×${s.count}` : 'Empty slot'}>
              {s && <ItemIcon item={s.item} count={s.count} />}
            </button>
          ))}
        </div>

        <h3>Crafting {hud.nearStation ? <span className="chip good">Fabricator nearby</span> : <span className="chip">Stand near a Fabricator for advanced recipes</span>}</h3>
        <ul className="recipes">
          {RECIPES.map((r) => {
            const ok = can(r);
            return (
              <li key={r.id} className={ok ? 'ok' : ''}>
                <ItemIcon item={r.output.item} count={r.output.count} />
                <div className="r-text">
                  <b>{itemDef(r.output.item)?.name}{r.output.count > 1 ? ` ×${r.output.count}` : ''}</b>
                  <small>{Object.entries(r.inputs).map(([i, n]) => `${n} ${itemDef(i)?.name} (${counts.get(i) ?? 0})`).join(' + ')}{r.station ? ' · Fabricator' : ''}</small>
                </div>
                <button className="btn small primary" disabled={!ok} onClick={() => game.craftRecipe(r.id)}>Craft</button>
              </li>
            );
          })}
        </ul>

        {hud.mode === 'creative' && (
          <>
            <h3>Creative catalogue</h3>
            <p className="hint">Tap to put a full stack in your selected hotbar slot.</p>
            <div className="inv-grid">
              {Object.values(ITEMS).map((d) => (
                <button key={d.id} className="slot" onClick={() => game.creativeGive(d.id)} aria-label={`Give ${d.name}`}><ItemIcon item={d.id} /></button>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
