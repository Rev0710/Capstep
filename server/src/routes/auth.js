import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { User, Project, Log, Image, AiUsage, IssueReport, ReportImage } from '../models/index.js';
import { HttpError, parse } from '../lib/http.js';
import { startSession, endSession, requireUser, publicUser } from '../lib/auth.js';
import { EXPERTISE } from '../data/expertise.js';

const router = Router();

export const password = z
  .string('Type a password.')
  .min(8, 'Use at least 8 characters for your password.')
  .max(64, 'Use at most 64 characters for your password.')
  .regex(/\p{L}/u, 'Add at least one letter to your password.')
  .regex(/\d/, 'Add at least one number to your password.')
  // bcrypt reads only the first 72 bytes, so refuse anything longer.
  .refine((p) => Buffer.byteLength(p) <= 72, 'This password is too long. Use fewer special characters.');
const email = z.string('Type your email.').trim().toLowerCase().max(200).pipe(z.email('Type a valid email, such as ana@gmail.com.'));
// New accounts need a Gmail address. The sign up page has the same rule in Entry.jsx.
const gmail = email.refine((e) => /^[a-z0-9](?:[a-z0-9.+]*[a-z0-9])?@gmail\.com$/.test(e), 'Use your Gmail address, such as ana@gmail.com.');
const name = z.string('Type your name.').trim().min(2, 'Type your full name.').max(80, 'Use a shorter name.');

const byEmail = rateLimit({
  windowMs: 15 * 60_000,
  limit: 10,
  skipSuccessfulRequests: true,
  // Count wrong tries per account, so one shared school network does not lock everyone out.
  keyGenerator: (req) => `login:${String(req.body?.email || '').trim().toLowerCase().slice(0, 200)}`,
  message: { error: 'Too many wrong tries. Please wait 15 minutes, then try again.' },
});
const byUser = rateLimit({ windowMs: 15 * 60_000, limit: 10, skipSuccessfulRequests: true, keyGenerator: (req) => `pw:${req.user._id}`, message: { error: 'Too many wrong tries. Please wait 15 minutes, then try again.' } });

const HASH_ROUNDS = 12;
const fakeHash = bcrypt.hashSync('not-a-real-password', HASH_ROUNDS);

const expertise = z.union([z.literal(''), z.enum(EXPERTISE, 'Choose one of the listed options.')]);

router.post('/signup', async (req, res) => {
  const data = parse(z.object({ name, email: gmail, password, expertise: expertise.default(''), consent: z.literal(true, 'Please agree to the privacy notice to continue.') }), req.body);
  const taken = 'An account already uses this email. Try logging in.';
  if (await User.exists({ email: data.email })) throw new HttpError(409, taken, { email: taken });
  let user;
  try {
    user = await User.create({ name: data.name, email: data.email, expertise: data.expertise, passwordHash: await bcrypt.hash(data.password, HASH_ROUNDS), consentAt: new Date() });
  } catch (err) {
    if (err.code === 11000) throw new HttpError(409, taken, { email: taken });
    throw err;
  }
  startSession(res, user);
  res.status(201).json({ user: publicUser(user) });
});

router.post('/login', byEmail, async (req, res) => {
  const data = parse(z.object({ email, password: z.string('Type your password.').min(1, 'Type your password.').max(200) }), req.body);
  const user = await User.findOne({ email: data.email }).select('+passwordHash');
  // Always compare, so the answer time does not show whether the account exists.
  const ok = await bcrypt.compare(data.password, user?.passwordHash || fakeHash);
  if (!user || !ok) throw new HttpError(401, 'The email or password is not correct.');
  if (!user.active) throw new HttpError(403, 'This account is turned off. Please contact your admin.');
  startSession(res, user);
  res.json({ user: publicUser(user) });
});

router.post('/logout', (req, res) => {
  endSession(res);
  res.json({ ok: true });
});

router.get('/me', requireUser, (req, res) => res.json({ user: publicUser(req.user) }));

router.patch('/me', requireUser, async (req, res) => {
  const data = parse(z.object({ name, expertise }).partial(), req.body);
  if (data.name !== undefined) req.user.name = data.name;
  if (data.expertise !== undefined) req.user.expertise = data.expertise;
  await req.user.save();
  res.json({ user: publicUser(req.user) });
});

async function confirmPassword(req, value) {
  const { passwordHash } = await User.findById(req.user._id).select('+passwordHash');
  if (!(await bcrypt.compare(value, passwordHash))) throw new HttpError(400, 'Your current password is not correct.', { current: 'Your current password is not correct.' });
}

router.post('/password', requireUser, byUser, async (req, res) => {
  const data = parse(z.object({ current: z.string('Type your current password.').max(200), password }), req.body);
  await confirmPassword(req, data.current);
  req.user.passwordHash = await bcrypt.hash(data.password, HASH_ROUNDS);
  req.user.tokenVersion += 1;
  await req.user.save();
  startSession(res, req.user);
  res.json({ ok: true });
});

/* ---------- Forgot password ----------
   1. The student asks for help with their Gmail. The answer never shows whether the account exists.
   2. An admin creates a one-time code and gives it to the student in person or in a private message.
   3. The student types the code, then chooses a new password. The code works once, for 24 hours, and 5 wrong tries end it. */
const byForgot = rateLimit({
  windowMs: 60 * 60_000,
  limit: 5,
  keyGenerator: (req) => `forgot:${String(req.body?.email || '').trim().toLowerCase().slice(0, 200)}`,
  message: { error: 'You already asked several times. Please wait an hour, or talk to your admin.' },
});
const byCode = rateLimit({
  windowMs: 15 * 60_000,
  limit: 20,
  keyGenerator: (req) => `code:${String(req.body?.email || '').trim().toLowerCase().slice(0, 200)}`,
  message: { error: 'Too many tries. Please wait 15 minutes, then try again.' },
});
export const MAX_CODE_TRIES = 5;
export const cleanCode = (c) => String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 20);
const code = z.string('Type the code from your admin.').transform(cleanCode).pipe(z.string().length(8, 'The code has 8 letters and numbers, such as ABCD-2345.'));
const badCode = 'This code is not correct, or it has expired. Check it, or ask your admin for a new one.';

router.post('/forgot', byForgot, async (req, res) => {
  const data = parse(z.object({ email }), req.body);
  await User.updateOne({ email: data.email, active: true }, { resetRequestedAt: new Date() });
  res.json({ ok: true });
});

// Finds the account only when the code is right. Every wrong try counts.
async function checkCode(data) {
  const user = await User.findOne({ email: data.email }).select('+resetCodeHash +passwordHash');
  const usable = user?.active && user.resetCodeHash && user.resetCodeExpires > new Date() && user.resetTries < MAX_CODE_TRIES;
  // Always compare, so the answer time does not show whether the account exists.
  const ok = await bcrypt.compare(data.code, usable ? user.resetCodeHash : fakeHash);
  if (usable && ok) return user;
  if (usable) await User.updateOne({ _id: user._id }, { $inc: { resetTries: 1 } });
  throw new HttpError(400, badCode, { code: badCode });
}

router.post('/reset/check', byCode, async (req, res) => {
  await checkCode(parse(z.object({ email, code }), req.body));
  res.json({ ok: true });
});

router.post('/reset', byCode, async (req, res) => {
  const data = parse(z.object({ email, code, password }), req.body);
  const user = await checkCode(data);
  user.passwordHash = await bcrypt.hash(data.password, HASH_ROUNDS);
  user.tokenVersion += 1; // signs out every other device
  user.resetCodeHash = undefined;
  user.resetCodeExpires = undefined;
  user.resetRequestedAt = undefined;
  user.resetTries = 0;
  await user.save();
  startSession(res, user);
  res.json({ user: publicUser(user) });
});

// Deletes the account and its own projects. Work in a team project stays with the team, without the name.
router.post('/delete', requireUser, byUser, async (req, res) => {
  const data = parse(z.object({ current: z.string('Type your current password.').max(200) }), req.body);
  await confirmPassword(req, data.current);
  if (req.user.role === 'admin' && (await User.countDocuments({ role: 'admin' })) === 1) throw new HttpError(400, 'You are the only admin. Make another admin first.');
  const owner = req.user._id;
  // A team project goes to the teammate who joined first, so nobody loses their work.
  for (const project of await Project.find({ $or: [{ owner }, { 'members.user': owner }] })) {
    const others = project.members.filter((m) => String(m.user) !== String(owner));
    if (String(project.owner) === String(owner)) {
      if (!others.length) {
        await Promise.all([Log.deleteMany({ project: project._id }), Image.deleteMany({ project: project._id })]);
        await project.deleteOne();
        continue;
      }
      const next = others.shift();
      project.owner = next.user;
      project.ownerRole = next.role || '';
      project.joinCode = '';
    }
    project.members = others;
    for (const t of project.tasks) if (String(t.assignee) === String(owner)) { t.assignee = undefined; t.dueDate = ''; }
    await project.save();
  }
  await Promise.all([AiUsage.deleteMany({ user: owner }), IssueReport.deleteMany({ owner }), ReportImage.deleteMany({ owner })]);
  await User.deleteOne({ _id: owner });
  endSession(res);
  res.json({ ok: true });
});
export default router;
