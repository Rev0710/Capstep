import { Router } from 'express';
import { contributions, contribQuery } from '../lib/contrib.js';
import { defenseRouter, defenseBrief } from '../lib/defense.js';
import express from 'express';
import mongoose from 'mongoose';
import { EXPERTISE } from '../data/expertise.js';
import { randomBytes, randomInt } from 'node:crypto';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { Project, Template, Log, Image, Comment, Section } from '../models/index.js';
import { cleanSectionCode } from './sections.js';
import { unreadCount } from './chat.js';
import { Message, ChatSeen, Notice } from '../models/index.js';
import { noticeAssigned } from './notifications.js';
import { commentSummary, listComments, addComment } from '../lib/comments.js';
import { HttpError, parse, checkId } from '../lib/http.js';
import { getProgress } from '../lib/progress.js';
import { reviewTask, askGuide, aiReady } from '../lib/ai.js';
import { methods } from '../data/templates.js';
import { toolsFor } from '../data/tools.js';
import { buildReport, reportPdf, logCsv, fileName, namesOf } from '../lib/report.js';
import { record, taskState, listActivity, activityQuery } from '../lib/activity.js';
import { activityRouter } from './activity.js';
import { recommendationsRouter } from './recommendations.js';
import { chaptersRouter } from './chapters.js';
import { RecSheet, Recommendation } from '../models/index.js';
import { Activity } from '../models/index.js';

const router = Router();
const MAX_IMAGES = 3;
const text = (max, label) => z.string().trim().max(max, `${label} is too long. Use at most ${max} characters.`);
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Choose a date.').refine((d) => !Number.isNaN(Date.parse(d)) && new Date(d).toISOString().startsWith(d), 'Choose a real date.');
const optionalDay = z.union([z.literal(''), day]);

const details = {
  title: text(140, 'The title').min(3, 'Give your project a title.'),
  description: text(1500, 'The description'),
  method: z.enum(methods.map((m) => m.key), 'Choose a development model.'),
  team: z.array(text(80, 'A name').min(1)).max(10, 'Add at most 10 members.'),
  adviser: text(80, 'The name'),
  school: text(120, 'The school name'),
  preOralDate: optionalDay,
};

// Only the owner and the teammates who joined can open a project.
const mine = (user) => ({ $or: [{ owner: user._id }, { 'members.user': user._id }] });
const isOwner = (project, user) => String(project.owner) === String(user._id);
async function open(req) {
  const project = await Project.findOne({ _id: checkId(req.params.id), ...mine(req.user) });
  if (!project) throw new HttpError(404, 'We could not find that project.');
  return project;
}
async function openAsOwner(req) {
  const project = await open(req);
  if (!isOwner(project, req.user)) throw new HttpError(403, 'Only the project owner can do this.');
  return project;
}
function findTask(project, id) {
  const task = project.tasks.id(checkId(id));
  if (!task) throw new HttpError(404, 'We could not find that task.');
  return task;
}
function checkOpen(project, task) {
  const phase = getProgress(project).phases.find((p) => p.key === task.phaseKey);
  if (!phase?.unlocked) throw new HttpError(409, 'This phase opens when most of the phase before it is finished.');
}
// What the app receives. Only the owner gets the join code.
async function view(p, user) {
  const { members, joinCode, adviserToken, owner, section, defense, ...project } = p.toObject({ versionKey: false });
  const inSection = section && (await Section.findById(section).lean());
  const names = await namesOf([owner, ...members.map((m) => m.user), ...project.tasks.map((t) => t.completedBy), ...project.tasks.map((t) => t.assignee)]);
  const role = isOwner(p, user) ? 'owner' : 'member';
  return {
    ...project,
    tasks: project.tasks.map((t) => ({ ...t, completedByName: t.completedBy ? names(t.completedBy) : '', assigneeName: t.assignee ? names(t.assignee) : '' })),
    // teamRole is the leader's choice, or else the person's own expertise. chosenRole is only the leader's choice.
    people: [{ id: owner, name: names(owner), avatar: names.avatar(owner), role: 'owner', chosenRole: project.ownerRole, expertise: names.expertise(owner), teamRole: project.ownerRole || names.expertise(owner) }, ...members.map((m) => ({ id: m.user, name: names(m.user), avatar: names.avatar(m.user), role: 'member', chosenRole: m.role, expertise: names.expertise(m.user), teamRole: m.role || names.expertise(m.user), joinedAt: m.joinedAt }))],
    tools: toolsFor(project.type, project.installable),
    defense: defenseBrief(p),
    me: { id: user._id, role },
    ...(role === 'owner' ? { joinCode, adviserToken } : {}),
    adviserOn: !!adviserToken,
    section: inSection ? { name: inSection.name, instructorName: (await namesOf([inSection.instructor]))(inSection.instructor) } : null,
    comments: await commentSummary(p._id),
    chatUnread: await unreadCount(p._id, user),
    progress: getProgress(p),
    ai: aiReady(),
  };
}

router.get('/', async (req, res) => {
  const list = await Project.find(mine(req.user)).sort('-updatedAt');
  res.json({ projects: list.map((p) => ({ _id: p._id, title: p.title, typeTitle: p.typeTitle, installable: p.installable, preOralDate: p.preOralDate, people: p.members.length + 1, role: isOwner(p, req.user) ? 'owner' : 'member', percent: getProgress(p).percent })) });
});

router.post('/', async (req, res) => {
  const schema = z.object({
    title: details.title, type: z.string().max(40), installable: z.boolean().default(false), method: details.method,
    description: details.description.default(''), team: details.team.default([]), adviser: details.adviser.default(''), school: details.school.default(''), preOralDate: details.preOralDate.default(''),
  });
  const data = parse(schema, req.body);
  const template = await Template.findOne({ type: data.type }).lean();
  if (!template) throw new HttpError(400, 'Choose what you want to create.');
  if ((await Project.countDocuments({ owner: req.user._id })) >= 10) throw new HttpError(400, 'You can have up to 10 projects. Delete one you no longer need.');

  const installable = template.installQuestion && data.installable;
  const tasks = template.phases.flatMap((p) => p.tasks.map((t) => ({ ...t, phaseKey: p.key })));
  if (installable) {
    const at = tasks.findLastIndex((t) => t.phaseKey === 'build') + 1;
    tasks.splice(at, 0, { key: 'install', phaseKey: 'build', title: 'Make it installable', how: 'Add a web app manifest, icons and a service worker. Then install it on a phone and a laptop.', proof: 'A photo of the installed app.' });
  }
  const project = await Project.create({
    ...data, installable, owner: req.user._id, typeTitle: template.title,
    phases: template.phases.map(({ key, title, about, weight }) => ({ key, title, about, weight })),
    tasks,
    tools: template.tools.filter((t) => t.only === 'all' || (t.only === 'installable') === installable),
  });
  await record(project, req.user, 'project.created', { data: { title: project.title } });
  res.status(201).json({ project: await view(project, req.user) });
});

router.get('/:id', async (req, res) => res.json({ project: await view(await open(req), req.user) }));

router.patch('/:id', async (req, res) => {
  const project = await open(req);
  const data = parse(z.object({ ...details, panelSummary: text(3000, 'Your summary') }).partial(), req.body);
  const changed = Object.keys(data).filter((k) => JSON.stringify(project.get(k) ?? '') !== JSON.stringify(data[k] ?? ''));
  project.set(data);
  await project.save();
  if (changed.length) await record(project, req.user, 'project.edited', { data: { fields: listWords(changed.map((k) => FIELD_WORDS[k] || k)) } });
  res.json({ project: await view(project, req.user) });
});

const FIELD_WORDS = { title: 'title', description: 'description', method: 'development model', team: 'team names', adviser: 'adviser', school: 'school', preOralDate: 'pre-oral date', panelSummary: 'panel summary' };
const listWords = (w) => (w.length < 2 ? w.join('') : `${w.slice(0, -1).join(', ')} and ${w.at(-1)}`);

// The leader joins a class section with the instructor's code, so the instructor can follow the team.
router.post('/:id/section', async (req, res) => {
  const project = await openAsOwner(req);
  const code = cleanSectionCode(parse(z.object({ code: z.string('Type the code from your instructor.').max(20) }), req.body).code);
  const found = code.length === 6 && (await Section.findOne({ code }));
  if (!found) throw new HttpError(400, 'This section code is not correct. Check it with your instructor.', { code: 'This section code is not correct. Check it with your instructor.' });
  project.section = found._id;
  await project.save();
  await record(project, req.user, 'team.section', { data: { name: found.name } });
  res.json({ project: await view(project, req.user) });
});
router.delete('/:id/section', async (req, res) => {
  const project = await openAsOwner(req);
  const old = project.section && (await Section.findById(project.section).lean());
  project.section = undefined;
  await project.save();
  await record(project, req.user, 'team.section_left', { data: { name: old?.name || '' } });
  res.json({ project: await view(project, req.user) });
});

router.delete('/:id', async (req, res) => {
  const project = await openAsOwner(req);
  await Promise.all([Log.deleteMany({ project: project._id }), Image.deleteMany({ project: project._id }), Comment.deleteMany({ project: project._id }), Message.deleteMany({ project: project._id }), ChatSeen.deleteMany({ project: project._id }), Notice.deleteMany({ project: project._id }), Activity.deleteMany({ project: project._id }), RecSheet.deleteMany({ project: project._id }), Recommendation.deleteMany({ project: project._id })]);
  await project.deleteOne();
  res.json({ ok: true });
});

/* ---------- Team ---------- */
const MAX_PEOPLE = 10;
const LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // no 0, O, 1, I or L, because they look alike
const newCode = () => Array.from({ length: 8 }, () => LETTERS[randomInt(LETTERS.length)]).join('');
const byUser = rateLimit({
  windowMs: 15 * 60_000, limit: 10, skipSuccessfulRequests: true,
  keyGenerator: (req) => `join:${req.user._id}`,
  message: { error: 'Too many wrong codes. Please wait 15 minutes, then try again.' },
});
async function findByCode(value) {
  const code = String(value).toUpperCase().replace(/[^A-Z0-9]/g, '');
  const project = code.length === 8 ? await Project.findOne({ joinCode: code }) : null;
  if (!project) throw new HttpError(404, 'This code does not work. Ask the project owner for a new one.');
  return project;
}
const inside = (project, user) => isOwner(project, user) || project.members.some((m) => String(m.user) === String(user._id));

// Shows the title first, so a student can check the project before joining.
router.get('/join/:code', byUser, async (req, res) => {
  const project = await findByCode(req.params.code);
  const names = await namesOf([project.owner]);
  res.json({ title: project.title, owner: names(project.owner), id: inside(project, req.user) ? project._id : null });
});
router.post('/join/:code', byUser, async (req, res) => {
  const project = await findByCode(req.params.code);
  if (!inside(project, req.user)) {
    if (project.members.length + 1 >= MAX_PEOPLE) throw new HttpError(400, `This team is full. A project can have up to ${MAX_PEOPLE} people.`);
    project.members.push({ user: req.user._id, joinedAt: new Date() });
    await project.save();
    await record(project, req.user, 'team.joined');
  }
  res.json({ id: project._id });
});
// A new code replaces the old one. Turning it off stops new people from joining.
router.post('/:id/code', async (req, res) => {
  const project = await openAsOwner(req);
  const { on } = parse(z.object({ on: z.boolean() }), req.body);
  project.joinCode = on ? newCode() : '';
  await project.save();
  await record(project, req.user, 'team.code', { data: { on } });
  res.json({ project: await view(project, req.user) });
});
// The owner can remove anyone. A teammate can only remove themselves.
router.delete('/:id/members/:userId', async (req, res) => {
  const project = await open(req);
  const id = checkId(req.params.userId);
  const leaving = id === String(req.user._id);
  if (!isOwner(project, req.user) && !leaving) throw new HttpError(403, 'Only the project owner can do this.');
  if (!project.members.some((m) => String(m.user) === id)) throw new HttpError(404, 'We could not find that teammate.');
  project.members = project.members.filter((m) => String(m.user) !== id);
  unassign(project, id);
  await project.save();
  await record(project, req.user, leaving ? 'team.left' : 'team.removed', { data: leaving ? {} : { who: (await namesOf([id]))(id) } });
  res.json(leaving ? { ok: true } : { project: await view(project, req.user) });
});

/* ---------- Adviser link and comments ---------- */
// A new link replaces the old one, so the leader can stop a link that was shared by mistake.
router.post('/:id/adviser', async (req, res) => {
  const project = await openAsOwner(req);
  const { on } = parse(z.object({ on: z.boolean() }), req.body);
  project.adviserToken = on ? randomBytes(24).toString('base64url') : '';
  await project.save();
  await record(project, req.user, 'team.adviser', { data: { on } });
  res.json({ project: await view(project, req.user) });
});
router.get('/:id/tasks/:taskId/comments', async (req, res) => {
  const project = await open(req);
  res.json({ comments: await listComments(project._id, findTask(project, req.params.taskId)._id, req.user._id) });
});
router.post('/:id/tasks/:taskId/comments', async (req, res) => {
  const project = await open(req);
  const task = findTask(project, req.params.taskId);
  await addComment(project, task, { author: req.user._id }, req.body);
  res.status(201).json({ comments: await listComments(project._id, task._id, req.user._id), project: await view(project, req.user) });
});

/* ---------- Team roles and assigned tasks (leader only) ---------- */
// Tasks of someone who left go back to the leader to give to another person.
export function unassign(project, userId) {
  for (const t of project.tasks) if (String(t.assignee) === String(userId)) { t.assignee = undefined; t.dueDate = ''; t.startDate = ''; }
}
const inTeam = (project, id) => String(project.owner) === id || project.members.some((m) => String(m.user) === id);

router.patch('/:id/people/:userId', async (req, res) => {
  const project = await openAsOwner(req);
  const id = checkId(req.params.userId);
  if (!inTeam(project, id)) throw new HttpError(404, 'We could not find that teammate.');
  // An empty role means: use the person's own expertise.
  const { teamRole } = parse(z.object({ teamRole: z.union([z.literal(''), z.enum(EXPERTISE, 'Choose one of the roles.')]) }), req.body);
  if (String(project.owner) === id) project.ownerRole = teamRole;
  else project.members.find((m) => String(m.user) === id).role = teamRole;
  await project.save();
  await record(project, req.user, 'team.role', { data: { who: (await namesOf([id]))(id), role: teamRole } });
  res.json({ project: await view(project, req.user) });
});

router.patch('/:id/tasks/:taskId/assign', async (req, res) => {
  const project = await openAsOwner(req);
  const task = findTask(project, req.params.taskId);
  // startDate is left out by older screens; then the old start date stays.
  const data = parse(z.object({ assignee: z.string().max(40), dueDate: optionalDay, startDate: optionalDay.optional() }), req.body);
  const before = `${task.assignee || ''}|${task.dueDate}`;
  const was = task.assignee;
  if (!data.assignee) {
    if (data.dueDate) throw new HttpError(400, 'Choose who will do it first.', { assignee: 'Choose who will do it first.' });
    task.assignee = undefined;
    task.dueDate = '';
    task.startDate = '';
  } else {
    if (!mongoose.isValidObjectId(data.assignee) || !inTeam(project, data.assignee)) throw new HttpError(400, 'Choose someone from your team.', { assignee: 'Choose someone from your team.' });
    if (!data.dueDate) throw new HttpError(400, 'Choose a due date.', { dueDate: 'Choose a due date.' });
    const start = data.startDate ?? task.startDate ?? '';
    if (start && start > data.dueDate) throw new HttpError(400, 'The start date must be on or before the due date.', { startDate: 'The start date must be on or before the due date.' });
    task.assignee = data.assignee;
    task.dueDate = data.dueDate;
    task.startDate = start;
  }
  await project.save();
  if (before !== `${task.assignee || ''}|${task.dueDate}`) {
    await noticeAssigned(project, task, req.user);
    const names = await namesOf([was, task.assignee]);
    if (task.assignee) await record(project, req.user, 'task.assigned', { task, data: { to: names(task.assignee), due: task.dueDate } });
    else if (was) await record(project, req.user, 'task.unassigned', { task, data: { from: names(was) } });
  }
  res.json({ project: await view(project, req.user) });
});

/* ---------- Tasks the leader adds (leader only) ---------- */
export const MAX_CUSTOM_TASKS = 40;
const taskText = z.object({
  title: z.string('Give the task a name.').trim().min(3, 'Give the task a name of at least 3 characters.').max(120, 'Keep the name under 120 characters.'),
  how: text(600, 'What to do').default(''),
  proof: text(300, 'What to show').default(''),
});
function customTask(project, id) {
  const task = findTask(project, id);
  if (!task.custom) throw new HttpError(400, 'Only tasks your team added can be changed or deleted.');
  return task;
}

router.post('/:id/tasks', async (req, res) => {
  const project = await openAsOwner(req);
  const data = parse(taskText.extend({ phaseKey: z.string().max(40) }), req.body);
  if (!project.phases.some((p) => p.key === data.phaseKey)) throw new HttpError(400, 'Choose a phase.');
  if (project.tasks.filter((t) => t.custom).length >= MAX_CUSTOM_TASKS) throw new HttpError(400, `A project can have at most ${MAX_CUSTOM_TASKS} added tasks.`);
  // New tasks go at the end of their phase.
  const at = project.tasks.findLastIndex((t) => t.phaseKey === data.phaseKey) + 1 || project.tasks.length;
  project.tasks.splice(at, 0, { ...data, key: `custom-${randomBytes(4).toString('hex')}`, custom: true });
  await project.save();
  await record(project, req.user, 'task.added', { task: project.tasks[at] });
  res.status(201).json({ project: await view(project, req.user), taskId: project.tasks[at]._id });
});

// What happened in the project. The team can undo their own finish or reopen for a few minutes.
router.use('/:id/activity', activityRouter(open, { afterUndo: async (p, req) => ({ project: await view(p, req.user) }) }));

// Thesis chapters: the team submits, the instructor (or the leader without a section) reviews.
router.use('/:id/chapters', chaptersRouter(open, (req, p) => (isOwner(p, req.user) ? 'leader' : 'member')));

// Panel recommendations: open to the whole team.
router.use('/:id/recommendations', recommendationsRouter(open, (req, p) => (isOwner(p, req.user) ? 'leader' : 'member')));

// Defense schedule, score sheet and scores. The leader types in the scores; teammates read them once complete.
router.use('/:id/defense', defenseRouter(open, (req, p) => (isOwner(p, req.user) ? 'leader' : 'member'), (project, phaseKey, tasks) => {
  if (project.tasks.filter((t) => t.custom).length + tasks.length > MAX_CUSTOM_TASKS) throw new HttpError(400, `A project can have at most ${MAX_CUSTOM_TASKS} added tasks. Delete some added tasks first.`);
  const at = project.tasks.findLastIndex((t) => t.phaseKey === phaseKey) + 1 || project.tasks.length;
  project.tasks.splice(at, 0, ...tasks.map((t) => ({ ...t, phaseKey, custom: true })));
}));

router.patch('/:id/tasks/:taskId/details', async (req, res) => {
  const project = await openAsOwner(req);
  const task = customTask(project, req.params.taskId);
  Object.assign(task, parse(taskText, req.body));
  task.rev += 1;
  await project.save();
  await record(project, req.user, 'task.edited', { task });
  res.json({ project: await view(project, req.user) });
});

router.delete('/:id/tasks/:taskId', async (req, res) => {
  const project = await openAsOwner(req);
  const task = customTask(project, req.params.taskId);
  const images = [...task.images];
  project.tasks.pull(task._id);
  await project.save();
  await record(project, req.user, 'task.deleted', { data: { task: task.title } });
  await Promise.all([Image.deleteMany({ _id: { $in: images }, project: project._id }), Comment.deleteMany({ project: project._id, task: task._id }), Notice.deleteMany({ project: project._id, task: task._id })]);
  res.json({ project: await view(project, req.user) });
});

/* ---------- Tasks ---------- */
const link = z.url({ protocol: /^https?$/, error: 'Use a full link that starts with https://' }).max(500, 'That link is too long.');

// Saves the proof. "finish" also counts the task.
router.patch('/:id/tasks/:taskId', async (req, res) => {
  const project = await open(req);
  const task = findTask(project, req.params.taskId);
  const data = parse(z.object({ note: text(2000, 'Your note'), links: z.array(link).max(5, 'Add at most 5 links.'), finish: z.boolean(), rev: z.number().int() }).partial(), req.body);
  checkOpen(project, task);
  if (data.rev !== undefined && data.rev !== task.rev) throw new HttpError(409, 'A teammate just changed this task. Copy your text first, then load the latest version.');
  const changed = (data.note !== undefined && data.note !== task.note) || (data.links !== undefined && data.links.join('\n') !== task.links.join('\n'));
  if (data.note !== undefined) task.note = data.note;
  if (data.links !== undefined) task.links = data.links;
  if (changed) clearReview(task);
  const prior = taskState(task);

  if (data.finish === true) {
    if (task.note.length < 20 && !task.links.length && !task.images.length) throw new HttpError(400, 'Show what you did first. Write at least 20 characters, or add a link or a screenshot.');
    // The student has the last word, but the report shows that the AI disagreed.
    task.countedAnyway = task.review?.verdict === 'needs_fix';
    markDone(task, req.user);
  } else if (data.finish === false) {
    markNotDone(task, 'todo');
  }
  task.rev += 1;
  await project.save();
  if (data.finish === true && prior.status !== 'done') await record(project, req.user, 'task.done', { task, undo: prior });
  else if (data.finish === false && prior.status === 'done') await record(project, req.user, 'task.reopened', { task, undo: prior });
  res.json({ project: await view(project, req.user) });
});

function markDone(task, user) {
  if (task.status !== 'done') {
    task.completedAt = new Date();
    task.completedBy = user._id;
  }
  task.status = 'done';
}
function markNotDone(task, status) {
  task.status = status;
  task.completedAt = undefined;
  task.completedBy = undefined;
  task.countedAnyway = false;
}
function clearReview(task) {
  // Old feedback does not fit new proof.
  task.review = undefined;
  task.countedAnyway = false;
  if (task.status === 'needs_fix') task.status = 'todo';
}

router.post('/:id/tasks/:taskId/review', async (req, res) => {
  const before = await open(req);
  const target = findTask(before, req.params.taskId);
  checkOpen(before, target);
  if (!target.note && !target.links.length && !target.images.length) throw new HttpError(400, 'Add a note, a link or a screenshot first, so the AI guide has something to check.');
  const images = await Image.find({ _id: { $in: target.images }, project: before._id });
  const review = await reviewTask(req.user, before, target, images.map((i) => ({ mime: i.mime, base64: i.data.toString('base64') })));

  // Load again, because the student may have saved something while the AI was thinking.
  const project = await open(req);
  const task = findTask(project, req.params.taskId);
  const same = task.note === target.note && String(task.links) === String(target.links) && String(task.images) === String(target.images);
  if (!same) throw new HttpError(409, 'You changed your proof while the AI guide was checking it. Please ask again.');
  const prior = taskState(task);
  task.review = { ...review, at: new Date() };
  task.countedAnyway = false;
  if (review.verdict === 'needs_fix') {
    markNotDone(task, 'needs_fix');
  } else {
    markDone(task, req.user);
  }
  task.rev += 1;
  await project.save();
  if (task.status === 'done' && prior.status !== 'done') await record(project, req.user, 'task.done_ai', { task, undo: prior });
  else if (task.status === 'needs_fix') await record(project, req.user, 'task.needs_fix', { task });
  res.json({ project: await view(project, req.user) });
});

/* ---------- Screenshots ---------- */
// Our app turns every picture into a JPG before it uploads.
const signatures = { 'image/jpeg': (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff };

router.post('/:id/tasks/:taskId/images', express.raw({ type: Object.keys(signatures), limit: '700kb' }), async (req, res) => {
  const project = await open(req);
  const task = findTask(project, req.params.taskId);
  checkOpen(project, task);
  const mime = req.get('Content-Type');
  // Look at the real bytes, not only the file type the browser reports.
  if (!Buffer.isBuffer(req.body) || !signatures[mime]?.(req.body)) throw new HttpError(400, 'That file is not a picture we can read.');
  if (task.images.length >= MAX_IMAGES) throw new HttpError(400, `You can add up to ${MAX_IMAGES} screenshots for each task.`);
  const image = await Image.create({ owner: req.user._id, project: project._id, mime, data: req.body });
  task.images.push(image._id);
  task.rev += 1;
  clearReview(task);
  await project.save();
  await record(project, req.user, 'file.added', { task });
  res.status(201).json({ project: await view(project, req.user) });
});

router.delete('/:id/tasks/:taskId/images/:imageId', async (req, res) => {
  const project = await open(req);
  const task = findTask(project, req.params.taskId);
  const id = checkId(req.params.imageId);
  if (!task.images.some((i) => String(i) === id)) throw new HttpError(404, 'We could not find that picture.');
  task.images.pull(id);
  task.rev += 1;
  clearReview(task);
  await project.save();
  await Image.deleteOne({ _id: id, project: project._id });
  await record(project, req.user, 'file.removed', { task });
  res.json({ project: await view(project, req.user) });
});

router.get('/:id/images/:imageId', async (req, res) => {
  const project = await open(req);
  const image = await Image.findOne({ _id: checkId(req.params.imageId), project: project._id });
  if (!image) throw new HttpError(404, 'We could not find that picture.');
  res.set('Content-Type', image.mime).send(image.data);
});

/* ---------- Daily log ---------- */
const logSchema = z.object({
  date: day,
  done: text(1000, 'This').min(5, 'Write what you did today.'),
  problem: text(500, 'This').default(''),
  next: text(500, 'This').default(''),
  hours: z.number('Type the hours as a number.').min(0, 'Hours cannot be below 0.').max(24, 'A day only has 24 hours.').default(0),
  task: z.union([z.literal(''), z.string().max(40)]).default(''),
});

router.get('/:id/logs', async (req, res) => {
  const project = await open(req);
  const logs = await Log.find({ project: project._id }).sort('-date -createdAt').lean();
  const names = await namesOf(logs.map((l) => l.owner));
  res.json({ logs: logs.map(({ owner, ...l }) => ({ ...l, by: names(owner), avatar: names.avatar(owner), mine: String(owner) === String(req.user._id) })) });
});
function readLog(project, body) {
  const data = parse(logSchema, body);
  return { ...data, task: data.task ? findTask(project, data.task)._id : undefined };
}
router.post('/:id/logs', async (req, res) => {
  const project = await open(req);
  if ((await Log.countDocuments({ project: project._id })) >= 2000) throw new HttpError(400, 'This project has reached the limit of 2,000 entries.');
  const log = await Log.create({ ...readLog(project, req.body), project: project._id, owner: req.user._id });
  await record(project, req.user, 'log.added', { data: { date: log.date, hours: log.hours } });
  res.status(201).json({ log });
});
router.put('/:id/logs/:logId', async (req, res) => {
  const project = await open(req);
  const log = await Log.findOne({ _id: checkId(req.params.logId), project: project._id, owner: req.user._id });
  if (!log) throw new HttpError(404, 'We could not find that entry among your own logs.');
  log.set(readLog(project, req.body));
  await log.save();
  await record(project, req.user, 'log.edited', { data: { date: log.date } });
  res.json({ log });
});
router.delete('/:id/logs/:logId', async (req, res) => {
  const project = await open(req);
  const log = await Log.findOneAndDelete({ _id: checkId(req.params.logId), project: project._id, owner: req.user._id });
  if (!log) throw new HttpError(404, 'We could not find that entry among your own logs.');
  await record(project, req.user, 'log.deleted', { data: { date: log.date } });
  res.json({ ok: true });
});

/* ---------- AI guide ---------- */
router.post('/:id/ask', async (req, res) => {
  const project = await open(req);
  const data = parse(z.object({ question: text(800, 'Your question').min(5, 'Type your question first.'), task: z.string().max(40).optional() }), req.body);
  res.json({ answer: await askGuide(req.user, project, data.task ? findTask(project, data.task) : null, data.question) });
});

/* ---------- Panel report ---------- */
const range = z.object({ from: optionalDay.default(''), to: optionalDay.default(''), today: optionalDay.default('') }).refine((r) => !r.from || !r.to || r.from <= r.to, 'The first date must come before the last date.');

// Who did what, for the Team page and the Dashboard.
router.get('/:id/contributions', async (req, res) => {
  const { days } = parse(contribQuery, req.query);
  res.json(await contributions(await open(req), { days, avatars: true }));
});

router.get('/:id/report', async (req, res) => res.json(await buildReport(await open(req), parse(range, req.query))));
router.get('/:id/report.pdf', async (req, res) => {
  const project = await open(req);
  const report = await buildReport(project, parse(range, req.query));
  // The project history, when the team asks for it: tasks, team and defense, without the daily log entries already in the report.
  if (req.query.history === '1') {
    const { from, to } = parse(range, req.query);
    const found = await listActivity({ ...activityQuery({ project: project._id }, { from, to }), kind: { $in: ['task', 'team', 'defense'] } }, null, { limit: 300 });
    report.history = found.items.reverse().map((a) => ({ at: a.at, line: `${a.who.name} ${a.text}` }));
    report.historyMore = found.more;
  }
  const pdf = await reportPdf(report, project, req.user.name);
  res.set({ 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="${fileName(project)}-pre-oral-report.pdf"` }).send(pdf);
});
router.get('/:id/report.csv', async (req, res) => {
  const project = await open(req);
  const report = await buildReport(project, parse(range, req.query));
  res.set({ 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="${fileName(project)}-daily-log.csv"` }).send(logCsv(report));
});
export default router;
