import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, niceDate } from '../api.js';
import { AdminPage } from '../components/AdminShell.jsx';
import { Loading, Problem } from '../components/ui.jsx';

const short = (d) => new Date(`${d}T00:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
const size = (b) => (!b ? "None" : b >= 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const pct = (n, of) => (of ? Math.round((n / of) * 100) : 0);
const nice = (n) => { if (n <= 4) return 4; const step = 10 ** Math.floor(Math.log10(n)); return Math.ceil(n / step) * step; };

// A column chart for one series. Hover or focus a column to read it; "Show as table" gives the same numbers.
function ColumnChart({ title, points, label, unit }) {
  const [table, setTable] = useState(false);
  const top = nice(Math.max(...points.map((p) => p.count)));
  const total = points.reduce((s, p) => s + p.count, 0);
  return (
    <section className="panel">
      <div className="panel-head"><div><h2>{title}</h2><span className="chart-total">{total} in total</span></div><button className="link small" aria-pressed={table} onClick={() => setTable(!table)}>{table ? 'Show as chart' : 'Show as table'}</button></div>
      {table ? (
        <div className="scroll"><table className="admin-table"><thead><tr><th scope="col">{unit === 'day' ? 'Day' : 'Week'}</th><th scope="col" className="num">{label}</th></tr></thead>
          <tbody>{points.map((p) => <tr key={p.key}><th scope="row">{p.name}</th><td className="num">{p.count}</td></tr>)}</tbody></table></div>
      ) : (
        <div className="colchart" role="img" aria-label={`${title}: ${points.map((p) => `${p.name}, ${p.count}`).join('; ')}`}>
          <div className="colchart-axis" aria-hidden="true"><span>{top}</span><span>{top / 2}</span><span>0</span></div>
          <div className="colchart-plot">
            {points.map((p) => (
              <span key={p.key} className="colchart-bar" tabIndex={0} aria-hidden="true">
                <i style={{ height: `${(p.count / top) * 100}%` }} />
                <span className="colchart-tip">{p.name}: <b>{p.count}</b></span>
              </span>
            ))}
          </div>
          <div className="colchart-x" aria-hidden="true"><span>{points[0]?.short}</span><span>{points.at(-1)?.short}</span></div>
        </div>
      )}
    </section>
  );
}

const weeks = (list) => list.map((w) => ({ key: w.from, name: `${short(w.from)} – ${short(w.to)}`, short: short(w.from), count: w.count }));
const VERDICT = { passed: 'Passed', revisions: 'With revisions', redefense: 'Re-defense' };

export default function AdminHome() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const load = useCallback(() => { setError(''); return api.get('/admin/metrics').then(setData).catch((e) => setError(e.message)); }, []);
  useEffect(() => { load(); }, [load]);
  const actions = <><a className="btn line" href="/api/admin/export/users.csv" download>Download users</a><a className="btn line" href="/api/admin/export/projects.csv" download>Download projects</a></>;
  if (!data) return <AdminPage title="Dashboard" actions={actions}>{error ? <Problem onRetry={load}>{error}</Problem> : <Loading />}</AdminPage>;
  const { people, projects, growth, bands, behind, upcoming, defense, system } = data;
  const allPeople = people.students + people.instructors + people.admins;
  const bandTop = Math.max(1, ...bands.map((b) => b.count));
  const verdictTotal = defense.done;
  const waiting = system.reports.open + system.reports.in_progress;

  return (
    <AdminPage title="Dashboard" lead="How Capstep is being used, counted live from the database." actions={actions}>
      <ul className="admin-kpis" aria-label="Key numbers">
        <li><span>Students</span><b>{people.students}</b><small>{plural(people.instructors, "instructor", "instructors")} · {plural(people.admins, "admin", "admins")}</small></li>
        <li><span>Active this week</span><b>{people.active7}</b><small>{pct(people.active7, allPeople)}% of accounts · {people.active30} in 30 days</small></li>
        <li><span>Projects</span><b>{projects.total}</b><small>Average progress {projects.average}%</small></li>
        <li className={projects.behind ? 'warn' : ''}><span>Teams with late tasks</span><b>{projects.behind}</b><small>{pct(projects.behind, projects.total)}% of projects</small></li>
        <li className={system.reports.open ? 'warn' : ''}><span>Reports waiting</span><b>{waiting}</b><small>{system.reports.open} new · {system.reports.in_progress} in progress</small></li>
      </ul>

      <div className="admin-grid">
        <ColumnChart title="New accounts per week" label="New accounts" points={weeks(growth.users)} />
        <ColumnChart title="New projects per week" label="New projects" points={weeks(growth.projects)} />

        <section className="panel">
          <div className="panel-head"><h2>Progress of all projects</h2><Link className="small" to="/admin/projects">See projects</Link></div>
          {projects.total === 0 ? <p className="hint">Projects will appear here when students create them.</p> : (
            <ul className="hbars">{bands.map((b) => (
              <li key={b.key}><span>{b.label}</span><span className="track" role="img" aria-label={`${b.label}: ${b.count} projects`}><i style={{ width: `${(b.count / bandTop) * 100}%` }} /></span><b><Link to={`/admin/projects?progress=${b.key}`} aria-label={`${b.count} projects at ${b.label}, open the list`}>{b.count}</Link></b></li>
            ))}</ul>
          )}
        </section>

        <section className="panel">
          <div className="panel-head"><h2>Falling behind</h2><Link className="small" to="/admin/projects?late=1">See all</Link></div>
          {behind.length === 0 ? <p className="hint">No team has late tasks. Nice.</p> : (
            <ul className="admin-list">{behind.map((b) => (
              <li key={b.id}><div><Link to={`/admin/projects/${b.id}`}>{b.title}</Link><br /><span className="hint">{b.leader} · {b.percent}% done</span></div><span className="admin-chip late">{b.late} late</span></li>
            ))}</ul>
          )}
        </section>

        <section className="panel">
          <div className="panel-head"><h2>Coming up in 30 days</h2></div>
          {upcoming.length === 0 ? <p className="hint">No pre-oral or defense dates in the next 30 days.</p> : (
            <ul className="admin-list">{upcoming.map((u) => {
              const d = new Date(`${u.date}T00:00:00`);
              return (
                <li key={`${u.kind}-${u.id}`}>
                  <span className="admin-when" aria-label={niceDate(u.date)}><small>{d.toLocaleDateString('en-US', { month: 'short' })}</small><b>{d.getDate()}</b></span>
                  <div style={{ flex: 1, minWidth: 0 }}><Link to={`/admin/projects/${u.id}`}>{u.title}</Link>{u.time && <><br /><span className="hint">{u.time}</span></>}</div>
                  <span className={`admin-chip${u.kind === 'Defense' ? ' defense' : ''}`}>{u.kind}</span>
                </li>
              );
            })}</ul>
          )}
        </section>

        <section className="panel">
          <div className="panel-head"><h2>Defense results</h2></div>
          <div className="mini-stats">
            <div><span>Scheduled</span><b>{defense.scheduled}</b></div>
            <div><span>Still ahead</span><b>{defense.upcoming}</b></div>
            <div><span>Proposals waiting</span><b>{defense.proposals}</b></div>
            <div><span>Average score</span><b>{defense.average === null ? '–' : `${defense.average}%`}</b></div>
          </div>
          {verdictTotal === 0 ? <p className="hint">Results show here once a team has scores from its whole panel.</p> : <>
            <div className="verdicts" role="img" aria-label={Object.entries(VERDICT).map(([k, v]) => `${v}: ${defense.verdicts[k]}`).join(', ')}>
              {Object.keys(VERDICT).map((k) => defense.verdicts[k] > 0 && <i key={k} className={k} style={{ flex: defense.verdicts[k] }} />)}
            </div>
            <p className="verdict-key">{Object.entries(VERDICT).map(([k, v]) => <span key={k}><i className={k}/>{v}: <b>{defense.verdicts[k]}</b></span>)}</p>
          </>}
        </section>

        <ColumnChart title="AI requests, last 14 days" label="AI requests" unit="day" points={system.ai.map((a) => ({ key: a.day, name: short(a.day), short: short(a.day), count: a.count }))} />

        <section className="panel">
          <div className="panel-head"><h2>System</h2></div>
          <div className="mini-stats">
            <div><span>Devices with alerts</span><b>{system.devices}</b></div>
            <div><span>People with alerts</span><b>{system.pushUsers}</b></div>
            <div><span>Sections</span><b>{projects.sections}</b></div>
            <div><span>Daily logs</span><b>{projects.logs}</b></div>
            <div><span>Chat messages</span><b>{projects.messages}</b></div>
            <div><span>Uploaded pictures</span><b>{system.uploads.count}</b></div>
            <div><span>Picture storage</span><b>{size(system.uploads.bytes)}</b></div>
            <div><span>Reports solved</span><b>{system.reports.resolved}</b></div>
          </div>
        </section>
      </div>
    </AdminPage>
  );
}
