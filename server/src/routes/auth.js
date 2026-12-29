import express, { Router } from 'express';
import bcrypt from 'bcryptjs';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { Activity, User, Project, Log, Image, AiUsage, IssueReport, ReportImage, Comment, Section, Message, ChatSeen, Notice, PushSub, RecSheet, Recommendation } from '../models/index.js';
import { HttpError, parse } from '../lib/http.js';
import { startSession, endSession, requireUser, publicUser, twoFactorTicket, readTicket } from '../lib/auth.js';
import { newSecret, checkCode as checkTotp, otpauthUrl } from '../lib/totp.js';
import { randomInt, randomBytes, createHash } from 'node:crypto';
import { emailOn, sendVerifyEmail } from '../lib/email.js';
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

/* ---------- Lockout ----------
   After 5 wrong passwords in a row an account waits 15 minutes. It is saved on the account, so a restart
   does not clear it. The same limit also applies to emails without an account, so the answer never
   shows whether an account exists. */
export const MAX_TRIES = 5;
export const LOCK_MINUTES = 15;
const waitText = (until) => {
  const minutes = Math.max(1, Math.ceil((until - Date.now()) / 60_000));
  return `Too many wrong tries. Try again in ${minutes} ${minutes === 1 ? 'minute' : 'minutes'}, or use "Forgot password".`;
};
const loginKey = (req) => `login:${String(req.body?.email || '').trim().toLowerCase().slice(0, 200)}`;
const byEmail = rateLimit({
  windowMs: LOCK_MINUTES * 60_000,
  limit: MAX_TRIES,
  skipSuccessfulRequests: true,
  requestWasSuccessful: (req, res) => res.statusCode !== 401, // only wrong passwords count
  // Count wrong tries per account, so one shared school network does not lock everyone out.
  keyGenerator: loginKey,
  handler: (req, res) => res.status(429).json({ error: waitText(req.rateLimit.resetTime || Date.now() + LOCK_MINUTES * 60_000) }),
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
    user = await User.create({ name: data.name, email: data.email, expertise: data.expertise, passwordHash: await bcrypt.hash(data.password, HASH_ROUNDS), consentAt: new Date(), emailVerified: !emailOn() });
  } catch (err) {
    if (err.code === 11000) throw new HttpError(409, taken, { email: taken });
    throw err;
  }
  if (!user.emailVerified) await sendVerify(user).catch((err) => console.error('Could not send the email check:', err.message));
  startSession(res, user);
  res.status(201).json({ user: publicUser(user) });
});

router.post('/login', byEmail, async (req, res) => {
  const data = parse(z.object({ email, password: z.string('Type your password.').min(1, 'Type your password.').max(200) }), req.body);
  const user = await User.findOne({ email: data.email }).select('+passwordHash');
  if (user?.lockedUntil > new Date()) throw new HttpError(429, waitText(user.lockedUntil));
  // Always compare, so the answer time does not show whether the account exists.
  const ok = await bcrypt.compare(data.password, user?.passwordHash || fakeHash);
  if (user && !ok) {
    const tries = user.failedLogins + 1;
    const lock = tries >= MAX_TRIES;
    await User.updateOne({ _id: user._id }, lock ? { failedLogins: 0, lockedUntil: new Date(Date.now() + LOCK_MINUTES * 60_000) } : { failedLogins: tries });
  }
  if (!user || !ok) throw new HttpError(401, 'The email or password is not correct.');
  await byEmail.resetKey(loginKey(req)); // a correct password starts the count again
  if (user.failedLogins || user.lockedUntil) await User.updateOne({ _id: user._id }, { failedLogins: 0, $unset: { lockedUntil: 1 } });
  if (!user.active) throw new HttpError(403, 'This account is turned off. Please contact your admin.');
  // Admins also need a code from their authenticator app. The first time, they set the app up.
  if (user.role === 'admin') {
    if (user.twoFactorOn) return res.json({ twoFactor: 'verify', ticket: twoFactorTicket(user) });
    const secret = newSecret();
    await User.updateOne({ _id: user._id }, { twoFactorPending: secret });
    return res.json({ twoFactor: 'setup', ticket: twoFactorTicket(user), secret, url: otpauthUrl(secret, user.email) });
  }
  startSession(res, user);
  res.json({ user: publicUser(user) });
});

/* ---------- Two-step login ---------- */
const BACKUP_LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const cleanBackup = (c) => String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
async function makeBackupCodes(user) {
  const codes = Array.from({ length: 8 }, () => Array.from({ length: 8 }, () => BACKUP_LETTERS[randomInt(BACKUP_LETTERS.length)]).join(''));
  user.backupCodes = await Promise.all(codes.map((c) => bcrypt.hash(c, 10)));
  return codes.map((c) => `${c.slice(0, 4)}-${c.slice(4)}`);
}
const byTicket = rateLimit({ windowMs: 15 * 60_000, limit: 10, keyGenerator: (req) => `2fa:${String(req.body?.ticket || '').slice(-40)}`, message: { error: 'Too many wrong codes. Please wait 15 minutes, then log in again.' } });
const wrongCode = 'That code is not correct. Check the time on your phone, then type the newest code.';

router.post('/2fa', byTicket, async (req, res) => {
  const data = parse(z.object({ ticket: z.string().max(1000), code: z.string('Type the code from your app.').trim().min(6, 'Type the code from your app.').max(20) }), req.body);
  const ticket = readTicket(data.ticket);
  const user = await User.findById(ticket.sub).select('+twoFactorSecret +twoFactorPending +backupCodes');
  if (!user || !user.active || user.tokenVersion !== ticket.v) throw new HttpError(401, 'This login step has expired. Please log in again.');
  let backupCodes;
  if (!user.twoFactorOn) {
    // Setup: the first correct code proves the app was set up right.
    const step = user.twoFactorPending && checkTotp(user.twoFactorPending, data.code);
    if (step == null || step === false) throw new HttpError(400, wrongCode, { code: wrongCode });
    user.twoFactorSecret = user.twoFactorPending;
    user.twoFactorPending = undefined;
    user.twoFactorOn = true;
    user.twoFactorLastStep = step;
    backupCodes = await makeBackupCodes(user);
  } else {
    const step = checkTotp(user.twoFactorSecret, data.code, user.twoFactorLastStep);
    if (step != null) user.twoFactorLastStep = step;
    else {
      // A backup code works once.
      const typed = cleanBackup(data.code);
      let used = -1;
      if (typed.length === 8) for (const [i, h] of (user.backupCodes || []).entries()) if (await bcrypt.compare(typed, h)) { used = i; break; }
      if (used < 0) throw new HttpError(400, wrongCode, { code: wrongCode });
      user.backupCodes = user.backupCodes.filter((_, i) => i !== used);
    }
  }
  await user.save();
  startSession(res, user, { mfa: true });
  res.json({ user: publicUser(user), ...(backupCodes ? { backupCodes } : {}), backupLeft: user.backupCodes.length });
});

// New backup codes replace the old ones. Needs the password, because whoever has these can log in.
router.post('/2fa/backup', requireUser, async (req, res) => {
  if (!req.user.twoFactorOn) throw new HttpError(400, 'Two-step login is not on for this account.');
  await confirmPassword(req, parse(z.object({ current: z.string('Type your current password.').max(200) }), req.body).current);
  const user = await User.findById(req.user._id).select('+backupCodes');
  const backupCodes = await makeBackupCodes(user);
  await user.save();
  res.json({ backupCodes });
});

/* ---------- Email check ----------
   With RESEND_API_KEY set, new accounts get a link by email. Until they open it, they can log in but not open projects. */
const hashToken = (t) => createHash('sha256').update(String(t)).digest('hex');
async function sendVerify(user) {
  const token = randomBytes(32).toString('base64url');
  await User.updateOne({ _id: user._id }, { verifyTokenHash: hashToken(token), verifyExpires: new Date(Date.now() + 24 * 60 * 60_000) });
  await sendVerifyEmail(user, token);
}
const byResend = rateLimit({ windowMs: 60 * 60_000, limit: 3, keyGenerator: (req) => `verify:${req.user._id}`, message: { error: 'We already sent several emails. Please wait an hour, and check your Spam folder.' } });

router.post('/verify', async (req, res) => {
  const { token } = parse(z.object({ token: z.string().min(20).max(100) }), req.body);
  const user = await User.findOneAndUpdate(
    { verifyTokenHash: hashToken(token), verifyExpires: { $gt: new Date() } },
    { emailVerified: true, $unset: { verifyTokenHash: 1, verifyExpires: 1 } },
    { new: true },
  );
  if (!user) throw new HttpError(400, 'This link has expired or was already used. Log in, then ask for a new one.');
  res.json({ ok: true });
});

router.post('/verify/resend', requireUser, byResend, async (req, res) => {
  if (req.user.emailVerified !== false) return res.json({ ok: true, already: true });
  if (!emailOn()) throw new HttpError(503, 'Email is not set up on this server. Please contact your admin.');
  try {
    await sendVerify(req.user);
  } catch (err) {
    console.error('Could not send the email check:', err.message);
    throw new HttpError(502, 'We could not send the email right now. Please try again in a few minutes.');
  }
  res.json({ ok: true });
});

/* ---------- Profile picture ---------- */
// The app crops and shrinks the photo to a 256 px JPG first, so the server only stores small files.
const isJpeg = (b) => Buffer.isBuffer(b) && b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
const byAvatar = rateLimit({ windowMs: 60 * 60_000, limit: 20, keyGenerator: (req) => `avatar:${req.user._id}`, message: { error: 'You changed your picture many times. Please wait an hour.' } });
router.put('/me/avatar', requireUser, byAvatar, express.raw({ type: 'image/jpeg', limit: '200kb' }), async (req, res) => {
  if (!isJpeg(req.body)) throw new HttpError(400, 'That file is not a picture we can read. Try a JPG or PNG.');
  req.user.avatar = req.body;
  req.user.avatarAt = new Date();
  await req.user.save();
  res.json({ user: publicUser(req.user) });
});
router.delete('/me/avatar', requireUser, async (req, res) => {
  await User.updateOne({ _id: req.user._id }, { $unset: { avatar: 1, avatarAt: 1 } });
  req.user.avatarAt = undefined;
  res.json({ user: publicUser(req.user) });
});

router.post('/logout', (req, res) => {
  endSession(res);
  res.json({ ok: true });
});

router.get('/me', requireUser, (req, res) => res.json({ user: publicUser(req.user) }));

// The check the app makes when it opens. Visitors who are not logged in get { user: null }, not an error,
// so the browser console stays clean (PageSpeed and Lighthouse count 401 answers as errors).
router.get('/session', async (req, res) => {
  try {
    await requireUser(req, res, () => {});
  } catch (err) {
    if (err instanceof HttpError && err.status === 401) return res.json({ user: null });
    throw err;
  }
  res.json({ user: publicUser(req.user) });
});

router.patch('/me', requireUser, async (req, res) => {
  const data = parse(z.object({ name, expertise }).partial(), req.body);
  if (data.name !== undefined) req.user.name = data.name;
  if (data.expertise !== undefined) req.user.expertise = data.expertise;
  await req.user.save();
  res.json({ user: publicUser(req.user) });
});

// A guided tour was finished or skipped (done: true), or the person wants to take it again (done: false).
export const TOURS = ['welcome', 'project', 'instructor', 'admin'];
router.put('/me/tours', requireUser, async (req, res) => {
  const data = parse(z.object({ id: z.enum(TOURS, 'Unknown tour.'), done: z.boolean() }), req.body);
  await User.updateOne({ _id: req.user._id }, data.done ? { $addToSet: { tours: data.id } } : { $pull: { tours: data.id } });
  const user = await User.findById(req.user._id);
  res.json({ user: publicUser(user) });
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
  startSession(res, req.user, { mfa: req.mfa });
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
  user.failedLogins = 0; // a new password ends any lockout
  user.lockedUntil = undefined;
  await user.save();
  // Admins still need their authenticator code after a password reset.
  if (user.role === 'admin') return res.json({ twoFactor: user.twoFactorOn ? 'verify' : 'setup', next: 'login' });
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
        await Promise.all([Activity.deleteMany({ project: project._id }), Log.deleteMany({ project: project._id }), Image.deleteMany({ project: project._id }), Comment.deleteMany({ project: project._id }), Message.deleteMany({ project: project._id }), ChatSeen.deleteMany({ project: project._id }), Notice.deleteMany({ project: project._id }), RecSheet.deleteMany({ project: project._id }), Recommendation.deleteMany({ project: project._id })]);
        await project.deleteOne();
        continue;
      }
      const next = others.shift();
      project.owner = next.user;
      project.ownerRole = next.role || '';
      project.joinCode = '';
      project.adviserToken = ''; // the new leader decides whether to share a new link
    }
    project.members = others;
    for (const t of project.tasks) if (String(t.assignee) === String(owner)) { t.assignee = undefined; t.dueDate = ''; t.startDate = ''; }
    await project.save();
  }
  // Their chat messages and chat pictures go too.
  const sent = await Message.find({ author: owner }).select('image').lean();
  await Image.deleteMany({ _id: { $in: sent.map((m) => m.image).filter(Boolean) } });
  await Promise.all([Message.deleteMany({ author: owner }), ChatSeen.deleteMany({ user: owner }), Notice.deleteMany({ user: owner }), PushSub.deleteMany({ user: owner })]);
  // An instructor's sections go too; their teams simply leave the section.
  const sections = await Section.find({ instructor: owner }).select('_id').lean();
  await Project.updateMany({ section: { $in: sections.map((s) => s._id) } }, { $unset: { section: 1 } });
  await Promise.all([AiUsage.deleteMany({ user: owner }), IssueReport.deleteMany({ owner }), ReportImage.deleteMany({ owner }), Section.deleteMany({ instructor: owner })]);
  await User.deleteOne({ _id: owner });
  endSession(res);
  res.json({ ok: true });
});
export default router;
