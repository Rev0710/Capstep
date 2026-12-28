import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Outlet, Route, Routes } from 'react-router-dom';
import Calendar from './Calendar.jsx';

const task = (id, title, dueDate, extra = {}) => ({ _id: id, title, dueDate, status: 'open', assignee: 'me', assigneeName: 'Lia Leader', ...extra });
const project = {
  me: { id: 'me' },
  people: [{ id: 'me', name: 'Lia Leader' }, { id: 'max', name: 'Max Member' }],
  preOralDate: '2027-01-22',
  tasks: [
    task('a', 'Review related systems', '2026-12-23', { assignee: 'max', assigneeName: 'Max Member' }),
    task('b', 'Describe your users', '2026-12-30'),
    task('c', 'Draw the user flow', '2026-12-30', { assignee: 'max', assigneeName: 'Max Member' }),
    task('d', 'Make a schedule', '2026-12-30'),
    task('e', 'Set the scope', '2026-12-30', { assignee: 'max', assigneeName: 'Max Member' }),
    task('f', 'No date yet', ''),
  ],
};
const show = () => render(
  <MemoryRouter initialEntries={['/p/calendar']}>
    <Routes><Route path="/p" element={<Outlet context={{ project }} />}><Route path="calendar" element={<Calendar />} /></Route></Routes>
  </MemoryRouter>,
);

beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date(2026, 11, 29, 12)); });
afterEach(() => vi.useRealTimers());

test('the month grid shows due dates, a "+N more" for busy days, and the pre-oral next month', async () => {
  const user = userEvent.setup();
  show();
  const grid = screen.getByRole('grid', { name: 'December 2026' });
  expect(within(grid).getByTitle(/Review related systems/)).toBeTruthy();
  expect(within(grid).getByText('+1 more')).toBeTruthy();
  await user.click(within(grid).getByText('+1 more'));
  const picked = document.querySelector('.cal-picked');
  expect(within(picked).getAllByRole('link')).toHaveLength(4);
  await user.click(screen.getByRole('button', { name: 'Next month' }));
  expect(within(screen.getByRole('grid', { name: 'January 2027' })).getByText('Pre-oral defense')).toBeTruthy();
});

test('"Only tasks assigned to me" hides teammates\' tasks, and tasks link to the roadmap', async () => {
  const user = userEvent.setup();
  show();
  await user.click(screen.getByRole('button', { name: 'December 30, 2026, 4 items' }));
  const picked = () => document.querySelector('.cal-picked');
  expect(within(picked()).getAllByRole('link')).toHaveLength(4);
  await user.click(screen.getByRole('checkbox', { name: 'Only tasks assigned to me' }));
  const mine = within(picked()).getAllByRole('link');
  expect(mine.map((a) => a.textContent)).toEqual([expect.stringContaining('Describe your users'), expect.stringContaining('Make a schedule')]);
  expect(mine[0].getAttribute('href')).toBe('/p/roadmap?task=b');
});
