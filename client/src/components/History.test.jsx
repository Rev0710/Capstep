import { expect, test, vi, beforeEach } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';

vi.mock('../api.js', async (orig) => ({ ...(await orig()), api: { get: vi.fn(), post: vi.fn() }, download: vi.fn() }));
const { api } = await import('../api.js');
const { default: HistoryFeed } = await import('./History.jsx');

const now = new Date();
const item = (id, extra) => ({ id, at: now.toISOString(), kind: 'task', action: 'task.done', task: 't1', who: { id: 'u1', name: 'Ben Santos', avatar: '' }, text: 'finished “Problem statement”', canUndo: false, undone: false, ...extra });
beforeEach(() => {
  api.get.mockReset();
  api.post.mockReset();
});

test('shows entries under Today, filters by person, and undoes your own finish', async () => {
  api.get.mockResolvedValue({ items: [item('a2', { canUndo: true }), item('a1', { kind: 'team', action: 'team.joined', text: 'joined the team', task: null })], more: false, people: [{ id: 'u1', name: 'Ben Santos' }, { id: 'u2', name: 'Ana Reyes' }] });
  api.post.mockResolvedValue({ project: { _id: 'p1' } });
  const onUndone = vi.fn();
  const u = userEvent.setup();
  render(<MemoryRouter><HistoryFeed base="/projects/p1/activity" onUndone={onUndone} linkTo={(a) => (a.task ? 'roadmap' : null)} exportName="clinic" /></MemoryRouter>);
  const today = await screen.findByRole('region', { name: 'Today' });
  expect(within(today).getAllByRole('listitem')).toHaveLength(2);
  expect(within(today).getByRole('link').textContent).toBe('Ben Santos finished “Problem statement”');
  await u.selectOptions(screen.getByLabelText('Person'), 'u2');
  expect(api.get).toHaveBeenLastCalledWith('/projects/p1/activity?person=u2');
  await u.click(screen.getAllByRole('button', { name: 'Undo' })[0]);
  expect(api.post).toHaveBeenCalledWith('/projects/p1/activity/a2/undo');
  expect(onUndone).toHaveBeenCalledWith({ project: { _id: 'p1' } });
});

test('loads older entries with Show older', async () => {
  api.get.mockResolvedValueOnce({ items: [item('a2')], more: true, people: [] }).mockResolvedValueOnce({ items: [item('a1', { text: 'reopened “Problem statement”' })], more: false });
  const u = userEvent.setup();
  render(<MemoryRouter><HistoryFeed base="/projects/p1/activity" /></MemoryRouter>);
  await u.click(await screen.findByRole('button', { name: 'Show older' }));
  expect(api.get).toHaveBeenLastCalledWith('/projects/p1/activity?before=a2');
  expect(await screen.findByText(/reopened/)).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Show older' })).toBeNull();
});
