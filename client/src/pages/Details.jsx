import { useState } from 'react';
import { useNavigate, useOutletContext } from 'react-router-dom';
import { api } from '../api.js';
import { ask, Field, Problem, useAction } from '../components/ui.jsx';

export default function Details() {
  const { project, setProject } = useOutletContext();
  const go = useNavigate();
  const [f, setF] = useState({ title: project.title, description: project.description, team: project.team.join(', '), adviser: project.adviser, school: project.school, preOralDate: project.preOralDate });
  const [saved, setSaved] = useState('');
  const set = (k) => (e) => { setSaved(''); setF({ ...f, [k]: e.target.value }); };
  const { run, busy, error } = useAction(async (what) => {
    if (what === 'remove') { await api.del(`/projects/${project._id}`); return go('/app', { replace: true }); }
    setProject((await api.patch(`/projects/${project._id}`, { ...f, team: f.team.split(',').map((s) => s.trim()).filter(Boolean) })).project);
    setSaved('Saved.');
  });
  return (
    <main className="page narrow">
      <h1>Project details</h1>
      <form onSubmit={(e) => { e.preventDefault(); run('save'); }}>
        <Field label="Project title" required value={f.title} onChange={set('title')} error={error?.fields?.title} />
        <Field label="Short description" area maxLength="1500" value={f.description} onChange={set('description')} />
        <Field label="Researchers" value={f.team} onChange={set('team')} hint="Separate names with a comma." />
        <Field label="Adviser" value={f.adviser} onChange={set('adviser')} />
        <Field label="School" value={f.school} onChange={set('school')} />
        <Field label="Pre-oral date" type="date" value={f.preOralDate} onChange={set('preOralDate')} />
        <Problem>{error?.message}</Problem>
        <div className="row"><button className="btn" disabled={!!busy}>{busy === 'save' ? 'Saving…' : 'Save details'}</button><span role="status">{saved}</span></div>
      </form>
      <ClassSection project={project} setProject={setProject} />
      {project.me.role === 'owner' && <section className="danger"><h2>Delete this project</h2><p>This removes its tasks, proof, screenshots and daily log for everyone in the team. You cannot undo it, so download your report first.</p><button className="btn line" disabled={!!busy} onClick={() => prompt(`Type the project title to delete it:\n${project.title}`)?.trim() === project.title && run('remove')}>Delete project</button></section>}
    </main>
  );
}

// The leader joins the instructor's class section with a code, so the instructor can follow the team.
function ClassSection({ project, setProject }) {
  const leader = project.me.role === 'owner';
  const [code, setCode] = useState('');
  const { run, busy, error } = useAction(async (what) => {
    if (what === 'join') { setProject((await api.post(`/projects/${project._id}/section`, { code })).project); setCode(''); }
    if (what === 'leave') setProject((await api.del(`/projects/${project._id}/section`)).project);
  });
  const s = project.section;
  return (
    <section className="panel class-section">
      <h2>Class section</h2>
      {s ? <>
        <p>This team is in <b>{s.name}</b>, with instructor <b>{s.instructorName}</b>. They can see your progress, tasks, proof and daily log, and can comment on tasks. They cannot change anything.</p>
        {leader && <button className="link" disabled={!!busy} onClick={() => ask(`Leave ${s.name}? ${s.instructorName} will no longer see this project.`, { yes: 'Leave section' }).then((ok) => ok && run('leave'))}>Leave this section</button>}
      </> : leader ? <form className="row join-row" onSubmit={(e) => { e.preventDefault(); run('join'); }}>
        <p className="hint">Did your instructor give you a section code? Type it here so they can follow your progress. This is optional.</p>
        <Field label="Section code" placeholder="ABC-234" autoComplete="off" maxLength="12" value={code} onChange={(e) => setCode(e.target.value)} error={error?.fields?.code} />
        <button className="btn line" disabled={!!busy || code.replace(/[^a-z0-9]/gi, '').length < 6}>{busy === 'join' ? 'Joining…' : 'Join section'}</button>
      </form> : <p className="hint">Not in a class section. The team leader can join one with a code from your instructor.</p>}
      <Problem>{!error?.fields?.code && error?.message}</Problem>
    </section>
  );
}
