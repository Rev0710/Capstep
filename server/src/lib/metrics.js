import { User, Project, Log, Message, AiUsage, IssueReport, PushSub, Image, ReportImage, Section } from '../models/index.js';
import { getProgress } from './progress.js';
import { defenseView } from './defense.js';

// Numbers for the admin dashboard. Everything is counted, nothing is guessed.
const DAY = 86_400_000;
export const manilaDay = (d = new Date()) => new Date(d).toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' });
const addDays = (day, n) => manilaDay(new Date(Date.parse(`${day}T12:00:00+08:00`) + n * DAY));

// Progress groups, used by the chart and by the project filter.
export const BANDS = [
  { key: 'low', label: '0–24%', test: (p) => p < 25 },
  { key: 'mid', label: '25–49%', test: (p) => p >= 25 && p < 50 },
  { key: 'high', label: '50–74%', test: (p) => p >= 50 && p < 75 },
  { key: 'near', label: '75–99%', test: (p) => p >= 75 && p < 100 },
  { key: 'done', label: '100%', test: (p) => p >= 100 },
];

// The fields every admin list needs. Task titles, logs and proof are never read here.
export const PROJECT_FIELDS = 'title typeTitle type owner members section phases tasks.phaseKey tasks.status tasks.dueDate tasks._id preOralDate defense createdAt updatedAt';
export const lateCount = (p, today) => p.tasks.filter((t) => t.dueDate && t.status !== 'done' && t.dueDate < today).length;

// Twelve weeks of 7 days, the last one ending today (Manila time).
function weekly(dates, today, weeks = 12) {
  const start = addDays(today, -(weeks * 7 - 1));
  const out = Array.from({ length: weeks }, (_, i) => ({ from: addDays(start, i * 7), to: addDays(start, i * 7 + 6), count: 0 }));
  for (const d of dates) {
    const day = manilaDay(d);
    if (day < start || day > today) continue;
    const i = Math.floor((Date.parse(day) - Date.parse(start)) / (7 * DAY));
    if (out[i]) out[i].count += 1;
  }
  return out;
}

export async function adminMetrics(now = new Date()) {
  const today = manilaDay(now);
  const since = new Date(now - 84 * DAY);
  const [newUsers, roles, active7, active30, projects, newProjects, ai, devices, pushUsers, reports, images, shots, logs, messages, sections] = await Promise.all([
    User.find({ createdAt: { $gte: since } }).select('createdAt').lean(),
    User.aggregate([{ $group: { _id: '$role', n: { $sum: 1 } } }]),
    User.countDocuments({ lastSeenAt: { $gte: new Date(now - 7 * DAY) } }),
    User.countDocuments({ lastSeenAt: { $gte: new Date(now - 30 * DAY) } }),
    Project.find().select(PROJECT_FIELDS).populate('owner', 'name').lean(),
    Project.find({ createdAt: { $gte: since } }).select('createdAt').lean(),
    AiUsage.aggregate([{ $match: { day: { $gte: addDays(today, -13) } } }, { $group: { _id: '$day', n: { $sum: '$count' } } }]),
    PushSub.countDocuments(),
    PushSub.distinct('user'),
    IssueReport.aggregate([{ $group: { _id: '$status', n: { $sum: 1 } } }]),
    Image.aggregate([{ $group: { _id: null, n: { $sum: 1 }, bytes: { $sum: { $binarySize: { $ifNull: ['$data', ''] } } } } }]),
    ReportImage.aggregate([{ $group: { _id: null, n: { $sum: 1 }, bytes: { $sum: { $binarySize: { $ifNull: ['$data', ''] } } } } }]),
    Log.countDocuments(),
    Message.countDocuments(),
    Section.countDocuments(),
  ]);
  const role = Object.fromEntries(roles.map((r) => [r._id, r.n]));

  // Progress and who is behind.
  const bands = BANDS.map((b) => ({ key: b.key, label: b.label, count: 0 }));
  const behind = [];
  const upcoming = [];
  const defense = { scheduled: 0, upcoming: 0, proposals: 0, done: 0, verdicts: { passed: 0, revisions: 0, redefense: 0 }, average: null };
  const scores = [];
  let percentSum = 0;
  const soon = addDays(today, 30);
  for (const p of projects) {
    const percent = getProgress(p).percent;
    percentSum += percent;
    bands[BANDS.findIndex((b) => b.test(percent))].count += 1;
    const late = lateCount(p, today);
    if (late) behind.push({ id: p._id, title: p.title, leader: p.owner?.name || 'Deleted user', late, percent });
    if (p.preOralDate && p.preOralDate >= today && p.preOralDate <= soon) upcoming.push({ id: p._id, title: p.title, kind: 'Pre-oral', date: p.preOralDate });
    const d = p.defense || {};
    if (d.date) {
      defense.scheduled += 1;
      if (d.date >= today) defense.upcoming += 1;
      if (d.date >= today && d.date <= soon) upcoming.push({ id: p._id, title: p.title, kind: 'Defense', date: d.date, time: d.time || '' });
    }
    if (d.proposal?.date) defense.proposals += 1;
    const v = defenseView(p);
    if (v.complete && v.summary) {
      defense.done += 1;
      defense.verdicts[v.summary.verdict] += 1;
      scores.push(v.summary.average);
    }
  }
  if (scores.length) defense.average = Math.round((scores.reduce((a, b) => a + b, 0) / scores.length) * 10) / 10;
  behind.sort((a, b) => b.late - a.late || a.percent - b.percent);
  upcoming.sort((a, b) => a.date.localeCompare(b.date));

  const aiByDay = Object.fromEntries(ai.map((a) => [a._id, a.n]));
  const report = Object.fromEntries(reports.map((r) => [r._id, r.n]));
  return {
    people: { students: role.user || 0, instructors: role.instructor || 0, admins: role.admin || 0, active7, active30 },
    projects: { total: projects.length, average: projects.length ? Math.round(percentSum / projects.length) : 0, sections, logs, messages, behind: behind.length },
    growth: { users: weekly(newUsers.map((u) => u.createdAt), today), projects: weekly(newProjects.map((p) => p.createdAt), today) },
    bands,
    behind: behind.slice(0, 8),
    upcoming: upcoming.slice(0, 10),
    defense,
    system: {
      ai: Array.from({ length: 14 }, (_, i) => { const day = addDays(today, i - 13); return { day, count: aiByDay[day] || 0 }; }),
      devices, pushUsers: pushUsers.length,
      reports: { open: report.open || 0, in_progress: report.in_progress || 0, resolved: report.resolved || 0 },
      uploads: { count: (images[0]?.n || 0) + (shots[0]?.n || 0), bytes: (images[0]?.bytes || 0) + (shots[0]?.bytes || 0) },
    },
  };
}

// A spreadsheet file. Cells that start with = + - @ are made plain text, so Excel never runs them as formulas.
export function toCsv(header, rows) {
  const cell = (v) => {
    let s = v === null || v === undefined ? '' : String(v);
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return `\uFEFF${[header, ...rows].map((r) => r.map(cell).join(',')).join('\r\n')}\r\n`;
}
