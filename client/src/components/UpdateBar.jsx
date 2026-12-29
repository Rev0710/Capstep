import { useEffect, useState } from 'react';
import { registerSW } from 'virtual:pwa-register';

let started = false;
const CHECK_EVERY = 30 * 60_000; // look for a new version every 30 minutes while the tab is open

// Capstep keeps itself on the device so it opens fast and works offline. When a new version is
// published, this bar asks to refresh. It never reloads by itself, so nobody loses a note they are typing.
export default function UpdateBar() {
  const [apply, setApply] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (started || !('serviceWorker' in navigator)) return;
    started = true;
    const updateSW = registerSW({
      onNeedRefresh: () => setApply(() => updateSW),
      onRegisteredSW: (_url, reg) => {
        if (!reg) return;
        const check = () => { if (document.visibilityState === 'visible' && navigator.onLine) reg.update().catch(() => {}); };
        setInterval(check, CHECK_EVERY);
        document.addEventListener('visibilitychange', check);
      },
    });
  }, []);
  if (!apply) return null;
  return (
    <div className="update-bar" role="status">
      <span><b>Capstep was updated.</b> Refresh to get the latest version. Save anything you are typing first.</span>
      <div className="row">
        <button className="btn small" disabled={busy} onClick={() => { setBusy(true); apply(true); setTimeout(() => location.reload(), 3000); }}>{busy ? 'Refreshing…' : 'Refresh'}</button>
        <button className="link" onClick={() => setApply(null)}>Later</button>
      </div>
    </div>
  );
}
