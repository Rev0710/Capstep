import { afterEach, expect, test } from 'vitest';
import { getTheme, setTheme, startTheme } from './theme.js';

afterEach(() => localStorage.clear());

test('follows the device by default and remembers a light or dark choice', () => {
  startTheme();
  expect(getTheme()).toBe('system');
  expect(document.documentElement.dataset.theme).toBe('light');
  setTheme('dark');
  expect([getTheme(), document.documentElement.dataset.theme]).toEqual(['dark', 'dark']);
  setTheme('light');
  expect(document.documentElement.dataset.theme).toBe('light');
  setTheme('system');
  expect(localStorage.getItem('capstep-theme')).toBeNull();
});
