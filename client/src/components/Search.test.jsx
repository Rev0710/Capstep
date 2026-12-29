import { expect, test, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';

vi.mock('../api.js', () => ({ api: { get: vi.fn() } }));
vi.mock('../session.jsx', () => ({ useSession: () => ({ user: { id: 'u1', name: 'Lia', role: 'user' } }) }));
const { api } = await import('../api.js');
const { default: SearchHost, SearchButton } = await import('./Search.jsx');

const Where = () => <div data-testid="where">{useLocation().pathname + useLocation().search}</div>;
const app = () => render(
  <MemoryRouter initialEntries={['/app/p/p1/roadmap']}>
    <Routes><Route path="*" element={<><SearchButton /><SearchHost /><Where /></>} /></Routes>
  </MemoryRouter>,
);
beforeEach(() => {
  localStorage.clear();
  api.get.mockClear();
  Element.prototype.scrollIntoView = () => {};
  api.get.mockResolvedValue({ projects: [], tasks: [{ id: 't9', project: 'p1', projectTitle: 'Clinic booking', title: 'Write the ferry chapter', done: false }], messages: [], logs: [], users: [], all: [] });
});

test('Ctrl+K opens the box; typing finds tasks; Enter opens the task and it shows under Recent next time', async () => {
  const user = userEvent.setup();
  app();
  expect(screen.queryByRole('dialog')).toBeNull();
  await user.keyboard('{Control>}k{/Control}');
  expect(screen.getByRole('dialog', { name: 'Search Capstep' })).toBeTruthy();
  expect(screen.getByText('Quick actions')).toBeTruthy();
  expect(screen.getByRole('option', { name: /Calendar/ })).toBeTruthy(); // pages of the project you are in

  await user.type(screen.getByRole('combobox'), 'ferry');
  await waitFor(() => expect(screen.getByRole('option', { name: /Write the ferry chapter/ })).toBeTruthy());
  expect(api.get).toHaveBeenCalledWith('/search?q=ferry');
  await user.keyboard('{Enter}');
  expect(screen.getByTestId('where').textContent).toBe('/app/p/p1/roadmap?task=t9');
  expect(screen.queryByRole('dialog')).toBeNull();

  await user.click(screen.getByRole('button', { name: /Search/ }));
  expect(screen.getByText('Recent')).toBeTruthy();
  expect(screen.getByRole('option', { name: /Write the ferry chapter/ })).toBeTruthy();
  await user.keyboard('{Escape}');
  expect(screen.queryByRole('dialog')).toBeNull();
});

test('arrow keys move through the results and one letter does not search', async () => {
  const user = userEvent.setup();
  app();
  await user.keyboard('{Control>}k{/Control}');
  await user.type(screen.getByRole('combobox'), 'd');
  expect(screen.getByRole('status').textContent).toMatch(/one more letter/);
  expect(api.get).not.toHaveBeenCalled();
  const first = screen.getAllByRole('option')[0];
  expect(first.getAttribute('aria-selected')).toBe('true');
  await user.keyboard('{ArrowDown}');
  expect(screen.getAllByRole('option')[1].getAttribute('aria-selected')).toBe('true');
});
