import { useState } from 'react';
import { useNavigate, useOutletContext } from 'react-router-dom';
import { api } from '../api.js';
import { Field, Problem, useAction } from '../components/ui.jsx';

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
      {project.me.role === 'owner' && <section className="danger"><h2>Delete this project</h2><p>This removes its tasks, proof, screenshots and daily log for everyone in the team. You cannot undo it, so download your report first.</p><button className="btn line" disabled={!!busy} onClick={() => prompt(`Type the project title to delete it:\n${project.title}`)?.trim() === project.title && run('remove')}>Delete project</button></section>}
    </main>
  );
}
