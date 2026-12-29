import { afterEach, beforeEach, expect, test, vi } from 'vitest';

vi.mock('./api.js', () => ({ api: { get: vi.fn(), post: vi.fn() } }));
const { api } = await import('./api.js');
const { pushState, turnOn, turnOff, deviceName } = await import('./push.js');

const KEY = 'BElC9zbFbsKFOezOt9HZnHmlmqAHd3HuHG4uLkdB0FcQ2vNlR8UnqBYb7ZcXqkE5bS0fdl5n6Q3a0r1bLX5U2iQ';
let sub;
function fakeBrowser({ permission = 'default', ask = 'granted', worker = true } = {}) {
  sub = null;
  const reg = { pushManager: {
    getSubscription: async () => sub,
    subscribe: vi.fn(async () => { sub = { endpoint: 'https://push.example.com/abc', options: {}, toJSON: () => ({ endpoint: 'https://push.example.com/abc', keys: { p256dh: 'p', auth: 'a' } }), unsubscribe: vi.fn(async () => { sub = null; }) }; return sub; }),
  } };
  globalThis.Notification = { permission, requestPermission: vi.fn(async () => { Notification.permission = ask; return ask; }) };
  window.PushManager = function PushManager() {};
  Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: { getRegistration: async () => (worker ? reg : undefined), ready: new Promise(() => {}) } });
  return reg;
}
beforeEach(() => { api.get.mockResolvedValue({ ready: true, key: KEY }); api.post.mockResolvedValue({ ok: true }); });
afterEach(() => vi.clearAllMocks());

test('turns push on for this device and sends the subscription to the server', async () => {
  const reg = fakeBrowser();
  expect((await pushState()).state).toBe('off');
  expect(await turnOn()).toBe('on');
  expect(reg.pushManager.subscribe).toHaveBeenCalledWith(expect.objectContaining({ userVisibleOnly: true }));
  expect(api.post).toHaveBeenCalledWith('/push/subscribe', { endpoint: 'https://push.example.com/abc', keys: { p256dh: 'p', auth: 'a' }, device: deviceName() });
  expect((await pushState()).state).toBe('on');
  expect(await turnOff()).toBe('off');
  expect(api.post).toHaveBeenCalledWith('/push/unsubscribe', { endpoint: 'https://push.example.com/abc' });
  expect((await pushState()).state).toBe('off');
});

test('says why push cannot be turned on', async () => {
  fakeBrowser({ ask: 'denied' });
  expect(await turnOn()).toBe('blocked');
  expect(api.post).not.toHaveBeenCalled();
  fakeBrowser({ permission: 'denied' });
  expect((await pushState()).state).toBe('blocked');
  fakeBrowser();
  api.get.mockResolvedValue({ ready: false, key: '' });
  expect((await pushState()).state).toBe('unavailable');
});
