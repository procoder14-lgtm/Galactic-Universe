import { useState } from 'react';
import {
  ABILITIES, MAX_WEAPON_LEVEL, SUITS, SUIT_LIST, suitLook, weaponUpgradeCost, type SuitId,
} from '@galactic/game-core';
import { ITEMS, itemDef } from '@galactic/shared';
import { ItemIcon } from './ItemIcon';
import type { Game, Hud } from '../game/Game';

const PALETTE = [0xd8dde8, 0x2a2f45, 0x6a7080, 0xeef2f8, 0x1e3a5f, 0x5c1f2a, 0x2f5a3a, 0x3a2a4a, 0xc8693a, 0x101218];
const ACCENTS = [0xff7a3a, 0x9a7cff, 0xffc040, 0x40e0a0, 0x58e0ff, 0xff4a6a, 0xb0ff4a, 0xffffff];
const hex = (n: number) => `#${n.toString(16).padStart(6, '0')}`;
const WEAPONS = Object.values(ITEMS).filter((d) => d.kind === 'weapon' && d.ammo !== d.id).map((d) => d.id);

/** Suit Bay: choose/unlock exosuits, customise their look, rank up abilities and upgrade weapons. */
export function SuitBay({ game, hud, onClose }: { game: Game; hud: Hud; onClose: () => void }) {
  const p = game.progression;
  const [view, setView] = useState<SuitId>(p.activeSuit);
  const [tab, setTab] = useState<'suits' | 'weapons'>('suits');
  void hud;
  const s = SUITS[view];
  const owned = p.suits.includes(view);
  const look = suitLook(p, view);
  const credits = hud.online ? game.mpCredits : game.missions.credits;
  const online = !!hud.online;

  return (
    <div className="modal-backdrop" onPointerDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="panel suitbay" role="dialog" aria-label="Suit Bay">
        <div className="inv-head"><h2>Suit Bay</h2><button className="btn small" onClick={onClose} aria-label="Close">✕</button></div>
        <div className="row spread">
          <div className="seg">
            <button className={tab === 'suits' ? 'on' : ''} onClick={() => setTab('suits')}>Exosuits</button>
            <button className={tab === 'weapons' ? 'on' : ''} onClick={() => setTab('weapons')}>Weapons</button>
          </div>
          <span className="chip good">Rank {p.rank} · {p.abilityPoints} ability pt{p.abilityPoints === 1 ? '' : 's'} · ◈ {credits}{online ? ' (account)' : ''}</span>
        </div>

        {tab === 'suits' && (
          <>
            <div className="suit-tabs">
              {SUIT_LIST.map((d) => (
                <button key={d.id} className={`suit-card ${view === d.id ? 'on' : ''}`} onClick={() => setView(d.id)} aria-pressed={view === d.id}>
                  <span className="swatch" style={{ background: `linear-gradient(135deg, ${hex(suitLook(p, d.id).primary)} 60%, ${hex(suitLook(p, d.id).accent)} 60%)` }} />
                  <b>{d.name}</b><small>{d.role}{p.activeSuit === d.id ? ' · equipped' : p.suits.includes(d.id) ? '' : ' · locked'}</small>
                </button>
              ))}
            </div>
            <h3>{s.name} <span className="hint">— {s.role}</span></h3>
            <p className="hint">{s.description} Passive: <b>{s.passive}</b>.</p>
            <dl className="stats">
              <dt>Shield</dt><dd><meter min={0} max={20} value={s.shield} /> {s.shield}</dd>
              <dt>Armour</dt><dd><meter min={0} max={0.5} value={s.armor} /> {Math.round(s.armor * 100)}%</dd>
              <dt>Energy</dt><dd><meter min={0} max={130} value={s.energy} /> {s.energy} (+{s.energyRegen}/s)</dd>
              <dt>Speed</dt><dd><meter min={0.8} max={1.25} value={s.speed} /> {Math.round(s.speed * 100)}%</dd>
              <dt>Air jumps</dt><dd>{s.airJumps}</dd>
            </dl>
            <h3>Abilities</h3>
            <ul className="recipes">
              {s.abilities.map((id, i) => {
                const a = ABILITIES[id];
                const rank = p.abilityRanks[id] ?? 1;
                return (
                  <li key={id} className="ok">
                    <span className="chip">{['Z', 'X', 'R'][i]}</span>
                    <div className="r-text"><b>{a.name} · rank {rank}/3</b><small>{a.description} Cost {a.cost[rank - 1]} energy, cooldown {a.cooldown[rank - 1]} s.</small></div>
                    {<button className="btn small primary" disabled={rank >= 3 || p.abilityPoints < rank} onClick={() => game.rankAbility(id)}>{rank >= 3 ? 'Max' : `Rank up (${rank} pt)`}</button>}
                  </li>
                );
              })}
            </ul>
            {owned ? (
              <>
                <h3>Customise</h3>
                <div className="field">Primary
                  <div className="swatches">{PALETTE.map((c) => <button key={c} aria-label={`Primary ${hex(c)}`} className={look.primary === c ? 'on' : ''} style={{ background: hex(c) }} onClick={() => game.setLook(view, { ...look, primary: c })} />)}</div>
                </div>
                <div className="field">Energy colour
                  <div className="swatches">{ACCENTS.map((c) => <button key={c} aria-label={`Accent ${hex(c)}`} className={look.accent === c ? 'on' : ''} style={{ background: hex(c) }} onClick={() => game.setLook(view, { ...look, accent: c })} />)}</div>
                </div>
                <div className="field">Helmet
                  <div className="seg">{['Visor', 'Full face', 'Crest'].map((n, i) => <button key={n} className={look.helmet === i ? 'on' : ''} onClick={() => game.setLook(view, { ...look, helmet: i })}>{n}</button>)}</div>
                </div>
                <button className="btn primary" disabled={p.activeSuit === view} onClick={() => game.equipSuit(view)}>{p.activeSuit === view ? 'Equipped' : `Equip ${s.name}`}</button>
              </>
            ) : (
              <>
                <p className="hint">Unlock: {s.unlock!.credits}◈{Object.entries(s.unlock!.items).map(([i, n]) => ` · ${n}× ${itemDef(i)?.name}`).join('')}. Earn credits from missions/operations and materials from enemies.</p>
                <button className="btn primary" onClick={() => game.buySuit(view)}>Unlock {s.name}</button>
              </>
            )}
            {online && <p className="hint small">Multiplayer: every suit is available. XP, ability ranks, weapon upgrades and credits are saved to your account on the server (guests lose them when the server restarts).</p>}
          </>
        )}

        {tab === 'weapons' && (
          <ul className="recipes">
            {WEAPONS.map((w) => {
              const lvl = p.weaponLevels[w] ?? 0;
              const c = weaponUpgradeCost(lvl);
              const def = itemDef(w)!;
              return (
                <li key={w} className="ok">
                  <ItemIcon item={w} />
                  <div className="r-text">
                    <b>{def.name} · Mk {lvl + 1}</b>
                    <small>Damage {Math.round((def.damage ?? 0) * (1 + 0.15 * lvl) * 10) / 10}{def.ammo ? ` · uses ${itemDef(def.ammo)?.name}s` : ' · melee'}{lvl < MAX_WEAPON_LEVEL ? ` · next: ${c.credits}◈, ${c.plasteel} Plasteel${c.rift_shard ? ', 1 Rift Shard' : ''}` : ' · fully upgraded'}</small>
                  </div>
                  <button className="btn small primary" disabled={lvl >= MAX_WEAPON_LEVEL} onClick={() => game.upgradeWeapon(w)}>Upgrade</button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
