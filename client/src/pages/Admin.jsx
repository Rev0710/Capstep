import { useCallback, useEffect, useState } from 'react';
import { NavLink, useParams } from 'react-router-dom';
import Avatar from '../components/Avatar.jsx';
import { api, niceDate } from '../api.js';

const niceDateTime = (d) => new Date(d).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
import { useSession } from '../session.jsx';
import { ask, Bar, Field, Guide, Loading, Problem, useAction, useTitle } from '../components/ui.jsx';

const initials = (name = '') => name.split(' ').filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase();

export default function Admin() {
  useTitle('Admin');
  const { tab = 'overview' } = useParams();
  const Page = { overview: Overview, users: Users, reports: Reports, roadmaps: Roadmaps, activity: Activity }[tab] || Overview;
  return (
    <main className="page"><div className="head"><div><p className="eyebrow">Admin console</p><h1>Admin</h1></div></div>
      <nav className="subtabs" aria-label="Admin"><NavLink to="/admin" end>Overview</NavLink><NavLink to="/admin/users">Users</NavLink><NavLink to="/admin/reports">Reports</NavLink><NavLink to="/admin/roadmaps">Roadmaps</NavLink><NavLink to="/admin/activity">Activity</NavLink></nav>
      <Page />
    </main>
  );
}

function useLoad(path) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const load = useCallback(() => { setError(''); return api.get(path).then(setData).catch((e) => setError(e.message)); }, [path]);
  useEffect(() => { load(); }, [load]);
  return { data, error, load };
}

function Overview() {
  const { data, error, load } = useLoad('/admin/overview');
  if (!data) return error ? <Problem onRetry={load}>{error}</Problem> : <Loading />;
  return <>
    <ul className="kpis" aria-label="Capstep numbers">{[['Students', data.users], ['Projects', data.projects], ['Average progress', data.average, '%'], ['Daily logs', data.logs], ['Reports waiting', data.openReports], ['AI requests today', data.aiToday]].map(([k, v, unit]) => <li key={k}><span>{k}</span><b>{v}{unit && <small>{unit}</small>}</b></li>)}</ul>
    <section className="panel">
    <div className="panel-head"><h2>Projects</h2><span className="hint">{data.rows.length} in total</span></div>
    {data.rows.length === 0 ? <p>Projects will appear here when students create them.</p> : <div className="scroll"><table className="admin-table"><thead><tr><th scope="col">Project</th><th scope="col">Student</th><th scope="col">Type</th><th scope="col">Pre-oral</th><th scope="col">Progress</th></tr></thead><tbody>{data.rows.map((r) => <tr key={r.id}><th scope="row">{r.title}</th><td>{r.owner}</td><td>{r.type}</td><td>{niceDate(r.preOralDate) || <span className="hint">Not set</span>}</td><td><div className="cell-bar"><Bar percent={r.percent} label={`${r.title} progress`} /><b>{r.percent}%</b></div></td></tr>)}</tbody></table></div>}
    </section>
  </>;
}

function Users() {
  const { user: me } = useSession();
  const [q, setQ] = useState('');
  const [query, setQuery] = useState('');
  const { data, error, load } = useLoad(`/admin/users?q=${encodeURIComponent(query)}`);
  const [code, setCode] = useState(null);
  const act = useAction(async (what, u) => {
    setCode(null);
    if (what === 'reset') setCode({ name: u.name, ...(await api.post(`/admin/users/${u.id}/reset`)) });
    if (what === 'cancel') await api.del(`/admin/users/${u.id}/reset`);
    if (what === 'active') await api.patch(`/admin/users/${u.id}`, { active: !u.active });
    if (what === 'role') await api.patch(`/admin/users/${u.id}`, { role: u.next });
    if (what === '2fa') await api.del(`/admin/users/${u.id}/two-factor`);
    await load();
  });
  return <>
    <form className="search" onSubmit={(e) => { e.preventDefault(); setQuery(q); }}><Field label="Find a user by name or email" type="search" value={q} onChange={(e) => setQ(e.target.value)} /><button className="btn line">Search</button></form>
    <Problem>{act.error?.message || error}</Problem>
    {code && <div className="notice code-card anim-in" role="status"><p>Reset code for <b>{code.name}</b></p><p className="big-code"><code>{code.code}</code></p><p>Give it to them in person or in a private message. It works once, until {niceDateTime(code.expiresAt)}, and is shown only now. They type it on the <b>Forgot password</b> page. Their old password works until then.</p><button className="btn line small" onClick={() => setCode(null)}>Done, I gave it to them</button></div>}
    {data?.requests?.length > 0 && <section className="requests anim-in" aria-labelledby="req-title">
      <h2 id="req-title">Password requests ({data.requests.length})</h2>
      <p className="hint">These students asked for a reset code on the Forgot password page. Check who is asking before you create a code.</p>
      <ul>{data.requests.map((u) => <li key={u.id}><div><b>{u.name}</b><span>{u.email}</span><span className="hint">Asked {niceDateTime(u.requestedAt)}</span></div><div className="row tight"><button className="btn small" disabled={!!act.busy || !u.active || u.id === me.id} onClick={() => act.run('reset', u)}>Create code</button><button className="link" disabled={!!act.busy} onClick={() => act.run('cancel', u)}>Turn down</button></div></li>)}</ul>
    </section>}
    {!data ? !error && <Loading /> : <section className="panel"><div className="panel-head"><h2>All users</h2><span className="hint">{data.users.length} shown</span></div><div className="scroll"><table className="admin-table"><thead><tr><th scope="col">Name</th><th scope="col">Role</th><th scope="col">Status</th><th scope="col">Actions</th></tr></thead><tbody>{data.users.map((u) => <tr key={u.id}><th scope="row"><div className="who-cell"><Avatar name={u.name} src={u.avatar} /><div><b>{u.name}</b><span className="hint">{u.email}</span></div></div></th><td>{u.id === me.id ? <span className="badge complete">Admin</span> : <select className="role-select" aria-label={`Role of ${u.name}`} value={u.role} disabled={!!act.busy} onChange={(e) => { const next = e.target.value; ask(ROLE_ASK[next](u.name), { yes: 'Change role' }).then((ok) => ok && act.run('role', { ...u, next })); }}>{Object.entries(ROLES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>}{u.role === 'admin' && <><br /><span className="hint">{u.twoFactorOn ? 'Two-step login on' : 'Sets up two-step login at next login'}</span></>}</td><td><span className={`status ${u.active ? 'on' : 'off'}`}>{u.active ? 'Active' : 'Turned off'}</span>{u.codeUntil && <><br /><span className="hint">Code until {niceDateTime(u.codeUntil)}</span></>}{u.requestedAt && <><br /><span className="hint">Asked for a code</span></>}</td><td>{u.id === me.id ? 'This is you' : <div className="row tight">{u.active && <button className="link" disabled={!!act.busy} onClick={() => ask(`Create a one-time reset code for ${u.name}? Their current password keeps working until they use it.`, { yes: 'Create code' }).then((ok) => ok && act.run('reset', u))}>{u.codeUntil ? 'New reset code' : 'Reset code'}</button>}{u.codeUntil && <button className="link" disabled={!!act.busy} onClick={() => act.run('cancel', u)}>Stop code</button>}<button className="link" disabled={!!act.busy} onClick={() => (u.active ? ask(`Turn off the account of ${u.name}? They cannot log in until an admin turns it back on.`, { yes: 'Turn off', danger: true }) : Promise.resolve(true)).then((ok) => ok && act.run('active', u))}>{u.active ? 'Turn off' : 'Turn on'}</button>{u.twoFactorOn && <button className="link" disabled={!!act.busy} onClick={() => ask(`Reset two-step login for ${u.name}? Do this only if they lost their phone and backup codes, and you checked it is really them. They will be logged out and set it up again at their next login.`, { yes: 'Reset two-step login', danger: true }).then((ok) => ok && act.run('2fa', u))}>Reset two-step login</button>}</div>}</td></tr>)}</tbody></table>{data.users.length === 0 && <p>No user matches that search.</p>}</div></section>}
  </>;
}

const ROLES = { user: 'Student', instructor: 'Instructor', admin: 'Admin' };
const ROLE_ASK = {
  user: (n) => `Make ${n} a student? They lose any instructor or admin access.`,
  instructor: (n) => `Make ${n} an instructor? They can create class sections and see the progress of the teams that join them.`,
  admin: (n) => `Make ${n} an admin? They can manage every user and roadmap, and must set up two-step login.`,
};

function Activity() {
  const [entries, setEntries] = useState(null);
  const [more, setMore] = useState(false);
  const { run, busy, error } = useAction(async (before) => {
    const r = await api.get(`/admin/activity${before ? `?before=${encodeURIComponent(before)}` : ''}`);
    setEntries((old) => (before ? [...old, ...r.entries] : r.entries));
    setMore(r.more);
  });
  useEffect(() => { run(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return <section className="panel">
    <div className="panel-head"><h2>Admin activity</h2><span className="hint">Newest first. Entries cannot be changed or deleted.</span></div>
    <Problem>{error?.message}</Problem>
    {!entries ? !error && <Loading /> : entries.length === 0 ? <p>Changes by admins, such as new roles, reset codes and roadmap edits, will appear here.</p> : <ol className="activity-list">
      {entries.map((e) => <li key={e.id}><time dateTime={e.at}>{niceDateTime(e.at)}</time><div><p><b>{e.actorName}</b> · {e.action}</p>{e.target && <p>{e.target}</p>}{e.details && <p className="hint">{e.details}</p>}</div></li>)}
    </ol>}
    {more && <button className="btn line" disabled={!!busy} onClick={() => run(entries.at(-1).at)}>{busy ? 'Loading…' : 'Show older'}</button>}
  </section>;
}

const STATUS = { open: 'Open', in_progress: 'In progress', resolved: 'Resolved' };

function Reports() {
  const [filter, setFilter] = useState('');
  const { data, error, load } = useLoad(`/admin/reports${filter ? `?status=${filter}` : ''}`);
  const total = data ? Object.values(data.count).reduce((s, n) => s + n, 0) : 0;
  return <>
    <div className="filter-chips" role="group" aria-label="Show reports">
      {[['', 'All', total], ['open', 'Open', data?.count.open], ['in_progress', 'In progress', data?.count.in_progress], ['resolved', 'Resolved', data?.count.resolved]].map(([k, label, n]) => (
        <button key={k || 'all'} type="button" className={`filter-chip${filter === k ? ' on' : ''}`} aria-pressed={filter === k} onClick={() => setFilter(k)}>{label}{n !== undefined && <span>{n}</span>}</button>
      ))}
    </div>
    <Problem onRetry={load}>{error}</Problem>
    {!data && !error && <Loading />}
    {data && data.reports.length === 0 && <div className="empty-soft"><p><b>{filter ? 'No reports here.' : 'No technical reports yet.'}</b></p><p className="hint">When a student reports a problem on their Help page, it appears here.</p></div>}
    <ul className="report-list admin-reports">{data?.reports.map((r) => <AdminReport key={r.id + r.updatedAt} report={r} onSaved={load} />)}</ul>
  </>;
}

function AdminReport({ report: r, onSaved }) {
  const [reply, setReply] = useState(r.reply);
  const [status, setStatus] = useState(r.status);
  const [saved, setSaved] = useState('');
  const act = useAction(async (next) => {
    await api.patch(`/admin/reports/${r.id}`, { reply, status: next || status });
    setSaved('Saved. The student can see it on their Help page.');
    await onSaved();
  });
  const dirty = reply !== r.reply || status !== r.status;
  return (
    <li className={`report-card ${r.status}`}>
      <div className="report-top"><span className={`badge status-${r.status}`}>{STATUS[r.status]}</span><span className="chip">{r.typeLabel}</span><time dateTime={r.createdAt}>{niceDateTime(r.createdAt)}</time></div>
      <div className="who-cell"><span className="avatar" aria-hidden="true">{initials(r.from.name)}</span><div><b>{r.from.name}</b><span className="hint">{r.from.email}</span></div></div>
      <h3>{r.subject}</h3>
      <p className="keep">{r.details}</p>
      {r.images.length > 0 && <div className="shots">{r.images.map((img, i) => <a key={img} href={`/api/reports/${r.id}/images/${img}`} target="_blank" rel="noreferrer" title="Open the full picture"><img src={`/api/reports/${r.id}/images/${img}`} alt={`Screenshot ${i + 1} from ${r.from.name}`} /></a>)}</div>}
      <form className="reply-form" onSubmit={(e) => { e.preventDefault(); act.run(); }}>
        <Field label="Your answer to the student" area rows="3" maxLength="2000" value={reply} onChange={(e) => { setSaved(''); setReply(e.target.value); }} hint={r.repliedAt ? `Last answer by ${r.repliedBy}, ${niceDateTime(r.repliedAt)}.` : 'The student sees this on their Help page.'} error={act.error?.fields?.reply} />
        <Field label="Status" value={status} onChange={(e) => { setSaved(''); setStatus(e.target.value); }}>{Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Field>
        <Problem>{act.error && !act.error.fields?.reply && act.error.message}</Problem>
        <div className="row"><button className="btn" disabled={!dirty || !!act.busy}>{act.busy ? 'Saving…' : 'Save answer'}</button>{r.status !== 'resolved' && !dirty && <button type="button" className="btn line" disabled={!!act.busy} onClick={() => { setStatus('resolved'); act.run('resolved'); }}>Mark as resolved</button>}</div>
        <p role="status" className="hint">{saved}</p>
      </form>
    </li>
  );
}

function Roadmaps() {
  const { data, error, load } = useLoad('/admin/templates');
  const [type, setType] = useState('webapp');
  if (!data) return error ? <Problem onRetry={load}>{error}</Problem> : <Loading />;
  const t = data.templates.find((x) => x.type === type) || data.templates[0];
  return <>
    <Guide id="admin-roadmaps" title="How editing works" why="Students who already started keep their own copy, so their percentage never jumps because of an edit." steps={['Choose a project type.', 'Edit the weights, tasks, explanations or tools. The weights must add up to 100.', 'Save. New projects will use your changes.']} />
    <Field label="Project type" value={t.type} onChange={(e) => setType(e.target.value)}>{data.templates.map((x) => <option key={x.type} value={x.type}>{x.title}</option>)}</Field>
    <Editor key={t.type + t.updatedAt} template={t} onSaved={load} />
  </>;
}

function Editor({ template, onSaved }) {
  const [t, setT] = useState(() => structuredClone(template));
  const change = (fn) => setT((old) => { const copy = structuredClone(old); fn(copy); return copy; });
  const total = t.phases.reduce((s, p) => s + (Number(p.weight) || 0), 0);
  const { run, busy, error } = useAction(async () => {
    const { about, example, phases, tools } = t;
    await api.put(`/admin/templates/${t.type}`, { about, example, phases: phases.map((p) => ({ ...p, weight: Number(p.weight) || 0 })), tools });
    await onSaved();
  });
  const dirty = JSON.stringify(t) !== JSON.stringify(template);
  return (
    <form className="editor" onSubmit={(e) => { e.preventDefault(); run(); }}>
      <Field label="Description" value={t.about} onChange={(e) => change((x) => { x.about = e.target.value; })} />
      <Field label="Example" value={t.example} onChange={(e) => change((x) => { x.example = e.target.value; })} />
      <h2>Phases and tasks</h2>
      {t.phases.map((p, i) => <details key={p.key}><summary>{p.title}<b>{p.weight || 0} points</b></summary>
        <div className="two"><Field label="Phase name" value={p.title} onChange={(e) => change((x) => { x.phases[i].title = e.target.value; })} /><Field label="Weight" type="number" min="0" max="100" value={p.weight} onChange={(e) => change((x) => { x.phases[i].weight = e.target.value; })} /></div>
        <Field label="About this phase" value={p.about} onChange={(e) => change((x) => { x.phases[i].about = e.target.value; })} />
        {p.tasks.map((k, j) => <fieldset key={k.key}><legend>Task {j + 1}</legend>{[['title', 'Task'], ['how', 'What to do', true], ['proof', 'What to show']].map(([f, l, area]) => <Field key={f} label={l} area={area} rows="3" value={k[f]} onChange={(e) => change((x) => { x.phases[i].tasks[j][f] = e.target.value; })} />)}<button type="button" className="link" disabled={p.tasks.length === 1} onClick={() => change((x) => { x.phases[i].tasks.splice(j, 1); })}>Remove this task</button></fieldset>)}
        <button type="button" className="btn line" onClick={() => change((x) => { x.phases[i].tasks.push({ key: `t${Date.now()}`, title: '', how: '', proof: '' }); })}>Add a task</button>
      </details>)}
      <h2>Tools</h2>
      {t.tools.map((k, j) => <details key={j}><summary>{k.name || 'New tool'}<b>{k.part}</b></summary>{[['part', 'Group'], ['name', 'Name'], ['why', 'Why it is needed'], ['learnUrl', 'Study link']].map(([f, l]) => <Field key={f} label={l} value={k[f]} onChange={(e) => change((x) => { x.tools[j][f] = e.target.value; })} />)}{template.installQuestion && <Field label="Show it for" value={k.only} onChange={(e) => change((x) => { x.tools[j].only = e.target.value; })}><option value="all">All projects</option><option value="installable">Installable only</option><option value="browser">Browser only</option></Field>}<button type="button" className="link" onClick={() => change((x) => { x.tools.splice(j, 1); })}>Remove this tool</button></details>)}
      <button type="button" className="btn line" onClick={() => change((x) => { x.tools.push({ part: 'Work tools', name: '', why: '', learnUrl: 'https://', only: 'all' }); })}>Add a tool</button>
      <Problem>{error?.message}</Problem>
      <div className="savebar"><span>Weights total: <b>{total}</b> of 100</span><button className="btn" disabled={!dirty || total !== 100 || !!busy}>{busy ? 'Saving…' : 'Save roadmap'}</button></div>
    </form>
  );
}
