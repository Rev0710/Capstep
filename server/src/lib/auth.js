import jwt from 'jsonwebtoken';
import { config } from '../config.js';
import { User } from '../models/index.js';
import { HttpError } from './http.js';

const COOKIE = 'capstep_session';
const WEEK = 7 * 24 * 60 * 60 * 1000;
// The cookie is httpOnly, so scripts on the page can never read it.
const cookieOptions = () => ({ httpOnly: true, secure: config.isProd, sameSite: 'lax', path: '/' });

// mfa: this session passed two-step login. Admin pages need it.
export function startSession(res, user, { mfa = false } = {}) {
  const token = jwt.sign({ sub: String(user._id), v: user.tokenVersion, ...(mfa ? { mfa: true } : {}) }, config.jwtSecret, { expiresIn: '7d', algorithm: 'HS256' });
  res.cookie(COOKIE, token, { ...cookieOptions(), maxAge: WEEK });
}
export const endSession = (res) => res.clearCookie(COOKIE, cookieOptions());

export async function requireUser(req, res, next) {
  let data;
  try {
    data = jwt.verify(req.cookies[COOKIE] || '', config.jwtSecret, { algorithms: ['HS256'] });
  } catch {
    throw new HttpError(401, 'Please log in first.');
  }
  const user = await User.findById(data.sub);
  if (!user || !user.active || user.tokenVersion !== data.v) {
    endSession(res);
    throw new HttpError(401, 'Your session has ended. Please log in again.');
  }
  req.user = user;
  req.mfa = data.mfa === true;
  // Seen recently, for the admin dashboard. Saved at most every 10 minutes and never waited for.
  if (!user.lastSeenAt || Date.now() - user.lastSeenAt > 600_000) User.updateOne({ _id: user._id }, { lastSeenAt: new Date() }).catch(() => {});
  next();
}

// A short ticket between the password step and the code step of two-step login.
export const twoFactorTicket = (user) => jwt.sign({ sub: String(user._id), v: user.tokenVersion, purpose: '2fa' }, config.jwtSecret, { expiresIn: '10m', algorithm: 'HS256' });
export function readTicket(ticket) {
  try {
    const data = jwt.verify(String(ticket || ''), config.jwtSecret, { algorithms: ['HS256'] });
    if (data.purpose === '2fa') return data;
  } catch { /* expired or changed */ }
  throw new HttpError(401, 'This login step has expired. Please log in again.');
}

export function requireAdmin(req, res, next) {
  if (req.user?.role !== 'admin') throw new HttpError(403, 'Only an admin can open this.');
  if (!req.mfa) throw new HttpError(403, 'For safety, admin pages need two-step login. Log out, then log in again to set it up.', { code: 'needs_2fa' });
  next();
}
export const avatarUrl = (id, at) => (at ? `/api/users/${id}/avatar?v=${new Date(at).getTime()}` : '');
export const publicUser = (u) => ({ id: String(u._id), name: u.name, email: u.email, role: u.role, expertise: u.expertise || '', twoFactorOn: !!u.twoFactorOn, emailVerified: u.emailVerified !== false, avatar: avatarUrl(u._id, u.avatarAt), tours: [...(u.tours || [])] });

// Projects open only after the email is confirmed (when email checks are on).
export function requireVerified(req, res, next) {
  if (req.user.emailVerified === false) throw new HttpError(403, 'Please confirm your email first. Open the link we sent to your Gmail.', { code: 'needs_verify' });
  next();
}
