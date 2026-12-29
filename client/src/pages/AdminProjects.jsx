import { useCallback, useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { api, niceDate } from '../api.js';
import { AdminPage } from '../components/AdminShell.jsx';
import { Bar, Field, Loading, Problem } from '../components/ui.jsx';

const ago = (d) => {
  const days = Math.floor((Date.now() - new Date(d)) / 86_400_000);
  return days <= 0 ? 'Today' : days === 1 ? 'Yesterday' : `${days} days ago`;
};
const FILTERS = ['q', 'type', 'progress', 'section', 'late'];

// Every project in Capstep, with search and filters. The filters live in the address, so a link can share them.
export function AdminProjects() {
  const [params, setParams] = useSearchParams();
  const [q, setQ] = useState(params.get('q') || '');
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const query = new URLSearchParams(FILTERS.filter((k) => params.get(k)).map((k) => [k, params.get(k)])).toString();
  const load = useCallback(() => { setError(''); return api.get(`/admin/projects${query ? `?${query}` : ''}`).then(setData).catch((e) => setError(e.message)); }, [query]);
  useEffect(() => { load(); }, [load]);
  const set = (key, value) => { const next = new URLSearchParams(params); if (value) next.set(key, value); else next.delete(key); setParams(next, { replace: true }); };
  const filtered = FILTERS.some((k) => k !== 'q' && params.get(k)) || params.get('q');

  return (
    <AdminPage title="Projects" lead="Every project, newest change first. Task details, daily logs and proof stay private to each team." actions={<a className="btn line" href={`/api/admin/export/projects.csv${query ? `?${query}` : ''}`} download>Download this list</a>}>
      <section className="panel">
        <form className="admin-filters" role="search" onSubmit={(e) => { e.preventDefault(); set('q', q.trim()); }}>
          <Field label="Search by project, leader or email" type="search" value={q} onChange={(e) => setQ(e.target.value)} />
          <Field label="Type" value={params.get('type') || ''} onChange={(e) => set('type', e.target.value)}><option value="">All types</option>{data?.types.map((t) => <option key={t.key} value={t.key}>{t.title}</option>)}</Field>
          <Field label="Progress" value={params.get('progress') || ''} onChange={(e) => set('progress', e.target.value)}><option value="">Any progress</option>{data?.bands.map((b) => <option key={b.key} value={b.key}>{b.label}</option>)}</Field>
          <Field label="Section" value={params.get('section') || ''} onChange={(e) => set('section', e.target.value)}><option value="">Any section</option><option value="none">No section</option>{data?.sections.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Field>
          <label className="tick"><input type="checkbox" checked={params.get('late') === '1'} onChange={(e) => set('late', e.target.checked ? '1' : '')} /><span>Only teams with late tasks</span></label>
          <button className="btn line">Search</button>
          {filtered && <button type="button" className="link" onClick={() => { setQ(''); setParams({}, { replace: true }); }}>Clear filters</button>}
        </form>
      </section>
      <Problem onRetry={load}>{error}</Problem>
      {!data ? !error && <Loading /> : (
        <section className="panel">
          <div className="panel-head"><h2>{data.total} {data.total === 1 ? 'project' : 'projects'}</h2>{data.total > data.rows.length && <span className="hint">Showing the first {data.rows.length}. Use the filters to find the rest.</span>}</div>
          {data.rows.length === 0 ? <p className="hint">{filtered ? 'No project matches these filters.' : 'Projects will appear here when students create them.'}</p> : (
            <div className="scroll"><table className="admin-table">
              <thead><tr><th scope="col">Project</th><th scope="col">Section</th><th scope="col">Progress</th><th scope="col" className="num">Late</th><th scope="col">Pre-oral</th><th scope="col">Defense</th><th scope="col">Last change</th></tr></thead>
              <tbody>{data.rows.map((r) => (
                <tr key={r.id}>
                  <th scope="row"><Link to={`/admin/projects/${r.id}`}><b>{r.title}</b></Link><br /><span className="hint">{r.leader}{r.people > 1 ? ` + ${r.people - 1}` : ''} · {r.typeTitle}</span></th>
                  <td>{r.section || <span className="hint">None</span>}</td>
                  <td><div className="cell-bar"><Bar percent={r.percent} label={`${r.title} progress`} /><b>{r.percent}%</b></div></td>
                  <td className="num">{r.late ? <span className="admin-chip late">{r.late}</span> : 0}</td>
                  <td>{niceDate(r.preOralDate) || <span className="hint">Not set</span>}</td>
                  <td>{niceDate(r.defenseDate) || <span className="hint">Not set</span>}</td>
                  <td>{ago(r.updatedAt)}</td>
                </tr>
              ))}</tbody>
            </table></div>
          )}
        </section>
      )}
    </AdminPage>
  );
}

// One project's summary: people, numbers and dates only.
export function AdminProject() {
  const { pid } = useParams();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const load = useCallback(() => { setError(''); return api.get(`/admin/projects/${pid}`).then((r) => setData(r.project)).catch((e) => setError(e.message)); }, [pid]);
  useEffect(() => { load(); }, [load]);
  if (!data) return <AdminPage title="Project">{error ? <><Problem onRetry={load}>{error}</Problem><Link to="/admin/projects">‹ All projects</Link></> : <Loading />}</AdminPage>;
  const p = data;
  const d = p.defense;
  return (
    <AdminPage title={p.title} lead={`${p.typeTitle} · started ${niceDate(p.createdAt.slice(0, 10))} · last change ${ago(p.updatedAt).toLowerCase()}`}>
      <p className="back-row"><Link to="/admin/projects">‹ All projects</Link></p>
      <ul className="admin-kpis" aria-label="Project numbers">
        <li><span>Progress</span><b>{p.percent}%</b><small>{p.tasks.done} of {p.tasks.total} tasks finished</small></li>
        <li className={p.tasks.late ? 'warn' : ''}><span>Late tasks</span><b>{p.tasks.late}</b><small>{p.tasks.needsFix} need a fix</small></li>
        <li><span>Daily logs</span><b>{p.logs}</b><small>{p.lastLog ? `Last one ${ago(p.lastLog).toLowerCase()}` : 'None yet'}</small></li>
        <li><span>Team</span><b>{p.members.length + 1}</b><small>{p.members.length ? 'Leader and teammates' : 'Working alone'}</small></li>
      </ul>
      <div className="admin-summary">
        <section className="panel">
          <h2>Phases</h2>
          <ul className="hbars">{p.phases.map((ph) => (
            <li key={ph.title} style={{ gridTemplateColumns: 'minmax(0,1.3fr) minmax(0,1fr) 44px' }}><span>{ph.title}</span><span className="track" role="img" aria-label={`${ph.title}: ${ph.done} of ${ph.total} tasks`}><i style={{ width: `${ph.percent}%` }} /></span><b>{ph.percent}%</b></li>
          ))}</ul>
        </section>
        <section className="panel">
          <h2>People</h2>
          <ul className="admin-people">
            <li><span><b>{p.leader.name}</b><br /><span className="hint">{p.leader.email}</span></span><span className="admin-chip">Leader{p.leader.role ? ` · ${p.leader.role}` : ''}</span></li>
            {p.members.map((m) => <li key={m.email || m.name}><span><b>{m.name}</b><br /><span className="hint">{m.email}</span></span>{m.role && <span className="admin-chip">{m.role}</span>}</li>)}
          </ul>
          {p.adviser && <p className="hint">Adviser: {p.adviser}</p>}
        </section>
        <section className="panel">
          <h2>Dates and class</h2>
          <dl className="admin-people">
            <div><dt className="hint">Section</dt><dd>{p.section ? <><Link to={`/admin/sections/${p.section.id}`}>{p.section.name}</Link>{p.section.instructor && ` · ${p.section.instructor}`}</> : 'Not in a section'}</dd></div>
            <div><dt className="hint">School</dt><dd>{p.school || 'Not set'}</dd></div>
            <div><dt className="hint">Pre-oral</dt><dd>{niceDate(p.preOralDate) || 'Not set'}</dd></div>
            <div><dt className="hint">Defense</dt><dd>{d.date ? `${niceDate(d.date)}${d.time ? `, ${d.time}` : ''}${d.room ? ` · ${d.room}` : ''}` : 'Not set'}{d.proposal && ' · a proposal is waiting'}</dd></div>
            {d.summary && <div><dt className="hint">Defense result</dt><dd><b>{d.summary.verdictLabel}</b> · average {d.summary.average}%</dd></div>}
          </dl>
        </section>
      </div>
    </AdminPage>
  );
}
