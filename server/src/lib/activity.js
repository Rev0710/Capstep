import { Activity } from '../models/index.js';
import { namesOf } from './report.js';

// Every kind of entry, the filter group it belongs to, and the sentence after the person's name.
const q = (s) => `“${s}”`;
const day = (d) => (d ? new Date(`${d}T00:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' }) : '');
export const ACTIONS = {
  'task.done': ['task', (d) => `finished ${q(d.task)}`],
  'task.done_ai': ['task', (d) => `finished ${q(d.task)} after the AI guide checked it`],
  'task.needs_fix': ['task', (d) => `had ${q(d.task)} checked; the AI guide asked for fixes`],
  'task.reopened': ['task', (d) => `reopened ${q(d.task)}`],
  'task.assigned': ['task', (d) => `gave ${q(d.task)} to ${d.to}, due ${day(d.due)}`],
  'task.unassigned': ['task', (d) => `took ${q(d.task)} back from ${d.from}`],
  'task.added': ['task', (d) => `added the task ${q(d.task)}`],
  'task.edited': ['task', (d) => `edited the task ${q(d.task)}`],
  'task.deleted': ['task', (d) => `deleted the task ${q(d.task)}`],
  'task.undo': ['task', (d) => `undid ${d.what} of ${q(d.task)}`],
  'file.added': ['files', (d) => `added a screenshot to ${q(d.task)}`],
  'file.removed': ['files', (d) => `removed a screenshot from ${q(d.task)}`],
  'log.added': ['files', (d) => `wrote the daily log for ${day(d.date)}${d.hours ? ` (${d.hours} h)` : ''}`],
  'log.edited': ['files', (d) => `edited the daily log for ${day(d.date)}`],
  'log.deleted': ['files', (d) => `deleted the daily log for ${day(d.date)}`],
  'project.created': ['team', (d) => `created the project ${q(d.title)}`],
  'project.edited': ['files', (d) => `edited the project ${d.fields}`],
  'team.joined': ['team', () => 'joined the team'],
  'team.left': ['team', () => 'left the team'],
  'team.removed': ['team', (d) => `removed ${d.who} from the team`],
  'team.role': ['team', (d) => (d.role ? `made ${d.who} the ${d.role}` : `cleared the team role of ${d.who}`)],
  'team.section': ['team', (d) => `joined the class section ${q(d.name)}`],
  'team.section_left': ['team', (d) => `left the class section${d.name ? ` ${q(d.name)}` : ''}`],
  'team.code': ['team', (d) => (d.on ? 'made a new join code' : 'turned off the join code')],
  'team.adviser': ['team', (d) => (d.on ? 'made a new adviser link' : 'turned off the adviser link')],
  'defense.proposed': ['defense', (d) => `proposed the defense for ${day(d.date)}${d.time ? ` at ${d.time}` : ''}`],
  'defense.set': ['defense', (d) => `set the defense for ${day(d.date)}${d.time ? ` at ${d.time}` : ''}`],
  'defense.withdrawn': ['defense', () => 'took back the defense proposal'],
  'defense.declined': ['defense', () => 'turned down the defense proposal'],
  'defense.accepted': ['defense', (d) => `approved the defense for ${day(d.date)}`],
  'defense.rubric': ['defense', () => 'changed the score sheet parts'],
  'defense.sheet': ['defense', (d) => `saved the scores of ${d.panelist}: ${d.verdict}`],
  'defense.sheet_deleted': ['defense', (d) => `deleted the scores of ${d.panelist}`],
  'defense.revisions': ['defense', (d) => `added ${d.count} ${d.count === 1 ? 'revision' : 'revisions'} as tasks`],
  'chapter.added': ['chapters', (d) => `added the chapter ${q(d.chapter)}`],
  'chapter.renamed': ['chapters', (d) => `renamed the chapter ${q(d.from)} to ${q(d.chapter)}`],
  'chapter.deleted': ['chapters', (d) => `deleted the chapter ${q(d.chapter)}`],
  'chapter.due': ['chapters', (d) => (d.due ? `set the deadline of ${q(d.chapter)} to ${day(d.due)}` : `removed the deadline of ${q(d.chapter)}`)],
  'chapter.submitted': ['chapters', (d) => `submitted ${q(d.chapter)} for review (version ${d.v})`],
  'chapter.approved': ['chapters', (d) => `approved ${q(d.chapter)}`],
  'chapter.revise': ['chapters', (d) => `asked for revisions on ${q(d.chapter)}${d.note ? `: ${d.note}` : ''}`],
  'chapter.reopened': ['chapters', (d) => `reopened ${q(d.chapter)} as a draft`],
  'rec.sheet': ['files', () => 'uploaded a photo of the panel recommendation sheet'],
  'rec.sheet_deleted': ['files', () => 'deleted a photo of the panel recommendation sheet'],
  'rec.proof': ['files', (d) => `added a screenshot to the recommendation ${q(d.text)}`],
  'rec.added': ['defense', (d) => `added the panel recommendation ${q(d.text)}`],
  'rec.edited': ['defense', (d) => `edited the panel recommendation ${q(d.text)}`],
  'rec.deleted': ['defense', (d) => `deleted the panel recommendation ${q(d.text)}`],
  'rec.done': ['defense', (d) => `marked the panel recommendation ${q(d.text)} as implemented`],
  'rec.reopened': ['defense', (d) => `reopened the panel recommendation ${q(d.text)}`],
  'rec.confirmed': ['defense', (d) => `confirmed the panel recommendation ${q(d.text)} is implemented`],
  'rec.returned': ['defense', (d) => `sent back the panel recommendation ${q(d.text)}${d.note ? `: ${d.note}` : ''}`],
};
export const KINDS = ['task', 'team', 'defense', 'files', 'chapters'];
export const UNDO_MINUTES = 10;
const UNDOABLE = ['task.done', 'task.done_ai', 'task.reopened'];

// Saves one entry. A failure here must not undo the change itself, so it only warns.
export async function record(project, user, action, { task, data = {}, undo } = {}) {
  try {
    await Activity.create({
      project: project._id || project, actor: user?._id, actorName: user?.name, kind: ACTIONS[action][0], action,
      task: task?._id, data: { ...(task ? { task: task.title } : {}), ...data }, undo,
    });
  } catch (err) {
    console.error('Could not save the activity entry:', err.message);
  }
}
// How the task was before a finish or reopen, so it can be put back.
export const taskState = (t) => ({ status: t.status, completedAt: t.completedAt, completedBy: t.completedBy, countedAnyway: t.countedAnyway, rev: t.rev });

const SPECIAL = /[.*+?^${}()|[\]\\]/g;
// Filters from the address: person, kind, from and to (YYYY-MM-DD, Manila time), and before (an entry id, for the next page).
export function activityQuery(base, query = {}) {
  const find = { ...base };
  if (KINDS.includes(query.kind)) find.kind = query.kind;
  if (/^[a-f\d]{24}$/i.test(query.person || '')) find.actor = query.person;
  const at = {};
  if (/^\d{4}-\d{2}-\d{2}$/.test(query.from || '')) at.$gte = new Date(`${query.from}T00:00:00+08:00`);
  if (/^\d{4}-\d{2}-\d{2}$/.test(query.to || '')) at.$lt = new Date(Date.parse(`${query.to}T00:00:00+08:00`) + 86_400_000);
  if (Object.keys(at).length) find.createdAt = at;
  if (/^[a-f\d]{24}$/i.test(query.before || '')) find._id = { $lt: query.before };
  if (typeof query.q === 'string' && query.q.trim()) find['data.task'] = new RegExp(query.q.trim().slice(0, 60).replace(SPECIAL, '\\$&'), 'i');
  return find;
}

// The entries as the app shows them. canUndo is true only for the person who did it, for a short time.
export async function listActivity(find, me, { limit = 40 } = {}) {
  const rows = await Activity.find(find).sort({ _id: -1 }).limit(limit + 1).lean();
  const more = rows.length > limit;
  const list = rows.slice(0, limit);
  const names = await namesOf(list.map((a) => a.actor));
  const soon = Date.now() - UNDO_MINUTES * 60_000;
  return {
    more,
    items: list.map((a) => ({
      id: a._id, at: a.createdAt, kind: a.kind, action: a.action, project: a.project, task: a.task,
      who: { id: a.actor, name: a.actor ? (names(a.actor) === 'Former member' ? a.actorName || 'Former member' : names(a.actor)) : 'Capstep', avatar: a.actor ? names.avatar(a.actor) : '' },
      text: sentence(a),
      undone: a.undone,
      canUndo: !!me && UNDOABLE.includes(a.action) && !a.undone && String(a.actor) === String(me._id) && a.createdAt > soon,
    })),
  };
}
export const sentence = (a) => (ACTIONS[a.action] ? ACTIONS[a.action][1](a.data || {}) : a.action) + (a.undone ? ' (undone)' : '');

// One row per entry, for a spreadsheet. Cells that start like a formula are made plain text.
const cell = (v) => {
  let s = String(v ?? '');
  if (/^[=+\-@]/.test(s)) s = `'${s}`;
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const GROUP = { task: 'Task', team: 'Team', defense: 'Defense', files: 'Logs and files' };
export async function activityCsv(find) {
  const rows = await Activity.find(find).sort({ _id: 1 }).limit(20_000).lean();
  const names = await namesOf(rows.map((a) => a.actor));
  const when = (d) => new Date(d).toLocaleString('sv-SE', { timeZone: 'Asia/Manila' }).slice(0, 16);
  const lines = rows.map((a) => [when(a.createdAt), a.actor ? names(a.actor) : 'Capstep', GROUP[a.kind], sentence(a)].map(cell).join(','));
  return `\uFEFF${['Date and time (Manila)', 'Person', 'Type', 'What happened'].join(',')}\r\n${lines.join('\r\n')}\r\n`;
}
