import { useEffect, useState } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import { api, due, niceDate, today } from '../api.js';
import AskGuide from '../components/AskGuide.jsx';
import Contributions from '../components/Contributions.jsx';
import { Bar, Check, Guide, Problem, Ring } from '../components/ui.jsx';

const DAY = 86_400_000;
const daysUntil = (d) => Math.round((Date.parse(d) - Date.parse(today())) / DAY);
const shortDate = (d) => new Date(d.length === 10 ? `${d}T00:00:00` : d).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

export default function Dashboard() {
  const { project } = useOutletContext();
  const p = project.progress;
  const next = project.tasks.find((t) => t._id === p.nextTaskId);
  const team = project.people.length > 1;
  const [logs, setLogs] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => { api.get(`/projects/${project._id}/logs`).then((r) => setLogs(r.logs)).catch((e) => setError(e.message)); }, [project._id]);

  const days = Array.from({ length: 7 }, (_, i) => new Date(Date.parse(today()) - (6 - i) * DAY).toLocaleDateString('en-CA'));
  const logged = days.filter((d) => logs?.some((l) => l.date === d)).length;
  const hours = logs ? logs.reduce((s, l) => s + (l.hours || 0), 0) : null;
  const left = project.preOralDate ? daysUntil(project.preOralDate) : null;

  // Open tasks the leader assigned: the leader sees everyone's, a member sees their own. Soonest first.
  const leader = project.me.role === 'owner';
  const assigned = project.tasks.filter((t) => t.assignee && t.status !== 'done' && (leader || t.assignee === project.me.id)).sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  const late = assigned.filter((t) => due(t).late).length;
  // Tasks where the newest comment is from the adviser, so the team should reply.
  const feedback = project.tasks.filter((t) => project.comments?.[t._id]?.waiting);

  // The latest finished tasks and logs, newest first.
  const activity = [
    ...project.tasks.filter((t) => t.status === 'done' && t.completedAt).map((t) => ({ key: `t${t._id}`, at: t.completedAt, kind: 'task', who: t.completedByName, text: t.title })),
    ...(logs || []).map((l) => ({ key: `l${l._id}`, at: l.date, kind: 'log', who: l.mine ? 'You' : l.by, text: l.done })),
  ].sort((a, b) => Date.parse(b.at) - Date.parse(a.at)).slice(0, 6);

  return (
    <main className="page">
      <section className="summary">
        <Ring percent={p.percent} size={168} />
        <div>
          <h1>{p.percent === 100 ? 'Every task is finished' : p.percent === 0 ? 'Ready for the first step' : `You have finished ${p.percent}%`}</h1>
          <p>{p.doneTasks} of {p.totalTasks} tasks are done.{left !== null && (left > 1 ? ` ${left} days until your pre-oral.` : left === 1 ? ' Your pre-oral is tomorrow.' : left === 0 ? ' Your pre-oral is today.' : ` Your pre-oral was on ${niceDate(project.preOralDate)}.`)}</p>
          {next ? <><p className="next"><b>{next.status === 'needs_fix' ? 'Fix next:' : 'Next step:'}</b> {next.title}</p><Link className="btn" to={`roadmap?task=${next._id}`}>Open this step</Link></> : <Link className="btn" to="report">Open the panel report</Link>}
        </div>
      </section>

      {feedback.length > 0 && <section className="panel adviser-feedback">
        <div className="panel-head"><h2>Your adviser left feedback</h2><span className="pill">{feedback.length} {feedback.length === 1 ? 'task' : 'tasks'}</span></div>
        <ul className="due-list">{feedback.map((t) => <li key={t._id}><Link to={`roadmap?task=${t._id}`}><b>{t.title}</b><span>Open the task to read it and reply</span></Link><span className="when">Reply →</span></li>)}</ul>
      </section>}

      <ul className="kpis" aria-label="Project numbers">
        <li><span>Tasks done</span><b>{p.doneTasks}<small> / {p.totalTasks}</small></b></li>
        <li><span>Hours logged</span><b>{hours ?? '–'}<small> h</small></b></li>
        <li><span>Logs this week</span><b>{logs ? logged : '–'}<small> / 7 days</small></b></li>
        {left !== null && left >= 0 ? <li className={left <= 14 ? 'soon' : ''}><span>Until pre-oral</span><b>{left}<small> {left === 1 ? 'day' : 'days'}</small></b></li>
          : <li><span>Team</span><b>{project.people.length}<small> {project.people.length === 1 ? 'person' : 'people'}</small></b></li>}
      </ul>

      <Guide id="dashboard" why="You always know where you stand, and you can show honest progress to your adviser." steps={['The circle shows how much of the whole project is finished.', 'Open your next step and work on it.', 'Before you close your laptop, write what you did in the daily log.']} />

      {project.defense?.date && <section className="panel defense-card"><div><p className="eyebrow">Defense</p><p><b>{niceDate(project.defense.date)}</b>{project.defense.time && ` · ${project.defense.time}`}{project.defense.room && ` · ${project.defense.room}`}</p>{project.defense.summary && <p className="hint">Panel average {project.defense.summary.averagePoints} · {project.defense.summary.verdictLabel}</p>}</div><Link className="btn line" to="defense">Open defense</Link></section>}
      {project.people.length > 1 && <Contributions base={`/projects/${project._id}`} meId={project.me.id} compact teamLink="team" />}

      <div className="dash-grid">
        <section className="panel">
          <div className="panel-head"><h2>Progress by phase</h2><Link to="roadmap">Open roadmap</Link></div>
          <ul className="phase-bars">{p.phases.map((x) => <li key={x.key} className={x.percent === 100 ? 'full' : ''}><span>{x.title}<small>{x.done} of {x.total} tasks</small></span><Bar percent={x.percent} label={x.title} /><b>{x.percent}%</b></li>)}</ul>
          <details className="math"><summary>How the {p.percent}% is computed</summary>
            <p>Each phase has a weight. Every finished task earns an equal part of that weight. The points are added and rounded down.</p>
            <table><thead><tr><th scope="col">Phase</th><th scope="col">Tasks</th><th scope="col">Points</th></tr></thead><tbody>{p.phases.map((x) => <tr key={x.key}><th scope="row">{x.title}</th><td>{x.done} of {x.total}</td><td>{x.points} of {x.weight}</td></tr>)}</tbody><tfoot><tr><th scope="row">Total</th><td>{p.doneTasks} of {p.totalTasks}</td><td>{p.exact} of 100</td></tr></tfoot></table>
          </details>
        </section>
        <section className="panel">
          <div className="panel-head"><h2>Last 7 days</h2><Link to="daily">All logs</Link></div>
          <Problem>{error}</Problem>
          <ul className="week">{days.map((d) => { const on = logs?.some((l) => l.date === d); const dt = new Date(`${d}T00:00:00`); return <li key={d} className={`${on ? 'on' : ''}${d === today() ? ' today' : ''}`}><span aria-hidden="true">{dt.toLocaleDateString('en-US', { weekday: 'short' })}</span><b aria-hidden="true">{dt.getDate()}</b><span className="sr">{niceDate(d)}: {on ? 'log saved' : 'no log'}</span></li>; })}</ul>
          <p>{logs?.some((l) => l.mine && l.date === today()) ? 'You already wrote today’s log. Nice work.' : 'You have no log for today yet.'}</p>
          <Link className="btn line" to="daily">Write a daily log</Link>
          <div className="gap"><AskGuide project={project} /></div>
        </section>
        {team && (assigned.length > 0 || leader) && <section className="panel wide">
          <div className="panel-head"><h2>{leader ? 'Team tasks' : 'My tasks'}{late > 0 && <span className="pill late">{late} late</span>}</h2><Link to="roadmap">Open roadmap</Link></div>
          {assigned.length === 0 && <p className="hint">Open a task on the roadmap to assign it to a teammate with a due date.</p>}
          <ul className="due-list">{assigned.slice(0, 8).map((t) => { const d = due(t); return (
            <li key={t._id} className={d.late ? 'late' : d.days <= 2 ? 'soon' : ''}>
              <Link to={`roadmap?task=${t._id}`}><b>{t.title}</b>{leader && <span>{t.assignee === project.me.id ? 'You' : t.assigneeName}</span>}</Link>
              <span className="when">{d.late ? `Late by ${-d.days} ${d.days === -1 ? 'day' : 'days'}` : d.days === 0 ? 'Due today' : d.days === 1 ? 'Due tomorrow' : `Due ${shortDate(t.dueDate)}`}</span>
            </li>); })}</ul>
          {assigned.length > 8 && <p className="hint">And {assigned.length - 8} more on the roadmap.</p>}
        </section>}
        <section className="panel wide">
          <div className="panel-head"><h2>Recent activity</h2>{team && <Link to="team">Team ({project.people.length})</Link>}</div>
          {logs && activity.length === 0 && <p className="hint">Finished tasks and daily logs will show here.</p>}
          <ul className="activity">{activity.map((a) => (
            <li key={a.key} className={`act-${a.kind}`}>
              <span className="dot" aria-hidden="true">{a.kind === 'task' ? <Check size={20} /> : <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M5 5h14v15H5zM5 10h14M9 3v4M15 3v4" /></svg>}</span>
              <div><p><b>{a.kind === 'task' ? 'Finished a task' : 'Wrote a daily log'}</b>{team && a.who && <> · {a.who}</>}</p><p className="text">{a.text}</p></div>
              <time dateTime={a.at}>{shortDate(a.at)}</time>
            </li>
          ))}</ul>
        </section>
      </div>
    </main>
  );
}
