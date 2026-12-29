// Who did what: finished tasks, hours, on-time rate and work by phase for each person.
// Used by the Team page, the adviser and instructor views, and the PDF report.
import { z } from 'zod';
import { Log } from '../models/index.js';
import { getProgress } from './progress.js';
import { namesOf } from './report.js';

const MANILA = { timeZone: 'Asia/Manila' };
export const manilaDay = (d = new Date()) => new Date(d).toLocaleDateString('en-CA', MANILA);
export const contribQuery = z.object({ days: z.enum(['all', '30', '7']).default('all') });

// days: 'all', '30' or '7'. The range ends today, Philippine time.
export async function contributions(project, { days = 'all', today = manilaDay(), avatars = false } = {}) {
  let since = '';
  if (days !== 'all') {
    const d = new Date(`${today}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() - (Number(days) - 1));
    since = d.toISOString().slice(0, 10);
  }
  const inRange = (day) => !!day && (!since || day >= since) && day <= today;
  const logs = await Log.find({ project: project._id, ...(since ? { date: { $gte: since, $lte: today } } : {}) }).select('owner hours date').lean();
  const doneOn = (t) => (t.completedAt ? manilaDay(t.completedAt) : '');
  const finished = project.tasks.filter((t) => t.status === 'done' && t.completedBy && inRange(doneOn(t)));

  const team = [project.owner, ...project.members.map((m) => m.user)].map(String);
  // Everyone in the team now, plus anyone who left but did work in this range.
  const ids = [...new Set([...team, ...finished.map((t) => String(t.completedBy)), ...logs.map((l) => String(l.owner))])];
  const names = await namesOf(ids);
  const roleOf = (id) => (String(project.owner) === id ? project.ownerRole : project.members.find((m) => String(m.user) === id)?.role) || names.expertise(id);
  const phases = getProgress(project).phases.map((p) => ({ key: p.key, title: p.title }));
  const total = finished.length;

  const people = ids.map((id) => {
    const mine = finished.filter((t) => String(t.completedBy) === id);
    const byPhase = Object.fromEntries(phases.map((p) => [p.key, mine.filter((t) => t.phaseKey === p.key).length]));
    // On time: of the tasks the leader gave this person with a due date in the range, how many were finished by then.
    // A task still open after its due date counts as not on time.
    const dated = project.tasks.filter((t) => String(t.assignee) === id && t.dueDate && (t.status === 'done' ? inRange(doneOn(t)) : inRange(t.dueDate) && t.dueDate < today));
    const onTime = dated.filter((t) => t.status === 'done' && doneOn(t) <= t.dueDate).length;
    const own = logs.filter((l) => String(l.owner) === id);
    return {
      id,
      name: names(id),
      ...(avatars ? { avatar: names.avatar(id) } : {}),
      role: roleOf(id),
      leader: String(project.owner) === id,
      current: team.includes(id),
      tasks: mine.length,
      share: total ? Math.round((mine.length / total) * 100) : 0,
      byPhase,
      hours: Math.round(own.reduce((s, l) => s + (l.hours || 0), 0) * 10) / 10,
      entries: own.length,
      dated: dated.length,
      onTime,
    };
  }).filter((p) => p.current || p.tasks || p.entries);

  return {
    days, since, today, phases, people,
    totals: { tasks: total, hours: Math.round(logs.reduce((s, l) => s + (l.hours || 0), 0) * 10) / 10 },
  };
}
