import { Router } from 'express';
import { Project, Message, Log, User } from '../models/index.js';
import { namesOf } from '../lib/report.js';

// Ctrl+K search: projects, tasks, chat and daily logs from every project you lead or joined.
// Admins with two-step login also find users and every project.
const router = Router();
const EACH = 6;
const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// A short piece of the text around the match.
export function snippet(text, q, size = 90) {
  const s = String(text || '').replace(/\s+/g, ' ').trim();
  const i = s.toLowerCase().indexOf(q.toLowerCase());
  if (s.length <= size || i < 0) return s.length <= size ? s : `${s.slice(0, size - 1)}…`;
  const start = Math.max(0, i - Math.floor((size - q.length) / 2));
  return `${start > 0 ? '…' : ''}${s.slice(start, start + size).trim()}${start + size < s.length ? '…' : ''}`;
}

router.get('/', async (req, res) => {
  const q = String(req.query.q || '').trim().slice(0, 60);
  if (q.length < 2) return res.json({ projects: [], tasks: [], messages: [], logs: [], users: [], all: [] });
  const re = new RegExp(escape(q), 'i');
  const me = req.user._id;
  const mine = await Project.find({ $or: [{ owner: me }, { 'members.user': me }] }).select('title typeTitle tasks._id tasks.title tasks.status tasks.phaseKey').lean();
  const ids = mine.map((p) => p._id);
  const title = new Map(mine.map((p) => [String(p._id), p.title]));

  const projects = mine.filter((p) => re.test(p.title)).slice(0, EACH).map((p) => ({ id: p._id, title: p.title, sub: p.typeTitle || '' }));
  const tasks = [];
  for (const p of mine) {
    for (const t of p.tasks) {
      if (tasks.length >= EACH * 2) break;
      if (re.test(t.title)) tasks.push({ id: t._id, project: p._id, projectTitle: p.title, title: t.title, done: t.status === 'done' });
    }
  }
  const [messages, logs] = await Promise.all([
    ids.length ? Message.find({ project: { $in: ids }, deletedAt: { $exists: false }, text: re }).sort('-_id').limit(EACH).select('project author text createdAt').lean() : [],
    ids.length ? Log.find({ project: { $in: ids }, $or: [{ done: re }, { problem: re }, { next: re }] }).sort('-date -createdAt').limit(EACH).select('project owner date done problem next').lean() : [],
  ]);
  const names = await namesOf([...messages.map((m) => m.author), ...logs.map((l) => l.owner)]);

  // Admin console results. Only after two-step login, the same rule as the admin pages.
  let users = [];
  let all = [];
  if (req.user.role === 'admin' && req.mfa) {
    [users, all] = await Promise.all([
      User.find({ $or: [{ name: re }, { email: re }] }).sort('name').limit(EACH).select('name email role').lean(),
      Project.find({ title: re }).sort('-updatedAt').limit(EACH).select('title owner').populate('owner', 'name').lean(),
    ]);
  }

  res.json({
    projects,
    tasks: tasks.slice(0, EACH * 2),
    messages: messages.map((m) => ({ id: m._id, project: m.project, projectTitle: title.get(String(m.project)), by: names(m.author), text: snippet(m.text, q), at: m.createdAt })),
    logs: logs.map((l) => {
      const field = ['done', 'problem', 'next'].find((k) => re.test(l[k] || '')) || 'done';
      return { id: l._id, project: l.project, projectTitle: title.get(String(l.project)), by: names(l.owner), date: l.date, text: snippet(l[field], q) };
    }),
    users: users.map((u) => ({ id: u._id, name: u.name, email: u.email, role: u.role })),
    all: all.map((p) => ({ id: p._id, title: p.title, leader: p.owner?.name || 'Deleted user' })),
  });
});

export default router;
