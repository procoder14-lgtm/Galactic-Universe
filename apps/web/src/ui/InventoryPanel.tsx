import { useMemo, useRef, useState } from 'react';
import { ITEMS, RECIPES, itemDef, matchGrid, type Recipe } from '@galactic/shared';
import type { Game, Hud } from '../game/Game';
import { ItemIcon } from './ItemIcon';

type Cat = 'all' | 'blocks' | 'gear' | 'food' | 'materials' | 'droids';
const CAT_LABEL: Record<Cat, string> = { all: 'All', blocks: 'Blocks', gear: 'Weapons & tools', food: 'Food', materials: 'Materials', droids: 'Droids' };
type Tab = 'all' | 'can' | 'weapons' | 'food' | 'droids';
const TAB_LABEL: Record<Tab, string> = { all: 'All', can: 'Can craft', weapons: 'Weapons', food: 'Food', droids: 'Droids' };

/**
 * Inventory + crafting. Like a classic block game: a 2×2 grid in your pocket, a 3×3 grid at a
 * Crafting Table (or Fabricator). Put items in the grid in the right shape and the result appears;
 * or tap a recipe in the book to fill the grid for you (much easier on a touch screen).
 */
export function InventoryPanel({ hud, game, onClose }: { hud: Hud; game: Game; onClose: () => void }) {
  const [pick, setPick] = useState<number | null>(null);
  const big = hud.nearBench || hud.nearStation;
  const size = big ? 3 : 2;
  const [grid, setGrid] = useState<(string | null)[]>(() => Array(9).fill(null));
  const [tab, setTab] = useState<Tab>('all');
  const [info, setInfo] = useState<string | null>(null);
  const areaRef = useRef<HTMLDivElement>(null);

  const counts = new Map<string, number>();
  for (const s of hud.inventory) if (s) counts.set(s.item, (counts.get(s.item) ?? 0) + s.count);
  const creative = hud.mode === 'creative';
  const have = (i: string, n: number) => creative || (counts.get(i) ?? 0) >= n;
  const stationOk = (r: Recipe) => (!r.station || hud.nearStation) && (!r.bench || big);
  const can = (r: Recipe) => stationOk(r) && Object.entries(r.inputs).every(([i, n]) => have(i, n));

  const cells = grid.slice(0, 9).map((c, i) => (i % 3 < size && Math.floor(i / 3) < size ? c : null));
  const rows = [0, 1, 2].slice(0, size).map((y) => cells.slice(y * 3, y * 3 + size));
  const used = new Map<string, number>();
  for (const c of cells) if (c) used.set(c, (used.get(c) ?? 0) + 1);
  const result = matchGrid(rows);
  const resultOk = !!result && can(result);

  const clickSlot = (i: number) => {
    if (pick === null) { if (hud.inventory[i]) setPick(i); setInfo(hud.inventory[i]?.item ?? null); return; }
    if (pick !== i) game.swapSlots(pick, i);
    setPick(null);
  };

  const clickCell = (i: number) => {
    const next = [...grid];
    if (next[i]) { next[i] = null; setGrid(next); return; }
    const item = pick !== null ? hud.inventory[pick]?.item : null;
    if (!item) return;
    if (!have(item, (used.get(item) ?? 0) + 1)) return;
    next[i] = item;
    setGrid(next);
  };

  /** Fill the grid from a recipe's pattern (top-left aligned). */
  const fillFrom = (r: Recipe) => {
    if (!r.pattern || !r.key) return false;
    if (r.pattern.length > size || r.pattern.some((row) => row.length > size)) return false;
    const next: (string | null)[] = Array(9).fill(null);
    r.pattern.forEach((row, y) => [...row].forEach((ch, x) => { if (ch !== ' ') next[y * 3 + x] = r.key![ch]; }));
    setGrid(next);
    areaRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    return true;
  };

  const craftNow = (r: Recipe) => {
    game.craftRecipe(r.id);
    // Keep the grid if there's enough for another one; otherwise clear it.
    const after = new Map(counts);
    for (const [i, n] of Object.entries(r.inputs)) after.set(i, (after.get(i) ?? 0) - n);
    if (!creative && Object.entries(r.inputs).some(([i, n]) => (after.get(i) ?? 0) < n)) setGrid(Array(9).fill(null));
  };

  const book = useMemo(() => RECIPES.filter((r) => {
    const out = itemDef(r.output.item);
    if (tab === 'weapons') return out?.kind === 'weapon' || r.output.item === 'arrow';
    if (tab === 'food') return out?.kind === 'food';
    if (tab === 'droids') return out?.kind === 'companion';
    return true;
  }), [tab]);

  const infoDef = info ? itemDef(info) : null;
  const [cat, setCat] = useState<Cat>('all');
  const [query, setQuery] = useState('');
  const catalogue = Object.values(ITEMS).filter((d) => {
    if (query && !d.name.toLowerCase().includes(query.toLowerCase())) return false;
    if (cat === 'blocks') return d.kind === 'block';
    if (cat === 'gear') return d.kind === 'weapon' || d.kind === 'tool' || d.kind === 'vehicle' || d.id === 'arrow';
    if (cat === 'food') return d.kind === 'food' || d.kind === 'seed';
    if (cat === 'materials') return d.kind === 'material' && d.id !== 'arrow';
    if (cat === 'droids') return d.kind === 'companion';
    return true;
  });

  return (
    <div className="modal-backdrop" onPointerDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="panel inventory" role="dialog" aria-label="Inventory">
        <div className="inv-head">
          <h2>{hud.nearStation ? 'Fabricator' : hud.nearBench ? 'Crafting Table' : 'Inventory'}</h2>
          <button className="btn small" onClick={onClose} aria-label="Close inventory">✕</button>
        </div>

        {creative && (
          <section className="catalogue" aria-label="Creative catalogue">
            <h3>Creative catalogue <small className="muted">({catalogue.length} items)</small></h3>
            <p className="hint">Tap an item to put a full stack in your selected hotbar slot. Scroll this box for more.</p>
            <input className="cat-search" type="search" placeholder="Search items…" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search items" />
            <div className="tabs" role="tablist">
              {(Object.keys(CAT_LABEL) as Cat[]).map((c) => (
                <button key={c} role="tab" aria-selected={cat === c} className={`btn small ${cat === c ? 'primary' : ''}`} onClick={() => setCat(c)}>{CAT_LABEL[c]}</button>
              ))}
            </div>
            <div className="inv-grid cat-grid">
              {catalogue.map((d) => (
                <button key={d.id} className="slot" onClick={() => game.creativeGive(d.id)} aria-label={`Give ${d.name}`} title={d.name}><ItemIcon item={d.id} /></button>
              ))}
            </div>
          </section>
        )}

        <div className="craft-area" ref={areaRef}>
          <div className={`craft-grid g${size}`} role="group" aria-label={`${size} by ${size} crafting grid`}>
            {cells.slice(0, 9).map((c, i) => (i % 3 < size && Math.floor(i / 3) < size) && (
              <button key={i} className="slot" onClick={() => clickCell(i)} aria-label={c ? `${itemDef(c)?.name} in grid — tap to remove` : 'Empty grid cell'}>
                {c && <ItemIcon item={c} />}
              </button>
            ))}
          </div>
          <div className="craft-arrow" aria-hidden>➜</div>
          <button className={`slot result ${resultOk ? 'ready' : ''}`} disabled={!resultOk} onClick={() => result && craftNow(result)}
            aria-label={result ? `Craft ${itemDef(result.output.item)?.name}` : 'No result'}>
            {result && <ItemIcon item={result.output.item} count={result.output.count} />}
          </button>
          <div className="craft-help">
            {result && !stationOk(result) ? <span className="chip">{result.station ? 'Needs a Fabricator nearby' : 'Needs a Crafting Table'}</span>
              : <small>{pick !== null ? 'Tap grid cells to place the picked item.' : 'Pick an item below, then tap grid cells. Or tap a recipe →'}</small>}
            {grid.some(Boolean) && <button className="btn small" onClick={() => setGrid(Array(9).fill(null))}>Clear</button>}
            {!big && <small className="muted">Place a <b>Crafting Table</b> (4 planks) for the 3×3 grid.</small>}
          </div>
        </div>

        <div className="inv-grid">
          {hud.inventory.slice(0, 36).map((s, i) => (
            <button key={i} className={`slot ${i < 9 ? 'hot' : ''} ${pick === i ? 'picked' : ''} ${i === hud.selected ? 'sel' : ''}`} onClick={() => clickSlot(i)}
              aria-label={s ? `${itemDef(s.item)?.name} ×${s.count}` : 'Empty slot'}>
              {s && <ItemIcon item={s.item} count={s.count} />}
            </button>
          ))}
        </div>
        <div className="offhand-row">
          <button className={`slot offhand ${pick === 36 ? 'picked' : ''}`} onClick={() => clickSlot(36)}
            aria-label={hud.inventory[36] ? `Left hand: ${itemDef(hud.inventory[36]!.item)?.name}` : 'Left hand empty'}>
            {hud.inventory[36] && <ItemIcon item={hud.inventory[36]!.item} count={hud.inventory[36]!.count} />}
          </button>
          <small><b>Left hand</b> — put a torch (or blocks) here: use/place uses it whenever your right-hand item can't be placed. Press <b>F</b> (or tap the L slot on the hotbar) to swap hands.</small>
        </div>
        {infoDef && <p className="item-info"><b>{infoDef.name}</b>{infoDef.damage ? ` · ${infoDef.damage} dmg` : ''}{infoDef.food ? ` · +${infoDef.food} food` : ''}{infoDef.ammo && infoDef.ammo !== infoDef.id ? ` · uses ${itemDef(infoDef.ammo)?.name}` : ''}{infoDef.info ? ` — ${infoDef.info}` : ''}</p>}

        <h3>Recipe book</h3>
        <div className="tabs" role="tablist">
          {(Object.keys(TAB_LABEL) as Tab[]).map((t) => (
            <button key={t} role="tab" aria-selected={tab === t} className={`btn small ${tab === t ? 'primary' : ''}`} onClick={() => setTab(t)}>{TAB_LABEL[t]}</button>
          ))}
        </div>
        <ul className="recipes">
          {book.filter((r) => tab !== 'can' || can(r)).map((r) => {
            const ok = can(r);
            const fits = !r.pattern || (r.pattern.length <= size && r.pattern.every((row) => row.length <= size));
            return (
              <li key={r.id} className={ok ? 'ok' : ''}>
                <ItemIcon item={r.output.item} count={r.output.count} />
                {r.pattern && r.key && (
                  <span className="mini-grid" aria-hidden>
                    {[0, 1, 2].map((y) => [0, 1, 2].map((x) => {
                      const ch = r.pattern![y]?.[x];
                      const it = ch && ch !== ' ' ? r.key![ch] : null;
                      return <i key={`${x}${y}`}>{it && <ItemIcon item={it} />}</i>;
                    }))}
                  </span>
                )}
                <div className="r-text">
                  <b>{itemDef(r.output.item)?.name}{r.output.count > 1 ? ` ×${r.output.count}` : ''}</b>
                  <small>{Object.entries(r.inputs).map(([i, n]) => `${n} ${itemDef(i)?.name} (${counts.get(i) ?? 0})`).join(' + ')}{r.station ? ' · Fabricator' : r.bench ? ' · Crafting Table' : ''}</small>
                </div>
                {r.pattern && fits
                  ? <button className="btn small" onClick={() => fillFrom(r)} aria-label={`Put ${itemDef(r.output.item)?.name} recipe in the grid`}>Fill</button>
                  : null}
                <button className="btn small primary" disabled={!ok} onClick={() => craftNow(r)}>Craft</button>
              </li>
            );
          })}
        </ul>

      </div>
    </div>
  );
}
