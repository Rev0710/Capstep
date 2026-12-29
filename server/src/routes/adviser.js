import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { Project, Log, Image } from '../models/index.js';
import { HttpError, parse, checkId } from '../lib/http.js';
import { getProgress } from '../lib/progress.js';
import { buildReport, reportPdf, fileName, namesOf } from '../lib/report.js';
import { commentSummary, listComments, addComment } from '../lib/comments.js';
import { contributions, contribQuery } from '../lib/contrib.js';
import { defenseBrief } from '../lib/defense.js';

// Pages for the adviser, opened with the secret link. No account: the link is the key,
// and it only allows reading the project and writing comments.
const TOKEN = /^[A-Za-z0-9_-]{32,64}$/;
const missing = 'This adviser link does not work. It may have been turned off. Ask the team for a new one.';

async function openByToken(req) {
  if (!TOKEN.test(req.params.token)) throw new HttpError(404, missing);
  const project = await Project.findOne({ adviserToken: req.params.token });
  if (!project) throw new HttpError(404, missing);
  return project;
}
export function findTask(project, id) {
  const task = project.tasks.id(checkId(id));
  if (!task) throw new HttpError(404, 'We could not find that task.');
  return task;
}

// The read-only project pages with comments. open(req) finds the project; commenter(req) gives the name on comments.
export function reviewRouter(open, commenter) {
  const router = Router({ mergeParams: true });
  router.get('/', async (req, res) => {
    const p = await open(req);
    const names = await namesOf([p.owner, ...p.members.map((m) => m.user), ...p.tasks.map((t) => t.completedBy), ...p.tasks.map((t) => t.assignee)]);
    const role = (id, chosen) => chosen || names.expertise(id);
    res.json({
      project: {
        title: p.title, description: p.description, typeTitle: p.typeTitle, adviser: p.adviser, school: p.school, preOralDate: p.preOralDate,
        people: [{ name: names(p.owner), leader: true, teamRole: role(p.owner, p.ownerRole) }, ...p.members.map((m) => ({ name: names(m.user), leader: false, teamRole: role(m.user, m.role) }))],
        progress: getProgress(p),
        defense: defenseBrief(p),
        tasks: p.tasks.map((t) => ({ _id: t._id, phaseKey: t.phaseKey, title: t.title, how: t.how, proof: t.proof, status: t.status, note: t.note, links: t.links, images: t.images, completedAt: t.completedAt, completedByName: t.completedBy ? names(t.completedBy) : '', assigneeName: t.assignee ? names(t.assignee) : '', dueDate: t.dueDate, countedAnyway: t.countedAnyway })),
        comments: await commentSummary(p._id),
      },
    });
  });

  router.get('/logs', async (req, res) => {
    const p = await open(req);
    const logs = await Log.find({ project: p._id }).sort('-date -createdAt').lean();
    const names = await namesOf(logs.map((l) => l.owner));
    res.json({ logs: logs.map((l) => ({ _id: l._id, date: l.date, hours: l.hours, done: l.done, problem: l.problem, next: l.next, task: l.task, by: names(l.owner) })) });
  });

  router.get('/contributions', async (req, res) => {
    const { days } = parse(contribQuery, req.query);
    res.json(await contributions(await open(req), { days }));
  });

  router.get('/images/:imageId', async (req, res) => {
    const p = await open(req);
    const image = await Image.findOne({ _id: checkId(req.params.imageId), project: p._id });
    if (!image) throw new HttpError(404, 'We could not find that picture.');
    res.set({ 'Content-Type': image.mime, 'Cache-Control': 'private, max-age=3600' }).send(image.data);
  });

  router.get('/report.pdf', async (req, res) => {
    const p = await open(req);
    const leader = (await namesOf([p.owner]))(p.owner);
    const pdf = await reportPdf(await buildReport(p, {}), p, leader);
    res.set({ 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="${fileName(p)}-progress-report.pdf"` }).send(pdf);
  });

  router.get('/tasks/:taskId/comments', async (req, res) => {
    const p = await open(req);
    res.json({ comments: await listComments(p._id, findTask(p, req.params.taskId)._id) });
  });

  const writing = rateLimit({ windowMs: 60 * 60_000, limit: 40, standardHeaders: true, legacyHeaders: false, message: { error: 'You sent many comments in a short time. Wait a while, then try again.' } });
  router.post('/tasks/:taskId/comments', writing, async (req, res) => {
    const p = await open(req);
    const task = findTask(p, req.params.taskId);
    await addComment(p, task, { fromAdviser: true, adviserName: commenter(req) }, req.body);
    res.status(201).json({ comments: await listComments(p._id, task._id) });
  });
  return router;
}

const router = Router({ mergeParams: true });
router.use(rateLimit({ windowMs: 15 * 60_000, limit: 300, standardHeaders: true, legacyHeaders: false, message: { error: 'Too many requests. Wait a few minutes, then try again.' } }));
router.use(reviewRouter(openByToken, (req) => parse(z.object({ name: z.string().trim().min(2, 'Type your name first.').max(80, 'Your name is too long.') }), req.body).name));

export default router;
