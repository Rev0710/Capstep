import { Router } from 'express';
import { Activity, Project } from '../models/index.js';
import { HttpError, checkId } from '../lib/http.js';
import { activityQuery, listActivity, activityCsv, record, UNDO_MINUTES } from '../lib/activity.js';
import { namesOf } from '../lib/report.js';

const TASK_STATUS = ['task.done', 'task.done_ai', 'task.reopened', 'task.needs_fix', 'task.undo'];

// A project's history. open() decides who may read it: the team, or the section's instructor.
// afterUndo is given only where the team itself reads it, because only they can undo their own change.
export function activityRouter(open, { afterUndo } = {}) {
  const router = Router({ mergeParams: true });

  router.get('/', async (req, res) => {
    const project = await open(req);
    const found = await listActivity(activityQuery({ project: project._id }, req.query), afterUndo ? req.user : null, { limit: Math.min(Number(req.query.limit) || 40, 60) });
    // The people to filter by: everyone who ever did something here, plus the team now.
    let people;
    if (!req.query.before) {
      const ids = [...new Set([project.owner, ...project.members.map((m) => m.user), ...(await Activity.distinct('actor', { project: project._id }))].filter(Boolean).map(String))];
      const names = await namesOf(ids);
      people = ids.map((id) => ({ id, name: names(id) })).sort((a, b) => a.name.localeCompare(b.name));
    }
    res.json({ ...found, people, undoMinutes: UNDO_MINUTES });
  });

  router.get('/export.csv', async (req, res) => {
    const project = await open(req);
    const { before, ...filters } = req.query;
    const name = `${project.title.replace(/[^\w -]+/g, '').trim().slice(0, 60) || 'project'} - history.csv`;
    res.set('Content-Type', 'text/csv; charset=utf-8').set('Content-Disposition', `attachment; filename="${name}"`);
    res.send(await activityCsv(activityQuery({ project: project._id }, filters)));
  });

  if (afterUndo) {
    // Puts a task back the way it was before you finished or reopened it, within a few minutes.
    router.post('/:entryId/undo', async (req, res) => {
      const project = await open(req);
      const entry = await Activity.findOne({ _id: checkId(req.params.entryId), project: project._id });
      if (!entry || !entry.undo || entry.undone) throw new HttpError(404, 'There is nothing to undo here.');
      if (String(entry.actor) !== String(req.user._id)) throw new HttpError(403, 'Only the person who did this can undo it.');
      if (Date.now() - entry.createdAt > UNDO_MINUTES * 60_000) throw new HttpError(409, `You can undo only within ${UNDO_MINUTES} minutes.`);
      const task = project.tasks.id(entry.task);
      if (!task) throw new HttpError(404, 'This task was deleted.');
      const later = await Activity.exists({ project: project._id, task: task._id, action: { $in: TASK_STATUS }, _id: { $gt: entry._id } });
      const finished = entry.action !== 'task.reopened';
      if (later || (finished ? task.status !== 'done' : task.status === 'done')) throw new HttpError(409, 'Someone changed this task after you. Open it on the roadmap instead.');
      const { status, completedAt, completedBy, countedAnyway } = entry.undo;
      Object.assign(task, { status, completedAt, completedBy, countedAnyway: !!countedAnyway });
      task.rev += 1;
      await project.save();
      entry.undone = true;
      await entry.save();
      await record(project, req.user, 'task.undo', { task, data: { what: finished ? 'finishing' : 'reopening' } });
      res.json(await afterUndo(project, req));
    });
  }
  return router;
}

// Everything you did, across all your projects, newest first.
export const mine = Router();
mine.get('/', async (req, res) => {
  const projects = await Project.find({ $or: [{ owner: req.user._id }, { 'members.user': req.user._id }] }).select('title').lean();
  const titles = new Map(projects.map((p) => [String(p._id), p.title]));
  let ids = projects.map((p) => p._id);
  if (/^[a-f\d]{24}$/i.test(req.query.project || '')) ids = ids.filter((id) => String(id) === req.query.project);
  const found = await listActivity(activityQuery({ actor: req.user._id, project: { $in: ids } }, { ...req.query, person: undefined }), req.user, { limit: 30 });
  res.json({
    ...found,
    items: found.items.map((a) => ({ ...a, projectTitle: titles.get(String(a.project)) || '' })),
    projects: req.query.before ? undefined : projects.map((p) => ({ id: p._id, title: p.title })),
  });
});
