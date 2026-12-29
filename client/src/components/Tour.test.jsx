import { expect, test, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

vi.mock('../api.js', () => ({ api: { put: vi.fn() } }));
let user;
const setUser = vi.fn((u) => { user = u; });
vi.mock('../session.jsx', () => ({ useSession: () => ({ user, setUser }) }));
const { api } = await import('../api.js');
const { default: TourHost, TOURS } = await import('./Tour.jsx');

const page = () => render(
  <MemoryRouter initialEntries={['/app']}>
    <Routes><Route path="/app" element={<><nav data-tour="nav">Projects</nav><div data-tour="start">Create a project</div><TourHost /></>} /></Routes>
  </MemoryRouter>,
);
beforeEach(() => {
  user = { id: 'u1', name: 'Lia Cruz', role: 'user', tours: [] };
  setUser.mockClear();
  api.put.mockReset().mockResolvedValue({ user: { ...user, tours: ['welcome'] } });
  sessionStorage.clear();
  window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
});

test('the welcome tour starts once, moves with Next and Back, and is saved when done', async () => {
  const u = userEvent.setup();
  page();
  const dialog = await screen.findByRole('dialog', {}, { timeout: 2000 });
  expect(dialog.textContent).toContain('Welcome to Capstep, Lia');
  expect(dialog.textContent).toContain(`Step 1 of ${TOURS.welcome.length}`);
  await u.click(screen.getByRole('button', { name: 'Next' }));
  expect(screen.getByRole('dialog').textContent).toContain('Your main pages');
  await u.click(screen.getByRole('button', { name: 'Back' }));
  expect(screen.getByRole('dialog').textContent).toContain('Welcome to Capstep');
  for (let i = 1; i < TOURS.welcome.length; i++) await u.click(screen.getByRole('button', { name: 'Next' }));
  await u.click(screen.getByRole('button', { name: 'Done' }));
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(api.put).toHaveBeenCalledWith('/auth/me/tours', { id: 'welcome', done: true });
});

test('Esc skips the tour and saves it, and a finished tour does not start again', async () => {
  const u = userEvent.setup();
  const { unmount } = page();
  await screen.findByRole('dialog', {}, { timeout: 2000 });
  await u.keyboard('{Escape}');
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(api.put).toHaveBeenCalledWith('/auth/me/tours', { id: 'welcome', done: true });
  unmount();
  user = { ...user, tours: ['welcome'] };
  page();
  await new Promise((r) => setTimeout(r, 500));
  expect(screen.queryByRole('dialog')).toBeNull();
});
