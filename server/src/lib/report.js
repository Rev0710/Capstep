// Builds the pre-oral report as data, a PDF and a CSV file.
import PDFDocument from 'pdfkit';
import { fileURLToPath } from 'node:url';
import { Log, Image, User } from '../models/index.js';
import { avatarUrl } from './auth.js';
import { getProgress } from './progress.js';
import { methods } from '../data/templates.js';
import { toolsFor } from '../data/tools.js';
import { defenseView } from './defense.js';
import { recommendationsForReport } from '../routes/recommendations.js';
import { chaptersForReport } from '../routes/chapters.js';

const asset = (name) => fileURLToPath(new URL(`../../assets/${name}`, import.meta.url));
const NAVY = '#0e1f33';
const SKY = '#0a84ff';
const LIGHT = '#f7f9fc';
const LINE = '#d2d7e5';

const longDate = (d) => (d ? new Date(`${d}T00:00:00Z`).toLocaleDateString('en-US', { timeZone: 'UTC', year: 'numeric', month: 'long', day: 'numeric' }) : '');
export const fileName = (p) => p.title.normalize('NFKD').replace(/[^\w]+/g, '-').replace(/^-+|-+$/g, '').toLowerCase().slice(0, 50) || 'project';

// Looks up names once. A person who deleted their account has no name anymore.
export async function namesOf(ids) {
  const wanted = [...new Set(ids.filter(Boolean).map(String))];
  const users = await User.find({ _id: { $in: wanted } }).select('name expertise avatarAt');
  const map = new Map(users.map((u) => [String(u._id), u]));
  const names = (id) => map.get(String(id))?.name || 'Former member';
  names.expertise = (id) => map.get(String(id))?.expertise || '';
  names.avatar = (id) => avatarUrl(id, map.get(String(id))?.avatarAt);
  return names;
}

export async function buildReport(project, { from, to, today }) {
  const date = {};
  if (from) date.$gte = from;
  if (to) date.$lte = to;
  const logs = await Log.find({ project: project._id, ...(from || to ? { date } : {}) }).sort('date createdAt').lean();
  const progress = getProgress(project);
  const team = [project.owner, ...project.members.map((m) => m.user)];
  const names = await namesOf([...team, ...logs.map((l) => l.owner), ...project.tasks.map((t) => t.completedBy), ...project.tasks.map((t) => t.assignee)]);
  const day = today || new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' });
  // On time means finished on or before the due date, counted in Philippine time.
  const doneOn = (t) => t.completedAt && new Date(t.completedAt).toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' });
  const late = (t) => !!t.dueDate && (t.status === 'done' ? doneOn(t) > t.dueDate : day > t.dueDate);
  // The role the leader chose, or else what the person said they are best at.
  const roleOf = (id) => (String(project.owner) === String(id) ? project.ownerRole : project.members.find((m) => String(m.user) === String(id))?.role) || names.expertise(id);
  // Everyone in the team now, plus anyone who left but did some of the work.
  const everyone = [...new Set([...team, ...logs.map((l) => l.owner), ...project.tasks.map((t) => t.completedBy)].filter(Boolean).map(String))];
  const titleOf = (id) => project.tasks.find((t) => String(t._id) === String(id))?.title || '';
  const shape = (t) => ({ id: t._id, title: t.title, custom: !!t.custom, note: t.note, links: t.links, images: t.images, completedAt: t.completedAt, completedBy: t.completedBy && everyone.length > 1 ? names(t.completedBy) : '', assignee: t.assignee ? names(t.assignee) : '', dueDate: t.dueDate, late: late(t), countedAnyway: t.countedAnyway, review: t.review?.verdict ? { verdict: t.review.verdict, feedback: t.review.feedback } : null });

  const recommendations = await recommendationsForReport(project);
  return {
    recommendations,
    chapters: chaptersForReport(project),
    title: project.title, description: project.description, type: project.typeTitle, installable: project.installable,
    method: methods.find((m) => m.key === project.method)?.title || project.method,
    team: project.team.length ? project.team : team.map(names), adviser: project.adviser, school: project.school, preOralDate: project.preOralDate, summary: project.panelSummary,
    from, to, preparedOn: today || new Date().toISOString().slice(0, 10),
    progress,
    phases: progress.phases.map((p) => {
      const tasks = project.tasks.filter((t) => t.phaseKey === p.key);
      return { ...p, finished: tasks.filter((t) => t.status === 'done').map(shape), remaining: tasks.filter((t) => t.status !== 'done').map((t) => ({ id: t._id, title: t.title, custom: !!t.custom, needsFix: t.status === 'needs_fix', assignee: t.assignee ? names(t.assignee) : '', dueDate: t.dueDate, late: late(t) })) };
    }),
    logs: logs.map(({ owner, ...l }) => ({ ...l, task: titleOf(l.task), by: names(owner) })),
    contributions: everyone.length < 2 ? [] : everyone.map((id) => {
      const own = logs.filter((l) => String(l.owner) === id);
      const assigned = project.tasks.filter((t) => String(t.assignee) === id);
      const mine = project.tasks.filter((t) => t.status === 'done' && String(t.completedBy) === id);
      const dated = assigned.filter((t) => t.dueDate && (t.status === 'done' || t.dueDate < day));
      return { name: names(id), role: roleOf(id), assigned: assigned.length, late: assigned.filter(late).length, tasks: mine.length,
        dated: dated.length, onTime: dated.filter((t) => t.status === 'done' && doneOn(t) <= t.dueDate).length,
        byPhase: progress.phases.map((p) => ({ title: p.title, count: mine.filter((t) => t.phaseKey === p.key).length })).filter((p) => p.count),
        entries: own.length, hours: Math.round(own.reduce((s, l) => s + (l.hours || 0), 0) * 10) / 10 };
    }),
    totals: { hours: Math.round(logs.reduce((s, l) => s + (l.hours || 0), 0) * 10) / 10, days: new Set(logs.map((l) => l.date)).size },
    // The defense result, only once every panelist's sheet is in.
    defense: (() => { const d = defenseView(project); return d.complete ? d : null; })(),
    tools: toolsFor(project.type, project.installable).map((t) => ({ part: t.part, name: t.name, why: t.why })),
  };
}

export function reviewLabel(task) {
  if (task.countedAnyway) return 'Counted by the student. The AI guide suggested changes.';
  if (task.review?.verdict === 'looks_good') return 'Checked by the AI guide.';
  return 'Reported by the student. Not checked by AI.';
}

export function logCsv(report) {
  // A cell that starts with = + - or @ can run as a formula in Excel, so add a quote mark first.
  const cell = (v) => {
    let s = String(v ?? '');
    if (typeof v !== 'number' && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
    return `"${s.replace(/"/g, '""')}"`;
  };
  const rows = [['Date', 'Written by', 'What was done', 'Related task', 'Problem', 'Next step', 'Hours'], ...report.logs.map((l) => [l.date, l.by, l.done, l.task, l.problem, l.next, l.hours])];
  return `\uFEFF${rows.map((r) => r.map(cell).join(',')).join('\r\n')}\r\n`;
}

export async function reportPdf(r, project, studentName) {
  const ids = r.phases.flatMap((p) => p.finished.flatMap((t) => t.images));
  const pictures = new Map((await Image.find({ _id: { $in: ids }, project: project._id })).map((i) => [String(i._id), i.data]));

  const M = 54;
  const doc = new PDFDocument({ size: 'A4', margins: { top: M, bottom: 64, left: M, right: M }, bufferPages: true, info: { Title: `${r.title}: pre-oral progress report`, Author: r.team.join(', ') || studentName, Creator: 'Capstep' } });
  const chunks = [];
  const finished = new Promise((resolve, reject) => {
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
  });
  doc.registerFont('body', asset('Archivo-Regular.ttf'));
  doc.registerFont('bold', asset('Archivo-Bold.ttf'));
  const W = doc.page.width - M * 2;
  const bottom = () => doc.page.height - 64;
  const room = (h) => { if (doc.y + h > bottom()) doc.addPage(); };
  const say = (s, { font = 'body', size = 10.5, color = NAVY, gap = 4, x = M, width = W } = {}) => {
    doc.font(font).fontSize(size).fillColor(color).text(s, x, doc.y, { width, lineGap: 2.5 });
    doc.y += gap;
  };
  const heading = (s) => { room(90); doc.y += 16; say(s, { font: 'bold', size: 16, gap: 8 }); };

  // Cover band
  doc.rect(0, 0, doc.page.width, 214).fill(NAVY);
  doc.save().translate(M - 3, 34).scale(0.14);
  doc.path('M128 28L232 80L128 132L24 80Z').fill(SKY);
  doc.path('M84 124L128 146L172 124V152H196V188H220V224H36V188H60V152H84Z').fill(LIGHT);
  doc.restore();
  doc.font('bold').fontSize(14).fillColor(LIGHT).text('Capstep', M + 40, 44);
  doc.font('body').fontSize(11).fillColor(LIGHT).text('Pre-oral progress report', M, 47, { width: W, align: 'right' });
  let size = 25;
  doc.font('bold');
  while (size > 14 && doc.fontSize(size).heightOfString(r.title, { width: W - 130 }) > 72) size -= 1;
  doc.fillColor(LIGHT).text(r.title, M, 96, { width: W - 130 });
  doc.font('body').fontSize(11).text(`${r.type}${r.installable ? ', installable' : ''}. Development model: ${r.method}.`, M, 182, { width: W - 130 });
  doc.font('bold').fontSize(46).fillColor(SKY).text(`${r.progress.percent}%`, M, 110, { width: W, align: 'right' });
  doc.font('body').fontSize(11).fillColor(LIGHT).text('complete', M, 162, { width: W, align: 'right' });
  doc.y = 236;

  for (const [k, v] of [['Researchers', r.team.join(', ') || studentName], ['Adviser', r.adviser], ['School', r.school], ['Pre-oral date', longDate(r.preOralDate)], ['Report date', longDate(r.preparedOn)]]) {
    if (!v) continue;
    room(20);
    const y = doc.y;
    doc.font('bold').fontSize(10.5).fillColor(NAVY).text(k, M, y, { width: 100 });
    doc.font('body').text(v, M + 110, y, { width: W - 110 });
    doc.y += 5;
  }

  if (r.description) { heading('About the study'); say(r.description); }
  if (r.summary) { heading('What we did'); say(r.summary); }

  heading('Progress by phase');
  say(`${r.progress.doneTasks} of ${r.progress.totalTasks} tasks are finished. Each phase has a weight. Finished tasks earn an equal part of that weight, and the points add up to the percentage.`, { gap: 10 });
  const cols = [M + 8, M + 175, M + 345, M + 415];
  const row = (cells, font, y) => cells.forEach((c, i) => { if (c !== null) doc.font(font).fontSize(10).fillColor(NAVY).text(c, cols[i], y, { width: i === 0 ? 162 : i === 1 ? 165 : i === 2 ? 60 : W - 423, align: i > 1 ? 'right' : 'left' }); });
  room(40);
  row(['Phase', 'Finished', 'Weight', 'Points'], 'bold', doc.y);
  doc.y += 4;
  for (const p of r.phases) {
    room(26);
    const y = doc.y;
    doc.moveTo(M, y).lineTo(M + W, y).lineWidth(0.7).strokeColor(LINE).stroke();
    row([p.title, null, String(p.weight), String(p.points)], 'body', y + 7);
    doc.roundedRect(cols[1], y + 9, 110, 8, 4).fill(LINE);
    if (p.percent) doc.roundedRect(cols[1], y + 9, Math.max(8, 1.1 * p.percent), 8, 4).fill(SKY);
    doc.font('body').fontSize(10).fillColor(NAVY).text(`${p.percent}%`, cols[1] + 118, y + 7, { width: 50 });
    doc.y = y + 25;
  }
  room(28);
  const totalY = doc.y;
  doc.rect(M, totalY, W, 24).fill(SKY);
  row(['Total', null, '100', String(r.progress.exact)], 'bold', totalY + 7);
  doc.y = totalY + 32;

  if (r.contributions.length) {
    heading('Team contribution');
    say('Counted from the tasks each person finished and the daily logs they wrote. On time counts the tasks the leader gave them with a due date that were finished by that date; a task still open after its due date counts as not on time.', { gap: 8 });
    const at = [M, M + 190, M + 245, M + 300, M + 375, M + 425];
    const widths = [180, 50, 50, 70, 45, 45];
    const line = (cells, font, y) => cells.forEach((c, i) => doc.font(font).fontSize(10).fillColor(NAVY).text(c, at[i], y, { width: widths[i], align: i ? 'right' : 'left' }));
    const all = r.contributions.reduce((s, c) => s + c.tasks, 0);
    room(24 + r.contributions.length * 44);
    line(['Name and role', 'Tasks', 'Share', 'On time', 'Logs', 'Hours'], 'bold', doc.y);
    doc.y += 4;
    for (const c of r.contributions) {
      room(30);
      const y = doc.y;
      doc.moveTo(M, y).lineTo(M + W, y).lineWidth(0.7).strokeColor(LINE).stroke();
      doc.y = y + 7;
      line(['', c.tasks, all ? `${Math.round((c.tasks / all) * 100)}%` : '–', c.dated ? `${c.onTime} of ${c.dated}` : '–', c.entries, c.hours].map(String), 'body', y + 7);
      // A share bar under the numbers.
      const barX = at[1] + 10; const barW = at[5] + widths[5] - barX;
      doc.roundedRect(barX, y + 22, barW, 4, 2).fill(LINE);
      if (all && c.tasks) doc.roundedRect(barX, y + 22, Math.max(4, (barW * c.tasks) / all), 4, 2).fill(SKY);
      doc.font('body').fontSize(10).fillColor(NAVY).text(c.name, M, y + 7, { width: 180 }); // last, because a long name can wrap
      if (c.role) doc.fontSize(9).fillColor('#55657a').text(c.role, M, doc.y + 1, { width: 180 });
      if (c.byPhase.length) doc.fontSize(8.5).fillColor('#55657a').text(c.byPhase.map((p) => `${p.title} ${p.count}`).join(' · '), M, doc.y + 1, { width: 180 });
      doc.y = Math.max(doc.y + 7, y + 34); // room for the share bar
    }
  }

  if (r.defense) {
    const d = r.defense;
    heading('Defense result');
    say(`${longDate(d.date)}${d.time ? `, ${d.time}` : ''}${d.room ? `, ${d.room}` : ''}. Panel: ${d.panel.join(', ')}.`, { gap: 6 });
    say(`Average: ${d.summary.averagePoints} of ${d.max} points (${d.summary.average}%). Decision of most panelists: ${d.summary.verdictLabel}.`, { font: 'bold', gap: 10 });
    const at = [M, M + 250, M + 330];
    room(24 + d.sheets.length * 22);
    const line = (cells, font, y) => cells.forEach((c, i) => doc.font(font).fontSize(10).fillColor(NAVY).text(c, at[i], y, { width: i === 0 ? 240 : i === 1 ? 70 : W - 330, align: i === 1 ? 'right' : 'left' }));
    line(['Panelist', 'Score', 'Decision'], 'bold', doc.y);
    doc.y += 4;
    for (const s of d.sheets) {
      room(22);
      const y = doc.y;
      doc.moveTo(M, y).lineTo(M + W, y).lineWidth(0.7).strokeColor(LINE).stroke();
      line([s.panelist, `${s.total} of ${d.max}`, s.verdictLabel], 'body', y + 6);
      doc.y = y + 22;
    }
    doc.y += 6;
    say('Score by part (average of the panel)', { font: 'bold', gap: 4 });
    d.rubric.forEach((c, i) => say(`${c.title}: ${d.summary.byPart[i]} of ${c.points}`, { gap: 1 }));
    const revs = d.sheets.filter((s) => s.revisions.length);
    if (revs.length) {
      doc.y += 6;
      say('Revisions asked by the panel', { font: 'bold', gap: 4 });
      for (const s of revs) for (const t of s.revisions) say(`• ${t} (${s.panelist})`, { gap: 2 });
    }
  }

  room(200); // keep this heading together with the first task
  heading('Finished work and proof');
  if (!r.progress.doneTasks) say('No finished tasks yet.');
  for (const p of r.phases.filter((x) => x.finished.length)) {
    room(70);
    doc.y += 6;
    say(p.title, { font: 'bold', size: 13, gap: 6 });
    for (const t of p.finished) {
      room(56);
      say(t.custom ? `${t.title} (added by the team)` : t.title, { font: 'bold', size: 11, gap: 1 });
      say(`${t.completedAt ? `Finished ${t.completedAt.toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'Asia/Manila' })}${t.completedBy ? ` by ${t.completedBy}` : ''}. ` : ''}${t.assignee ? `Assigned to ${t.assignee}, due ${longDate(t.dueDate)}, ${t.late ? 'finished late' : 'finished on time'}. ` : ''}${reviewLabel(t)}`, { size: 9.5, gap: 3 });
      if (t.note) say(t.note, { gap: 3 });
      for (const l of t.links) { doc.font('body').fontSize(10).fillColor(NAVY).text(l, M, doc.y, { width: W, link: l, underline: true }); doc.y += 3; }
      const shots = t.images.map((i) => pictures.get(String(i))).filter(Boolean);
      if (shots.length) {
        const w = (W - 20) / 3;
        room(150);
        const y = doc.y + 4;
        let used = 0;
        shots.forEach((data, i) => {
          // A damaged picture should not stop the whole report.
          try { doc.image(data, M + i * (w + 10), y, { fit: [w, 135] }); used = 140; } catch { /* skip it */ }
        });
        doc.y = y + used;
      }
      doc.y += 9;
    }
  }

  heading('Daily work log');
  say(`${r.logs.length} ${r.logs.length === 1 ? 'entry' : 'entries'} on ${r.totals.days} ${r.totals.days === 1 ? 'day' : 'days'}, ${r.totals.hours} hours in total${r.from || r.to ? ` (${r.from ? `from ${longDate(r.from)}` : 'from the start'}${r.to ? ` to ${longDate(r.to)}` : ''})` : ''}.`, { gap: 8 });
  for (const l of r.logs) {
    room(48);
    say(`${longDate(l.date)}${l.hours ? `, ${l.hours} ${l.hours === 1 ? 'hour' : 'hours'}` : ''}${r.contributions.length ? `, ${l.by}` : ''}`, { font: 'bold', gap: 1 });
    if (l.task) say(`Task: ${l.task}`, { size: 9.5, gap: 1 });
    say(l.done, { gap: 1 });
    if (l.problem) say(`Problem: ${l.problem}`, { gap: 1 });
    if (l.next) say(`Next: ${l.next}`, { gap: 1 });
    doc.y += 8;
  }

  heading('Work that remains');
  const left = r.phases.filter((p) => p.remaining.length);
  if (!left.length) say('All tasks are finished.');
  for (const p of left) { room(40); say(p.title, { font: 'bold', gap: 1 }); say(p.remaining.map((t) => `${t.title}${t.needsFix ? ' (needs a fix)' : ''}${t.assignee ? ` (${t.assignee}, due ${longDate(t.dueDate)}${t.late ? ', late' : ''})` : ''}`).join(', ') + '.', { gap: 7 }); }

  // Where each thesis chapter stands.
  if (r.chapters?.length) {
    const ok = r.chapters.filter((c) => c.status === 'Approved').length;
    heading('Thesis chapters');
    say(`${ok} of ${r.chapters.length} ${r.chapters.length === 1 ? 'chapter is' : 'chapters are'} approved.`, { size: 9.5 });
    const stamp = (d) => new Date(d).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'Asia/Manila' });
    for (const c of r.chapters) {
      room(30);
      const extra = [c.due && `due ${longDate(c.due)}`, c.versions && `${c.versions} ${c.versions === 1 ? 'version' : 'versions'}`, c.review?.state === 'approved' && `approved by ${c.review.by} on ${stamp(c.review.at)}`].filter(Boolean).join(', ');
      say(`Chapter ${c.n}. ${c.title}: ${c.status}${extra ? ` (${extra})` : ''}`, { gap: 2 });
    }
    doc.y += 6;
  }

  // What the panel asked for, and what the team did about each one.
  if (r.recommendations?.length) {
    const done = r.recommendations.filter((x) => x.status === 'done').length;
    heading('Panel recommendations');
    say(`${done} of ${r.recommendations.length} ${r.recommendations.length === 1 ? 'recommendation is' : 'recommendations are'} implemented.`, { size: 9.5 });
    const stamp = (d) => new Date(d).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'Asia/Manila' });
    r.recommendations.forEach((x, n) => {
      room(60);
      say(`${n + 1}. ${x.text}`, { font: 'bold', gap: 1 });
      const meta = [x.panelist && `From ${x.panelist}`, x.assignee && `Assigned to ${x.assignee}`].filter(Boolean).join(' · ');
      if (meta) say(meta, { size: 9.5, gap: 1 });
      if (x.status === 'done') {
        say(`Implemented${x.doneBy ? ` by ${x.doneBy}` : ''}${x.doneAt ? ` on ${stamp(x.doneAt)}` : ''}: ${x.comment}`, { gap: 1 });
        if (x.review?.state === 'confirmed') say(`Confirmed by ${x.review.by}${x.review.note ? `: ${x.review.note}` : ''}`, { size: 9.5, gap: 1 });
      } else {
        say(x.review?.state === 'returned' ? `Not yet implemented. Sent back by ${x.review.by}: ${x.review.note}` : 'Not yet implemented.', { gap: 1 });
      }
      doc.y += 6;
    });
  }

  if (r.history) {
    heading('Project history');
    say(r.history.length ? `What the team did, in order${r.historyMore ? ' (the latest 300 entries)' : ''}. Daily logs are listed above.` : 'Nothing was recorded for these dates.', { size: 9.5 });
    const when = (d) => new Date(d).toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Manila' });
    for (const h of r.history) { room(28); say(`${when(h.at)}: ${h.line}`, { size: 9.5, gap: 2 }); }
  }

  heading('Planned tools');
  say([...new Set(r.tools.map((t) => t.name))].join(', ') + '.');

  room(90);
  doc.y += 44;
  const y = doc.y;
  const half = (W - 40) / 2;
  [['Prepared by', M], ['Reviewed by the adviser', M + half + 40]].forEach(([label, x]) => {
    doc.moveTo(x, y).lineTo(x + half, y).lineWidth(0.8).strokeColor(NAVY).stroke();
    doc.font('body').fontSize(10).fillColor(NAVY).text(label, x, y + 6, { width: half });
  });

  const pages = doc.bufferedPageRange();
  for (let i = 0; i < pages.count; i++) {
    doc.switchToPage(i);
    doc.page.margins.bottom = 0; // lets us write in the footer without a new page
    doc.font('body').fontSize(9).fillColor(NAVY).text(`Made with Capstep from the students' own records. Page ${i + 1} of ${pages.count}`, M, doc.page.height - 40, { width: W, align: 'center', lineBreak: false });
  }
  doc.end();
  return finished;
}
