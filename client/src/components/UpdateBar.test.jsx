import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import UpdateBar from './UpdateBar.jsx';
import { calls } from '../test/pwa-register.js';

test('shows a Refresh bar when a new version is ready, and only updates when asked', async () => {
  Object.defineProperty(navigator, 'serviceWorker', { value: {}, configurable: true });
  const { container } = render(<UpdateBar />);
  expect(container.textContent).toBe('');
  act(() => calls.options.onNeedRefresh());
  expect(container.textContent).toContain('Capstep was updated.');
  expect(calls.updated).toBe(null);
  await userEvent.click(screen.getByRole('button', { name: 'Refresh' }));
  expect(calls.updated).toBe(true);
});
