import { useEffect, useState } from 'react';
import { defaultServerUrl } from '../game/net';

/**
 * Title screen: the project's key art (apps/web/public/art/title.webp, 1672×941) with real, working buttons laid
 * exactly over the painted ones. The art is scaled to cover the screen around its centre, and every overlay is
 * positioned in percentages of the art, so the buttons stay on their painted counterparts at any screen size.
 * The painted button labels are the visuals; the real buttons carry the same text for screen readers and keyboard.
 */
const W = 1672, H = 941;
const box = (x0: number, y0: number, x1: number, y1: number) => ({
  left: `${(x0 / W) * 100}%`, top: `${(y0 / H) * 100}%`, width: `${((x1 - x0) / W) * 100}%`, height: `${((y1 - y0) / H) * 100}%`,
});
const BUTTONS = [
  { id: 'play', label: 'Play', rect: box(641, 400, 1034, 477), primary: true },
  { id: 'multi', label: 'Multiplayer', rect: box(667, 492, 1007, 546) },
  { id: 'settings', label: 'Settings', rect: box(667, 560, 1007, 613) },
  { id: 'skins', label: 'Skins', rect: box(667, 626, 1007, 679) },
  { id: 'credits', label: 'Credits', rect: box(667, 691, 1007, 744) },
  { id: 'quit', label: 'Quit', rect: box(667, 757, 1007, 810) },
] as const;
export type TitleAction = (typeof BUTTONS)[number]['id'];

/** Live player count from the multiplayer server's /health endpoint (no made-up numbers). */
function useOnline(serverUrl: string) {
  const [state, setState] = useState<{ ok: boolean; players: number } | null>(null);
  useEffect(() => {
    let dead = false;
    const http = (serverUrl || defaultServerUrl()).replace(/^ws/, 'http').replace(/\/ws\/?$/, '') + '/health';
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 8000);
    fetch(http, { signal: ctl.signal }).then((r) => r.json()).then((j) => { if (!dead) setState({ ok: !!j.ok, players: Number(j.players) || 0 }); })
      .catch(() => { if (!dead) setState({ ok: false, players: 0 }); }).finally(() => clearTimeout(t));
    return () => { dead = true; ctl.abort(); };
  }, [serverUrl]);
  return state;
}

export function TitleScreen({ onAction, serverUrl }: { onAction: (a: TitleAction) => void; serverUrl: string }) {
  const online = useOnline(serverUrl);
  const status = online === null ? 'Checking servers…' : online.ok ? `Online: ${online.players.toLocaleString()}` : navigator.onLine ? 'Servers asleep' : 'No connection';
  const dot = online?.ok ? 'ok' : online === null ? 'wait' : 'off';
  return (
    <div className="title-screen">
      <div className="title-stage">
        <img className="title-art" src="/art/title.webp" alt="" draggable={false} />
        <h1 className="sr-only">Galactic Universe</h1>
        <nav aria-label="Main menu">
          {BUTTONS.map((b) => (
            <button key={b.id} className={`title-btn ${'primary' in b ? 'primary' : ''}`} style={b.rect} onClick={() => onAction(b.id)}>
              <span className="sr-only">{b.label}</span>
            </button>
          ))}
        </nav>
        <span className="title-version">v{__APP_VERSION__}</span>
        <div className="title-online" style={box(1461, 878, 1652, 921)} role="status" title="Players on the multiplayer server right now"><i className={dot} />{status}</div>
      </div>
      <div className="title-online pinned" aria-hidden><i className={dot} />{status}</div>
    </div>
  );
}
