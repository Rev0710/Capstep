import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import { rateLimit } from 'express-rate-limit';
import mongoose from 'mongoose';
import { config } from './config.js';
import { HttpError } from './lib/http.js';
import { reportError } from './lib/monitor.js';
import { requireUser, requireAdmin, requireVerified } from './lib/auth.js';
import auth from './routes/auth.js';
import projects from './routes/projects.js';
import templates from './routes/templates.js';
import admin from './routes/admin.js';
import search from './routes/search.js';
import reports from './routes/reports.js';
import adviser from './routes/adviser.js';
import sections from './routes/sections.js';
import chat from './routes/chat.js';
import notifications from './routes/notifications.js';
import pushRoutes from './routes/push.js';
import users from './routes/users.js';
import { mine as myActivity } from './routes/activity.js';

export function createApp() {
  const app = express();
  app.set('trust proxy', config.trustProxy);
  app.disable('x-powered-by');
  app.use(helmet());
  app.use(cors({ origin: config.clientOrigins, credentials: true }));
  app.get('/api/health', (req, res) => {
    const ok = mongoose.connection.readyState === 1;
    res.status(ok ? 200 : 503).json({ ok });
  });
  app.use(rateLimit({ windowMs: 60_000, limit: 1000, standardHeaders: true, legacyHeaders: false }));

  // Every change must come from our own app. Other websites cannot send this header.
  app.use((req, res, next) => {
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && req.get('X-Capstep') !== '1') throw new HttpError(403, 'This request was blocked.');
    next();
  });
  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());
  app.use('/api', (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });

  app.use('/api/auth', auth);
  app.use('/api/templates', requireUser, templates);
  app.use('/api/projects/:id/chat', requireUser, requireVerified, chat);
  app.use('/api/projects', requireUser, requireVerified, projects);
  app.use('/api/users', requireUser, users);
  app.use('/api/notifications', requireUser, requireVerified, notifications);
  app.use('/api/push', requireUser, requireVerified, pushRoutes);
  app.use('/api/reports', requireUser, reports);
  app.use('/api/adviser/:token', adviser); // no login: the secret link is the key
  app.use('/api/sections', requireUser, sections);
  app.use('/api/admin', requireUser, requireAdmin, admin);
  app.use('/api/search', requireUser, requireVerified, search);
  app.use('/api/activity', requireUser, requireVerified, myActivity);

  app.use((req, res) => res.status(404).json({ error: 'We could not find that.' }));
  app.use((err, req, res, next) => {
    if (res.headersSent) return next(err);
    if (err instanceof HttpError) return res.status(err.status).json({ error: err.message, fields: err.fields });
    if (err.name === 'VersionError') return res.status(409).json({ error: 'A teammate saved at the same time. Please try again.' });
    if (err.type === 'entity.too.large') return res.status(413).json({ error: 'That file is too large.' });
    if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'That request could not be read.' });
    console.error(err);
    reportError(err, req);
    res.status(500).json({ error: 'Something went wrong on our side. Please try again.' });
  });
  return app;
}
