import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { Session } from '../App';
import { newWorldSave } from '@galactic/game-core';
import { Game, type Settings } from '../game/Game';
import { detectDevice } from '../game/quality';
import { saveWorld } from '../storage/db';
import { Hud } from './Hud';
import { InventoryPanel } from './InventoryPanel';
import { TouchControls } from './TouchControls';
import { SettingsPanel } from './SettingsPanel';
import { HelpPanel } from './HelpPanel';
import { NpcPanel } from './NpcPanel';
import { TradePanel } from './TradePanel';
import { StarMap } from './StarMap';
import { SuitBay } from './SuitBay';
import { OpsBoard } from './OpsBoard';
import type { WorldSave } from '@galactic/game-core';

const device = detectDevice();

export function GameView({ session, settings, onSettings, onQuit, onTravel }: {
  session: Session; settings: Settings; onSettings: (s: Settings) => void; onQuit: (msg?: string) => void; onTravel: (s: WorldSave) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [game, setGame] = useState<Game | null>(null);
  const [overlay, setOverlay] = useState<'none' | 'pause' | 'inventory' | 'settings' | 'help' | 'chat' | 'npc' | 'trade' | 'starmap' | 'suitbay' | 'ops'>('none');
  const [chatText, setChatText] = useState('');
  const [saveError, setSaveError] = useState<string | null>(null);
  const touch = settings.touchControls === 'on' || (settings.touchControls === 'auto' && device.touch);

  useEffect(() => {
    const canvas = canvasRef.current!;
    let g: Game;
    try {
      g = new Game(canvas, {
        save: session.kind === 'single' ? session.save : newWorldSave({ id: `mp:${session.room}`, name: session.room, seed: session.welcome.seed, planet: session.welcome.planet, mode: 'survival' }),
        settings,
        touch,
        net: session.kind === 'multi' ? { client: session.client, welcome: session.welcome } : undefined,
        onSave: (s) => { saveWorld(s).then(() => setSaveError(null)).catch((e) => setSaveError(`Saving failed: ${e?.message ?? e}. Free up storage or export a backup.`)); },
        onFatal: (m) => onQuit(m),
        onTravel: (s) => { saveWorld(s).then(() => onTravel(s)).catch((e) => setSaveError(`Could not save before the jump: ${e?.message ?? e}`)); },
      });
    } catch (e) {
      onQuit(`Could not start the 3D engine: ${(e as Error).message}. Your browser or device may not support WebGL 2.`);
      return;
    }
    g.start();
    setGame(g);
    return () => { g.saveNow(); g.dispose(); };
    // Game is created once per session; settings changes are pushed via updateSettings below.
  }, [session]);

  useEffect(() => { game?.updateSettings(settings); }, [game, settings]);

  useEffect(() => {
    if (!game) return;
    game.uiAction = (a) => {
      if (a === 'inventory') setOverlay((o) => (o === 'inventory' ? 'none' : 'inventory'));
      if (a === 'pause') setOverlay((o) => (o === 'none' ? 'pause' : 'none'));
      if (a === 'pause-open') setOverlay((o) => (o === 'none' ? 'pause' : o));
      if (a === 'close') setOverlay((o) => (o === 'pause' ? 'none' : o === 'settings' || o === 'help' ? 'pause' : 'none'));
      if (a === 'chat' && session.kind === 'multi') setOverlay('chat');
      if (a === 'help') setOverlay('help');
      if (a === 'npc') setOverlay('npc');
      if (a === 'starmap') setOverlay('starmap');
      if (a === 'suitbay') setOverlay((o) => (o === 'suitbay' ? 'none' : 'suitbay'));
      if (a === 'trade-incoming') setOverlay((o) => (o === 'none' ? 'trade' : o));
      if (a === 'trade' && session.kind === 'multi') setOverlay('trade');
    };
  }, [game, session.kind]);

  useEffect(() => {
    if (!game) return;
    const open = overlay !== 'none';
    if (overlay === 'pause') game.setPaused(true);
    else { game.setPaused(false); game.setUiOpen(open); }
  }, [game, overlay]);

  // iOS Safari ignores user-scalable=no: block pinch/double-tap zoom and rubber-band scrolling in game.
  useEffect(() => {
    const prevent = (e: Event) => e.preventDefault();
    const noMultiTouchScroll = (e: TouchEvent) => { if (!(e.target as HTMLElement).closest('.panel, .chat-input')) e.preventDefault(); };
    document.addEventListener('gesturestart', prevent);
    document.addEventListener('gesturechange', prevent);
    document.addEventListener('dblclick', prevent);
    document.addEventListener('touchmove', noMultiTouchScroll, { passive: false });
    return () => {
      document.removeEventListener('gesturestart', prevent);
      document.removeEventListener('gesturechange', prevent);
      document.removeEventListener('dblclick', prevent);
      document.removeEventListener('touchmove', noMultiTouchScroll);
    };
  }, []);

  // Close overlays with Escape (pause menu itself is opened by Escape via the game).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Escape' && overlay !== 'none' && overlay !== 'pause') { setOverlay('none'); e.stopPropagation(); }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [overlay]);

  const hudVersion = useSyncExternalStore(game?.subscribe ?? (() => () => {}), () => game?.hudVersion ?? 0);
  void hudVersion;
  const hud = game?.hud;

  const resume = () => { setOverlay('none'); game?.requestLock(); };
  const quit = () => { game?.saveNow(); onQuit(); };

  return (
    <div className={`game-root ${touch ? 'is-touch' : ''}`}>
      <canvas ref={canvasRef} className="game-canvas" onClick={() => { if (overlay === 'none') game?.requestLock(); }} />
      {game && hud && (
        <>
          {hud.loading && (
            <div className={`loading planet-${session.kind === 'single' ? session.save.planet : 'mp'}`}>
              <div className="loading-planet" aria-hidden><i /></div>
              <div className="loading-title">GALACTIC UNIVERSE</div>
              <h2>{session.kind === 'single' && session.save.ship?.boarded ? 'Dropping out of hyperspace…' : 'Entering atmosphere…'}</h2>
              <div className="progress"><div style={{ width: `${Math.round(hud.loadingProgress * 100)}%` }} /></div>
              <div className="loading-pct">{Math.round(hud.loadingProgress * 100)}%</div>
              <p className="hint">Generating terrain on {session.kind === 'single' ? session.save.name : `room “${session.room}”`}</p>
            </div>
          )}
          {!hud.loading && <Hud hud={hud} game={game} settings={settings} />}
          {hud.cinematic && (
            <div className="cinematic" onPointerDown={() => game.skipCinematic()} role="dialog" aria-label={`${hud.cinematic.title} — tap to skip`}>
              <div className="lbox lbox-top" /><div className="lbox lbox-bottom" />
              <div className="title-card" style={{ opacity: Math.min(1, hud.cinematic.k * 3) }}>
                <h2>{hud.cinematic.title}</h2><p>{hud.cinematic.subtitle}</p>
              </div>
              <span className="skip">Tap / click to skip</span>
            </div>
          )}
          {!hud.loading && touch && overlay === 'none' && !hud.dead && !hud.cinematic && (
            <TouchControls online={session.kind === 'multi'} piloting={!!hud.piloting} game={game} mode={hud.mode} sensitivity={settings.sensitivity} onInventory={() => setOverlay('inventory')} onPause={() => setOverlay('pause')} />
          )}
          {!hud.loading && !touch && overlay === 'none' && !hud.dead && document.pointerLockElement !== canvasRef.current && (
            <div className="click-to-play" onClick={() => game.requestLock()}>Click to play · Esc to pause · H for help</div>
          )}
          {session.kind === 'multi' && hud.chat.length > 0 && (
            <div className="chat-log" aria-live="polite">
              {hud.chat.slice(-6).map((c, i) => <div key={i}><b>{c.from}:</b> {c.text}</div>)}
            </div>
          )}
          {saveError && <div className="banner warn floating" role="alert">{saveError}</div>}

          {overlay === 'inventory' && <InventoryPanel hud={hud} game={game} onClose={() => setOverlay('none')} />}
          {overlay === 'ops' && (
            <div className="modal-backdrop" onPointerDown={(e) => { if (e.target === e.currentTarget) setOverlay('none'); }}>
              <div className="panel" role="dialog" aria-label="Operations">
                <div className="inv-head"><h2>Operations</h2><button className="btn small" onClick={() => setOverlay('none')} aria-label="Close">✕</button></div>
                <p className="hint">Optional missions via your suit uplink. You can keep exploring freely — operations never lock you in.</p>
                <OpsBoard game={game} hud={hud} onStarted={() => setOverlay('none')} />
              </div>
            </div>
          )}
          {overlay === 'suitbay' && <SuitBay hud={hud} game={game} onClose={() => setOverlay('none')} />}
          {overlay === 'starmap' && <StarMap hud={hud} game={game} onClose={() => setOverlay('none')} />}
          {overlay === 'trade' && <TradePanel hud={hud} game={game} onClose={() => setOverlay('none')} />}
          {overlay === 'npc' && <NpcPanel hud={hud} game={game} onClose={() => setOverlay('none')} />}
          {overlay === 'chat' && (
            <form className="chat-input" onSubmit={(e) => { e.preventDefault(); if (chatText.trim()) game.sendChat(chatText); setChatText(''); setOverlay('none'); }}>
              <input autoFocus maxLength={200} value={chatText} onChange={(e) => setChatText(e.target.value)} placeholder="Say something…" aria-label="Chat message" />
              <button className="btn primary small">Send</button>
            </form>
          )}
          {overlay === 'pause' && (
            <div className="modal-backdrop">
              <div className="panel narrow" role="dialog" aria-label="Paused">
                <h2>Paused</h2>
                <button className="btn primary big" onClick={resume}>Resume</button>
                {session.kind === 'single' ? (
                  <div className="mode-switch" role="radiogroup" aria-label="Game mode">
                    <span>Game mode</span>
                    {(['survival', 'creative'] as const).map((m) => (
                      <button key={m} role="radio" aria-checked={hud.mode === m} className={`btn small ${hud.mode === m ? 'primary' : ''}`} onClick={() => game.setMode(m)}>
                        {m === 'survival' ? '⛏ Survival' : '✦ Creative'}
                      </button>
                    ))}
                  </div>
                ) : <p className="hint small">Multiplayer servers are always Survival.</p>}
                <button className="btn" onClick={() => setOverlay('settings')}>Settings</button>
                <button className="btn" onClick={() => setOverlay('suitbay')}>Suit Bay</button>
                <button className="btn" onClick={() => setOverlay('ops')}>Operations{session.kind === 'multi' ? ' (squad)' : ''}</button>
                {session.kind === 'multi' && <button className="btn" onClick={() => setOverlay('trade')}>Trade with players</button>}
                <button className="btn" onClick={() => setOverlay('help')}>How to play</button>
                <button className="btn" onClick={quit}>{session.kind === 'single' ? 'Save & quit to menu' : 'Leave server'}</button>
                {session.kind === 'single' && <p className="hint small">The game also saves automatically every 30 seconds.</p>}
              </div>
            </div>
          )}
          {overlay === 'settings' && <div className="modal-backdrop"><SettingsPanel settings={settings} onChange={onSettings} onClose={() => setOverlay('pause')} status={{ level: hud.shaderLevel, reduced: hud.shaderReduced }} /></div>}
          {overlay === 'help' && <div className="modal-backdrop"><HelpPanel onClose={() => setOverlay('pause')} /></div>}
          {hud.dead && (
            <div className="modal-backdrop death">
              <div className="panel narrow" role="alertdialog">
                <h2>You were knocked out</h2>
                <p>Your suit's emergency beacon will return you to your landing site. You keep your inventory.</p>
                <button className="btn primary big" onClick={() => { game.respawn(); game.requestLock(); }}>Respawn</button>
                <button className="btn" onClick={quit}>Quit to menu</button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
