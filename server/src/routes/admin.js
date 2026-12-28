import { Router } from 'express';
import { randomInt } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { User, Project, Log, Template, AiUsage, IssueReport, AdminLog } from '../models/index.js';
import { audit } from '../lib/audit.js';
import { avatarUrl } from '../lib/auth.js';
import { showReport } from './reports.js';
import { reportStatuses } from '../data/issues.js';
import { HttpError, parse, checkId } from '../lib/http.js';
import { getProgress } from '../lib/progress.js';

const router = Router();
const today = () => new Date().toISOString().slice(0, 10);

router.get('/overview', async (req, res) => {
  const [users, projects, logs, usage] = await Promise.all([User.countDocuments({ role: 'user' }), Project.find().select('title typeTitle owner phases tasks.phaseKey tasks.status tasks._id updatedAt preOralDate').sort('-updatedAt').limit(200).populate('owner', 'name'), Log.countDocuments(), AiUsage.find({ day: today() })]);
  const rows = projects.map((p) => ({ id: p._id, title: p.title, type: p.typeTitle, owner: p.owner?.name || 'Deleted user', percent: getProgress(p).percent, preOralDate: p.preOralDate, updatedAt: p.updatedAt }));
  res.json({
    users, logs, projects: await Project.countDocuments(),
    average: rows.length ? Math.round(rows.reduce((s, r) => s + r.percent, 0) / rows.length) : 0,
    aiToday: usage.reduce((s, u) => s + u.count, 0),
    openReports: await IssueReport.countDocuments({ status: { $ne: 'resolved' } }),
    rows,
  });
});

/* ---------- Technical reports ---------- */
router.get('/reports', async (req, res) => {
  const status = reportStatuses.includes(req.query.status) ? req.query.status : null;
  const [reports, counts] = await Promise.all([
    IssueReport.find(status ? { status } : {}).sort({ status: 1, createdAt: -1 }).limit(200).populate('owner', 'name email'),
    IssueReport.aggregate([{ $group: { _id: '$status', n: { $sum: 1 } } }]),
  ]);
  const count = Object.fromEntries(reportStatuses.map((s) => [s, counts.find((c) => c._id === s)?.n || 0]));
  // Open first, then in progress, then resolved. Newest first inside each.
  const order = { open: 0, in_progress: 1, resolved: 2 };
  reports.sort((a, b) => order[a.status] - order[b.status] || b.createdAt - a.createdAt);
  res.json({ reports: reports.map((r) => ({ ...showReport(r), from: r.owner ? { id: r.owner._id, name: r.owner.name, email: r.owner.email } : { name: 'Deleted user', email: '' } })), count });
});

router.patch('/reports/:id', async (req, res) => {
  const data = parse(z.object({
    status: z.enum(reportStatuses, 'Choose a status.'),
    reply: z.string().trim().max(2000, 'The reply is too long. Use at most 2000 characters.'),
  }).partial(), req.body);
  const report = await IssueReport.findById(checkId(req.params.id)).populate('owner', 'name email');
  if (!report) throw new HttpError(404, 'We could not find that report.');
  if (data.status) report.status = data.status;
  if (data.reply !== undefined && data.reply !== report.reply) {
    report.reply = data.reply;
    report.repliedBy = req.user.name;
    report.repliedAt = new Date();
    report.replySeen = !data.reply;
  } else if (data.status) report.replySeen = false; // a new status is news for the student too
  await report.save();
  await audit(req, 'Answered a technical report', `"${report.subject}" from ${report.owner?.name || 'a deleted user'}`, [data.status && `status: ${data.status.replace('_', ' ')}`, data.reply !== undefined && 'reply changed'].filter(Boolean).join(', '));
  res.json({ report: { ...showReport(report), from: report.owner ? { id: report.owner._id, name: report.owner.name, email: report.owner.email } : { name: 'Deleted user', email: '' } } });
});

router.get('/users', async (req, res) => {
  const q = String(req.query.q || '').trim().slice(0, 80).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const filter = q ? { $or: [{ name: { $regex: q, $options: 'i' } }, { email: { $regex: q, $options: 'i' } }] } : {};
  const now = new Date();
  const [users, requests] = await Promise.all([
    User.find(filter).sort('-createdAt').limit(100),
    User.find({ resetRequestedAt: { $ne: null } }).sort('resetRequestedAt').limit(50),
  ]);
  const row = (u) => ({
    id: u._id, name: u.name, email: u.email, role: u.role, active: u.active, createdAt: u.createdAt,
    requestedAt: u.resetRequestedAt || null,
    codeUntil: u.resetCodeExpires > now ? u.resetCodeExpires : null,
    twoFactorOn: !!u.twoFactorOn,
    avatar: avatarUrl(u._id, u.avatarAt),
  });
  res.json({ users: users.map(row), requests: requests.map(row) });
});

router.patch('/users/:id', async (req, res) => {
  const data = parse(z.object({ active: z.boolean(), role: z.enum(['user', 'instructor', 'admin']) }).partial(), req.body);
  if (String(req.user._id) === req.params.id) throw new HttpError(400, 'You cannot change your own admin account here.');
  const user = await User.findById(checkId(req.params.id));
  if (!user) throw new HttpError(404, 'We could not find that user.');
  const before = { role: user.role, active: user.active };
  user.set(data);
  await user.save();
  const changes = [data.role !== undefined && data.role !== before.role && `role: ${before.role} → ${data.role}`, data.active !== undefined && data.active !== before.active && (data.active ? 'turned the account on' : 'turned the account off')].filter(Boolean);
  if (changes.length) await audit(req, 'Changed a user', `${user.name} (${user.email})`, changes.join(', '));
  res.json({ ok: true });
});

// Forgot password: creates a one-time code. The admin sees it once and gives it to the student.
// The old password keeps working until the student uses the code.
const CODE_HOURS = 24;
const LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // no 0, O, 1, I or L, because they look alike
async function findOther(req) {
  if (String(req.user._id) === req.params.id) throw new HttpError(400, 'Change your own password on the Account page.');
  const user = await User.findById(checkId(req.params.id));
  if (!user) throw new HttpError(404, 'We could not find that user.');
  return user;
}
router.post('/users/:id/reset', async (req, res) => {
  const user = await findOther(req);
  if (!user.active) throw new HttpError(400, 'Turn this account on first.');
  const code = Array.from({ length: 8 }, () => LETTERS[randomInt(LETTERS.length)]).join('');
  user.resetCodeHash = await bcrypt.hash(code, 10);
  user.resetCodeExpires = new Date(Date.now() + CODE_HOURS * 60 * 60_000);
  user.resetTries = 0;
  user.resetRequestedAt = undefined;
  await user.save();
  await audit(req, 'Created a password reset code', `${user.name} (${user.email})`, `valid for ${CODE_HOURS} hours`);
  res.json({ code: `${code.slice(0, 4)}-${code.slice(4)}`, expiresAt: user.resetCodeExpires });
});
// Turns down a request, or stops a code that was not used yet.
router.delete('/users/:id/reset', async (req, res) => {
  const user = await findOther(req);
  await User.updateOne({ _id: user._id }, { $unset: { resetRequestedAt: 1, resetCodeHash: 1, resetCodeExpires: 1 }, resetTries: 0 });
  await audit(req, 'Cancelled a password reset', `${user.name} (${user.email})`);
  res.json({ ok: true });
});

// For an admin who lost their phone and backup codes. They set the app up again at their next login.
router.delete('/users/:id/two-factor', async (req, res) => {
  const user = await findOther(req);
  await User.updateOne({ _id: user._id }, { twoFactorOn: false, twoFactorLastStep: -1, $unset: { twoFactorSecret: 1, twoFactorPending: 1, backupCodes: 1 }, $inc: { tokenVersion: 1 } });
  await audit(req, 'Reset two-step login', `${user.name} (${user.email})`, 'they will set it up again at their next login');
  res.json({ ok: true });
});

router.get('/templates', async (req, res) => res.json({ templates: await Template.find().sort('order').lean() }));

const short = z.string().trim().min(1, 'Please fill in every box.').max(160, 'That text is too long.');
const long = z.string().trim().min(1, 'Please fill in every box.').max(800, 'That text is too long.');
const templateSchema = z.object({
  about: long,
  example: long,
  phases: z.array(z.object({ key: z.string().max(40), title: short, about: long, weight: z.number().min(0).max(100), tasks: z.array(z.object({ key: z.string().max(60), title: short, how: long, proof: long })).min(1, 'Every phase needs at least one task.').max(20) })).min(1),
  tools: z.array(z.object({ part: short, name: short, why: long, learnUrl: z.url({ protocol: /^https?$/, error: 'Each study link must start with https://' }), only: z.enum(['all', 'installable', 'browser']) })).max(40),
}).refine((t) => Math.abs(t.phases.reduce((s, p) => s + p.weight, 0) - 100) < 0.01, 'The phase weights must add up to 100.');

router.put('/templates/:type', async (req, res) => {
  const data = parse(templateSchema, req.body);
  const template = await Template.findOne({ type: String(req.params.type) });
  if (!template) throw new HttpError(404, 'We could not find that roadmap.');
  if (data.phases.map((p) => p.key).join() !== template.phases.map((p) => p.key).join()) throw new HttpError(400, 'The phases themselves cannot be added or removed.');
  template.set(data);
  await template.save();
  await audit(req, 'Edited a roadmap', template.title || template.type);
  res.json({ template });
});

// Newest first, 50 at a time. "before" is the date of the last entry already shown.
router.get('/activity', async (req, res) => {
  const before = req.query.before && !Number.isNaN(Date.parse(req.query.before)) ? { createdAt: { $lt: new Date(req.query.before) } } : {};
  const list = await AdminLog.find(before).sort('-createdAt').limit(51).lean();
  res.json({ entries: list.slice(0, 50).map(({ _id, actorName, action, target, details, createdAt }) => ({ id: _id, actorName, action, target, details, at: createdAt })), more: list.length > 50 });
});
export default router;
