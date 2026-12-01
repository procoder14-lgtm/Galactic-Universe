import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { PLANET_LIST, type PlanetId, type ServerMessage } from '@galactic/shared';
import { newWorldSave, seedFromString, type GameMode } from '@galactic/game-core';
import type { Session } from '../App';
import type { Settings } from '../game/Game';
import { NetClient, defaultServerUrl } from '../game/net';
import { api, loadSession, storeSession, type Friend, type Session as AccountSession } from '../game/api';
import { detectDevice } from '../game/quality';
import {
  deleteWorld, exportWorldFile, importWorldFile, listWorlds, loadWorld, storageInfo, type WorldSummary,
} from '../storage/db';
import { SettingsPanel } from './SettingsPanel';
import { HelpPanel } from './HelpPanel';
import { TitleScreen } from './TitleScreen';

const Codex = lazy(() => import('./codex/Codex'));

type View = 'title' | 'codex' | 'home' | 'new' | 'worlds' | 'multi' | 'settings' | 'help' | 'skins' | 'credits' | 'quit';
const device = detectDevice();
const isStandalone = window.matchMedia?.('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone;

function fmtBytes(n: number) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 ** 2) return `${(n / 1024).toFixed(1)} KB`;
  if (n < 1024 ** 3) return `${(n / 1024 ** 2).toFixed(1)} MB`;
  return `${(n / 1024 ** 3).toFixed(1)} GB`;
}

export function MainMenu({ settings, onSettings, onStart }: { settings: Settings; onSettings: (s: Settings) => void; onStart: (s: Session) => void }) {
  const [view, setView] = useState<View>('title');
  const [worlds, setWorlds] = useState<WorldSummary[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<WorldSummary | null>(null);
  const [storage, setStorage] = useState<Awaited<ReturnType<typeof storageInfo>>>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const refresh = () => {
    listWorlds().then(setWorlds).catch((e) => setError(`Could not read saved worlds: ${e.message}`));
    storageInfo().then(setStorage).catch(() => {});
  };
  useEffect(refresh, []);

  const play = async (id: string) => {
    try {
      const w = await loadWorld(id);
      if (!w) throw new Error('World not found');
      onStart({ kind: 'single', save: w });
    } catch (e) {
      setError(`Could not load world: ${(e as Error).message}`);
    }
  };

  if (view === 'codex') {
    return (
      <Suspense fallback={<div className="codex cx-loading" role="status">Opening the Galactic Codex…</div>}>
        <Codex quality={settings.quality} onClose={() => setView('title')} />
      </Suspense>
    );
  }
  if (view === 'title') {
    return <TitleScreen serverUrl={settings.serverUrl} onAction={(a) => setView(a === 'play' ? 'home' : a)} />;
  }
  const back = () => setView('title');

  return (
    <div className="menu with-art">
      <div className="menu-art" aria-hidden />
      <header className="title compact">
        <h1>GALACTIC <span>UNIVERSE</span></h1>
      </header>

      {error && <div className="banner warn" role="alert">{error} <button className="link" onClick={() => setError(null)}>Dismiss</button></div>}
      {!device.webgl2 && <div className="banner warn">Your browser does not support WebGL 2, which the game needs. Try the latest Safari, Chrome, Edge or Firefox.</div>}

      {view === 'home' && (
        <nav className="menu-buttons">
          {worlds[0] && <button className="btn primary big" onClick={() => play(worlds[0].id)}>Continue “{worlds[0].name}”</button>}
          <button className={`btn big ${worlds[0] ? '' : 'primary'}`} onClick={() => setView('new')}>New World</button>
          <button className="btn" onClick={() => { refresh(); setView('worlds'); }} disabled={!worlds.length}>Your Worlds ({worlds.length})</button>
          <button className="btn" onClick={() => setView('multi')}>Multiplayer</button>
          <div className="row">
            <button className="btn" onClick={() => setView('settings')}>Settings</button>
            <button className="btn" onClick={() => setView('help')}>How to play</button>
          </div>
          {device.iPadOrIPhone && !isStandalone && (
            <p className="hint install">Install on iPad/iPhone: tap <b>Share</b> → <b>Add to Home Screen</b> → <b>Add</b>. It then opens full-screen and works offline.</p>
          )}
          <button className="btn" onClick={back}>‹ Title screen</button>
          <p className="hint small">v{__APP_VERSION__} · Saves stay on this device{storage ? ` · ${fmtBytes(storage.usage)} used${storage.persisted ? ' · protected storage' : ''}` : ''}</p>
        </nav>
      )}

      {view === 'new' && <NewWorld onBack={() => setView('home')} onCreate={(save) => onStart({ kind: 'single', save })} />}

      {view === 'worlds' && (
        <div className="panel">
          <h2>Your Worlds</h2>
          <ul className="world-list">
            {worlds.map((w) => (
              <li key={w.id}>
                <div>
                  <b>{w.name}</b>
                  <span className="hint">{PLANET_LIST.find((p) => p.id === w.planet)?.name} · {w.mode} · {Math.round(w.playTime / 60000)} min · ~{fmtBytes(w.sizeBytes)} · {new Date(w.updatedAt).toLocaleString()}</span>
                </div>
                <div className="row">
                  <button className="btn primary small" onClick={() => play(w.id)}>Play</button>
                  <button className="btn small" onClick={async () => { const s = await loadWorld(w.id); if (s) exportWorldFile(s); }} title="Download a backup file">Export</button>
                  <button className="btn small danger" onClick={() => setConfirmDelete(w)}>Delete</button>
                </div>
              </li>
            ))}
          </ul>
          <div className="row">
            <button className="btn" onClick={() => fileRef.current?.click()}>Import backup…</button>
            <button className="btn" onClick={() => setView('home')}>Back</button>
          </div>
          {storage && <p className="hint small">Storage: {fmtBytes(storage.usage)} of {fmtBytes(storage.quota)} available to this site. Terrain is regenerated from the seed, so worlds stay small. Export backups regularly — clearing Safari website data deletes local saves.</p>}
        </div>
      )}
      <input ref={fileRef} type="file" accept=".json,application/json" hidden onChange={async (e) => {
        const f = e.target.files?.[0];
        e.target.value = '';
        if (!f) return;
        try { await importWorldFile(f); refresh(); } catch (err) { setError(`Import failed: ${(err as Error).message}`); }
      }} />

      {view === 'multi' && <Multiplayer settings={settings} onSettings={onSettings} onBack={back} onStart={onStart} />}
      {view === 'settings' && <SettingsPanel settings={settings} onChange={onSettings} onClose={back} />}
      {view === 'skins' && (
        <div className="panel narrow">
          <h2>Skins</h2>
          <label className="field">Explorer name (shown above you in multiplayer)
            <input value={settings.name} maxLength={20} onChange={(e) => onSettings({ ...settings, name: e.target.value })} /></label>
          <p className="hint">Your suit, colours, helmet and visor are customised in the <b>Suit Bay</b> once you are in a world:
            press <b>G</b> (or the Suit Bay button on touch screens). You unlock more suits and colours by ranking up.</p>
          <div className="row"><button className="btn primary" onClick={() => setView('home')}>Play</button><button className="btn" onClick={back}>Back</button></div>
        </div>
      )}
      {view === 'credits' && (
        <div className="panel narrow credits">
          <h2>Credits</h2>
          <p><b>GALACTIC UNIVERSE</b>: an original voxel sandbox among the stars.</p>
          <p className="hint">Title art supplied by the game's creator. All in-game textures, models, creatures, ships, sounds and music are generated in code and original to this game.</p>
          <p className="hint">Built with free and open-source software: Three.js, React, Vite, Workbox, ws, PostgreSQL, TypeScript and Vitest/Playwright (MIT, Apache-2.0 and PostgreSQL licences).</p>
          <div className="row"><button className="btn" onClick={back}>Back</button></div>
        </div>
      )}
      {view === 'quit' && (
        <div className="panel narrow">
          <h2>Thanks for playing!</h2>
          <p className="hint">Your worlds are saved on this device. You can close this tab or app now, or go back to the title screen.</p>
          <div className="row"><button className="btn primary" onClick={back}>Back to title</button></div>
        </div>
      )}
      {view === 'help' && <HelpPanel onClose={back} />}

      {confirmDelete && (
        <div className="modal-backdrop">
          <div className="panel narrow" role="alertdialog" aria-label="Confirm delete">
            <h2>Delete “{confirmDelete.name}”?</h2>
            <p>This permanently removes the world from this device. Consider exporting a backup first.</p>
            <div className="row">
              <button className="btn danger" onClick={async () => { await deleteWorld(confirmDelete.id); setConfirmDelete(null); refresh(); }}>Delete forever</button>
              <button className="btn primary" onClick={() => setConfirmDelete(null)}>Keep it</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function NewWorld({ onBack, onCreate }: { onBack: () => void; onCreate: (s: ReturnType<typeof newWorldSave>) => void }) {
  const [name, setName] = useState('New World');
  const [seed, setSeed] = useState('');
  const [planet, setPlanet] = useState<PlanetId>('verdania');
  const [mode, setMode] = useState<GameMode>('survival');
  return (
    <form className="panel" onSubmit={(e) => {
      e.preventDefault();
      const s = seed.trim() ? seedFromString(seed) : (Math.random() * 2 ** 31) | 0;
      onCreate(newWorldSave({ id: crypto.randomUUID?.() ?? String(Date.now()), name: name.trim().slice(0, 40) || 'New World', seed: s, planet, mode }));
    }}>
      <h2>New World</h2>
      <label className="field">World name<input value={name} maxLength={40} onChange={(e) => setName(e.target.value)} /></label>
      <label className="field">Seed (optional)<input value={seed} placeholder="random" maxLength={32} onChange={(e) => setSeed(e.target.value)} /></label>
      <div className="field">Starting planet
        <div className="planet-grid">
          {PLANET_LIST.map((p) => (
            <button type="button" key={p.id} className={`planet ${planet === p.id ? 'on' : ''}`} onClick={() => setPlanet(p.id)} aria-pressed={planet === p.id}>
              <span className="swatch" style={{ background: `linear-gradient(#${p.sky.toString(16).padStart(6, '0')}, #${(p.id === 'verdania' ? 0x5fa83a : p.id === 'rubra' ? 0xc8693a : p.id === 'glacius' ? 0xf2f6fa : p.id === 'pyra' ? 0xe0502a : p.id === 'thalassa' ? 0x2ab8c8 : 0x8a4fd0).toString(16)})` }} />
              <b>{p.name}</b><small>{p.description}</small><small>Gravity {Math.round(p.gravityScale * 100)}%</small>
            </button>
          ))}
        </div>
      </div>
      <div className="field">Mode
        <div className="seg">
          <button type="button" className={mode === 'survival' ? 'on' : ''} onClick={() => setMode('survival')}>Survival</button>
          <button type="button" className={mode === 'creative' ? 'on' : ''} onClick={() => setMode('creative')}>Creative</button>
        </div>
        <p className="hint">{mode === 'survival' ? 'Gather resources, craft tools, manage health, hunger and stamina.' : 'Unlimited blocks, flight (double-tap jump), no damage.'}</p>
      </div>
      <div className="row">
        <button className="btn primary" type="submit">Create &amp; Play</button>
        <button className="btn" type="button" onClick={onBack}>Back</button>
      </div>
    </form>
  );
}

function Multiplayer({ settings, onSettings, onBack, onStart }: { settings: Settings; onSettings: (s: Settings) => void; onBack: () => void; onStart: (s: Session) => void }) {
  const url = settings.serverUrl || defaultServerUrl();
  const [room, setRoom] = useState('lobby');
  const [status, setStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [account, setAccount] = useState<AccountSession | null>(() => loadSession(url));
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [form, setForm] = useState({ name: '', password: '' });
  const [friends, setFriends] = useState<Friend[]>([]);
  const [friendName, setFriendName] = useState('');

  const refreshFriends = (s = account) => {
    if (!s || !navigator.onLine) return;
    api.friends(s).then((r) => setFriends(r.friends)).catch((e: Error) => {
      if (/log in/i.test(e.message)) { storeSession(null); setAccount(null); }
    });
  };
  useEffect(() => { setAccount(loadSession(url)); }, [url]);
  useEffect(() => {
    refreshFriends();
    const t = setInterval(() => refreshFriends(), 15000);
    return () => clearInterval(t);
  }, [account]);

  const connect = (roomName = room) => {
    if (!navigator.onLine) { setStatus('You are offline. Multiplayer needs an internet connection.'); return; }
    setBusy(true);
    setStatus('Connecting… (a sleeping free server can take up to a minute to wake)');
    const client = new NetClient(url, account?.name ?? settings.name, roomName, account?.token);
    const timeout = setTimeout(() => { client.close(); setBusy(false); setStatus('Could not reach the server. It may be waking up — wait 30–60 s and try again.'); }, 70000);
    client.onStatus = (s, d) => { if (s === 'error') { clearTimeout(timeout); setBusy(false); setStatus(d ?? 'Connection failed'); } };
    client.onMessage = (m: ServerMessage) => {
      if (m.t === 'welcome') { clearTimeout(timeout); onStart({ kind: 'multi', client, welcome: m, room: roomName }); }
      if (m.t === 'error') { clearTimeout(timeout); setBusy(false); setStatus(m.message); client.close(); }
    };
    client.connect();
  };

  const submitAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatus(authMode === 'login' ? 'Logging in…' : 'Creating account…');
    try {
      const r = authMode === 'login' ? await api.login(url, form.name, form.password) : await api.register(url, form.name, form.password);
      const s = { token: r.token, name: r.account.name, server: url };
      storeSession(s);
      setAccount(s);
      setForm({ name: '', password: '' });
      setStatus(`Signed in as ${r.account.name}. Your progress in each room is saved on the server.`);
    } catch (err) {
      setStatus((err as Error).message === 'Failed to fetch' ? 'Could not reach the server.' : (err as Error).message);
    }
  };

  return (
    <div className="panel">
      <h2>Multiplayer</h2>
      <p className="hint">Join a shared world with up to 8 players. The server decides every block change, so worlds stay fair. Multiplayer needs an internet connection.</p>
      <label className="field">Server<input value={settings.serverUrl} placeholder={defaultServerUrl()} onChange={(e) => onSettings({ ...settings, serverUrl: e.target.value.trim() })} /></label>

      <fieldset>
        <legend>Account</legend>
        {account ? (
          <div className="row">
            <span>Signed in as <b>{account.name}</b></span>
            <button className="btn small" onClick={() => { api.logout(account).catch(() => {}); storeSession(null); setAccount(null); setFriends([]); }}>Log out</button>
          </div>
        ) : (
          <form onSubmit={submitAuth}>
            <div className="seg">
              <button type="button" className={authMode === 'login' ? 'on' : ''} onClick={() => setAuthMode('login')}>Log in</button>
              <button type="button" className={authMode === 'register' ? 'on' : ''} onClick={() => setAuthMode('register')}>Create account</button>
            </div>
            <label className="field">Player name<input autoComplete="username" value={form.name} maxLength={16} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
            <label className="field">Password (8+ characters)<input type="password" autoComplete={authMode === 'login' ? 'current-password' : 'new-password'} value={form.password} maxLength={128} onChange={(e) => setForm({ ...form, password: e.target.value })} /></label>
            <button className="btn primary small" type="submit">{authMode === 'login' ? 'Log in' : 'Create free account'}</button>
            <p className="hint small">Without an account you play as a guest: your inventory is not kept after the server restarts.</p>
          </form>
        )}
      </fieldset>

      {account && (
        <fieldset>
          <legend>Friends</legend>
          {friends.length === 0 && <p className="hint">No friends yet — add someone by their player name.</p>}
          <ul className="world-list">
            {friends.map((f) => (
              <li key={f.id}>
                <div><b>{f.name}</b><span className="hint">{f.status === 'friends' ? (f.room ? `Online in “${f.room}”` : 'Offline') : f.status === 'incoming' ? 'Wants to be your friend' : 'Request sent'}</span></div>
                <div className="row">
                  {f.status === 'friends' && f.room && <button className="btn primary small" disabled={busy} onClick={() => { setRoom(f.room!); connect(f.room!); }}>Join</button>}
                  {f.status === 'incoming' && <button className="btn primary small" onClick={() => api.addFriend(account, f.name).then(() => refreshFriends())}>Accept</button>}
                  <button className="btn small" onClick={() => api.removeFriend(account, f.id).then(() => refreshFriends())}>{f.status === 'incoming' ? 'Decline' : 'Remove'}</button>
                </div>
              </li>
            ))}
          </ul>
          <form className="row" onSubmit={(e) => { e.preventDefault(); api.addFriend(account, friendName).then((r) => { setStatus(r.status === 'friends' ? 'You are now friends!' : 'Friend request sent.'); setFriendName(''); refreshFriends(); }).catch((err: Error) => setStatus(err.message)); }}>
            <input className="inline-input" placeholder="Player name" value={friendName} maxLength={16} onChange={(e) => setFriendName(e.target.value)} aria-label="Friend's player name" />
            <button className="btn small" type="submit" disabled={!friendName.trim()}>Add friend</button>
          </form>
        </fieldset>
      )}

      {!account && <label className="field">Guest name<input value={settings.name} maxLength={16} onChange={(e) => onSettings({ ...settings, name: e.target.value })} /></label>}
      <label className="field">Room<input value={room} maxLength={24} onChange={(e) => setRoom(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''))} /></label>
      {status && <p className="hint" role="status">{status}</p>}
      <div className="row">
        <button className="btn primary" disabled={busy} onClick={() => connect()}>Join room</button>
        <button className="btn" onClick={onBack}>Back</button>
      </div>
    </div>
  );
}
