import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { api, niceDate } from '../api.js';
import { ask, Bar, Field, Loading, Problem, useAction, useTitle } from '../components/ui.jsx';
import Adviser from './Adviser.jsx';

const ago = (d) => {
  if (!d) return 'No activity yet';
  const days = Math.floor((Date.now() - new Date(d)) / 86_400_000);
  return days <= 0 ? 'Today' : days === 1 ? 'Yesterday' : `${days} days ago`;
};

function useLoad(path) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const load = useCallback(() => { setError(''); return api.get(path).then(setData).catch((e) => setError(e.message)); }, [path]);
  useEffect(() => { load(); }, [load]);
  return { data, error, load };
}

// The same pages open inside the admin console, under /admin/sections.
const useBase = () => (useLocation().pathname.startsWith('/admin') ? '/admin/sections' : '/sections');

// /sections: the instructor's classes. /sections/:sid: the teams of one class. /sections/:sid/p/:pid: one team, read-only.
export default function Sections() {
  const { sid, pid } = useParams();
  if (sid && pid) return <TeamView sid={sid} pid={pid} />;
  if (sid) return <SectionPage sid={sid} />;
  return <SectionList />;
}

function SectionList() {
  useTitle(useBase() === '/sections' ? 'Class sections' : 'All sections · Admin');
  const { data, error, load } = useLoad('/sections');
  const [name, setName] = useState('');
  const { run, busy, error: saveError } = useAction(async () => { await api.post('/sections', { name }); setName(''); await load(); });
  const base = useBase();
  const admin = base !== '/sections';
  return (
    <main className="page">
      <div className="head"><div><p className="eyebrow">{admin ? 'Admin' : 'Instructor'}</p><h1>{admin ? 'All sections' : 'Class sections'}</h1></div></div>
      {admin ? <p className="lead-hint">Every class section from every instructor. Open one to see its teams, read-only.</p> : <>
      <p className="lead-hint">Create a section for each class. Give its code to the team leaders; they type it in their project's <b>Details</b>. You then see every team's progress here, read-only.</p>
      <form className="panel section-new" data-tour="s-new" onSubmit={(e) => { e.preventDefault(); run(); }}>
        <Field label="New section name" placeholder="For example: BSIT 4A, 1st semester" maxLength="60" value={name} onChange={(e) => setName(e.target.value)} error={saveError?.fields?.name} />
        <button className="btn" disabled={!!busy || name.trim().length < 2}>{busy ? 'Creating…' : 'Create section'}</button>
        <Problem>{!saveError?.fields?.name && saveError?.message}</Problem>
      </form></>}
      <Problem onRetry={load}>{error}</Problem>
      {!data ? !error && <Loading /> : data.sections.length === 0 ? <p className="hint">{admin ? 'No instructor has created a section yet.' : 'No sections yet. Create your first one above.'}</p> : (
        <ul className="section-cards" data-tour="s-list">{data.sections.map((s) => (
          <li key={s.id}><Link to={`${base}/${s.id}`} className="panel section-card">
            <b>{s.name}</b>
            <span className="hint">{s.teams} {s.teams === 1 ? 'team' : 'teams'}{s.instructorName ? ` · ${s.instructorName}` : ''}</span>
            <span className="section-code">Code <code>{s.code}</code></span>
          </Link></li>
        ))}</ul>
      )}
    </main>
  );
}

function SectionPage({ sid }) {
  const { data, error, load } = useLoad(`/sections/${sid}`);
  const base = useBase();
  useTitle(data ? data.section.name : 'Class section');
  const [renaming, setRenaming] = useState(null);
  const [copied, setCopied] = useState(false);
  const act = useAction(async (what, arg) => {
    if (what === 'rename') { await api.patch(`/sections/${sid}`, { name: renaming }); setRenaming(null); }
    if (what === 'code') await api.post(`/sections/${sid}/code`);
    if (what === 'remove') { await api.del(`/sections/${sid}`); return location.assign(base); }
    if (what === 'drop') await api.del(`/sections/${sid}/projects/${arg}`);
    await load();
  });
  if (!data) return <main className="page">{error ? <><Problem onRetry={load}>{error}</Problem><Link to={base}>Back to sections</Link></> : <Loading />}</main>;
  const { section: s, teams } = data;
  const late = teams.filter((t) => t.late > 0).length;
  const copy = () => navigator.clipboard?.writeText(s.code).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2000); }).catch(() => {});
  return (
    <main className="page">
      <p className="back-row"><Link to={base}>‹ All sections</Link></p>
      <div className="head"><div>
        <p className="eyebrow">{teams.length} {teams.length === 1 ? 'team' : 'teams'}{late ? ` · ${late} with late tasks` : ''}</p>
        {renaming === null ? <h1>{s.name} <button className="link small" onClick={() => setRenaming(s.name)}>Rename</button></h1> : (
          <form className="row" onSubmit={(e) => { e.preventDefault(); act.run('rename'); }}>
            <Field label="Section name" maxLength="60" value={renaming} onChange={(e) => setRenaming(e.target.value)} error={act.error?.fields?.name} />
            <button className="btn small" disabled={!!act.busy}>Save</button><button type="button" className="link" onClick={() => setRenaming(null)}>Cancel</button>
          </form>
        )}
      </div></div>
      <section className="panel section-code-panel">
        <div><p className="hint">Section code for team leaders</p><p className="big-code"><code>{s.code}</code></p></div>
        <div className="row tight">
          <button className="btn line small" onClick={copy}>{copied ? 'Copied' : 'Copy code'}</button>
          <button className="link" disabled={!!act.busy} onClick={() => ask('Make a new code? The old code stops working. Teams already in the section stay.', { yes: 'Make new code' }).then((ok) => ok && act.run('code'))}>New code</button>
        </div>
      </section>
      <Problem>{!act.error?.fields?.name && act.error?.message}</Problem>
      {teams.length === 0 ? <div className="empty-soft"><p><b>No teams yet.</b></p><p className="hint">Team leaders open their project, go to <b>Details</b>, and type the code {s.code} under Class section.</p></div> : (
        <section className="panel">
          <div className="scroll"><table className="admin-table section-table">
            <thead><tr><th scope="col">Team</th><th scope="col">Progress</th><th scope="col">Late tasks</th><th scope="col">Last activity</th><th scope="col">Pre-oral</th><th scope="col">Defense</th><th scope="col"><span className="sr-only">Actions</span></th></tr></thead>
            <tbody>{teams.map((t) => (
              <tr key={t.id}>
                <th scope="row"><Link to={`${base}/${sid}/p/${t.id}`}><b>{t.title}</b></Link><span className="hint">{t.leader}{t.people > 1 ? ` + ${t.people - 1}` : ''} · {t.typeTitle}</span></th>
                <td><div className="cell-bar"><Bar percent={t.percent} label={`${t.title} progress`} /><b>{t.percent}%</b></div><span className="hint">{t.doneTasks} of {t.totalTasks} tasks</span></td>
                <td>{t.late ? <span className="pill late">{t.late} late</span> : <span className="hint">None</span>}</td>
                <td>{ago(t.lastActivity)}</td>
                <td>{niceDate(t.preOralDate) || <span className="hint">Not set</span>}</td>
                <td>{t.defense?.date ? niceDate(t.defense.date) : <span className="hint">Not set</span>}{t.defense?.proposal && <Link className="pill" to={`${base}/${sid}/p/${t.id}?tab=defense`}>Proposal waiting</Link>}{t.defense?.summary && <span className="hint">{t.defense.summary.verdictLabel}</span>}</td>
                <td><button className="link" disabled={!!act.busy} onClick={() => ask(`Remove ${t.title} from ${s.name}? The project itself stays; the leader can join again with the code.`, { yes: 'Remove team' }).then((ok) => ok && act.run('drop', t.id))}>Remove</button></td>
              </tr>
            ))}</tbody>
          </table></div>
        </section>
      )}
      <section className="danger"><h2>Delete this section</h2><p>The teams' projects stay. They only leave the section.</p><button className="btn line" disabled={!!act.busy} onClick={() => ask(`Delete ${s.name}? The ${teams.length} teams in it keep their projects.`, { yes: 'Delete section', danger: true }).then((ok) => ok && act.run('remove'))}>Delete section</button></section>
    </main>
  );
}

function TeamView({ sid, pid }) {
  const base = useBase();
  return <Adviser key={pid} staff={{ base: `/sections/${sid}/projects/${pid}`, back: `${base}/${sid}` }} />;
}
