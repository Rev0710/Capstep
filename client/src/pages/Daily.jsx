import { useCallback, useEffect, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { api, niceDate, today } from '../api.js';
import { Field, Guide, Loading, Problem, useAction } from '../components/ui.jsx';

const blank = () => ({ date: today(), done: '', problem: '', next: '', hours: '', task: '' });

export default function Daily() {
  const { project } = useOutletContext();
  const url = `/projects/${project._id}/logs`;
  const [logs, setLogs] = useState(null);
  const [f, setF] = useState(blank);
  const [editing, setEditing] = useState(null);
  const [saved, setSaved] = useState('');
  const [loadError, setLoadError] = useState('');
  const load = useCallback(() => { setLoadError(''); return api.get(url).then((r) => setLogs(r.logs)).catch((e) => setLoadError(e.message)); }, [url]);
  useEffect(() => { load(); }, [load]);
  const set = (k) => (e) => { setSaved(''); setF({ ...f, [k]: e.target.value }); };
  const { run, busy, error } = useAction(async (what, id) => {
    if (what === 'remove') await api.del(`${url}/${id}`);
    else {
      const body = { ...f, hours: Number(f.hours) || 0 };
      if (editing) await api.put(`${url}/${editing}`, body); else await api.post(url, body);
      setSaved(editing ? 'Your changes are saved.' : 'Your log is saved.');
    }
    if (what !== 'remove' || id === editing) { setF(blank()); setEditing(null); }
    await load();
  });
  const edit = (l) => { setSaved(''); setEditing(l._id); setF({ date: l.date, done: l.done, problem: l.problem, next: l.next, hours: l.hours || '', task: l.task || '' }); scrollTo(0, 0); };
  const e = error?.fields || {};
  const hours = logs ? logs.reduce((s, l) => s + (l.hours || 0), 0) : 0;
  const initials = (name = '') => name.split(' ').filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
  return (
    <main className="page">
      <div className="head"><div><p className="eyebrow">{logs ? `${logs.length} ${logs.length === 1 ? 'entry' : 'entries'}, ${hours} ${hours === 1 ? 'hour' : 'hours'} in total` : 'Your work, day by day'}</p><h1>Daily log</h1></div></div>
      <Guide id="daily" why="Small daily notes become strong evidence. You will not need to remember three months of work the night before the pre-oral." steps={['Write what you finished today, even if it is small.', 'Add the problem you met. Panels like to hear how you solved it.', 'Write tomorrow’s first step, so it is easy to start again.']} />
      <div className="columns log-columns">
        <form className="log-form panel" onSubmit={(ev) => { ev.preventDefault(); run('save'); }}>
          <h2>{editing ? 'Edit this log' : 'What did you do today?'}</h2>
          <Field label="Date" type="date" required value={f.date} onChange={set('date')} error={e.date} />
          <Field label="What I did" area required maxLength="1000" value={f.done} onChange={set('done')} error={e.done} />
          <Field label="Related task (optional)" value={f.task} onChange={set('task')}><option value="">No task</option>{project.phases.map((p) => <optgroup key={p.key} label={p.title}>{project.tasks.filter((t) => t.phaseKey === p.key).map((t) => <option key={t._id} value={t._id}>{t.title}</option>)}</optgroup>)}</Field>
          <Field label="Problem I met (optional)" area rows="2" maxLength="500" value={f.problem} onChange={set('problem')} />
          <Field label="Next step (optional)" area rows="2" maxLength="500" value={f.next} onChange={set('next')} />
          <Field label="Hours (optional)" type="number" inputMode="decimal" min="0" max="24" step="0.5" value={f.hours} onChange={set('hours')} error={e.hours} />
          <Problem>{error && !Object.keys(e).length && error.message}</Problem>
          <div className="row"><button className="btn" disabled={!!busy}>{busy === 'save' ? 'Saving…' : editing ? 'Save changes' : 'Save log'}</button>{editing && <button type="button" className="btn line" onClick={() => { setEditing(null); setF(blank()); }}>Cancel</button>}</div>
          <p role="status">{saved}</p>
        </form>
        <section className="log-list">
          <h2>{project.people.length > 1 ? 'Team entries' : 'My entries'}</h2>
          <Problem onRetry={load}>{loadError}</Problem>
          {!logs && !loadError && <Loading />}
          {logs?.length === 0 && <p>Your entries will appear here. Start with one sentence about today.</p>}
          <ul className="logs">{logs?.map((l) => <li key={l._id} className={l._id === editing ? 'editing' : ''}><span className="avatar" aria-hidden="true">{initials(l.by)}</span><div className="log-card"><h3><span>{niceDate(l.date)}</span>{l.hours > 0 && <span className="pill">{l.hours} {l.hours === 1 ? 'hour' : 'hours'}</span>}</h3>{project.people.length > 1 && <p className="who">{l.mine ? 'You' : l.by}</p>}{l.task && <p className="chip">{project.tasks.find((t) => t._id === l.task)?.title}</p>}<p>{l.done}</p>{l.problem && <p className="log-problem"><b>Problem:</b> {l.problem}</p>}{l.next && <p className="log-next"><b>Next:</b> {l.next}</p>}{l.mine && <div className="row"><button className="link" onClick={() => edit(l)}>Edit</button><button className="link" disabled={!!busy} onClick={() => confirm('Delete this entry? You cannot undo this.') && run('remove', l._id)}>Delete</button></div>}</div></li>)}</ul>
        </section>
      </div>
    </main>
  );
}
