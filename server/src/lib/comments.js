import { z } from 'zod';
import { Comment } from '../models/index.js';
import { HttpError } from './http.js';
import { namesOf } from './report.js';
import { noticeComment } from '../routes/notifications.js';

export const MAX_COMMENTS = 1000; // per project, so a leaked link cannot fill the database
export const commentText = z.object({ text: z.string().trim().min(2, 'Write a comment first.').max(1000, 'Keep your comment under 1000 characters.') });

// For each task: how many comments, and whether the newest one is from the adviser (waiting for the team).
export async function commentSummary(projectId) {
  const list = await Comment.find({ project: projectId }).select('task fromAdviser createdAt').sort('createdAt').lean();
  const out = {};
  for (const c of list) {
    const k = String(c.task);
    out[k] = { count: (out[k]?.count || 0) + 1, waiting: c.fromAdviser, last: c.createdAt };
  }
  return out;
}

export async function listComments(projectId, taskId, me) {
  const list = await Comment.find({ project: projectId, task: taskId }).sort('createdAt').lean();
  const names = await namesOf(list.map((c) => c.author));
  return list.map((c) => ({ _id: c._id, text: c.text, at: c.createdAt, fromAdviser: c.fromAdviser, by: c.fromAdviser ? c.adviserName : names(c.author), ...(me && !c.fromAdviser ? { avatar: names.avatar(c.author) } : {}), mine: !!me && String(c.author) === String(me) }));
}

export async function addComment(project, task, fields, body) {
  const { text } = parseText(body);
  if ((await Comment.countDocuments({ project: project._id })) >= MAX_COMMENTS) throw new HttpError(400, 'This project has too many comments.');
  await Comment.create({ project: project._id, task: task._id, text, ...fields });
  const by = fields.fromAdviser ? `${fields.adviserName}${/\(/.test(fields.adviserName || '') ? '' : ' (adviser)'}` : (await namesOf([fields.author]))(fields.author);
  await noticeComment(project, task, fields.author, by, text);
}

function parseText(body) {
  const r = commentText.safeParse(body);
  if (!r.success) { const msg = r.error.issues[0].message; throw new HttpError(400, msg, { text: msg }); }
  return r.data;
}
