// Push notifications on this device: check, turn on, turn off.
import { api } from './api.js';

const toBytes = (base64) => {
  const s = (base64 + '='.repeat((4 - (base64.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/');
  return Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
};
const isIos = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const installed = () => window.matchMedia?.('(display-mode: standalone)').matches || navigator.standalone === true;

export function deviceName() {
  const ua = navigator.userAgent;
  const browser = /Edg\//.test(ua) ? 'Edge' : /OPR\//.test(ua) ? 'Opera' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : 'Browser';
  const os = /Android/.test(ua) ? 'Android' : isIos() ? 'iPhone or iPad' : /Windows/.test(ua) ? 'Windows' : /Mac OS/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux' : '';
  return os ? `${browser} on ${os}` : browser;
}

// On a first visit the worker may still be starting, so wait a few seconds for it.
async function registration() {
  if (!('serviceWorker' in navigator)) return null;
  const now = await navigator.serviceWorker.getRegistration();
  if (now) return now;
  return Promise.race([navigator.serviceWorker.ready, new Promise((ok) => setTimeout(() => ok(null), 4000))]);
}

// state: 'unsupported', 'install' (iPhone: add to Home Screen first), 'unavailable' (server not set up),
// 'blocked' (the person said no in the browser), 'off' or 'on'.
export async function pushState() {
  if (isIos() && !installed()) return { state: 'install' };
  if (!('PushManager' in window) || !('Notification' in window)) return { state: 'unsupported' };
  const reg = await registration();
  if (!reg) return { state: 'unsupported' };
  const server = await api.get('/push').catch(() => ({ ready: false }));
  if (!server.ready || !server.key) return { state: 'unavailable' };
  if (Notification.permission === 'denied') return { state: 'blocked' };
  const sub = await reg.pushManager.getSubscription();
  return { state: sub && Notification.permission === 'granted' ? 'on' : 'off', key: server.key };
}

export async function turnOn() {
  const { state, key } = await pushState();
  if (state !== 'off' && state !== 'on') return state;
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') return permission === 'denied' ? 'blocked' : 'off';
  const reg = await registration();
  let sub = await reg.pushManager.getSubscription();
  // A subscription made with an old server key does not work anymore.
  if (sub && sub.options?.applicationServerKey) {
    const old = btoa(String.fromCharCode(...new Uint8Array(sub.options.applicationServerKey))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    if (old !== key.replace(/=+$/, '')) { await sub.unsubscribe(); sub = null; }
  }
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: toBytes(key) });
  const { endpoint, keys } = sub.toJSON();
  await api.post('/push/subscribe', { endpoint, keys, device: deviceName() });
  return 'on';
}

export async function turnOff() {
  const reg = await registration();
  const sub = await reg?.pushManager.getSubscription();
  if (sub) {
    await api.post('/push/unsubscribe', { endpoint: sub.endpoint }).catch(() => {});
    await sub.unsubscribe();
  }
  return 'off';
}
