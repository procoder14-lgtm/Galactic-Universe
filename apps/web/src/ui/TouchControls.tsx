import { useEffect, useRef, useState } from 'react';
import type { Game } from '../game/Game';

/**
 * Touch layout: left virtual joystick, right-side drag to look, and action buttons.
 * Uses pointer events with per-pointer tracking so multiple fingers work at once.
 */
export function TouchControls({ game, mode, sensitivity, onInventory, onPause, online, piloting }: {
  game: Game; mode: 'survival' | 'creative'; sensitivity: number; onInventory: () => void; onPause: () => void; online?: boolean; piloting?: boolean;
}) {
  const stickRef = useRef<HTMLDivElement>(null);
  const [knob, setKnob] = useState({ x: 0, y: 0, active: false });
  const stickPointer = useRef<number | null>(null);
  const origin = useRef({ x: 0, y: 0 });
  const lookPointers = useRef(new Map<number, { x: number; y: number }>());

  useEffect(() => () => { game.input.joy.x = game.input.joy.y = 0; }, [game]);

  const R = 56;
  const onStickDown = (e: React.PointerEvent) => {
    e.preventDefault();
    game.audio.unlock();
    stickPointer.current = e.pointerId;
    (e.target as Element).setPointerCapture(e.pointerId);
    const rect = stickRef.current!.getBoundingClientRect();
    origin.current = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
    onStickMove(e);
  };
  const onStickMove = (e: React.PointerEvent) => {
    if (e.pointerId !== stickPointer.current) return;
    let dx = e.clientX - origin.current.x, dy = e.clientY - origin.current.y;
    const d = Math.hypot(dx, dy);
    if (d > R) { dx = (dx / d) * R; dy = (dy / d) * R; }
    setKnob({ x: dx, y: dy, active: true });
    game.input.joy.x = dx / R;
    game.input.joy.y = -dy / R;
  };
  const onStickUp = (e: React.PointerEvent) => {
    if (e.pointerId !== stickPointer.current) return;
    stickPointer.current = null;
    setKnob({ x: 0, y: 0, active: false });
    game.input.joy.x = game.input.joy.y = 0;
  };

  const onLookDown = (e: React.PointerEvent) => {
    game.audio.unlock();
    (e.target as Element).setPointerCapture(e.pointerId);
    lookPointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
  };
  const onLookMove = (e: React.PointerEvent) => {
    const p = lookPointers.current.get(e.pointerId);
    if (!p) return;
    game.input.lookDX += (e.clientX - p.x) * sensitivity * 1.4;
    game.input.lookDY += (e.clientY - p.y) * sensitivity * 1.4;
    p.x = e.clientX; p.y = e.clientY;
  };
  const onLookUp = (e: React.PointerEvent) => { lookPointers.current.delete(e.pointerId); };

  const hold = (on: () => void, off: () => void) => ({
    onPointerDown: (e: React.PointerEvent) => { e.preventDefault(); e.stopPropagation(); game.audio.unlock(); (e.target as Element).setPointerCapture(e.pointerId); on(); },
    onPointerUp: (e: React.PointerEvent) => { e.preventDefault(); off(); },
    onPointerCancel: () => off(),
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
  });
  const tap = (fn: () => void) => ({ onPointerDown: (e: React.PointerEvent) => { e.preventDefault(); e.stopPropagation(); game.audio.unlock(); fn(); } });

  return (
    <div className="touch">
      <div className="look-zone" onPointerDown={onLookDown} onPointerMove={onLookMove} onPointerUp={onLookUp} onPointerCancel={onLookUp} />
      <div className="stick-zone" onPointerDown={onStickDown} onPointerMove={onStickMove} onPointerUp={onStickUp} onPointerCancel={onStickUp}>
        <div className={`stick ${knob.active ? 'active' : ''}`} ref={stickRef}>
          <div className="knob" style={{ transform: `translate(${knob.x}px, ${knob.y}px)` }} />
        </div>
      </div>
      <div className="touch-top">
        <button className="tbtn small" aria-label="Pause" {...tap(onPause)}>❚❚</button>
        <button className="tbtn small" aria-label="Switch camera" {...tap(() => game.action('camera'))}>👁</button>
        <button className="tbtn small" aria-label="Inventory" {...tap(onInventory)}>🎒</button>
        <button className="tbtn small" aria-label="Suit Bay" {...tap(() => game.uiAction?.('suitbay'))}>⬢</button>
        {online && <button className="tbtn small" aria-label="Trade" {...tap(() => game.uiAction?.('trade'))}>⇄</button>}
      </div>
      <div className="touch-actions">
        <button className="tbtn mine" aria-label="Mine or attack" {...hold(() => { game.input.mining = true; game.input.pressed.add('attack'); }, () => { game.input.mining = false; })}>⛏</button>
        <button className="tbtn place" aria-label="Place or use" {...hold(() => { game.input.placing = true; game.input.pressed.add('use'); }, () => { game.input.placing = false; })}>▣</button>
        <button className="tbtn slide" aria-label="Slide" {...tap(() => game.input.pressed.add('slide'))}>⤵</button>
        <button className="tbtn jump" aria-label="Jump" {...hold(() => { game.input.jumpHeld = true; game.input.pressed.add('jump'); }, () => { game.input.jumpHeld = false; })}>⤒</button>
        {(mode === 'creative' || piloting) && (
          <button className="tbtn down" aria-label="Fly down" {...hold(() => { game.input.descend = true; }, () => { game.input.descend = false; })}>⤓</button>
        )}
      </div>
    </div>
  );
}
