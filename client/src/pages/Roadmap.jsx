import { useEffect, useRef, useState } from 'react';
import './Roadmap.css';
import { useOutletContext, useSearchParams } from 'react-router-dom';
import { api, due, niceDate, shrinkImage, today } from '../api.js';
import AskGuide from '../components/AskGuide.jsx';
import Comments from '../components/Comments.jsx';
import { ask, Bar, Check, Circle, Field, Guide, Problem, useAction } from '../components/ui.jsx';
import { pop } from '../motion.js';

export default function Roadmap() {
  const { project, setProject, reload } = useOutletContext();
  const [params, setParams] = useSearchParams();
  const open = params.get('task');
  const first = useRef(open);
  useEffect(() => { if (first.current) document.getElementById(`task-${first.current}`)?.scrollIntoView({ block: 'start' }); }, []);
  const p = project.progress;
  const [mine, setMine] = useState(false);
  const myOpen = project.tasks.filter((t) => t.assignee === project.me.id && t.status !== 'done');
  const shown = (t) => !mine || t.assignee === project.me.id;
  return (
    <main className="page">
      <div className="head"><div><p className="eyebrow">{p.doneTasks} of {p.totalTasks} tasks done</p><h1>My roadmap</h1></div>
        {project.people.length > 1 && <label className="mine-toggle"><input type="checkbox" checked={mine} onChange={(e) => setMine(e.target.checked)} /> Only tasks assigned to me ({myOpen.length} open)</label>}
      </div>
      <nav className="phase-strip" aria-label="Jump to a phase">{p.phases.map((x, i) => (
        <a key={x.key} href={`#phase-${x.key}`} className={x.percent === 100 ? 'complete' : x.unlocked ? 'open' : 'locked'} onClick={(e) => { e.preventDefault(); document.getElementById(`phase-${x.key}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }}>
          <span className="n">{x.percent === 100 ? <Check size={18} /> : i + 1}</span><span className="t">{x.title}</span><span className="v">{x.percent}%</span>
          <span className="mini" aria-hidden="true"><span style={{ width: `${x.percent}%` }} /></span>
        </a>))}
      </nav>
      <Guide id="roadmap" why="A big project feels lighter when there is only one phase to think about." steps={['Work from top to bottom. The next phase opens when 80% of the phase before it is finished.', 'Open a task to read what to do and what proof to show.', 'Add a note, a link or a screenshot, then finish the task.']} />
      <ol className="phases">
        {p.phases.map((phase, i) => (
          <li key={phase.key} id={`phase-${phase.key}`} className={phase.percent === 100 ? 'complete' : phase.unlocked ? 'open' : 'locked'}>
            <span className="disc" aria-hidden="true">{i + 1}</span>
            <div>
              <div className="phase-title"><h2>{phase.title}</h2><span className={`badge ${phase.percent === 100 ? 'complete' : phase.unlocked ? 'open' : 'locked'}`}>{phase.percent === 100 ? 'Complete' : phase.unlocked ? 'In progress' : 'Locked'}</span></div>
              <p>{phase.about} <b>{phase.done} of {phase.total} done, {phase.points} of {phase.weight} points.</b></p>
              <div className="phase-progress"><Bar percent={phase.percent} label={`${phase.title} progress`} /><b>{phase.percent}%</b></div>
              {!phase.unlocked && <p className="hint">Opens when 80% of “{p.phases[i - 1].title}” is finished. You can read the tasks now.</p>}
              <ul className="tasks">{project.tasks.filter((t) => t.phaseKey === phase.key && shown(t)).map((t) => <Task key={t._id} {...{ t, phase, project, setProject, reload }} open={open === t._id} toggle={() => setParams(open === t._id ? {} : { task: t._id }, { replace: true, preventScrollReset: true })} />)}</ul>
              {project.me.role === 'owner' && <AddTask phase={phase} project={project} setProject={setProject} onAdded={(id) => setParams({ task: id }, { replace: true, preventScrollReset: true })} />}
            </div>
          </li>
        ))}
      </ol>
    </main>
  );
}

function Task({ t, phase, project, setProject, reload, open, toggle }) {
  // The check mark bounces in when the task becomes done, not on every visit.
  const mark = useRef(null);
  const was = useRef(t.status);
  useEffect(() => { if (t.status === 'done' && was.current !== 'done') pop(mark.current?.querySelector('svg')); was.current = t.status; }, [t.status]);
  const state = { done: t.countedAnyway ? 'Done, AI suggested changes' : 'Done', needs_fix: 'Needs a fix', todo: `+${phase.perTask}%` }[t.status];
  return (
    <li id={`task-${t._id}`} className={`task ${open ? 'is-open' : ''}`}>
      <button className="task-head" ref={mark} aria-expanded={open} onClick={toggle}>{t.status === 'done' ? <Check /> : <Circle alert={t.status === 'needs_fix'} />}<span>{t.title}{t.custom && <small className="added-chip">Added by the team</small>}{(t.assignee || project.comments?.[t._id]) && <small className="assigned">{t.assignee && <Assigned t={t} me={project.me.id} />}<Talk c={project.comments?.[t._id]} /></small>}</span><b className={`state ${t.status}`}>{state}</b></button>
      {open && <TaskBody {...{ t, phase, project, setProject, reload }} />}
    </li>
  );
}

function Talk({ c }) {
  if (!c) return null;
  return <span className={`talk ${c.waiting ? 'waiting' : ''}`}>{c.waiting ? 'Adviser comment' : `${c.count} ${c.count === 1 ? 'comment' : 'comments'}`}</span>;
}

function Assigned({ t, me }) {
  const d = due(t);
  const when = d.finished ? (d.late ? 'Finished late' : 'On time') : d.late ? `Late by ${-d.days} ${d.days === -1 ? 'day' : 'days'}` : d.days === 0 ? 'Due today' : `Due ${niceDate(t.dueDate)}`;
  return <><span className="who">{t.assignee === me ? 'You' : t.assigneeName}</span><span className={`due ${d.late ? 'late' : d.finished ? 'ok' : d.days <= 2 ? 'soon' : ''}`}>{when}</span></>;
}

// Only the leader sees this. One person per task, always with a due date.
function AssignBox({ t, project, setProject }) {
  const [who, setWho] = useState(t.assignee || '');
  const [date, setDate] = useState(t.dueDate || '');
  const [start, setStart] = useState(t.startDate || '');
  const [note, setNote] = useState('');
  const { run, busy, error } = useAction(async (body) => {
    setNote('');
    setProject((await api.patch(`/projects/${project._id}/tasks/${t._id}/assign`, body)).project);
    setNote(body.assignee ? 'Assigned. They will see it on their roadmap and dashboard.' : 'No one is assigned now.');
    if (!body.assignee) { setWho(''); setDate(''); setStart(''); }
  });
  const changed = who !== (t.assignee || '') || date !== (t.dueDate || '') || start !== (t.startDate || '');
  return (
    <div className="assign-box">
      <p className="label">Assign this task (leader only)</p>
      <div className="assign-row">
        <label><span>Who will do it</span><select value={who} onChange={(e) => setWho(e.target.value)}><option value="">Choose a teammate</option>{project.people.map((p) => <option key={p.id} value={p.id}>{p.name}{p.teamRole ? ` (${p.teamRole})` : ''}</option>)}</select></label>
        <label><span>Start date (optional)</span><input type="date" max={date || undefined} value={start} onChange={(e) => setStart(e.target.value)} /></label>
        <label><span>Due date</span><input type="date" min={t.dueDate && t.dueDate < today() ? t.dueDate : today()} value={date} onChange={(e) => setDate(e.target.value)} /></label>
        <button className="btn small" disabled={!!busy || !changed || !who || !date} onClick={() => run({ assignee: who, dueDate: date, startDate: start })}>{busy ? 'Saving…' : t.assignee ? 'Update' : 'Assign'}</button>
        {t.assignee && <button className="link" disabled={!!busy} onClick={() => run({ assignee: '', dueDate: '', startDate: '' })}>Unassign</button>}
      </div>
      <Problem>{error?.fields?.assignee || error?.fields?.startDate || error?.fields?.dueDate || error?.message}</Problem>
      <p role="status" className="hint">{note}</p>
    </div>
  );
}

function TaskBody({ t, phase, project, setProject, reload }) {
  const base = `/projects/${project._id}/tasks/${t._id}`;
  const [note, setNote] = useState(t.note);
  const [links, setLinks] = useState(t.links.join('\n'));
  // The version this student is editing. The server refuses to save over newer work.
  const rev = useRef(t.rev || 0);
  const update = (r) => { rev.current = r.project.tasks.find((x) => x._id === t._id).rev || 0; setProject(r.project); };
  const [saved, setSaved] = useState('');
  const picker = useRef(null);
  const proof = () => ({ note, links: links.split(/\s+/).filter(Boolean), rev: rev.current });
  const { run, busy, error } = useAction(async (what, arg) => {
    setSaved('');
    const actions = {
      save: () => api.patch(base, proof()),
      finish: () => api.patch(base, { ...proof(), finish: true }),
      reopen: () => api.patch(base, { finish: false, rev: rev.current }),
      review: async () => { update(await api.patch(base, proof())); return api.post(`${base}/review`); },
      image: async () => { update(await api.patch(base, proof())); return api.post(`${base}/images`, await shrinkImage(arg)); },
      remove: () => api.del(`${base}/images/${arg}`),
    };
    update(await actions[what]());
    if (what === 'save') setSaved('Saved.');
  });
  const locked = !phase.unlocked;
  const [editing, setEditing] = useState(false);
  const leader = project.me.role === 'owner';
  const remove = useAction(async () => setProject((await api.del(base)).project));
  if (editing) return <div className="task-body"><TaskForm t={t} project={project} phase={phase} setProject={setProject} onDone={() => setEditing(false)} /></div>;
  return (
    <div className="task-body">
      {t.how && <p><b>What to do:</b> {t.how}</p>}
      {t.proof && <p><b>What to show:</b> {t.proof}</p>}
      {!t.how && !t.proof && <p className="hint">No details yet.{leader && t.custom ? ' Use Edit task to add what to do and what to show.' : ''}</p>}
      {leader && t.custom && <div className="row task-owner-tools">
        <button className="link" disabled={!!remove.busy} onClick={() => setEditing(true)}>Edit task</button>
        <button className="link danger-link" disabled={!!remove.busy} onClick={() => ask(`Delete “${t.title}”? Its notes, screenshots and comments are deleted too. You cannot undo this.`, { yes: 'Delete task', danger: true }).then((ok) => ok && remove.run())}>{remove.busy ? 'Deleting…' : 'Delete task'}</button>
        <Problem>{remove.error?.message}</Problem>
      </div>}
      {project.me.role === 'owner' && project.people.length > 1 && <AssignBox key={`${t.assignee}-${t.dueDate}-${t.startDate}`} {...{ t, project, setProject }} />}
      {project.me.role !== 'owner' && t.assignee && <p className="assign-note"><b>Assigned to {t.assignee === project.me.id ? 'you' : t.assigneeName}</b>, due {niceDate(t.dueDate)}.{due(t).late && t.status !== 'done' ? ' This is late. You can still finish it.' : ''}</p>}
      {!locked && <>
        <Field label="What did you do?" area maxLength="2000" value={note} onChange={(e) => setNote(e.target.value)} hint="Use your own words. This appears on your panel report." error={error?.fields?.note} />
        <Field label="Links (optional)" area rows="2" value={links} onChange={(e) => setLinks(e.target.value)} hint="GitHub, Figma or Google Drive. Put each link on its own line." />
        <div>
          <p className="label">Screenshots (optional)</p>
          <div className="shots">
            {t.images.map((id, i) => <figure key={id}><img src={`/api/projects/${project._id}/images/${id}`} alt={`Screenshot ${i + 1} for ${t.title}`} /><button className="link" disabled={!!busy} onClick={() => run('remove', id)}>Remove</button></figure>)}
            {t.images.length < 3 && <button className="btn line" disabled={!!busy} onClick={() => picker.current.click()}>{busy === 'image' ? 'Uploading…' : 'Add a screenshot'}</button>}
            <input ref={picker} type="file" accept="image/*" hidden onChange={(e) => { const f = e.target.files[0]; e.target.value = ''; if (f) run('image', f); }} />
          </div>
        </div>
        <Problem onRetry={error?.status === 409 ? reload : undefined} retryLabel="Load the latest version">{error?.message}</Problem>
        {t.review?.verdict && <div className="ai"><b>AI guide: {t.review.verdict === 'looks_good' ? 'this looks finished' : 'this needs a fix'}</b><p>{t.review.feedback}</p>{t.review.question && <p><b>Think about it:</b> {t.review.question}</p>}{t.review.study?.length > 0 && <p><b>Study:</b> {t.review.study.join(', ')}</p>}</div>}
        <div className="row">
          {t.status === 'done' ? <><button className="btn" disabled={!!busy} onClick={() => run('save')}>{busy === 'save' ? 'Saving…' : 'Save changes'}</button><button className="btn line" disabled={!!busy} onClick={() => run('reopen')}>Mark as not done</button></> : <><button className="btn" disabled={!!busy} onClick={() => run('finish')}>{busy === 'finish' ? 'Saving…' : t.status === 'needs_fix' ? 'Count it anyway' : 'Finish this task'}</button><button className="btn line" disabled={!!busy} onClick={() => run('save')}>{busy === 'save' ? 'Saving…' : 'Save for later'}</button></>}
          {project.ai && <button className="btn line" disabled={!!busy} onClick={() => run('review')}>{busy === 'review' ? 'Checking…' : 'Ask AI to check'}</button>}
        </div>
        {t.status === 'needs_fix' && <p className="hint">If you believe the AI guide is wrong, you can count the task. Your report will say that the AI suggested changes.</p>}
        <p role="status">{saved || (t.status === 'done' && t.completedAt ? `Finished on ${niceDate(t.completedAt)}${t.completedByName && project.people.length > 1 ? ` by ${t.completedByName}` : ''}.` : '')}</p>
        <AskGuide project={project} task={t._id} />
      </>}
      {(project.adviserOn || project.comments?.[t._id] || project.people.length > 1) && <Comments
        load={() => api.get(`${base}/comments`)}
        send={(text) => api.post(`${base}/comments`, { text })}
        onSent={(r) => setProject(r.project)}
        placeholder={project.comments?.[t._id]?.waiting ? 'Reply to your adviser' : 'Write a comment for your team or adviser'}
      />}
    </div>
  );
}

// The leader's "Add a task" button at the end of each phase.
function AddTask({ phase, project, setProject, onAdded }) {
  const [adding, setAdding] = useState(false);
  if (!adding) return <button className="add-task" onClick={() => setAdding(true)}><span aria-hidden="true">+</span> Add a task to {phase.title}</button>;
  return <div className="add-task-form"><TaskForm phase={phase} project={project} setProject={setProject} onDone={(id) => { setAdding(false); if (id) onAdded(id); }} /></div>;
}

// Adds a task to a phase, or edits one the team added. Only the leader sees it.
function TaskForm({ t, phase, project, setProject, onDone }) {
  const [form, setForm] = useState({ title: t?.title || '', how: t?.how || '', proof: t?.proof || '' });
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const { run, busy, error } = useAction(async () => {
    if (t) {
      setProject((await api.patch(`/projects/${project._id}/tasks/${t._id}/details`, form)).project);
      onDone();
    } else {
      const r = await api.post(`/projects/${project._id}/tasks`, { ...form, phaseKey: phase.key });
      setProject(r.project);
      onDone(r.taskId);
    }
  });
  const shrink = !t && phase.percent >= 80;
  return (
    <form className="task-form" onSubmit={(e) => { e.preventDefault(); run(); }}>
      <p className="label">{t ? 'Edit this task' : `New task in ${phase.title}`}</p>
      <Field label="Task name" autoFocus maxLength="120" value={form.title} onChange={set('title')} error={error?.fields?.title} placeholder="For example: Interview the clinic staff" />
      <Field label="What to do (optional)" area rows="2" maxLength="600" value={form.how} onChange={set('how')} error={error?.fields?.how} hint="The steps your teammate should follow." />
      <Field label="What to show (optional)" area rows="2" maxLength="300" value={form.proof} onChange={set('proof')} error={error?.fields?.proof} hint="The proof that it is done, like a file, a link or a screenshot." />
      {shrink && <p className="hint">New tasks count toward progress, so this phase's percent goes down a little until the task is finished.</p>}
      {error && !Object.keys(error.fields || {}).length && <Problem>{error.message}</Problem>}
      <div className="row"><button className="btn" disabled={!!busy || form.title.trim().length < 3}>{busy ? 'Saving…' : t ? 'Save task' : 'Add task'}</button><button type="button" className="btn line" disabled={!!busy} onClick={() => onDone()}>Cancel</button></div>
    </form>
  );
}
