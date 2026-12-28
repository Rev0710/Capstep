import { Router } from 'express';
import { randomInt } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { User, Project, Log, Template, AiUsage } from '../models/index.js';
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
    rows,
  });
});

router.get('/users', async (req, res) => {
  const q = String(req.query.q || '').trim().slice(0, 80).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const filter = q ? { $or: [{ name: { $regex: q, $options: 'i' } }, { email: { $regex: q, $options: 'i' } }] } : {};
  const users = await User.find(filter).sort('-createdAt').limit(100);
  res.json({ users: users.map((u) => ({ id: u._id, name: u.name, email: u.email, role: u.role, active: u.active, createdAt: u.createdAt })) });
});

router.patch('/users/:id', async (req, res) => {
  const data = parse(z.object({ active: z.boolean(), role: z.enum(['user', 'admin']) }).partial(), req.body);
  if (String(req.user._id) === req.params.id) throw new HttpError(400, 'You cannot change your own admin account here.');
  const user = await User.findById(checkId(req.params.id));
  if (!user) throw new HttpError(404, 'We could not find that user.');
  user.set(data);
  await user.save();
  res.json({ ok: true });
});

// For students who forgot their password. The admin sees the temporary password once.
router.post('/users/:id/reset', async (req, res) => {
  if (String(req.user._id) === req.params.id) throw new HttpError(400, 'Change your own password on the Account page.');
  const user = await User.findById(checkId(req.params.id));
  if (!user) throw new HttpError(404, 'We could not find that user.');
  const letters = 'abcdefghjkmnpqrstuvwxyz';
  const temporary = `${Array.from({ length: 10 }, () => letters[randomInt(letters.length)]).join('')}${randomInt(100, 1000)}`;
  user.passwordHash = await bcrypt.hash(temporary, 12);
  user.tokenVersion += 1;
  await user.save();
  res.json({ password: temporary });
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
  res.json({ template });
});
export default router;
