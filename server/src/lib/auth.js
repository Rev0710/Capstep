import jwt from 'jsonwebtoken';
import { config } from '../config.js';
import { User } from '../models/index.js';
import { HttpError } from './http.js';

const COOKIE = 'capstep_session';
const WEEK = 7 * 24 * 60 * 60 * 1000;
// The cookie is httpOnly, so scripts on the page can never read it.
const cookieOptions = () => ({ httpOnly: true, secure: config.isProd, sameSite: 'lax', path: '/' });

export function startSession(res, user) {
  const token = jwt.sign({ sub: String(user._id), v: user.tokenVersion }, config.jwtSecret, { expiresIn: '7d', algorithm: 'HS256' });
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
  next();
}

export function requireAdmin(req, res, next) {
  if (req.user?.role !== 'admin') throw new HttpError(403, 'Only an admin can open this.');
  next();
}
export const publicUser = (u) => ({ id: String(u._id), name: u.name, email: u.email, role: u.role, expertise: u.expertise || '' });
