import express, { Router } from 'express';
import { z } from 'zod';
import { Image, Notice, RecSheet, Recommendation } from '../models/index.js';
import { HttpError, parse, checkId } from '../lib/http.js';
import { namesOf } from '../lib/report.js';
import { record } from '../lib/activity.js';
import { pushLater } from '../lib/push.js';

// The panel's recommendations after a defense.
// The team (leader or member) uploads photos of the paper sheet, lists each recommendation and marks it implemented.
// The instructor reads everything and can confirm an implemented item or send it back with a note.
export const MAX_SHEETS = 10;
export const MAX_RECS = 100;
export const MAX_PROOF = 3;
const jpeg = (b) => Buffer.isBuffer(b) && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
const raw = express.raw({ type: 'image/jpeg', limit: '700kb' });
const short = (s) => (s.length > 80 ? `${s.slice(0, 79)}…` : s);

const itemSchema = z.object({
  text: z.string().trim().min(5, 'Write the recommendation in a few words.').max(600, 'Keep it under 600 characters.'),
  panelist: z.string().trim().max(80, 'Keep the name under 80 characters.').default(''),
  assignee: z.union([z.literal(''), z.null(), z.string()]).default(''),
});
const doneSchema = z.object({ comment: z.string().trim().min(5, 'Write what your team changed.').max(1000, 'Keep it under 1000 characters.') });
const reviewSchema = z.object({ state: z.enum(['confirmed', 'returned'], 'Choose confirm or send back.'), note: z.string().trim().max(500, 'Keep the note under 500 characters.').default('') })
  .refine((r) => r.state !== 'returned' || r.note.length >= 3, { message: 'Tell the team what is still missing.', path: ['note'] });

const team = (p) => [p.owner, ...p.members.map((m) => m.user)].map(String);

export function recommendationsRouter(open, roleOf) {
  const router = Router({ mergeParams: true });
  // who: 'leader' | 'member' | 'instructor'
  const load = async (req) => {
    const project = await open(req);
    return { project, who: roleOf(req, project) };
  };
  const teamOnly = (who) => { if (who === 'instructor') throw new HttpError(403, 'Only the team can change the recommendations.'); };
  const findItem = async (project, id) => {
    const item = await Recommendation.findOne({ _id: checkId(id), project: project._id });
    if (!item) throw new HttpError(404, 'We could not find that recommendation.');
    return item;
  };
  // The person who added it, or the leader, can edit or delete it.
  const canEdit = (item, req, who) => who === 'leader' || String(item.by) === String(req.user._id);
  const assigneeOf = (project, value) => {
    if (!value) return null;
    const id = checkId(value);
    if (!team(project).includes(id)) throw new HttpError(400, 'Choose someone from your team.', { assignee: 'Choose someone from your team.' });
    return id;
  };
  const notify = async (project, item, actor) => {
    await Notice.deleteMany({ project: project._id, kind: 'recommendation', key: { $regex: `^rec:${item._id}:` }, read: false });
    if (!item.assignee || String(item.assignee) === String(actor._id)) return;
    await Notice.create({ user: item.assignee, project: project._id, kind: 'recommendation', by: actor.name, text: short(item.text), key: `rec:${item._id}:${Date.now()}` });
    pushLater([item.assignee], { title: `Panel recommendation in ${project.title}`, body: `${actor.name} gave you: ${short(item.text)}`, url: `/app/p/${project._id}/defense#recommendations`, tag: `rec-${item._id}` });
  };

  async function listView(project, req, who) {
    const [sheets, items] = await Promise.all([
      RecSheet.find({ project: project._id }).sort('createdAt').lean(),
      Recommendation.find({ project: project._id }).sort('createdAt').lean(),
    ]);
    const names = await namesOf([...team(project), ...sheets.map((s) => s.by), ...items.flatMap((i) => [i.by, i.assignee, i.doneBy])]);
    const me = String(req.user._id);
    const pic = (id) => `${req.baseUrl}/images/${id}`;
    return {
      who,
      members: team(project).map((id) => ({ id, name: names(id) })),
      panel: project.defense?.panel || [],
      sheets: sheets.map((s) => ({ id: String(s._id), url: pic(s.image), note: s.note, by: names(s.by), at: s.createdAt, canDelete: who === 'leader' || String(s.by) === me })),
      items: items.map((i) => ({
        id: String(i._id), text: i.text, panelist: i.panelist, status: i.status,
        assignee: i.assignee ? { id: String(i.assignee), name: names(i.assignee) } : null,
        by: names(i.by), at: i.createdAt,
        doneBy: i.doneBy ? names(i.doneBy) : '', doneAt: i.doneAt || null, comment: i.comment,
        proof: (i.proof || []).map((id) => ({ id: String(id), url: pic(id) })),
        review: i.review?.state ? i.review : null,
        canEdit: who === 'leader' || (who === 'member' && String(i.by) === me),
      })),
      counts: { total: items.length, done: items.filter((i) => i.status === 'done').length, confirmed: items.filter((i) => i.review?.state === 'confirmed').length },
      limits: { sheets: MAX_SHEETS, items: MAX_RECS, proof: MAX_PROOF },
    };
  }
  const reply = async (res, project, req, who, status = 200) => res.status(status).json(await listView(project, req, who));

  router.get('/', async (req, res) => {
    const { project, who } = await load(req);
    await reply(res, project, req, who);
  });

  // Pictures of the sheets and of the proof. Only pictures that belong to this project's recommendations.
  router.get('/images/:imageId', async (req, res) => {
    const { project } = await load(req);
    const id = checkId(req.params.imageId);
    const used = await RecSheet.exists({ project: project._id, image: id }) || await Recommendation.exists({ project: project._id, proof: id });
    const image = used && await Image.findOne({ _id: id, project: project._id });
    if (!image) throw new HttpError(404, 'We could not find that picture.');
    res.set('Cache-Control', 'private, max-age=3600').set('Content-Type', image.mime).send(image.data);
  });

  /* ---------- Photos of the paper sheet ---------- */
  router.post('/sheets', raw, async (req, res) => {
    const { project, who } = await load(req);
    teamOnly(who);
    if (!jpeg(req.body)) throw new HttpError(400, 'That file is not a picture we can read.');
    if (await RecSheet.countDocuments({ project: project._id }) >= MAX_SHEETS) throw new HttpError(400, `You can upload up to ${MAX_SHEETS} sheet photos. Delete one first.`);
    const note = String(req.query.note || '').trim().slice(0, 120);
    const image = await Image.create({ owner: req.user._id, project: project._id, mime: 'image/jpeg', data: req.body });
    await RecSheet.create({ project: project._id, by: req.user._id, image: image._id, note });
    await record(project, req.user, 'rec.sheet');
    await reply(res, project, req, who, 201);
  });

  router.delete('/sheets/:sheetId', async (req, res) => {
    const { project, who } = await load(req);
    teamOnly(who);
    const sheet = await RecSheet.findOne({ _id: checkId(req.params.sheetId), project: project._id });
    if (!sheet) throw new HttpError(404, 'We could not find that photo.');
    if (who !== 'leader' && String(sheet.by) !== String(req.user._id)) throw new HttpError(403, 'Only the person who uploaded it or the leader can delete this photo.');
    await Promise.all([Image.deleteOne({ _id: sheet.image, project: project._id }), sheet.deleteOne()]);
    await record(project, req.user, 'rec.sheet_deleted');
    await reply(res, project, req, who);
  });

  /* ---------- The list ---------- */
  router.post('/items', async (req, res) => {
    const { project, who } = await load(req);
    teamOnly(who);
    const data = parse(itemSchema, req.body);
    if (await Recommendation.countDocuments({ project: project._id }) >= MAX_RECS) throw new HttpError(400, `A project can have at most ${MAX_RECS} recommendations.`);
    const item = await Recommendation.create({ project: project._id, by: req.user._id, text: data.text, panelist: data.panelist, assignee: assigneeOf(project, data.assignee) });
    await record(project, req.user, 'rec.added', { data: { text: short(item.text) } });
    await notify(project, item, req.user);
    await reply(res, project, req, who, 201);
  });

  router.patch('/items/:recId', async (req, res) => {
    const { project, who } = await load(req);
    teamOnly(who);
    const item = await findItem(project, req.params.recId);
    if (!canEdit(item, req, who)) throw new HttpError(403, 'Only the person who added it or the leader can edit this.');
    const data = parse(itemSchema, req.body);
    const assignee = assigneeOf(project, data.assignee);
    const moved = String(assignee || '') !== String(item.assignee || '');
    Object.assign(item, { text: data.text, panelist: data.panelist, assignee });
    await item.save();
    await record(project, req.user, 'rec.edited', { data: { text: short(item.text) } });
    if (moved) await notify(project, item, req.user);
    await reply(res, project, req, who);
  });

  router.delete('/items/:recId', async (req, res) => {
    const { project, who } = await load(req);
    teamOnly(who);
    const item = await findItem(project, req.params.recId);
    if (!canEdit(item, req, who)) throw new HttpError(403, 'Only the person who added it or the leader can delete this.');
    await Promise.all([Image.deleteMany({ _id: { $in: item.proof }, project: project._id }), Notice.deleteMany({ project: project._id, kind: 'recommendation', key: { $regex: `^rec:${item._id}:` } }), item.deleteOne()]);
    await record(project, req.user, 'rec.deleted', { data: { text: short(item.text) } });
    await reply(res, project, req, who);
  });

  // Any teammate marks it implemented, saying what changed. A new mark clears an earlier review.
  router.post('/items/:recId/done', async (req, res) => {
    const { project, who } = await load(req);
    teamOnly(who);
    const item = await findItem(project, req.params.recId);
    const { comment } = parse(doneSchema, req.body);
    Object.assign(item, { status: 'done', comment, doneBy: req.user._id, doneAt: new Date(), review: undefined });
    await item.save();
    await record(project, req.user, 'rec.done', { data: { text: short(item.text) } });
    await reply(res, project, req, who);
  });

  router.post('/items/:recId/reopen', async (req, res) => {
    const { project, who } = await load(req);
    teamOnly(who);
    const item = await findItem(project, req.params.recId);
    if (item.status !== 'done') throw new HttpError(400, 'This recommendation is not marked implemented.');
    Object.assign(item, { status: 'open', doneAt: undefined, doneBy: undefined, review: undefined });
    await item.save();
    await record(project, req.user, 'rec.reopened', { data: { text: short(item.text) } });
    await reply(res, project, req, who);
  });

  router.post('/items/:recId/proof', raw, async (req, res) => {
    const { project, who } = await load(req);
    teamOnly(who);
    const item = await findItem(project, req.params.recId);
    if (!jpeg(req.body)) throw new HttpError(400, 'That file is not a picture we can read.');
    if (item.proof.length >= MAX_PROOF) throw new HttpError(400, `You can add up to ${MAX_PROOF} screenshots for each recommendation.`);
    const image = await Image.create({ owner: req.user._id, project: project._id, mime: 'image/jpeg', data: req.body });
    item.proof.push(image._id);
    await item.save();
    await record(project, req.user, 'rec.proof', { data: { text: short(item.text) } });
    await reply(res, project, req, who, 201);
  });

  router.delete('/items/:recId/proof/:imageId', async (req, res) => {
    const { project, who } = await load(req);
    teamOnly(who);
    const item = await findItem(project, req.params.recId);
    const id = checkId(req.params.imageId);
    if (!item.proof.some((p) => String(p) === id)) throw new HttpError(404, 'We could not find that picture.');
    item.proof.pull(id);
    await item.save();
    await Image.deleteOne({ _id: id, project: project._id });
    await reply(res, project, req, who);
  });

  // The instructor confirms an implemented item, or sends it back to the team with a note.
  router.post('/items/:recId/review', async (req, res) => {
    const { project, who } = await load(req);
    if (who !== 'instructor') throw new HttpError(403, 'Only the instructor can confirm or send back a recommendation.');
    const item = await findItem(project, req.params.recId);
    if (item.status !== 'done') throw new HttpError(400, 'The team has not marked this one implemented yet.');
    const data = parse(reviewSchema, req.body);
    item.review = { state: data.state, note: data.note, by: req.user.name, at: new Date() };
    if (data.state === 'returned') item.status = 'open';
    await item.save();
    await record(project, req.user, data.state === 'confirmed' ? 'rec.confirmed' : 'rec.returned', { data: { text: short(item.text), note: data.note } });
    await reply(res, project, req, who);
  });

  return router;
}

// For the PDF report.
export async function recommendationsForReport(project) {
  const items = await Recommendation.find({ project: project._id }).sort('createdAt').lean();
  const names = await namesOf(items.flatMap((i) => [i.assignee, i.doneBy]));
  return items.map((i) => ({
    text: i.text, panelist: i.panelist, status: i.status,
    assignee: i.assignee ? names(i.assignee) : '', doneBy: i.doneBy ? names(i.doneBy) : '', doneAt: i.doneAt, comment: i.comment,
    review: i.review?.state ? i.review : null,
  }));
}
