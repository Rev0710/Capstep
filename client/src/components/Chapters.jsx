import { useEffect, useState } from 'react';
import './Chapters.css';
import { api, niceDate, today } from '../api.js';
import { ask, Field, Loading, Problem, useAction } from './ui.jsx';

const errorOf = (e) => e && (Object.values(e.fields || {})[0] || e.message);
const STEPS = [['draft', 'Draft'], ['review', 'Review'], ['revise', 'Revise'], ['approved', 'Approved']];
const stamp = (d) => new Date(d).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
const daysLeft = (d) => Math.round((Date.parse(d) - Date.parse(today())) / 86_400_000);
function dueText(c) {
  if (!c.due) return '';
  if (c.status === 'approved') return `Due ${niceDate(c.due)}`;
  const n = daysLeft(c.due);
  return n < 0 ? `Late by ${-n} ${n === -1 ? 'day' : 'days'}` : n === 0 ? 'Due today' : n === 1 ? 'Due tomorrow' : `Due in ${n} days`;
}

// The thesis chapters: Draft → Review → Revise → Approved. Used by the team (Chapters page) and the instructor (staff view).
export default function Chapters({ base }) {
  const [data, setData] = useState(null);
  const [loadError, setLoadError] = useState('');
  const load = () => { setLoadError(''); api.get(base).then(setData).catch((e) => setLoadError(e.message)); };
  useEffect(load, [base]);
  if (!data) return loadError ? <Problem onRetry={load}>{loadError}</Problem> : <Loading />;
  const { total, approved, review } = data.counts;
  const leader = data.who === 'leader';
  const percent = total ? Math.round((approved / total) * 100) : 0;
  return (
    <div className="chapters">
      <section className="panel chapters-sum" aria-label="Chapter progress">
        <div><b>{approved}<span>/{total}</span></b><small>chapters approved{review ? ` · ${review} waiting for review` : ''}</small></div>
        <div className="ch-bar"><i style={{ width: `${percent}%` }} /></div>
        <p className="hint">{data.reviewer === 'instructor' ? 'Your instructor reviews each chapter you submit.' : 'Your project is not in a class section, so the team leader approves the chapters.'}</p>
      </section>
      <ol className="ch-list">
        {data.chapters.map((c, i) => <Chapter key={c.id} c={c} first={i === 0} last={i === data.chapters.length - 1} data={data} base={base} onChange={setData} />)}
      </ol>
      {data.chapters.length === 0 && <p className="hint">No chapters yet.</p>}
      {leader && data.chapters.length < data.max && <AddChapter base={base} onChange={setData} />}
    </div>
  );
}

function AddChapter({ base, onChange }) {
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState('');
  const { run, busy, error } = useAction(async () => { onChange(await api.post(base, { title })); setTitle(''); setOpen(false); });
  if (!open) return <button type="button" className="btn line ch-add" onClick={() => setOpen(true)}>+ Add a chapter</button>;
  return (
    <form className="panel ch-form" onSubmit={(e) => { e.preventDefault(); run(); }}>
      <Field label="Chapter name" autoFocus maxLength="120" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Example: Appendices" error={error?.fields?.title} />
      <Problem>{error && !error.fields?.title ? error.message : ''}</Problem>
      <div className="row"><button className="btn" disabled={!!busy || title.trim().length < 2}>{busy ? 'Adding…' : 'Add chapter'}</button><button type="button" className="btn line" onClick={() => setOpen(false)}>Cancel</button></div>
    </form>
  );
}

function Chapter({ c, first, last, data, base, onChange }) {
  const [mode, setMode] = useState(''); // '', 'submit', 'revise', 'edit'
  const [link, setLink] = useState(c.link);
  const [note, setNote] = useState('');
  const [name, setName] = useState(c.title);
  const [due, setDue] = useState(c.due);
  const [history, setHistory] = useState(false);
  const url = `${base}/${c.id}`;
  const team = data.who !== 'instructor';
  const leader = data.who === 'leader';
  const { run, busy, error, setError } = useAction(async (what, arg) => {
    const calls = {
      submit: () => api.post(`${url}/submit`, { link, note }),
      approve: () => api.post(`${url}/review`, { state: 'approved', note }),
      revise: () => api.post(`${url}/review`, { state: 'revise', note }),
      reopen: async () => ((await ask(`Reopen “${c.title}” as a draft?`, { yes: 'Reopen' })) ? api.post(`${url}/reopen`) : null),
      edit: () => api.patch(url, { title: name, due }),
      move: () => api.post(`${url}/move`, { dir: arg }),
      remove: async () => ((await ask(`Delete “${c.title}”? Its versions are deleted too.`, { yes: 'Delete', danger: true })) ? api.del(url) : null),
    };
    const next = await calls[what]();
    if (next) { onChange(next); setMode(''); setNote(''); }
  });
  const change = (m) => { setError(null); setNote(''); setMode(m); };
  const stepAt = STEPS.findIndex(([k]) => k === c.status);
  const late = c.due && c.status !== 'approved' && daysLeft(c.due) < 0;

  return (
    <li className={`ch is-${c.status}`}>
      <div className="ch-top">
        <span className="ch-num" aria-hidden="true">{c.status === 'approved' ? '✓' : c.n}</span>
        <div className="ch-title">
          <h2>Chapter {c.n}. {c.title}</h2>
          <p className="ch-meta">
            <span className={`ch-pill ${c.status}`}>{c.statusLabel}</span>
            {c.due && <span className={late ? 'ch-late' : ''}>{dueText(c)}</span>}
            {c.versions.length > 0 && <span>Version {c.versions[0].v}</span>}
          </p>
        </div>
        {leader && (
          <div className="ch-order" aria-label="Move">
            <button type="button" className="icon-btn" disabled={first || !!busy} aria-label={`Move ${c.title} up`} onClick={() => run('move', -1)}>↑</button>
            <button type="button" className="icon-btn" disabled={last || !!busy} aria-label={`Move ${c.title} down`} onClick={() => run('move', 1)}>↓</button>
          </div>
        )}
      </div>

      <ol className="ch-steps" aria-label={`Status: ${c.statusLabel}`}>
        {STEPS.map(([k, label], i) => <li key={k} className={i < stepAt || c.status === 'approved' ? 'past' : i === stepAt ? 'now' : ''}>{label}</li>)}
      </ol>

      {c.link && <p className="ch-link"><a href={c.link} target="_blank" rel="noreferrer noopener">Open the document</a></p>}
      {c.review && (
        <p className={`ch-review ${c.review.state}`}>
          <b>{c.review.state === 'approved' ? 'Approved' : 'Revise'} · {c.review.by}</b> <small>{stamp(c.review.at)}</small>
          {c.review.note && <span>{c.review.note}</span>}
        </p>
      )}

      {mode === 'submit' && (
        <form className="ch-form" onSubmit={(e) => { e.preventDefault(); run('submit'); }}>
          <Field label="Link to the document" autoFocus type="url" required maxLength="1000" value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://docs.google.com/…" hint="Google Docs, Drive or OneDrive. Make sure your reviewer can open it." error={error?.fields?.link} />
          <Field label="Note for the reviewer (optional)" area maxLength="500" value={note} onChange={(e) => setNote(e.target.value)} placeholder={c.status === 'revise' ? 'What did you change?' : ''} />
          <Problem>{error && !error.fields?.link ? errorOf(error) : ''}</Problem>
          <div className="row"><button className="btn" disabled={!!busy || link.trim().length < 10}>{busy ? 'Sending…' : 'Submit for review'}</button><button type="button" className="btn line" onClick={() => change('')}>Cancel</button></div>
        </form>
      )}
      {mode === 'revise' && (
        <form className="ch-form" onSubmit={(e) => { e.preventDefault(); run('revise'); }}>
          <Field label="What should the team revise?" autoFocus area required maxLength="1000" value={note} onChange={(e) => setNote(e.target.value)} error={error?.fields?.note} />
          <div className="row"><button className="btn" disabled={!!busy || note.trim().length < 3}>{busy ? 'Sending…' : 'Ask for revisions'}</button><button type="button" className="btn line" onClick={() => change('')}>Cancel</button></div>
        </form>
      )}
      {mode === 'edit' && (
        <form className="ch-form" onSubmit={(e) => { e.preventDefault(); run('edit'); }}>
          <div className="ch-form-row">
            <Field label="Chapter name" autoFocus maxLength="120" value={name} onChange={(e) => setName(e.target.value)} error={error?.fields?.title} />
            <Field label="Deadline (optional)" type="date" value={due} onChange={(e) => setDue(e.target.value)} error={error?.fields?.due} />
          </div>
          <Problem>{error && !error.fields ? error.message : ''}</Problem>
          <div className="row"><button className="btn" disabled={!!busy || name.trim().length < 2}>{busy ? 'Saving…' : 'Save'}</button><button type="button" className="btn line" onClick={() => change('')}>Cancel</button></div>
        </form>
      )}

      {!mode && (
        <div className="ch-actions">
          {team && (c.status === 'draft' || c.status === 'revise') && <button type="button" className="btn small" onClick={() => change('submit')}>{c.status === 'revise' ? 'Submit revised version' : 'Submit for review'}</button>}
          {team && c.status === 'review' && <button type="button" className="btn line small" onClick={() => change('submit')}>Send a newer version</button>}
          {data.canReview && c.status === 'review' && <>
            <button type="button" className="btn small" disabled={!!busy} onClick={() => run('approve')}>Approve</button>
            <button type="button" className="btn line small" disabled={!!busy} onClick={() => change('revise')}>Ask for revisions</button>
          </>}
          {leader && c.status !== 'draft' && <button type="button" className="link" disabled={!!busy} onClick={() => run('reopen')}>Reopen as draft</button>}
          {leader && <button type="button" className="link" onClick={() => { setName(c.title); setDue(c.due); change('edit'); }}>Rename or set deadline</button>}
          {leader && <button type="button" className="link ch-del" disabled={!!busy} onClick={() => run('remove')}>Delete</button>}
          {c.versions.length > 0 && <button type="button" className="link" aria-expanded={history} onClick={() => setHistory(!history)}>{history ? 'Hide versions' : `Versions (${c.versions.length})`}</button>}
        </div>
      )}
      {!mode && <Problem>{errorOf(error)}</Problem>}

      {history && (
        <ol className="ch-versions">
          {c.versions.map((v) => (
            <li key={v.v}>
              <b>Version {v.v}</b> <small>{v.by} · {stamp(v.at)}</small>
              <a href={v.link} target="_blank" rel="noreferrer noopener">Open</a>
              {v.note && <p>{v.note}</p>}
            </li>
          ))}
        </ol>
      )}
    </li>
  );
}
