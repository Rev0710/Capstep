import { useEffect, useState } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import { api, download, niceDate, today } from '../api.js';
import { Bar, Check, Circle, Field, Guide, Loading, Problem, useAction } from '../components/ui.jsx';

const label = (t) => (t.countedAnyway ? 'Counted by the student. The AI guide suggested changes.' : t.review?.verdict === 'looks_good' ? 'Checked by the AI guide.' : 'Reported by the student. Not checked by AI.');

export default function Report() {
  const { project, setProject } = useOutletContext();
  const [range, setRange] = useState({ from: '', to: '' });
  const [history, setHistory] = useState(false);
  const [summary, setSummary] = useState(project.panelSummary);
  const [r, setR] = useState(null);
  const [error, setError] = useState('');
  const [tries, setTries] = useState(0);
  const query = `from=${range.from}&to=${range.to}&today=${today()}`;
  useEffect(() => {
    let live = true;
    setError('');
    api.get(`/projects/${project._id}/report?${query}`).then((x) => live && setR(x)).catch((e) => live && setError(e.message));
    return () => { live = false; };
  }, [project, query, tries]);
  const slug = project.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50) || 'project';
  const act = useAction(async (what) => {
    if (summary !== project.panelSummary) setProject((await api.patch(`/projects/${project._id}`, { panelSummary: summary })).project);
    if (what === 'pdf') await download(`/projects/${project._id}/report.pdf?${query}${history ? '&history=1' : ''}`, `${slug}-pre-oral-report.pdf`, 'application/pdf');
    if (what === 'csv') await download(`/projects/${project._id}/report.csv?${query}`, `${slug}-daily-log.csv`, 'text/csv');
  });
  const checks = [
    ['A summary in your own words', !!(summary || '').trim()],
    ['Adviser, school and pre-oral date', !!(project.adviser && project.school && project.preOralDate)],
    ['At least one finished task', project.progress.doneTasks > 0],
    ['Daily logs to show your work', (r?.logs.length || 0) > 0],
  ];
  const ready = checks.filter(([, ok]) => ok).length;
  const missing = [!project.adviser && 'adviser', !project.school && 'school', !project.preOralDate && 'pre-oral date'].filter(Boolean);
  return (
    <main className="page">
      <div className="head"><div><p className="eyebrow">{ready} of {checks.length} ready</p><h1>Pre-oral report</h1></div></div>
      <Guide id="report" why="The panel wants to see real progress. This report uses only the records you saved." steps={['Write a short summary in your own words.', 'Choose the dates for the daily log, or leave them empty to include everything.', 'Check the preview, then download the PDF for your panel.']} />
      <div className="columns report-page">
        <section className="report-tools panel">
          <h2>Prepare it</h2>
          <ul className="checklist" aria-label="Report checklist">{checks.map(([t, ok]) => <li key={t} className={ok ? 'ok' : ''}>{ok ? <Check size={20} /> : <Circle size={20} />}<span>{t}</span></li>)}</ul>
          {missing.length > 0 && <p>Your report has no {missing.join(', ').replace(/, ([^,]*)$/, ' or $1')} yet. <Link to="../details">Add details</Link></p>}
          <Field label="What we did for this pre-oral" area rows="7" maxLength="3000" value={summary} onChange={(e) => setSummary(e.target.value)} hint="What did you finish, what was difficult and what comes next?" />
          <div className="two"><Field label="Log from" type="date" value={range.from} max={range.to || undefined} onChange={(e) => setRange({ ...range, from: e.target.value })} /><Field label="Log until" type="date" value={range.to} min={range.from || undefined} onChange={(e) => setRange({ ...range, to: e.target.value })} /></div>
          <label className="tick report-history"><input type="checkbox" checked={history} onChange={(e) => setHistory(e.target.checked)} /><span>Add the project history to the PDF (tasks, team and defense, for the same dates)</span></label>
          <Problem>{act.error?.message}</Problem>
          <div className="row"><button className="btn" disabled={!!act.busy} onClick={() => act.run('pdf')}>{act.busy === 'pdf' ? 'Preparing…' : 'Download PDF'}</button><button className="btn line" disabled={!!act.busy} onClick={() => act.run('csv')}>{act.busy === 'csv' ? 'Preparing…' : 'Download log for Excel'}</button><button className="btn line" disabled={!!act.busy || summary === project.panelSummary} onClick={() => act.run('save')}>Save summary</button></div>
        </section>
        <section>
          <h2>Preview</h2>
          <Problem onRetry={() => setTries(tries + 1)}>{error}</Problem>
          {!r && !error && <Loading />}
          {r && <article className="sheet">
            <header><div><h3>{r.title}</h3><p>{r.type}{r.installable && ', installable'}. {r.method}.</p></div><b>{r.progress.percent}%</b></header>
            <dl>{[['Researchers', r.team.join(', ')], ['Adviser', r.adviser], ['School', r.school], ['Pre-oral date', niceDate(r.preOralDate)], ['Report date', niceDate(r.preparedOn)]].filter(([, v]) => v).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
            {summary && <><h4>What we did</h4><p className="keep">{summary}</p></>}
            <h4>Progress by phase</h4>
            <ul className="phase-bars">{r.phases.map((p) => <li key={p.key}><span>{p.title}</span><Bar percent={p.percent} label={p.title} /><b>{p.points} of {p.weight}</b></li>)}</ul>
            {r.contributions.length > 0 && <><h4>Team contribution</h4><div className="scroll"><table className="fit"><thead><tr><th scope="col">Name and role</th><th scope="col">Tasks</th><th scope="col">Share</th><th scope="col">On time</th><th scope="col">Logs</th><th scope="col">Hours</th></tr></thead><tbody>{r.contributions.map((c, i) => { const all = r.contributions.reduce((s, x) => s + x.tasks, 0); return <tr key={i}><th scope="row">{c.name}{c.role && <small className="role-line">{c.role}</small>}{c.byPhase?.length > 0 && <small className="role-line">{c.byPhase.map((p) => `${p.title} ${p.count}`).join(' · ')}</small>}</th><td>{c.tasks}</td><td>{all ? `${Math.round((c.tasks / all) * 100)}%` : '–'}</td><td>{c.dated ? `${c.onTime} of ${c.dated}` : '–'}</td><td>{c.entries}</td><td>{c.hours}</td></tr>; })}</tbody></table></div></>}
            <h4>Finished work and proof</h4>
            {!r.progress.doneTasks && <p>No finished tasks yet. <Link to="../roadmap">Open your roadmap</Link></p>}
            <ul className="done">{r.phases.flatMap((p) => p.finished).map((t) => <li key={t.id}>{t.countedAnyway ? <Circle alert size={22} /> : <Check size={22} />}<div><b>{t.title}</b><p className="hint">{t.completedBy && `Finished by ${t.completedBy}. `}{t.assignee && `Assigned to ${t.assignee}, due ${niceDate(t.dueDate)}, ${t.late ? 'finished late' : 'finished on time'}. `}{label(t)}</p>{t.note && <p className="keep">{t.note}</p>}{t.links.map((l) => <a key={l} href={l} target="_blank" rel="noreferrer">{l}</a>)}{t.images.length > 0 && <div className="shots">{t.images.map((i, n) => <img key={i} src={`/api/projects/${project._id}/images/${i}`} alt={`Screenshot ${n + 1} for ${t.title}`} />)}</div>}</div></li>)}</ul>
            <h4>Daily work log</h4>
            <p>{r.logs.length} {r.logs.length === 1 ? 'entry' : 'entries'} on {r.totals.days} {r.totals.days === 1 ? 'day' : 'days'}, {r.totals.hours} hours in total.</p>
            <ul className="mini-logs">{r.logs.map((l) => <li key={l._id}><b>{niceDate(l.date)}{r.contributions.length > 0 && `, ${l.by}`}</b><p>{l.done}</p>{l.problem && <p>Problem: {l.problem}</p>}</li>)}</ul>
            <h4>Work that remains</h4>
            {r.phases.filter((p) => p.remaining.length).map((p) => <p key={p.key}><b>{p.title}:</b> {p.remaining.map((t) => t.title + (t.needsFix ? ' (needs a fix)' : '') + (t.assignee ? ` (${t.assignee}, due ${niceDate(t.dueDate)}${t.late ? ', late' : ''})` : '')).join(', ')}.</p>)}
          </article>}
        </section>
      </div>
    </main>
  );
}
