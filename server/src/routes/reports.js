import { Router } from 'express';
import express from 'express';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { IssueReport, ReportImage } from '../models/index.js';
import { HttpError, parse, checkId } from '../lib/http.js';
import { issueGroups, issueTypes, issueLabel } from '../data/issues.js';

// Technical reports: a student tells the admins about a problem, with up to 3 screenshots.
const router = Router();
export const MAX_REPORT_IMAGES = 3;
export const MAX_OPEN_REPORTS = 5;
const text = (max, label) => z.string(`Write the ${label}.`).trim().max(max, `The ${label} is too long. Use at most ${max} characters.`);

const bySender = (limit, windowMs) => rateLimit({ windowMs, limit, standardHeaders: true, legacyHeaders: false, keyGenerator: (req) => String(req.user._id), message: { error: 'You sent many reports. Please wait a little, then try again.' } });
const sendLimit = bySender(10, 24 * 60 * 60_000);

export const showReport = (r) => ({
  id: r._id,
  type: r.type,
  typeLabel: issueLabel(r.type),
  subject: r.subject,
  details: r.details,
  page: r.page,
  images: r.images,
  status: r.status,
  reply: r.reply,
  repliedBy: r.repliedBy,
  repliedAt: r.repliedAt || null,
  replySeen: r.replySeen,
  createdAt: r.createdAt,
  updatedAt: r.updatedAt,
});

// The student's own report. Admins can open any report.
async function find(req, { own = true } = {}) {
  const filter = { _id: checkId(req.params.id) };
  if (own || req.user.role !== 'admin') filter.owner = req.user._id;
  const report = await IssueReport.findOne(filter);
  if (!report) throw new HttpError(404, 'We could not find that report.');
  return report;
}

router.get('/', async (req, res) => {
  const reports = await IssueReport.find({ owner: req.user._id }).sort('-createdAt').limit(50);
  res.json({ reports: reports.map((r) => showReport(r)), groups: issueGroups });
});

// For the small dot in the menu: how many admin replies the student has not read yet.
router.get('/unread', async (req, res) => {
  res.json({ unread: await IssueReport.countDocuments({ owner: req.user._id, replySeen: false }) });
});

router.post('/seen', async (req, res) => {
  await IssueReport.updateMany({ owner: req.user._id, replySeen: false }, { replySeen: true });
  res.json({ ok: true });
});

router.post('/', sendLimit, async (req, res) => {
  const data = parse(z.object({
    type: z.enum(issueTypes.map((t) => t.key), 'Choose what kind of problem it is.'),
    subject: text(120, 'short title').min(4, 'Write a short title, for example “PDF download stops”.'),
    details: text(2000, 'details').min(15, 'Tell us a little more: what you did, and what happened. At least 15 characters.'),
    page: text(200, 'page').optional().default(''),
  }), req.body);
  const open = await IssueReport.countDocuments({ owner: req.user._id, status: { $ne: 'resolved' } });
  if (open >= MAX_OPEN_REPORTS) throw new HttpError(400, `You already have ${MAX_OPEN_REPORTS} reports waiting. Please wait for an admin to answer them first.`);
  const report = await IssueReport.create({ ...data, owner: req.user._id });
  res.status(201).json({ report: showReport(report) });
});

// A student can take back a report the admins have not started on yet.
router.delete('/:id', async (req, res) => {
  const report = await find(req);
  if (report.status !== 'open') throw new HttpError(400, 'An admin is already working on this report, so it cannot be deleted.');
  await ReportImage.deleteMany({ report: report._id });
  await report.deleteOne();
  res.json({ ok: true });
});

/* ---------- Screenshots ---------- */
// Our app turns every picture into a JPG before it uploads. We check the real bytes too.
const isJpeg = (b) => Buffer.isBuffer(b) && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;

router.post('/:id/images', express.raw({ type: 'image/jpeg', limit: '700kb' }), async (req, res) => {
  const report = await find(req);
  if (!isJpeg(req.body) || req.get('Content-Type') !== 'image/jpeg') throw new HttpError(400, 'That file is not a picture we can read.');
  if (report.status === 'resolved') throw new HttpError(400, 'This report is already resolved. Send a new report instead.');
  if (report.images.length >= MAX_REPORT_IMAGES) throw new HttpError(400, `You can add up to ${MAX_REPORT_IMAGES} screenshots to a report.`);
  const image = await ReportImage.create({ owner: req.user._id, report: report._id, mime: 'image/jpeg', data: req.body });
  report.images.push(image._id);
  await report.save();
  res.status(201).json({ report: showReport(report) });
});

router.delete('/:id/images/:imageId', async (req, res) => {
  const report = await find(req);
  const id = checkId(req.params.imageId);
  if (report.status !== 'open') throw new HttpError(400, 'An admin is already working on this report, so its screenshots cannot change.');
  if (!report.images.some((i) => String(i) === id)) throw new HttpError(404, 'We could not find that picture.');
  report.images.pull(id);
  await report.save();
  await ReportImage.deleteOne({ _id: id, report: report._id });
  res.json({ report: showReport(report) });
});

// The sender and the admins can see the screenshots.
router.get('/:id/images/:imageId', async (req, res) => {
  const report = await find(req, { own: false });
  const image = await ReportImage.findOne({ _id: checkId(req.params.imageId), report: report._id });
  if (!image) throw new HttpError(404, 'We could not find that picture.');
  res.set({ 'Content-Type': image.mime, 'Cache-Control': 'private, max-age=3600', 'Content-Disposition': 'inline' }).send(image.data);
});

export default router;
