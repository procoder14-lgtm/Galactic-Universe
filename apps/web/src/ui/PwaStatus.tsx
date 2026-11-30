import { useEffect, useState } from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';

/** Update prompt + offline indicator. Updates never apply mid-game without the player agreeing. */
export function PwaStatus() {
  const [online, setOnline] = useState(navigator.onLine);
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    offlineReady: [offlineReady, setOfflineReady],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(_url, reg) {
      // Check for updates hourly while the app is open.
      if (reg) setInterval(() => { if (navigator.onLine) void reg.update(); }, 60 * 60 * 1000);
    },
  });

  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off); };
  }, []);

  useEffect(() => {
    if (offlineReady) { const t = setTimeout(() => setOfflineReady(false), 4000); return () => clearTimeout(t); }
  }, [offlineReady, setOfflineReady]);

  return (
    <>
      {!online && <div className="offline-badge" role="status">● Offline — single-player still works</div>}
      {offlineReady && <div className="pwa-toast" role="status">Ready to play offline</div>}
      {needRefresh && (
        <div className="pwa-toast update" role="alertdialog" aria-label="Update available">
          <span>A new version of GALACTIC UNIVERSE is available.</span>
          <button className="btn primary small" onClick={() => updateServiceWorker(true)}>Update now</button>
          <button className="btn small" onClick={() => setNeedRefresh(false)}>Later</button>
        </div>
      )}
    </>
  );
}
