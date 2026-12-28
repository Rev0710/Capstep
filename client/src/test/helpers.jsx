import { vi } from 'vitest';

// Answers the app's /api calls. routes: { 'POST /auth/login': (body) => [status, json] }
export function fakeServer(routes) {
  const calls = [];
  vi.stubGlobal('fetch', vi.fn(async (url, init = {}) => {
    const key = `${init.method || 'GET'} ${String(url).replace(/^\/api/, '')}`;
    const body = init.body ? JSON.parse(init.body) : undefined;
    calls.push({ key, body, headers: init.headers });
    const handler = routes[key];
    const [status, json] = handler ? await handler(body) : [404, { error: 'We could not find that.' }];
    return new Response(JSON.stringify(json), { status, headers: { 'Content-Type': 'application/json' } });
  }));
  return calls;
}
