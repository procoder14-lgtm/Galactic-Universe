import { useEffect, useRef } from 'react';
import { blockDef } from '@galactic/shared';
import type { Game } from '../game/Game';

const R = 32;        // blocks shown in each direction
const PX = 3;        // canvas pixels per block
const SIZE = R * 2 * PX;

/**
 * Top-down minimap (north up) with a heading arrow, creature and player markers, and a compass strip.
 * The terrain layer is redrawn only when the player has moved a few blocks (it scans 4,096 columns);
 * the markers and heading update about 6 times a second. Pure 2D canvas: no WebGL cost.
 */
export function Minimap({ game }: { game: Game }) {
  const terrain = useRef<HTMLCanvasElement | null>(null);
  const view = useRef<HTMLCanvasElement>(null);
  const strip = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!terrain.current) { terrain.current = document.createElement('canvas'); terrain.current.width = terrain.current.height = SIZE; }
    let last = { x: 1e9, z: 1e9 };
    const draw = () => {
      const info = game.mapInfo();
      const cx = Math.floor(info.x), cz = Math.floor(info.z);
      const t = terrain.current!;
      if (Math.abs(cx - last.x) + Math.abs(cz - last.z) >= 3) {
        last = { x: cx, z: cz };
        const g = t.getContext('2d')!;
        const img = g.createImageData(SIZE, SIZE);
        const w = game.world;
        const baseY = w.surfaceY(cx, cz);
        for (let dz = -R; dz < R; dz++) for (let dx = -R; dx < R; dx++) {
          const x = cx + dx, z = cz + dz;
          const y = w.surfaceY(x, z);
          let r = 10, gg = 14, b = 24;
          if (y > 0) {
            const hex = blockDef(w.getBlock(x, y - 1, z)).top;
            // Relief shading: brighter on higher ground, plus a north-west light on slopes.
            const slope = y - w.surfaceY(x - 1, z - 1);
            const k = Math.max(0.45, Math.min(1.35, 0.9 + (y - baseY) * 0.012 + slope * 0.08));
            r = Math.min(255, ((hex >> 16) & 255) * k); gg = Math.min(255, ((hex >> 8) & 255) * k); b = Math.min(255, (hex & 255) * k);
          }
          for (let py = 0; py < PX; py++) for (let px = 0; px < PX; px++) {
            const i = (((dz + R) * PX + py) * SIZE + (dx + R) * PX + px) * 4;
            img.data[i] = r; img.data[i + 1] = gg; img.data[i + 2] = b; img.data[i + 3] = 255;
          }
        }
        g.putImageData(img, 0, 0);
      }
      const c = view.current;
      if (c) {
        const g = c.getContext('2d')!;
        g.clearRect(0, 0, SIZE, SIZE);
        g.save();
        g.beginPath(); g.arc(SIZE / 2, SIZE / 2, SIZE / 2 - 1, 0, Math.PI * 2); g.clip();
        // Sub-block scroll so the map glides between terrain redraws.
        g.drawImage(t, (last.x - info.x) * PX + PX / 2, (last.z - info.z) * PX + PX / 2);
        const col = { foe: '#ff4a4a', pet: '#5aff8a', animal: '#f0e6c0', player: '#5ad8ff' };
        for (const m of info.marks) {
          const mx = SIZE / 2 + (m.x - info.x) * PX, my = SIZE / 2 + (m.z - info.z) * PX;
          if (Math.hypot(mx - SIZE / 2, my - SIZE / 2) > SIZE / 2 - 4) continue;
          g.fillStyle = col[m.k]; g.strokeStyle = '#000a'; g.lineWidth = 1;
          g.beginPath(); g.arc(mx, my, m.k === 'player' ? 3.5 : 2.6, 0, Math.PI * 2); g.fill(); g.stroke();
        }
        // Player arrow (yaw 0 = looking toward −Z = north).
        g.translate(SIZE / 2, SIZE / 2); g.rotate(-info.yaw);
        g.fillStyle = '#ffffff'; g.strokeStyle = '#06101e'; g.lineWidth = 1.5;
        g.beginPath(); g.moveTo(0, -8); g.lineTo(5.5, 6); g.lineTo(0, 3); g.lineTo(-5.5, 6); g.closePath(); g.fill(); g.stroke();
        g.restore();
      }
      if (strip.current) {
        // Heading in degrees clockwise from north; the strip slides so the current heading sits under the tick.
        const deg = ((-info.yaw * 180) / Math.PI % 360 + 360) % 360;
        strip.current.style.transform = `translateX(${-deg * 2}px)`;
      }
    };
    draw();
    const id = window.setInterval(draw, 160);
    return () => window.clearInterval(id);
  }, [game]);
  const marks = [];
  for (let d = -180; d <= 540; d += 15) {
    const n = ((d % 360) + 360) % 360;
    const label = n === 0 ? 'N' : n === 90 ? 'E' : n === 180 ? 'S' : n === 270 ? 'W' : n % 45 === 0 ? '·' : '';
    marks.push(<span key={d} className={label.length === 1 && label !== '·' ? 'major' : ''} style={{ left: `${d * 2}px` }}>{label || '|'}</span>);
  }
  return (
    <>
      <div className="compass" aria-hidden><div className="compass-strip" ref={strip}>{marks}</div><i /></div>
      <div className="minimap" aria-label="Minimap">
        <canvas ref={view} width={SIZE} height={SIZE} />
        <b className="mm-n">N</b>
      </div>
    </>
  );
}
