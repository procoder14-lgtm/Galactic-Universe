import { useState } from 'react';
import { DESTINATIONS, PLANETS, type PlanetId } from '@galactic/shared';
import { JUMP_FUEL } from '@galactic/game-core';
import type { Game, Hud } from '../game/Game';

const hex = (n: number) => `#${n.toString(16).padStart(6, '0')}`;

/** Orbit view: an original top-down system chart. Pick a destination and jump. */
export function StarMap({ game, hud, onClose }: { game: Game; hud: Hud; onClose: () => void }) {
  const here = game.world.planet;
  const [sel, setSel] = useState<PlanetId>(here);
  const [msg, setMsg] = useState<string | null>(null);
  const cells = hud.inventory.reduce((n, s) => n + (s?.item === 'energy_cell' ? s.count : 0), 0);
  const p = PLANETS[sel];
  const size = 300, c = size / 2, scale = 18;
  return (
    <div className="modal-backdrop starmap-bg">
      <div className="panel" role="dialog" aria-label="Star map">
        <h2>Orbit — choose a destination</h2>
        <svg viewBox={`0 0 ${size} ${size}`} className="starmap" role="img" aria-label="System map">
          <circle cx={c} cy={c} r={14} fill="#ffd27a" />
          <circle cx={c} cy={c} r={22} fill="none" stroke="#ffd27a" strokeOpacity={0.25} />
          {DESTINATIONS.map((d, i) => {
            const a = i * 1.9 + 0.6;
            const x = c + Math.cos(a) * d.orbit * scale, y = c + Math.sin(a) * d.orbit * scale;
            return (
              <g key={d.id} onClick={() => setSel(d.id)} style={{ cursor: 'pointer' }}>
                <circle cx={c} cy={c} r={d.orbit * scale} fill="none" stroke="#7aa0ff" strokeOpacity={0.18} />
                {d.kind === 'station'
                  ? <rect x={x - 7} y={y - 7} width={14} height={14} fill={hex(d.mapColor)} transform={`rotate(45 ${x} ${y})`} />
                  : <circle cx={x} cy={y} r={9} fill={hex(d.mapColor)} />}
                {sel === d.id && <circle cx={x} cy={y} r={15} fill="none" stroke="#58e0ff" strokeWidth={2} />}
                {here === d.id && <text x={x} y={y - 18} fill="#9aa5c8" fontSize={10} textAnchor="middle">you</text>}
                <text x={x} y={y + 24} fill="#e8ecf8" fontSize={11} textAnchor="middle">{d.name}</text>
              </g>
            );
          })}
        </svg>
        <h3>{p.name}</h3>
        <p className="hint">{p.description}{p.kind !== 'station' ? ` Gravity ${Math.round(p.gravityScale * 100)}%.` : ''}</p>
        {sel !== here && hud.mode === 'survival' && <p className="hint">Jump cost: {JUMP_FUEL} Energy Cells (you have {cells}).</p>}
        {msg && <p className="warn" role="alert">{msg}</p>}
        <div className="row">
          <button className="btn primary" onClick={() => { const e = game.travelTo(sel); if (e) setMsg(e); else if (sel === here) onClose(); }}>
            {sel === here ? `Return to ${p.name}` : `Jump to ${p.name}`}
          </button>
          <button className="btn" onClick={() => { game.descendFromOrbit(); onClose(); }}>Stay in this system</button>
        </div>
      </div>
    </div>
  );
}
