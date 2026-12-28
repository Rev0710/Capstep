import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { api, due } from './api.js';
import { fakeServer } from './test/helpers.jsx';

describe('due dates', () => {
  beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date(2026, 11, 29, 12)); });
  afterEach(() => vi.useRealTimers());

  test('an open task is late only after its due date', () => {
    expect(due({ dueDate: '2026-12-28', status: 'open' })).toEqual({ late: true, days: -1, finished: false });
    expect(due({ dueDate: '2026-12-29', status: 'open' })).toEqual({ late: false, days: 0, finished: false });
    expect(due({ dueDate: '2027-01-05', status: 'open' }).days).toBe(7);
  });
  test('a finished task is late when it was finished after the due date', () => {
    expect(due({ dueDate: '2026-12-20', status: 'done', completedAt: new Date(2026, 11, 19, 9).toISOString() })).toMatchObject({ late: false, finished: true });
    expect(due({ dueDate: '2026-12-20', status: 'done', completedAt: new Date(2026, 11, 22, 9).toISOString() })).toMatchObject({ late: true, finished: true });
  });
  test('a task without a due date has no due info', () => expect(due({ status: 'open' })).toBeNull());
});

describe('api', () => {
  test('sends the X-Capstep header and turns server errors into clear sentences', async () => {
    const calls = fakeServer({ 'POST /auth/login': () => [401, { error: 'The email or password is not correct.' }] });
    await expect(api.post('/auth/login', { email: 'a@gmail.com', password: 'x' })).rejects.toMatchObject({ status: 401, message: 'The email or password is not correct.' });
    expect(calls[0].headers['X-Capstep']).toBe('1');
  });
  test('a network failure says to check the connection', async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new TypeError('Failed to fetch'))));
    await expect(api.get('/auth/me')).rejects.toMatchObject({ status: 0, message: expect.stringMatching(/internet connection/) });
  });
});
