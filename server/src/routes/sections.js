import { Router } from 'express';
import { activityRouter } from './activity.js';
import { recommendationsRouter } from './recommendations.js';
import { chaptersRouter } from './chapters.js';
import { randomInt } from 'node:crypto';
import { z } from 'zod';
import { Section, Project, Log } from '../models/index.js';
import { HttpError, parse, checkId } from '../lib/http.js';
import { getProgress } from '../lib/progress.js';
import { namesOf } from '../lib/report.js';
import { reviewRouter } from './adviser.js';
import { defenseRouter, defenseBrief } from '../lib/defense.js';

// Class sections for instructors. An instructor sees only their own sections; admins see all of them.
const router = Router();
const LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // no 0, O, 1, I or L
const MAX_SECTIONS = 50;
export const cleanSectionCode = (c) => String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' });

router.use((req, res, next) => {
  const staff = req.user.role === 'instructor' || (req.user.role === 'admin' && req.mfa);
  if (!staff) throw new HttpError(403, 'Only instructors can open class sections. Ask your admin to make your account an instructor.');
  next();
});

const whose = (req) => (req.user.role === 'admin' ? {} : { instructor: req.user._id });
async function openSection(req) {
  const section = await Section.findOne({ _id: checkId(req.params.sectionId), ...whose(req) });
  if (!section) throw new HttpError(404, 'We could not find that section.');
  return section;
}
async function newCode() {
  for (let i = 0; i < 10; i++) {
    const code = Array.from({ length: 6 }, () => LETTERS[randomInt(LETTERS.length)]).join('');
    if (!(await Section.exists({ code }))) return code;
  }
  throw new Error('Could not create a section code');
}
const sectionName = z.string('Type a name for the section.').trim().min(2, 'Type a name, such as BSIT 4A.').max(60, 'Use a shorter name.');
const show = (s, teams, instructorName) => ({ id: s._id, name: s.name, code: `${s.code.slice(0, 3)}-${s.code.slice(3)}`, teams, createdAt: s.createdAt, ...(instructorName ? { instructorName } : {}) });

router.get('/', async (req, res) => {
  const sections = await Section.find(whose(req)).sort('name').lean();
  const counts = await Project.aggregate([{ $match: { section: { $in: sections.map((s) => s._id) } } }, { $group: { _id: '$section', n: { $sum: 1 } } }]);
  const n = Object.fromEntries(counts.map((c) => [String(c._id), c.n]));
  const names = req.user.role === 'admin' ? await namesOf(sections.map((s) => s.instructor)) : null;
  res.json({ sections: sections.map((s) => show(s, n[String(s._id)] || 0, names?.(s.instructor))) });
});

router.post('/', async (req, res) => {
  const { name } = parse(z.object({ name: sectionName }), req.body);
  if ((await Section.countDocuments({ instructor: req.user._id })) >= MAX_SECTIONS) throw new HttpError(400, `You can have up to ${MAX_SECTIONS} sections. Delete an old one first.`);
  const section = await Section.create({ name, instructor: req.user._id, code: await newCode() });
  res.status(201).json({ section: show(section, 0) });
});

// Every team in the section, with what an instructor checks first.
router.get('/:sectionId', async (req, res) => {
  const section = await openSection(req);
  const projects = await Project.find({ section: section._id });
  const lastLogs = await Log.aggregate([{ $match: { project: { $in: projects.map((p) => p._id) } } }, { $group: { _id: '$project', at: { $max: '$createdAt' } } }]);
  const lastLog = Object.fromEntries(lastLogs.map((l) => [String(l._id), l.at]));
  const names = await namesOf(projects.map((p) => p.owner));
  const day = today();
  const teams = projects.map((p) => {
    const progress = getProgress(p);
    const last = [p.updatedAt, lastLog[String(p._id)]].filter(Boolean).sort((a, b) => b - a)[0];
    return {
      id: p._id, title: p.title, typeTitle: p.typeTitle, leader: names(p.owner), people: p.members.length + 1, preOralDate: p.preOralDate,
      percent: progress.percent, doneTasks: progress.doneTasks, totalTasks: progress.totalTasks,
      late: p.tasks.filter((t) => t.dueDate && t.status !== 'done' && t.dueDate < day).length,
      lastActivity: last || null,
      defense: defenseBrief(p),
    };
  }).sort((a, b) => a.title.localeCompare(b.title));
  res.json({ section: show(section, teams.length), teams });
});

router.patch('/:sectionId', async (req, res) => {
  const section = await openSection(req);
  section.name = parse(z.object({ name: sectionName }), req.body).name;
  await section.save();
  res.json({ section: show(section, await Project.countDocuments({ section: section._id })) });
});

// A new code stops the old one. Teams already in the section stay.
router.post('/:sectionId/code', async (req, res) => {
  const section = await openSection(req);
  section.code = await newCode();
  await section.save();
  res.json({ section: show(section, await Project.countDocuments({ section: section._id })) });
});

router.delete('/:sectionId', async (req, res) => {
  const section = await openSection(req);
  await Project.updateMany({ section: section._id }, { $unset: { section: 1 } });
  await section.deleteOne();
  res.json({ ok: true });
});

// Removes a team from the section, for example one that joined the wrong class.
router.delete('/:sectionId/projects/:projectId', async (req, res) => {
  const section = await openSection(req);
  await Project.updateOne({ _id: checkId(req.params.projectId), section: section._id }, { $unset: { section: 1 } });
  res.json({ ok: true });
});

// Read-only project pages, the same as the adviser's. Comments show the instructor's name.
async function openTeam(req) {
  const section = await openSection(req);
  const project = await Project.findOne({ _id: checkId(req.params.projectId), section: section._id });
  if (!project) throw new HttpError(404, 'This team is not in the section anymore.');
  return project;
}
router.use('/:sectionId/projects/:projectId/activity', activityRouter(openTeam));
router.use('/:sectionId/projects/:projectId/chapters', chaptersRouter(openTeam, () => 'instructor'));
router.use('/:sectionId/projects/:projectId/recommendations', recommendationsRouter(openTeam, () => 'instructor'));
router.use('/:sectionId/projects/:projectId/defense', defenseRouter(openTeam, () => 'instructor'));
router.use('/:sectionId/projects/:projectId', reviewRouter(openTeam, (req) => `${req.user.name} (instructor)`));

export default router;
