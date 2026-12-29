import { Router } from 'express';
import { z } from 'zod';
import { Notice } from '../models/index.js';
import { HttpError, parse, checkId } from '../lib/http.js';
import { namesOf } from '../lib/report.js';
import { record } from '../lib/activity.js';
import { pushLater } from '../lib/push.js';

// The thesis chapters. Each one goes Draft → Review → Revise → Approved.
// Anyone in the team submits a chapter with its document link. The leader adds, renames, deletes and sets deadlines.
// Who reviews: the section's instructor when the project is in a section, else the team leader.
export const MAX_CHAPTERS = 12;
const MAX_VERSIONS = 20;
const STATUS = { draft: 'Draft', review: 'In review', revise: 'Needs revision', approved: 'Approved' };
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Choose a date.').refine((d) => !Number.isNaN(Date.parse(d)), 'Choose a real date.');
const title = z.string().trim().min(2, 'Give the chapter a name.').max(120, 'Keep the name under 120 characters.');
const link = z.string().trim().max(1000, 'That link is too long.').refine((u) => { try { return ['http:', 'https:'].includes(new URL(u).protocol); } catch { return false; } }, 'Paste the full link to the document, starting with https://');

const team = (p) => [p.owner, ...p.members.map((m) => m.user)].map(String);

// who: 'leader' | 'member' | 'instructor'
export function chaptersRouter(open, roleOf) {
  const router = Router({ mergeParams: true });
  const load = async (req) => {
    const project = await open(req);
    // A project made before chapters existed gets the standard five; save them once so their ids stay the same.
    if (project.$isDefault('chapters')) { project.markModified('chapters'); await project.save(); }
    const who = roleOf(req, project);
    const reviewer = project.section ? 'instructor' : 'leader';
    return { project, who, reviewer, canReview: who === reviewer };
  };
  const leaderOnly = (who) => { if (who !== 'leader') throw new HttpError(403, 'Only the team leader can change the chapter list.'); };
  const teamOnly = (who) => { if (who === 'instructor') throw new HttpError(403, 'Only the team can do this.'); };
  const find = (project, id) => {
    const c = project.chapters.id(checkId(id));
    if (!c) throw new HttpError(404, 'We could not find that chapter.');
    return c;
  };
  async function listView(project, who, reviewer, canReview) {
    const names = await namesOf(project.chapters.flatMap((c) => c.versions.map((v) => v.by)));
    const chapters = project.chapters.map((c, i) => ({
      id: String(c._id), n: i + 1, title: c.title, status: c.status, statusLabel: STATUS[c.status], due: c.due, link: c.link,
      versions: c.versions.map((v) => ({ v: v.v, link: v.link, note: v.note, by: names(v.by), at: v.at })).reverse(),
      review: c.review?.state ? c.review : null,
    }));
    return {
      chapters, who, reviewer, canReview, max: MAX_CHAPTERS,
      counts: { total: chapters.length, approved: chapters.filter((c) => c.status === 'approved').length, review: chapters.filter((c) => c.status === 'review').length },
    };
  }
  const reply = async (res, ctx, status = 200) => res.status(status).json(await listView(ctx.project, ctx.who, ctx.reviewer, ctx.canReview));
  // Lets the team know about a review. The bell and a push message for everyone in the team.
  const tellTeam = async (project, actor, c, text) => {
    const people = team(project).filter((id) => id !== String(actor._id));
    if (!people.length) return;
    await Notice.insertMany(people.map((user) => ({ user, project: project._id, kind: 'chapter', by: actor.name, text: `${c.title}: ${text}`.slice(0, 140), key: `chapter-review:${c._id}:${user}:${Date.now()}` })));
    pushLater(people, { title: `${c.title}: ${text}`, body: `${actor.name} reviewed this chapter in ${project.title}.`, url: `/app/p/${project._id}/chapters`, tag: `chapter-${c._id}` });
  };

  router.get('/', async (req, res) => reply(res, await load(req)));

  router.post('/', async (req, res) => {
    const ctx = await load(req);
    leaderOnly(ctx.who);
    const data = parse(z.object({ title }), req.body);
    if (ctx.project.chapters.length >= MAX_CHAPTERS) throw new HttpError(400, `A project can have at most ${MAX_CHAPTERS} chapters.`);
    ctx.project.chapters.push({ title: data.title });
    await ctx.project.save();
    await record(ctx.project, req.user, 'chapter.added', { data: { chapter: data.title } });
    await reply(res, ctx, 201);
  });

  // Rename or set the deadline (leader).
  router.patch('/:chapterId', async (req, res) => {
    const ctx = await load(req);
    leaderOnly(ctx.who);
    const c = find(ctx.project, req.params.chapterId);
    const data = parse(z.object({ title: title.optional(), due: z.union([z.literal(''), day]).optional() }), req.body);
    const from = c.title;
    if (data.title !== undefined && data.title !== c.title) { c.title = data.title; await record(ctx.project, req.user, 'chapter.renamed', { data: { from, chapter: c.title } }); }
    if (data.due !== undefined && data.due !== c.due) { c.due = data.due; await record(ctx.project, req.user, 'chapter.due', { data: { chapter: c.title, due: c.due } }); }
    await ctx.project.save();
    await reply(res, ctx);
  });

  router.delete('/:chapterId', async (req, res) => {
    const ctx = await load(req);
    leaderOnly(ctx.who);
    const c = find(ctx.project, req.params.chapterId);
    const name = c.title;
    c.deleteOne();
    await ctx.project.save();
    await Notice.deleteMany({ project: ctx.project._id, kind: 'chapter', key: { $regex: `:${c._id}:` } });
    await record(ctx.project, req.user, 'chapter.deleted', { data: { chapter: name } });
    await reply(res, ctx);
  });

  router.post('/:chapterId/move', async (req, res) => {
    const ctx = await load(req);
    leaderOnly(ctx.who);
    const { dir } = parse(z.object({ dir: z.union([z.literal(-1), z.literal(1)]) }), req.body);
    const list = ctx.project.chapters.map((c) => c.toObject());
    const i = list.findIndex((c) => String(c._id) === checkId(req.params.chapterId));
    if (i < 0) throw new HttpError(404, 'We could not find that chapter.');
    const j = i + dir;
    if (j >= 0 && j < list.length) {
      [list[i], list[j]] = [list[j], list[i]];
      ctx.project.chapters = list;
      await ctx.project.save();
    }
    await reply(res, ctx);
  });

  // Anyone in the team sends a chapter for review with its document link. Each submission is a new version.
  router.post('/:chapterId/submit', async (req, res) => {
    const ctx = await load(req);
    teamOnly(ctx.who);
    const c = find(ctx.project, req.params.chapterId);
    if (c.status === 'approved') throw new HttpError(409, 'This chapter is already approved. The leader can reopen it first.');
    const data = parse(z.object({ link, note: z.string().trim().max(500, 'Keep the note under 500 characters.').default('') }), req.body);
    const v = (c.versions.at(-1)?.v || 0) + 1;
    c.versions.push({ v, link: data.link, note: data.note, by: req.user._id, at: new Date() });
    if (c.versions.length > MAX_VERSIONS) c.versions.splice(0, c.versions.length - MAX_VERSIONS);
    Object.assign(c, { link: data.link, status: 'review' });
    await ctx.project.save();
    await record(ctx.project, req.user, 'chapter.submitted', { data: { chapter: c.title, v } });
    await reply(res, ctx);
  });

  // The reviewer approves it or asks for revisions (with a note).
  router.post('/:chapterId/review', async (req, res) => {
    const ctx = await load(req);
    if (!ctx.canReview) throw new HttpError(403, ctx.reviewer === 'instructor' ? 'Your instructor reviews the chapters of a project in a section.' : 'Only the team leader reviews the chapters.');
    const c = find(ctx.project, req.params.chapterId);
    if (c.status !== 'review') throw new HttpError(409, 'This chapter is not waiting for a review.');
    const data = parse(z.object({ state: z.enum(['approved', 'revise'], 'Choose approve or ask for revisions.'), note: z.string().trim().max(1000, 'Keep the note under 1000 characters.').default('') })
      .refine((r) => r.state !== 'revise' || r.note.length >= 3, { message: 'Tell the team what to revise.', path: ['note'] }), req.body);
    c.status = data.state;
    c.review = { state: data.state, by: req.user.name, note: data.note, at: new Date() };
    await ctx.project.save();
    await record(ctx.project, req.user, data.state === 'approved' ? 'chapter.approved' : 'chapter.revise', { data: { chapter: c.title, note: data.note.slice(0, 120) } });
    await tellTeam(ctx.project, req.user, c, data.state === 'approved' ? 'approved' : 'needs revision');
    await reply(res, ctx);
  });

  // The leader opens an approved or revised chapter again as a draft.
  router.post('/:chapterId/reopen', async (req, res) => {
    const ctx = await load(req);
    leaderOnly(ctx.who);
    const c = find(ctx.project, req.params.chapterId);
    if (c.status === 'draft') throw new HttpError(409, 'This chapter is already a draft.');
    c.status = 'draft';
    await ctx.project.save();
    await record(ctx.project, req.user, 'chapter.reopened', { data: { chapter: c.title } });
    await reply(res, ctx);
  });

  return router;
}

// For the PDF report.
export const chaptersForReport = (project) => (project.chapters || []).map((c, i) => ({
  n: i + 1, title: c.title, status: STATUS[c.status], due: c.due, versions: c.versions.length,
  review: c.review?.state ? { state: c.review.state, by: c.review.by, at: c.review.at } : null,
}));
