import { useEffect, useState } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import { api, niceDate, today } from '../api.js';
import AskGuide from '../components/AskGuide.jsx';
import { Bar, Guide, Problem, Ring } from '../components/ui.jsx';

const daysUntil = (d) => Math.round((Date.parse(d) - Date.parse(today())) / 86_400_000);

export default function Dashboard() {
  const { project } = useOutletContext();
  const p = project.progress;
  const next = project.tasks.find((t) => t._id === p.nextTaskId);
  const [logs, setLogs] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => { api.get(`/projects/${project._id}/logs`).then((r) => setLogs(r.logs)).catch((e) => setError(e.message)); }, [project._id]);

  const days = Array.from({ length: 7 }, (_, i) => new Date(Date.parse(today()) - (6 - i) * 86_400_000).toISOString().slice(0, 10));
  const left = project.preOralDate ? daysUntil(project.preOralDate) : null;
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
      <Guide id="dashboard" why="You always know where you stand, and you can show honest progress to your adviser." steps={['The circle shows how much of the whole project is finished.', 'Open your next step and work on it.', 'Before you close your laptop, write what you did in the daily log.']} />
      <div className="columns">
        <section>
          <h2>Progress by phase</h2>
          <ul className="phase-bars">{p.phases.map((x) => <li key={x.key}><span>{x.title}</span><Bar percent={x.percent} label={x.title} /><b>{x.percent}%</b></li>)}</ul>
          <details className="math"><summary>How the {p.percent}% is computed</summary>
            <p>Each phase has a weight. Every finished task earns an equal part of that weight. The points are added and rounded down.</p>
            <table><thead><tr><th scope="col">Phase</th><th scope="col">Tasks</th><th scope="col">Points</th></tr></thead><tbody>{p.phases.map((x) => <tr key={x.key}><th scope="row">{x.title}</th><td>{x.done} of {x.total}</td><td>{x.points} of {x.weight}</td></tr>)}</tbody><tfoot><tr><th scope="row">Total</th><td>{p.doneTasks} of {p.totalTasks}</td><td>{p.exact} of 100</td></tr></tfoot></table>
          </details>
        </section>
        <section>
          <h2>Last 7 days</h2>
          <Problem>{error}</Problem>
          <ul className="week">{days.map((d) => { const on = logs?.some((l) => l.date === d); return <li key={d} className={on ? 'on' : ''}><span aria-hidden="true">{new Date(`${d}T00:00:00`).toLocaleDateString('en-US', { weekday: 'narrow' })}</span><span className="sr">{niceDate(d)}: {on ? 'log saved' : 'no log'}</span></li>; })}</ul>
          <p>{logs?.some((l) => l.mine && l.date === today()) ? 'You already wrote today’s log. Nice work.' : 'You have no log for today yet.'}</p>
          <Link className="btn line" to="daily">Write a daily log</Link>
          <div className="gap"><AskGuide project={project} /></div>
        </section>
      </div>
    </main>
  );
}
