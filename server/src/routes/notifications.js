import { Router } from 'express';
import mongoose from 'mongoose';
import { Project, Notice, ChatSeen, Message, PushSub, Announcement, User } from '../models/index.js';
import { checkId } from '../lib/http.js';
import { namesOf } from '../lib/report.js';
import { push, pushLater, quietNow } from '../lib/push.js';

// The bell in the top bar. The app checks it every 30 seconds while the tab is open.
const router = Router();
const SOON_DAYS = 2;
const dayIn = (n) => new Date(Date.now() + n * 86_400_000).toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' });

// Called when the leader gives a task to someone. Old reminders for that task go to the new person only.
export async function noticeAssigned(project, task, actor) {
  await Notice.deleteMany({ project: project._id, task: task._id, kind: { $in: ['assigned', 'due', 'late'] }, read: false });
  if (!task.assignee || String(task.assignee) === String(actor._id)) return;
  await Notice.create({ user: task.assignee, project: project._id, task: task._id, kind: 'assigned', by: actor.name, text: task.dueDate });
  pushLater([task.assignee], { title: `New task in ${project.title}`, body: `${actor.name} gave you "${task.title}"${task.dueDate ? `, due ${shortDay(task.dueDate)}` : ''}.`, url: `/app/p/${project._id}/roadmap?task=${task._id}`, tag: `task-${task._id}` });
}

// Called after a comment. Comments on the same task are grouped into one item until it is read.
export async function noticeComment(project, task, authorId, byName, text) {
  if (!task.assignee || String(task.assignee) === String(authorId || '')) return;
  await Notice.updateOne(
    { user: task.assignee, project: project._id, task: task._id, kind: 'comment', read: false },
    { $set: { by: byName, text: text.slice(0, 140), createdAt: new Date() }, $inc: { count: 1 } },
    { upsert: true },
  );
  pushLater([task.assignee], { title: `${byName} commented on your task`, body: `${task.title}: ${text}`, url: `/app/p/${project._id}/roadmap?task=${task._id}`, tag: `comment-${task._id}` });
}

const shortDay = (d) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric' });

// Due soon, late and defense reminders, made when the bell is checked or by the hourly check.
// Each one appears once per due date. Returns the reminders that are new.
export async function remind(user, projects) {
  const today = dayIn(0);
  const soon = dayIn(SOON_DAYS);
  const ops = [];
  for (const p of projects) {
    for (const t of p.tasks) {
      if (String(t.assignee) !== String(user._id) || t.status === 'done' || !t.dueDate) continue;
      const kind = t.dueDate < today ? 'late' : t.dueDate <= soon ? 'due' : '';
      if (!kind) continue;
      const key = `${kind}:${t._id}:${t.dueDate}`;
      ops.push({ updateOne: { filter: { user: user._id, key }, update: { $setOnInsert: { project: p._id, task: t._id, kind, text: t.dueDate } }, upsert: true } });
    }
  }
  // Chapter deadlines: everyone in the team, until the chapter is approved.
  for (const p of projects) {
    for (const c of p.chapters || []) {
      if (!c.due || c.status === 'approved') continue;
      const kind = c.due < today ? 'late' : c.due <= soon ? 'due' : '';
      if (!kind) continue;
      const key = `chapter-${kind}:${c._id}:${c.due}`;
      ops.push({ updateOne: { filter: { user: user._id, key }, update: { $setOnInsert: { project: p._id, kind: 'chapter', by: kind, text: `${c.title}|${c.due}` } }, upsert: true } });
    }
  }
  for (const p of projects) {
    const date = p.defense?.date;
    if (!date || date < today) continue;
    const days = Math.round((Date.parse(date) - Date.parse(today)) / 86_400_000);
    const when = days <= 1 ? '1' : days <= 7 ? '7' : '';
    if (!when) continue;
    const key = `defense${when}:${p._id}:${date}`;
    ops.push({ updateOne: { filter: { user: user._id, key }, update: { $setOnInsert: { project: p._id, kind: 'defense', text: date, by: [p.defense.time, p.defense.room].filter(Boolean).join(' · ') } }, upsert: true } });
  }
  if (!ops.length) return [];
  const result = await Notice.bulkWrite(ops, { ordered: false }).catch((err) => { if (err.code !== 11000 && !err.writeErrors) throw err; return err.result; });
  const made = result?.upsertedIds || result?.insertedIds || {};
  return Object.keys(made).map((i) => ({ ...ops[i].updateOne.update.$setOnInsert, key: ops[i].updateOne.filter.key }));
}

// What a reminder says in a push notification.
function reminderPush(n, projects) {
  const p = projects.find((x) => String(x._id) === String(n.project));
  const t = p?.tasks.find((x) => String(x._id) === String(n.task));
  if (n.kind === 'chapter') {
    const [name, due] = n.text.split('|');
    return { title: n.by === 'late' ? 'A chapter is late' : 'A chapter is due soon', body: `${name} in ${p.title} ${n.by === 'late' ? 'was' : 'is'} due ${shortDay(due)}.`, url: `/app/p/${p._id}/chapters`, tag: `chapter-${p._id}` };
  }
  if (n.kind === 'defense') {
    const when = n.key.startsWith('defense1') ? 'tomorrow' : `on ${shortDay(n.text)}`;
    return { title: `Defense ${when}`, body: `${p.title}${n.by ? `, ${n.by}` : ''}. Check your slides and the score sheet.`, url: `/app/p/${p._id}/defense`, tag: `defense-${p._id}` };
  }
  return {
    title: n.kind === 'late' ? 'A task is late' : 'A task is due soon',
    body: `${t?.title || 'Your task'} in ${p.title} ${n.kind === 'late' ? 'was' : 'is'} due ${shortDay(n.text)}.`,
    url: `/app/p/${p._id}/roadmap?task=${n.task}`, tag: `task-${n.task}`,
  };
}

const PROJECT_FIELDS = 'title tasks._id tasks.title tasks.assignee tasks.status tasks.dueDate defense.date defense.time defense.room chapters._id chapters.title chapters.due chapters.status';
// Every hour: make new reminders for people with push turned on, and send them. Nothing at quiet hours,
// so the morning check sends what waited.
export async function sendReminders() {
  if (quietNow()) return 0;
  let count = 0;
  for (const id of await PushSub.distinct('user')) {
    const user = { _id: id };
    const projects = await Project.find({ $or: [{ owner: id }, { 'members.user': id }] }).select(PROJECT_FIELDS).lean();
    for (const n of await remind(user, projects)) count += await push([id], reminderPush(n, projects));
  }
  return count;
}
export function startReminders() {
  const run = () => sendReminders().catch((err) => console.error('Reminders failed:', err?.message));
  setTimeout(run, 60_000).unref();
  setInterval(run, 3_600_000).unref();
}

router.get('/', async (req, res) => {
  const me = req.user;
  const projects = await Project.find({ $or: [{ owner: me._id }, { 'members.user': me._id }] }).select(PROJECT_FIELDS).lean();
  await remind(me, projects);
  const byId = new Map(projects.map((p) => [String(p._id), p]));

  // Stored items, without ones for projects you left or tasks that were finished or given to someone else.
  const stored = await Notice.find({ user: me._id }).sort('-createdAt').limit(60).lean();
  const items = [];
  const stale = [];
  for (const n of stored) {
    const p = byId.get(String(n.project));
    const t = p?.tasks.find((x) => String(x._id) === String(n.task));
    // A chapter deadline reminder goes away once the chapter is approved, deleted or its deadline moved.
    const ch = n.kind === 'chapter' && /^chapter-(due|late):/.test(n.key || '') && p ? (p.chapters || []).find((c) => String(c._id) === n.key.split(':')[1]) : undefined;
    const staleChapter = n.kind === 'chapter' && /^chapter-(due|late):/.test(n.key || '') && (!ch || ch.status === 'approved' || ch.due !== n.text.split('|')[1]);
    const gone = !p || staleChapter || (n.task && !t) || (n.kind === 'defense' && (p.defense?.date !== n.text || n.text < dayIn(0))) || ((n.kind === 'due' || n.kind === 'late') && (t.status === 'done' || String(t.assignee) !== String(me._id) || t.dueDate !== n.text));
    if (gone) { if (!n.read) stale.push(n._id); continue; }
    if (items.length < 30) items.push({ id: n._id, kind: n.kind, project: n.project, projectTitle: p.title, task: n.task || null, taskTitle: t?.title || '', by: n.by, text: n.text, count: n.count, at: n.createdAt, read: n.read });
  }
  if (stale.length) await Notice.deleteMany({ _id: { $in: stale } });

  // Chat: one item per project with unread messages, with who wrote them.
  const seen = new Map((await ChatSeen.find({ user: me._id, project: { $in: projects.map((p) => p._id) } }).lean()).map((s) => [String(s.project), s.last]));
  const chats = [];
  for (const p of projects) {
    const last = seen.get(String(p._id));
    const filter = { project: p._id, author: { $ne: me._id }, deletedAt: { $exists: false }, ...(last ? { _id: { $gt: last } } : {}) };
    const count = await Message.countDocuments(filter);
    if (!count) continue;
    const recent = await Message.find(filter).sort('-_id').limit(20).select('author createdAt').lean();
    const names = await namesOf(recent.map((m) => m.author));
    chats.push({ project: p._id, projectTitle: p.title, count, from: [...new Set(recent.map((m) => names(m.author)))].slice(0, 3), at: recent[0].createdAt });
  }
  chats.sort((a, b) => b.at - a.at);

  // Announcements from the admins in the last 30 days, for everyone or for this person's role.
  const readAt = me.announcementsReadAt || new Date(0);
  const news = (await Announcement.find({ createdAt: { $gte: new Date(Date.now() - 30 * 86_400_000) }, audience: { $in: ['all', me.role] } }).sort('-createdAt').limit(5).lean())
    .map((a) => ({ id: a._id, title: a.title, body: a.body, by: a.by, at: a.createdAt, read: a.createdAt <= readAt }));
  const unread = items.filter((n) => !n.read).length + chats.reduce((s, c) => s + c.count, 0) + news.filter((a) => !a.read).length;
  res.json({ items, chats, news, unread });
});

router.post('/read', async (req, res) => {
  const ids = (Array.isArray(req.body?.ids) ? req.body.ids : []).slice(0, 100).map((id) => new mongoose.Types.ObjectId(checkId(String(id))));
  // Announcements count as read up to the newest one marked.
  const news = ids.length ? await Announcement.find({ _id: { $in: ids } }).select('createdAt').sort('-createdAt').limit(1).lean() : [];
  const upTo = ids.length ? news[0]?.createdAt : new Date();
  if (upTo && !(req.user.announcementsReadAt >= upTo)) await User.updateOne({ _id: req.user._id }, { announcementsReadAt: upTo });
  await Notice.updateMany({ user: req.user._id, ...(ids.length ? { _id: { $in: ids } } : {}) }, { $set: { read: true } });
  res.json({ ok: true });
});

export default router;
