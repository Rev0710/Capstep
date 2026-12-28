import { useState } from 'react';
import { useNavigate, useOutletContext } from 'react-router-dom';
import { api, niceDate } from '../api.js';
import { Confirm, Guide, Problem, useAction } from '../components/ui.jsx';

export default function Team() {
  const { project, setProject } = useOutletContext();
  const go = useNavigate();
  const owner = project.me.role === 'owner';
  const [asking, setAsking] = useState(null); // the person to remove, or yourself when you leave
  const [copied, setCopied] = useState('');
  const link = project.joinCode && `${location.origin}/join/${project.joinCode}`;
  const { run, busy, error, setError } = useAction(async (what, person) => {
    setCopied('');
    if (what === 'code') setProject((await api.post(`/projects/${project._id}/code`, { on: true })).project);
    if (what === 'off') setProject((await api.post(`/projects/${project._id}/code`, { on: false })).project);
    if (what === 'remove') {
      const r = await api.del(`/projects/${project._id}/members/${person.id}`);
      if (person.id === project.me.id) return go('/app', { replace: true });
      setProject(r.project);
      setAsking(null);
    }
  });
  const copy = async (value, name) => {
    try { await navigator.clipboard.writeText(value); setCopied(`${name} copied.`); } catch { setCopied('We could not copy it. Press and hold the text to copy it yourself.'); }
  };
  const leaving = asking?.id === project.me.id;
  return (
    <main className="page">
      <div className="head"><div><p className="eyebrow">{project.people.length} of 10 people</p><h1>Team</h1></div></div>
      <Guide id="team" why="The report shows what each person finished, so everyone gets credit for their own work." steps={['The project owner creates a join code and sends it to the group chat.', 'Each teammate signs up in Capstep, then enters the code or opens the link.', 'Everyone works in the same roadmap. Capstep records who finished each task and who wrote each log.']} />
      <div className="columns">
        <section className="panel">
          <h2>People ({project.people.length} of 10)</h2>
          <ul className="people">{project.people.map((p) => (
            <li key={p.id}><span className="avatar" aria-hidden="true">{p.name.split(' ').filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase()}</span><div><b>{p.name}{p.id === project.me.id && ' (you)'}</b><p className="hint">{p.role === 'owner' ? 'Started the project' : `Joined ${niceDate(p.joinedAt)}`}</p></div><span className={`badge ${p.role === 'owner' ? 'complete' : 'locked'}`}>{p.role === 'owner' ? 'Owner' : 'Member'}</span>
              {p.role !== 'owner' && (owner || p.id === project.me.id) && <button className="link" onClick={() => { setError(null); setAsking(p); }}>{p.id === project.me.id ? 'Leave project' : 'Remove'}</button>}
            </li>))}</ul>
        </section>
        <section className="panel">
          <h2>Invite teammates</h2>
          {!asking && <Problem>{error?.message}</Problem>}
          {!owner && <p>Only the project owner, {project.people[0].name}, can share the join code.</p>}
          {owner && !project.joinCode && <><p>Create a code, then send it to your group chat. Up to 10 people can work on one project.</p><button className="btn" disabled={!!busy} onClick={() => run('code')}>{busy ? 'Creating…' : 'Create a join code'}</button></>}
          {owner && project.joinCode && <>
            <div className="code"><span>Join code</span><b>{project.joinCode.slice(0, 4)}-{project.joinCode.slice(4)}</b><p>{link}</p></div>
            <div className="row"><button className="btn" onClick={() => copy(link, 'Link')}>Copy link</button><button className="btn line" onClick={() => copy(project.joinCode, 'Code')}>Copy code</button></div>
            <p role="status">{copied}</p>
            <p className="hint">Anyone with this code can join and edit the project, so share it only with your team.</p>
            <div className="row"><button className="link" disabled={!!busy} onClick={() => run('code')}>Replace with a new code</button><button className="link" disabled={!!busy} onClick={() => run('off')}>Turn off joining</button></div>
          </>}
        </section>
      </div>
      {asking && <Confirm title={leaving ? 'Leave this project?' : `Remove ${asking.name}?`} yes={leaving ? 'Leave project' : 'Remove'} busy={!!busy} error={error?.message} onYes={() => run('remove', asking)} onClose={() => setAsking(null)}>{leaving ? 'You will no longer see it. The work you did stays with the team.' : 'They will no longer see this project. The work they did stays here. If they still have the join code, replace it too.'}</Confirm>}
    </main>
  );
}
