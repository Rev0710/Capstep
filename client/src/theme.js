// Light, dark or follow the device. The choice is kept on this device only.
const KEY = 'capstep-theme';
const media = typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: dark)') : null;

export function getTheme() {
  try { const t = localStorage.getItem(KEY); return t === 'light' || t === 'dark' ? t : 'system'; } catch { return 'system'; }
}

function apply() {
  const choice = getTheme();
  const dark = choice === 'dark' || (choice === 'system' && !!media?.matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#08101c' : '#0e1f33');
}

export function setTheme(choice) {
  try { if (choice === 'system') localStorage.removeItem(KEY); else localStorage.setItem(KEY, choice); } catch { /* private mode */ }
  apply();
}

export function startTheme() {
  apply();
  media?.addEventListener?.('change', apply);
  // Another tab changed it.
  addEventListener('storage', (e) => { if (e.key === KEY) apply(); });
}
