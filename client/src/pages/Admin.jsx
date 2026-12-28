import { useCallback, useEffect, useState } from 'react';
import { NavLink, useParams } from 'react-router-dom';
import { api, niceDate } from '../api.js';

const niceDateTime = (d) => new Date(d).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
import { useSession } from '../session.jsx';
import { Field, Guide, Loading, Problem, useAction, useTitle } from '../components/ui.jsx';

export default function Admin() {
  useTitle('Admin');
  const { tab = 'overview' } = useParams();
  const Page = { overview: Overview, users: Users, roadmaps: Roadmaps }[tab] || Overview;
  return (
    <main className="page"><h1>Admin</h1>
      <nav className="subtabs" aria-label="Admin"><NavLink to="/admin" end>Overview</NavLink><NavLink to="/admin/users">Users</NavLink><NavLink to="/admin/roadmaps">Roadmaps</NavLink></nav>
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
    <dl className="stats">{[['Students', data.users], ['Projects', data.projects], ['Average progress', `${data.average}%`], ['Daily logs', data.logs], ['AI requests today', data.aiToday]].map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
    <h2>Projects</h2>
    {data.rows.length === 0 ? <p>Projects will appear here when students create them.</p> : <div className="scroll"><table><thead><tr><th scope="col">Project</th><th scope="col">Student</th><th scope="col">Type</th><th scope="col">Pre-oral</th><th scope="col">Progress</th></tr></thead><tbody>{data.rows.map((r) => <tr key={r.id}><th scope="row">{r.title}</th><td>{r.owner}</td><td>{r.type}</td><td>{niceDate(r.preOralDate) || 'Not set'}</td><td>{r.percent}%</td></tr>)}</tbody></table></div>}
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
    if (what === 'role') await api.patch(`/admin/users/${u.id}`, { role: u.role === 'admin' ? 'user' : 'admin' });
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
    {!data ? !error && <Loading /> : <div className="scroll"><table><thead><tr><th scope="col">Name</th><th scope="col">Email</th><th scope="col">Role</th><th scope="col">Status</th><th scope="col">Actions</th></tr></thead><tbody>{data.users.map((u) => <tr key={u.id}><th scope="row">{u.name}</th><td>{u.email}</td><td>{u.role === 'admin' ? 'Admin' : 'User'}</td><td>{u.active ? 'Active' : 'Turned off'}{u.codeUntil && <><br /><span className="hint">Code until {niceDateTime(u.codeUntil)}</span></>}{u.requestedAt && <><br /><span className="hint">Asked for a code</span></>}</td><td>{u.id === me.id ? 'This is you' : <div className="row tight">{u.active && <button className="link" disabled={!!act.busy} onClick={() => confirm(`Create a one-time reset code for ${u.name}? Their current password keeps working until they use it.`) && act.run('reset', u)}>{u.codeUntil ? 'New reset code' : 'Reset code'}</button>}{u.codeUntil && <button className="link" disabled={!!act.busy} onClick={() => act.run('cancel', u)}>Stop code</button>}<button className="link" disabled={!!act.busy} onClick={() => (!u.active || confirm(`Turn off the account of ${u.name}?`)) && act.run('active', u)}>{u.active ? 'Turn off' : 'Turn on'}</button><button className="link" disabled={!!act.busy} onClick={() => confirm(u.role === 'admin' ? `Remove admin access from ${u.name}?` : `Make ${u.name} an admin? They will be able to manage users and roadmaps.`) && act.run('role', u)}>{u.role === 'admin' ? 'Remove admin' : 'Make admin'}</button></div>}</td></tr>)}</tbody></table>{data.users.length === 0 && <p>No user matches that search.</p>}</div>}
  </>;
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
