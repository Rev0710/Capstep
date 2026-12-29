import express, { Router } from 'express';
import mongoose from 'mongoose';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { Project, Message, ChatSeen, Image } from '../models/index.js';
import { HttpError, parse, checkId } from '../lib/http.js';
import { namesOf } from '../lib/report.js';
import { pushLater } from '../lib/push.js';

// Team chat. Only the leader and members of the project can read or write. The app checks for news every few seconds.
const router = Router({ mergeParams: true });
const PAGE = 50;
const MAX_MESSAGES = 5000; // per project; the oldest go first
export const EDIT_MINUTES = 15;
const { ObjectId } = mongoose.Types;
const alive = { deletedAt: { $exists: false } };

const mine = (user) => ({ $or: [{ owner: user._id }, { 'members.user': user._id }] });
async function open(req) {
  const project = await Project.findOne({ _id: checkId(req.params.id), ...mine(req.user) });
  if (!project) throw new HttpError(404, 'We could not find that project.');
  return project;
}

async function show(list, project, me) {
  const names = await namesOf(list.map((m) => m.author));
  const titles = new Map(project.tasks.map((t) => [String(t._id), t.title]));
  return list.map((m) => ({
    id: m._id,
    text: m.text,
    at: m.createdAt,
    editedAt: m.editedAt || null,
    by: names(m.author),
    authorId: m.author,
    avatar: names.avatar(m.author),
    mine: String(m.author) === String(me._id),
    image: m.image ? `/api/projects/${project._id}/images/${m.image}` : '',
    task: m.task && titles.has(String(m.task)) ? { id: m.task, title: titles.get(String(m.task)) } : null,
  }));
}

// For the marks on your own messages: the newest message each teammate's app received (delivered) and opened (seen).
async function receipts(project, me) {
  const others = [project.owner, ...project.members.map((m) => m.user)].filter((id) => String(id) !== String(me._id));
  if (!others.length) return [];
  const [rows, names] = await Promise.all([ChatSeen.find({ project: project._id, user: { $in: others } }).lean(), namesOf(others)]);
  const by = new Map(rows.map((r) => [String(r.user), r]));
  return others.map((id) => ({ user: id, name: names(id), delivered: by.get(String(id))?.delivered || null, seen: by.get(String(id))?.last || null }));
}

// Moves a pointer forward only, never back. last = seen, delivered = received by the app.
async function mark(project, user, field, id) {
  if (!id) return;
  const set = field === 'last' ? { last: id, delivered: id } : { delivered: id };
  await ChatSeen.updateOne({ project: project._id, user: user._id }, { $max: set }, { upsert: true }).catch((err) => {
    if (err.code !== 11000) throw err; // two checks at once; the other one saved it
  });
}
const newestId = async (projectId) => (await Message.findOne({ project: projectId }).sort('-_id').select('_id').lean())?._id;

export async function unreadCount(projectId, user) {
  const seen = await ChatSeen.findOne({ project: projectId, user: user._id }).lean();
  return Message.countDocuments({ project: projectId, author: { $ne: user._id }, ...alive, ...(seen?.last ? { _id: { $gt: seen.last } } : {}) });
}

// ?after=id&since=time: newer messages, plus edits and deletions since that time (for the regular check).
// ?before=id: older ones. Neither: the newest page. Reading the chat marks it delivered and seen.
router.get('/', async (req, res) => {
  const project = await open(req);
  const now = new Date();
  const filter = { project: project._id, ...alive };
  let list;
  let more = false;
  let changed = [];
  let deleted = [];
  if (req.query.after) {
    list = await Message.find({ ...filter, _id: { $gt: new ObjectId(checkId(String(req.query.after))) } }).sort('_id').limit(200).lean();
    const since = new Date(String(req.query.since || ''));
    if (!Number.isNaN(since.getTime())) {
      const touched = await Message.find({ project: project._id, changedAt: { $gt: since }, _id: { $lte: new ObjectId(checkId(String(req.query.after))) } }).limit(200).lean();
      deleted = touched.filter((m) => m.deletedAt).map((m) => m._id);
      changed = await show(touched.filter((m) => !m.deletedAt), project, req.user);
    }
  } else {
    if (req.query.before) filter._id = { $lt: new ObjectId(checkId(String(req.query.before))) };
    list = (await Message.find(filter).sort('-_id').limit(PAGE + 1).lean()).reverse();
    more = list.length > PAGE;
    if (more) list.shift();
  }
  if (!req.query.before) await mark(project, req.user, 'last', await newestId(project._id));
  res.json({ messages: await show(list, project, req.user), changed, deleted, more, receipts: await receipts(project, req.user), now });
});

// The light check the app makes on other pages. It counts as delivered, not seen.
router.get('/unread', async (req, res) => {
  const project = await open(req);
  await mark(project, req.user, 'delivered', await newestId(project._id));
  res.json({ unread: await unreadCount(project._id, req.user) });
});

const writing = rateLimit({ windowMs: 60_000, limit: 30, keyGenerator: (req) => `chat:${req.user._id}`, message: { error: 'You are sending messages very fast. Wait a moment, then try again.' } });

async function prune(projectId) {
  const old = await Message.find({ project: projectId }).sort('-_id').skip(MAX_MESSAGES).select('_id image').lean();
  const gone = await Message.find({ project: projectId, deletedAt: { $lt: new Date(Date.now() - 7 * 86_400_000) } }).select('_id').lean();
  if (old.length) await Image.deleteMany({ _id: { $in: old.map((m) => m.image).filter(Boolean) }, project: projectId });
  const ids = [...old, ...gone].map((m) => m._id);
  if (ids.length) await Message.deleteMany({ _id: { $in: ids } });
}
async function created(res, project, req, message) {
  await mark(project, req.user, 'last', message._id);
  await prune(project._id);
  // Everyone else in the team. One notification per project chat: a newer message replaces the older one.
  const others = [project.owner, ...project.members.map((m) => m.user)].filter((id) => String(id) !== String(req.user._id));
  const what = message.text ? message.text : message.image ? 'Sent a picture.' : 'Shared a task.';
  pushLater(others, { title: `${req.user.name} in ${project.title}`, body: what, url: `/app/p/${project._id}/chat`, tag: `chat-${project._id}` });
  res.status(201).json({ message: (await show([message.toObject()], project, req.user))[0] });
}
const messageText = z.string('Type a message.').trim().max(2000, 'Use at most 2000 characters.');

router.post('/', writing, async (req, res) => {
  const project = await open(req);
  const data = parse(z.object({ text: messageText.default(''), task: z.string().max(40).optional() }), req.body);
  let task;
  if (data.task) {
    task = project.tasks.id(checkId(data.task));
    if (!task) throw new HttpError(400, 'We could not find that task.');
  }
  if (!data.text && !task) throw new HttpError(400, 'Type a message first.', { text: 'Type a message first.' });
  const message = await Message.create({ project: project._id, author: req.user._id, text: data.text, task: task?._id });
  await created(res, project, req, message);
});

// Pictures: the app shrinks them to a JPG first, as for task screenshots.
router.post('/images', writing, express.raw({ type: 'image/jpeg', limit: '700kb' }), async (req, res) => {
  const project = await open(req);
  const b = req.body;
  if (!Buffer.isBuffer(b) || !(b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff)) throw new HttpError(400, 'That file is not a picture we can read.');
  const image = await Image.create({ owner: req.user._id, project: project._id, mime: 'image/jpeg', data: b });
  const message = await Message.create({ project: project._id, author: req.user._id, image: image._id });
  await created(res, project, req, message);
});

async function findMessage(req, project) {
  const message = await Message.findOne({ _id: checkId(req.params.messageId), project: project._id, ...alive });
  if (!message) throw new HttpError(404, 'This message was deleted.');
  return message;
}

// Only the writer can edit, within 15 minutes. Teammates see "edited".
router.patch('/:messageId', writing, async (req, res) => {
  const project = await open(req);
  const message = await findMessage(req, project);
  if (String(message.author) !== String(req.user._id)) throw new HttpError(403, 'You can edit only your own messages.');
  if (Date.now() - message.createdAt > EDIT_MINUTES * 60_000) throw new HttpError(400, `Messages can be edited for ${EDIT_MINUTES} minutes after sending. You can still delete it.`);
  const { text } = parse(z.object({ text: messageText }), req.body);
  if (!text && !message.task && !message.image) throw new HttpError(400, 'Type a message, or delete it instead.', { text: 'Type a message, or delete it instead.' });
  if (text !== message.text) {
    message.text = text;
    message.editedAt = message.changedAt = new Date();
    await message.save();
  }
  res.json({ message: (await show([message.toObject()], project, req.user))[0] });
});

// The writer can delete their message; the leader can delete any message. Teammates' screens remove it at their next check.
router.delete('/:messageId', async (req, res) => {
  const project = await open(req);
  const message = await findMessage(req, project);
  const leader = String(project.owner) === String(req.user._id);
  if (!leader && String(message.author) !== String(req.user._id)) throw new HttpError(403, 'You can delete only your own messages.');
  if (message.image) await Image.deleteOne({ _id: message.image, project: project._id });
  // Keep an empty marker for a week, so open chats learn that it is gone.
  await Message.updateOne({ _id: message._id }, { $set: { deletedAt: new Date(), changedAt: new Date(), text: '' }, $unset: { image: 1, task: 1 } });
  res.json({ ok: true });
});

export default router;
