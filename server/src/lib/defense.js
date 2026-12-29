// Defense scheduling and panel scoring.
// The leader types each panelist's scores from the paper sheets. Teammates see the scores
// only after every panelist on the schedule has a sheet, so early scores do not leak.
import { Router } from 'express';
import { randomBytes } from 'node:crypto';
import { z } from 'zod';
import { HttpError, parse, checkId } from './http.js';
import { record } from './activity.js';

export const MAX_PANEL = 7;
export const MAX_CRITERIA = 10;
export const MAX_REVISIONS = 15;
// A common capstone rubric, 100 points. The leader or instructor can change it before scoring starts.
export const DEFAULT_RUBRIC = [
  { title: 'Problem and objectives', points: 15 },
  { title: 'Review of related systems', points: 10 },
  { title: 'System design and method', points: 20 },
  { title: 'System demo', points: 30 },
  { title: 'Presentation and documents', points: 15 },
  { title: 'Answers to questions', points: 10 },
];
export const VERDICTS = { passed: 'Passed', revisions: 'Passed with revisions', redefense: 'Re-defense' };
const STRICT = ['redefense', 'revisions', 'passed'];

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Choose a date.').refine((d) => !Number.isNaN(Date.parse(d)) && new Date(d).toISOString().startsWith(d), 'Choose a real date.');
const name = z.string().trim().min(2, 'Type the full name.').max(80, 'Use a shorter name.');
const slot = z.object({
  date: day,
  time: z.union([z.literal(''), z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Choose a time.')]).default(''),
  room: z.string().trim().max(80, 'Use a shorter room name.').default(''),
  panel: z.array(name).max(MAX_PANEL, `Add at most ${MAX_PANEL} panelists.`).default([])
    .refine((list) => new Set(list.map((n) => n.toLowerCase())).size === list.length, 'Each panelist can be listed once.'),
});
const rubric = z.object({
  rubric: z.array(z.object({
    title: z.string().trim().min(2, 'Name each part of the score sheet.').max(80, 'Use a shorter name.'),
    points: z.number('Give each part its points.').int('Use whole points.').min(1, 'Each part needs at least 1 point.').max(100, 'Use at most 100 points for one part.'),
  })).min(1, 'Add at least one part.').max(MAX_CRITERIA, `Use at most ${MAX_CRITERIA} parts.`),
});

const round1 = (n) => Math.round(n * 10) / 10;
export const rubricOf = (d) => (d?.rubric?.length ? d.rubric : DEFAULT_RUBRIC);
const sameName = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();

// What a person sees. full: the leader, instructor or the report; others see scores only when complete.
export function defenseView(project, { full = false } = {}) {
  const d = project.defense || {};
  const parts = rubricOf(d).map((c) => ({ id: c._id ? String(c._id) : '', title: c.title, points: c.points }));
  const max = parts.reduce((s, c) => s + c.points, 0);
  const panel = [...(d.panel || [])];
  const sheets = (d.sheets || []).map((s) => {
    const total = s.scores.reduce((a, b) => a + b, 0);
    return { id: String(s._id), panelist: s.panelist, scores: [...s.scores], total, percent: max ? round1((total / max) * 100) : 0, verdict: s.verdict, verdictLabel: VERDICTS[s.verdict], revisions: [...s.revisions], added: s.added || 0, at: s.at };
  });
  const complete = panel.length > 0 && panel.every((n) => sheets.some((s) => sameName(s.panelist, n)));
  const show = full || complete;
  let summary = null;
  if (show && sheets.length) {
    const count = Object.fromEntries(STRICT.map((v) => [v, sheets.filter((s) => s.verdict === v).length]));
    // Most panelists decide. A tie goes to the stricter verdict.
    const verdict = STRICT.reduce((best, v) => (count[v] > count[best] ? v : best), STRICT[0]);
    summary = {
      average: round1(sheets.reduce((s, x) => s + x.percent, 0) / sheets.length),
      averagePoints: round1(sheets.reduce((s, x) => s + x.total, 0) / sheets.length),
      byPart: parts.map((_, i) => round1(sheets.reduce((s, x) => s + (x.scores[i] || 0), 0) / sheets.length)),
      verdict, verdictLabel: VERDICTS[verdict], count,
      revisions: sheets.reduce((s, x) => s + x.revisions.length, 0),
      pending: sheets.reduce((s, x) => s + Math.max(0, x.revisions.length - x.added), 0),
    };
  }
  return {
    date: d.date || '', time: d.time || '', room: d.room || '', panel, setBy: d.setBy || '',
    proposal: d.proposal?.date ? { date: d.proposal.date, time: d.proposal.time, room: d.proposal.room, panel: [...d.proposal.panel], at: d.proposal.at } : null,
    rubric: parts, max, complete, entered: sheets.length,
    sheets: show ? sheets : [], summary,
    verdicts: VERDICTS,
  };
}

// The short version for the project view and the adviser: the schedule, and the result once complete.
export function defenseBrief(project) {
  const v = defenseView(project);
  return { date: v.date, time: v.time, room: v.room, panel: v.panel, proposal: !!v.proposal, complete: v.complete, summary: v.complete ? v.summary : null };
}

function ensure(project) {
  if (!project.defense) project.defense = {};
  if (!project.defense.rubric?.length) project.defense.rubric = DEFAULT_RUBRIC;
  return project.defense;
}

// open(req) finds the project. who(req, project) is 'leader', 'member' or 'instructor'.
// addTasks(project, phaseKey, titles) adds revisions as tasks (leader only).
export function defenseRouter(open, who, addTasks) {
  const router = Router({ mergeParams: true });
  const load = async (req, ...allowed) => {
    const project = await open(req);
    const role = who(req, project);
    if (allowed.length && !allowed.includes(role)) {
      throw new HttpError(403, role === 'member' ? 'Only the team leader can change the defense.' : 'Only the team leader can type in the scores.');
    }
    return { project, role };
  };
  const send = (res, project, role, extra = {}) => res.json({ defense: { ...defenseView(project, { full: role !== 'member' }), role, inSection: !!project.section }, ...extra });

  router.get('/', async (req, res) => {
    const { project, role } = await load(req);
    send(res, project, role);
  });

  // The leader of a team in a class section sends a proposal; the instructor or a leader without a section sets it.
  router.put('/schedule', async (req, res) => {
    const { project, role } = await load(req, 'leader', 'instructor');
    const data = parse(slot, req.body);
    const d = ensure(project);
    if (role === 'leader' && project.section) {
      d.proposal = { ...data, at: new Date() };
    } else {
      Object.assign(d, data, { setBy: role, proposal: undefined });
    }
    await project.save();
    await record(project, req.user, d.proposal?.date ? 'defense.proposed' : 'defense.set', { data: { date: data.date, time: data.time } });
    send(res, project, role);
  });

  // The leader takes back a proposal, or the instructor turns it down.
  router.delete('/proposal', async (req, res) => {
    const { project, role } = await load(req, 'leader', 'instructor');
    const had = !!ensure(project).proposal?.date;
    ensure(project).proposal = undefined;
    await project.save();
    if (had) await record(project, req.user, role === 'instructor' ? 'defense.declined' : 'defense.withdrawn');
    send(res, project, role);
  });

  router.post('/proposal/accept', async (req, res) => {
    const { project, role } = await load(req, 'instructor');
    const d = ensure(project);
    if (!d.proposal?.date) throw new HttpError(409, 'The team took back its proposal.');
    const { date, time, room, panel } = d.proposal;
    Object.assign(d, { date, time, room, panel: [...panel], setBy: 'instructor', proposal: undefined });
    await project.save();
    await record(project, req.user, 'defense.accepted', { data: { date } });
    send(res, project, role);
  });

  router.put('/rubric', async (req, res) => {
    const { project, role } = await load(req, 'leader', 'instructor');
    const d = ensure(project);
    if (d.sheets.length) throw new HttpError(409, 'Scores are already typed in. Delete the score sheets first to change the parts.');
    d.rubric = parse(rubric, req.body).rubric;
    await project.save();
    await record(project, req.user, 'defense.rubric');
    send(res, project, role);
  });

  // One sheet per panelist. Typing one again replaces it.
  router.put('/sheets', async (req, res) => {
    const { project, role } = await load(req, 'leader');
    const d = ensure(project);
    if (!d.panel.length) throw new HttpError(400, 'Add the panelists to the schedule first.');
    const parts = d.rubric;
    const data = parse(z.object({
      panelist: z.string().trim().min(1, 'Choose the panelist.'),
      scores: z.array(z.number('Type a score for each part.').min(0, 'A score cannot be below 0.')).length(parts.length, 'Type a score for each part.'),
      verdict: z.enum(Object.keys(VERDICTS), 'Choose the panelist\u2019s decision.'),
      revisions: z.array(z.string().trim().min(3, 'Write each revision in a few words.').max(300, 'Keep each revision under 300 characters.')).max(MAX_REVISIONS, `Add at most ${MAX_REVISIONS} revisions per panelist.`).default([]),
    }), req.body);
    const panelist = d.panel.find((n) => sameName(n, data.panelist));
    if (!panelist) throw new HttpError(400, 'Choose a panelist from the schedule.', { panelist: 'Choose a panelist from the schedule.' });
    const over = data.scores.findIndex((s, i) => s > parts[i].points);
    if (over >= 0) throw new HttpError(400, `${parts[over].title} is out of ${parts[over].points} points.`, { [`score${over}`]: `At most ${parts[over].points}.` });
    const sheet = { panelist, scores: data.scores.map((s) => Math.round(s * 10) / 10), verdict: data.verdict, revisions: data.revisions, at: new Date() };
    const old = d.sheets.find((s) => sameName(s.panelist, panelist));
    if (old) Object.assign(old, sheet, { added: Math.min(old.added || 0, sheet.revisions.length) });
    else d.sheets.push(sheet);
    await project.save();
    await record(project, req.user, 'defense.sheet', { data: { panelist, verdict: VERDICTS[data.verdict] } });
    send(res, project, role);
  });

  router.delete('/sheets/:sheetId', async (req, res) => {
    const { project, role } = await load(req, 'leader');
    const d = ensure(project);
    const sheet = d.sheets.id(checkId(req.params.sheetId));
    if (!sheet) throw new HttpError(404, 'We could not find that score sheet.');
    d.sheets.pull(sheet._id);
    await project.save();
    await record(project, req.user, 'defense.sheet_deleted', { data: { panelist: sheet.panelist } });
    send(res, project, role);
  });

  // Turns the revisions not yet added into tasks in the phase the leader picks.
  router.post('/revisions', async (req, res) => {
    const { project, role } = await load(req, 'leader');
    const { phaseKey } = parse(z.object({ phaseKey: z.string().max(40) }), req.body);
    if (!project.phases.some((p) => p.key === phaseKey)) throw new HttpError(400, 'Choose a phase.');
    const d = ensure(project);
    const titles = [];
    for (const s of d.sheets) {
      for (const text of s.revisions.slice(s.added || 0)) titles.push({ sheet: s, text });
    }
    if (!titles.length) throw new HttpError(400, 'There are no new revisions to add.');
    addTasks(project, phaseKey, titles.map(({ sheet, text }) => ({
      title: text.length > 120 ? `${text.slice(0, 117)}...` : text,
      how: `Revision from ${sheet.panelist} at the defense: ${text}`.slice(0, 600),
      proof: 'Show the changed part, such as a screenshot or the updated chapter.',
      key: `revision-${randomBytes(4).toString('hex')}`,
    })));
    for (const s of d.sheets) s.added = s.revisions.length;
    await project.save();
    await record(project, req.user, 'defense.revisions', { data: { count: titles.length } });
    send(res, project, role, { added: titles.length });
  });

  return router;
}
