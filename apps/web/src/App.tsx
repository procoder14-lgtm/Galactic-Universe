import { useCallback, useEffect, useState } from 'react';
import type { ServerMessage } from '@galactic/shared';
import type { WorldSave } from '@galactic/game-core';
import type { Settings } from './game/Game';
import type { NetClient } from './game/net';
import { MainMenu } from './ui/MainMenu';
import { GameView } from './ui/GameView';
import { PwaStatus } from './ui/PwaStatus';
import { loadSettings, storeSettings } from './settings';
import { requestPersistence } from './storage/db';

export type Session =
  | { kind: 'single'; save: WorldSave }
  | { kind: 'multi'; client: NetClient; welcome: Extract<ServerMessage, { t: 'welcome' }>; room: string };

export function App() {
  const [settings, setSettings] = useState<Settings>(loadSettings);
  const [session, setSession] = useState<Session | null>(null);
  const [fatal, setFatal] = useState<string | null>(null);

  useEffect(() => { storeSettings(settings); }, [settings]);
  useEffect(() => {
    document.documentElement.style.setProperty('--ui-scale', String(settings.uiScale));
  }, [settings.uiScale]);
  useEffect(() => { void requestPersistence(); }, []);

  const quit = useCallback((msg?: string) => {
    setSession((s) => { if (s?.kind === 'multi') s.client.close(); return null; });
    if (msg) setFatal(msg);
  }, []);

  return (
    <>
      {session ? (
        <GameView key={session.kind === 'single' ? `${session.save.id}:${session.save.planet}` : session.room} session={session} settings={settings} onSettings={setSettings} onQuit={quit} onTravel={(save) => setSession({ kind: 'single', save })} />
      ) : (
        <MainMenu settings={settings} onSettings={setSettings} onStart={setSession} />
      )}
      {fatal && (
        <div className="modal-backdrop" role="alertdialog">
          <div className="panel narrow">
            <h2>Something went wrong</h2>
            <p>{fatal}</p>
            <button className="btn primary" onClick={() => setFatal(null)}>OK</button>
          </div>
        </div>
      )}
      <PwaStatus />
    </>
  );
}
