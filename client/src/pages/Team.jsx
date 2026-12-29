import { useState } from 'react';
import { Link, useNavigate, useOutletContext } from 'react-router-dom';
import { EXPERTISE } from '../components/Expertise.jsx';
import Avatar from '../components/Avatar.jsx';
import Contributions from '../components/Contributions.jsx';
import { api, niceDate } from '../api.js';
import { Confirm, Guide, Problem, useAction } from '../components/ui.jsx';

// A member's role is their own expertise, unless the leader picks another one for this project.
function Role({ project, person, setProject, leader }) {
  const [open, setOpen] = useState(false);
  const self = person.id === project.me.id;
  const { run, busy, error } = useAction(async (teamRole) => {
    setProject((await api.patch(`/projects/${project._id}/people/${person.id}`, { teamRole })).project);
    setOpen(false);
  });
  const source = person.chosenRole ? 'Chosen by the leader' : person.expertise ? (self ? 'From your Account' : 'From their Account') : '';
  return (
    <div className="role">
      <div className="role-line">
        {person.teamRole ? <span className="chip role">{person.teamRole}</span> : <span className="chip none">No role yet</span>}
        {source && <small>{source}</small>}
        {leader && <button className="link" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Cancel' : person.teamRole ? 'Change role' : 'Give a role'}</button>}
      </div>
      {!leader && self && !person.expertise && <p className="hint"><Link to="/account#expertise">Add your expertise</Link> so your leader knows your role.</p>}
      {open && <div className="role-options" role="group" aria-label={`Role of ${person.name}`}>
        {EXPERTISE.map(([name]) => <button key={name} className={person.teamRole === name ? 'on' : ''} aria-pressed={person.teamRole === name} disabled={!!busy} onClick={() => run(name === person.expertise ? '' : name)}>{name}</button>)}
        {person.chosenRole && <button className="reset" disabled={!!busy} onClick={() => run('')}>{person.expertise ? `Use ${self ? 'my' : 'their'} expertise (${person.expertise})` : 'Remove role'}</button>}
      </div>}
      <Problem>{error?.message}</Problem>
    </div>
  );
}

// The leader sends this to the adviser. It opens a read-only page where the adviser can comment.
function AdviserAccess({ project, setProject, owner }) {
  const [note, setNote] = useState('');
  const [confirmOff, setConfirmOff] = useState(false);
  const link = project.adviserToken && `${location.origin}/adviser/${project.adviserToken}`;
  const { run, busy, error } = useAction(async (on) => {
    setNote('');
    const had = !!project.adviserToken;
    setProject((await api.post(`/projects/${project._id}/adviser`, { on })).project);
    setConfirmOff(false);
    setNote(!on ? 'The adviser link is off.' : had ? 'A new link is ready. The old one no longer works.' : 'Your adviser link is ready. Copy it and send it to your adviser.');
  });
  const copy = async () => {
    try { await navigator.clipboard.writeText(link); setNote('Link copied. Send it to your adviser.'); } catch { setNote('We could not copy it. Press and hold the link to copy it yourself.'); }
  };
  return (
    <section className="panel adviser-access">
      <div className="panel-head"><h2>Adviser access</h2><span className={`badge ${project.adviserOn ? 'complete' : 'locked'}`}>{project.adviserOn ? 'On' : 'Off'}</span></div>
      <p>Your adviser{project.adviser ? `, ${project.adviser},` : ''} can open a private link to see your progress, tasks, proof and daily logs, download the report, and leave comments on tasks. They cannot change anything, and they do not need an account.</p>
      {!owner && <p className="hint">{project.adviserOn ? 'Your leader has shared a link with your adviser. Their comments appear on the tasks in your roadmap.' : `Only the team leader, ${project.people[0].name}, can create the adviser link.`}</p>}
      {owner && !link && <button className="btn" disabled={!!busy} onClick={() => run(true)}>{busy ? 'Creating…' : 'Create adviser link'}</button>}
      {owner && link && <>
        <div className="code"><span>Adviser link</span><p className="adviser-link">{link}</p></div>
        <div className="row"><button className="btn" onClick={copy}>Copy link</button><a className="btn line" href={link} target="_blank" rel="noreferrer">See what they see</a></div>
        <p className="hint">Anyone with this link can read the project, so send it only to your adviser.</p>
        <div className="row"><button className="link" disabled={!!busy} onClick={() => run(true)}>Replace with a new link</button><button className="link" disabled={!!busy} onClick={() => setConfirmOff(true)}>Turn off the link</button></div>
      </>}
      <Problem>{!confirmOff && error?.message}</Problem>
      <p role="status" className="hint">{note}</p>
      {confirmOff && <Confirm title="Turn off the adviser link?" yes="Turn it off" busy={!!busy} error={error?.message} onYes={() => run(false)} onClose={() => setConfirmOff(false)}>Your adviser will no longer be able to open the project. Their comments stay. You can create a new link later.</Confirm>}
    </section>
  );
}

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
  const tasksOf = (id) => project.tasks.filter((t) => t.assignee === id && t.status !== 'done').length;
  return (
    <main className="page">
      <div className="head"><div><p className="eyebrow">{project.people.length} of 10 people</p><h1>Team</h1></div></div>
      <Guide id="team" why="The report shows what each person finished, so everyone gets credit for their own work." steps={['The project owner creates a join code and sends it to the group chat.', 'Each teammate signs up in Capstep, then enters the code or opens the link.', 'Each person’s role comes from the expertise they chose in Account. The leader can change it here, then assign tasks with due dates on the Roadmap.', 'Everyone works in the same roadmap. Capstep records who finished each task and who wrote each log.']} />
      {project.people.length > 1 && <Contributions base={`/projects/${project._id}`} meId={project.me.id} />}
      <div className="columns">
        <section className="panel">
          <h2>People ({project.people.length} of 10)</h2>
          <ul className="people">{project.people.map((p) => (
            <li key={p.id}><Avatar name={p.name} src={p.avatar} /><div><b>{p.name}{p.id === project.me.id && ' (you)'}</b><p className="hint">{p.role === 'owner' ? 'Started the project' : `Joined ${niceDate(p.joinedAt)}`}{tasksOf(p.id) ? ` · ${tasksOf(p.id)} assigned ${tasksOf(p.id) === 1 ? 'task' : 'tasks'}` : ''}</p>
                <Role project={project} person={p} setProject={setProject} leader={owner} /></div>
              <span className={`badge ${p.role === 'owner' ? 'complete' : 'locked'}`}>{p.role === 'owner' ? 'Leader' : 'Member'}</span>
              {p.role !== 'owner' && (owner || p.id === project.me.id) && <button className="link" onClick={() => { setError(null); setAsking(p); }}>{p.id === project.me.id ? 'Leave project' : 'Remove'}</button>}
            </li>))}</ul>
        </section>
        <section className="panel">
          <h2>Invite teammates</h2>
          {!asking && <Problem>{error?.message}</Problem>}
          {!owner && <p>Only the team leader, {project.people[0].name}, can share the join code.</p>}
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
      <AdviserAccess project={project} setProject={setProject} owner={owner} />
      {asking && <Confirm title={leaving ? 'Leave this project?' : `Remove ${asking.name}?`} yes={leaving ? 'Leave project' : 'Remove'} busy={!!busy} error={error?.message} onYes={() => run('remove', asking)} onClose={() => setAsking(null)}>{leaving ? 'You will no longer see it. The work you did stays with the team.' : 'They will no longer see this project. The work they did stays here. If they still have the join code, replace it too.'}</Confirm>}
    </main>
  );
}
