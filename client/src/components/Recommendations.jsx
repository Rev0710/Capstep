import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import './Recommendations.css';
import { api, shrinkImage } from '../api.js';
import { ask, Field, Loading, Problem, useAction } from './ui.jsx';

const errorOf = (e) => e && (Object.values(e.fields || {})[0] || e.message);
const shortDay = (d) => (d ? new Date(d).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : "");
const FILTERS = [['all', 'All'], ['open', 'To do'], ['done', 'Implemented']];

// Panel recommendations after the defense. Open to the whole team: anyone uploads photos of the
// panel's hard copy and lists what to change; each item is marked implemented with a comment.
// The instructor (staff) reads it all and can confirm or send an item back.
export default function Recommendations({ base, staff = false }) {
  const [data, setData] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [filter, setFilter] = useState('all');
  const [viewing, setViewing] = useState(null);
  const closeViewer = useRef(() => setViewing(null)).current;
  const load = () => { setLoadError(''); api.get(base).then(setData).catch((e) => setLoadError(e.message)); };
  useEffect(load, [base]);
  useEffect(() => { if (data && location.hash === '#recommendations') document.getElementById('recommendations')?.scrollIntoView({ block: 'start' }); }, [!!data]);

  if (!data) return <section className="panel recs" id="recommendations"><h2>Panel recommendations</h2>{loadError ? <Problem onRetry={load}>{loadError}</Problem> : <Loading />}</section>;
  const team = data.who !== 'instructor';
  const { total, done, confirmed } = data.counts;
  const shown = data.items.filter((i) => filter === 'all' || i.status === filter);
  const percent = total ? Math.round((done / total) * 100) : 0;

  return (
    <section className="panel recs" id="recommendations" aria-labelledby="recs-title">
      <div className="recs-head">
        <div>
          <h2 id="recs-title">Panel recommendations</h2>
          <p className="hint">{team ? 'Upload a photo of the panel\u2019s hard copy, list each recommendation, then mark it implemented when it\u2019s done in your system.' : 'What the panel asked the team to change, and what the team did. Confirm an item or send it back with a note.'}</p>
        </div>
        {total > 0 && (
          <div className="recs-score" aria-label={`${done} of ${total} implemented`}>
            <b>{done}<span>/{total}</span></b><small>implemented{confirmed ? ` · ${confirmed} confirmed` : ''}</small>
            <div className="recs-bar"><i style={{ width: `${percent}%` }} /></div>
          </div>
        )}
      </div>

      <Sheets data={data} base={base} team={team} onChange={setData} onView={setViewing} />

      {team && <AddItem data={data} base={base} onChange={setData} />}

      {total > 0 && (
        <div className="recs-filter" role="group" aria-label="Show">
          {FILTERS.map(([k, label]) => <button key={k} type="button" className={filter === k ? 'on' : ''} aria-pressed={filter === k} onClick={() => setFilter(k)}>{label}<span>{k === 'all' ? total : k === 'done' ? done : total - done}</span></button>)}
        </div>
      )}
      {total === 0 && <p className="recs-empty">{team ? 'No recommendations yet. Add the first one above, or upload the sheet so your team can read it.' : 'The team has not added any recommendations yet.'}</p>}
      {total > 0 && shown.length === 0 && <p className="recs-empty">{filter === 'done' ? 'Nothing is marked implemented yet.' : 'Everything is implemented.'}</p>}
      <ol className="recs-list">
        {shown.map((item) => <Item key={item.id} item={item} data={data} base={base} team={team} staff={staff} onChange={setData} onView={setViewing} />)}
      </ol>

      {viewing && <Viewer src={viewing} onClose={closeViewer} />}
    </section>
  );
}

/* ---------- Photos of the hard copy ---------- */
function Sheets({ data, base, team, onChange, onView }) {
  const input = useRef(null);
  const [note, setNote] = useState('');
  const { run, busy, error } = useAction(async (what, arg) => {
    if (what === 'upload') {
      let latest;
      for (const file of arg) latest = await api.post(`${base}/sheets?note=${encodeURIComponent(note.trim())}`, await shrinkImage(file));
      if (latest) { onChange(latest); setNote(''); }
    } else if (await ask('Delete this photo of the sheet?', { yes: 'Delete', danger: true })) onChange(await api.del(`${base}/sheets/${arg}`));
  });
  const full = data.sheets.length >= data.limits.sheets;
  if (!team && !data.sheets.length) return null;
  return (
    <div className="recs-sheets">
      <h3>Hard copy from the panel</h3>
      {data.sheets.length > 0 && (
        <ul className="sheet-grid">
          {data.sheets.map((s) => (
            <li key={s.id}>
              <button type="button" className="sheet-thumb" onClick={() => onView(s.url)} aria-label={`Open the sheet photo${s.note ? `: ${s.note}` : ''}`}><img src={s.url} alt="" loading="lazy" /></button>
              <p><b>{s.note || 'Recommendation sheet'}</b><small>{s.by} · {shortDay(s.at)}</small></p>
              {team && s.canDelete && <button type="button" className="link rec-del" disabled={!!busy} onClick={() => run('remove', s.id)}>Delete</button>}
            </li>
          ))}
        </ul>
      )}
      {team && !full && (
        <div className="sheet-upload">
          <input ref={input} type="file" accept="image/*" multiple hidden onChange={(e) => { const files = [...e.target.files].slice(0, data.limits.sheets - data.sheets.length); e.target.value = ''; if (files.length) run('upload', files); }} />
          <Field label="Label (optional)" placeholder="Example: Dr. Reyes, page 1" maxLength="120" value={note} onChange={(e) => setNote(e.target.value)} />
          <button type="button" className="btn line" disabled={!!busy} onClick={() => input.current?.click()}>{busy === 'upload' ? 'Uploading…' : 'Upload photo of the sheet'}</button>
        </div>
      )}
      {team && full && <p className="hint">You have uploaded the most photos ({data.limits.sheets}). Delete one to add another.</p>}
      <Problem>{errorOf(error)}</Problem>
    </div>
  );
}

/* ---------- Add a recommendation ---------- */
const blank = { text: '', panelist: '', assignee: '' };
function ItemForm({ data, start = blank, yes, busy, error, onSave, onCancel }) {
  const [f, setF] = useState(start);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  return (
    <form className="rec-form" onSubmit={(e) => { e.preventDefault(); onSave(f, () => setF(blank)); }}>
      <Field label="Recommendation" area maxLength="600" required value={f.text} onChange={set('text')} placeholder="Example: Add a search bar to the patient list." error={error?.fields?.text} />
      <div className="rec-form-row">
        <Field label="From panelist (optional)" list="rec-panel" maxLength="80" value={f.panelist} onChange={set('panelist')} />
        <datalist id="rec-panel">{data.panel.map((p) => <option key={p} value={p} />)}</datalist>
        <Field label="Who will do it (optional)" value={f.assignee} onChange={set('assignee')} error={error?.fields?.assignee}>
          <option value="">Not assigned</option>
          {data.members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
        </Field>
      </div>
      <Problem>{error && !error.fields?.text && !error.fields?.assignee ? errorOf(error) : ''}</Problem>
      <div className="row">
        <button className="btn" disabled={!!busy || f.text.trim().length < 5}>{busy ? 'Saving…' : yes}</button>
        {onCancel && <button type="button" className="btn line" onClick={onCancel}>Cancel</button>}
      </div>
    </form>
  );
}

function AddItem({ data, base, onChange }) {
  const [open, setOpen] = useState(false);
  const { run, busy, error } = useAction(async (_, f, reset) => { onChange(await api.post(`${base}/items`, f)); reset(); setOpen(false); });
  if (data.items.length >= data.limits.items) return <p className="hint">You have reached {data.limits.items} recommendations.</p>;
  if (!open) return <button type="button" className="btn rec-add" onClick={() => setOpen(true)}>+ Add a recommendation</button>;
  return <ItemForm data={data} yes="Add recommendation" busy={busy} error={error} onSave={(f, reset) => run('add', f, reset)} onCancel={() => setOpen(false)} />;
}

/* ---------- One recommendation ---------- */
function Item({ item, data, base, team, staff, onChange, onView }) {
  const [mode, setMode] = useState(''); // '', 'edit', 'done', 'return'
  const [comment, setComment] = useState(item.comment || '');
  const [note, setNote] = useState('');
  const proofInput = useRef(null);
  const url = `${base}/items/${item.id}`;
  const { run, busy, error, setError } = useAction(async (what, arg) => {
    const calls = {
      edit: () => api.patch(url, arg),
      done: () => api.post(`${url}/done`, { comment }),
      reopen: () => api.post(`${url}/reopen`),
      proof: async () => { let last; for (const f of arg) last = await api.post(`${url}/proof`, await shrinkImage(f)); return last; },
      unproof: () => api.del(`${url}/proof/${arg}`),
      confirm: () => api.post(`${url}/review`, { state: 'confirmed', note: '' }),
      return: () => api.post(`${url}/review`, { state: 'returned', note }),
      remove: async () => ((await ask('Delete this recommendation?', { yes: 'Delete', danger: true })) ? api.del(url) : null),
    };
    const next = await calls[what]();
    if (next) { onChange(next); setMode(''); setNote(''); }
  });
  const isDone = item.status === 'done';
  const change = (m) => { setError(null); setMode(m); };

  if (mode === 'edit') return <li className="rec"><ItemForm data={data} start={{ text: item.text, panelist: item.panelist, assignee: item.assignee?.id || '' }} yes="Save" busy={busy} error={error} onSave={(f) => run('edit', f)} onCancel={() => change('')} /></li>;

  return (
    <li className={`rec${isDone ? ' is-done' : ''}`}>
      <span className="rec-mark" aria-hidden="true">{isDone ? '✓' : ''}</span>
      <div className="rec-body">
        <p className="rec-text">{item.text}</p>
        <p className="rec-meta">
          {item.panelist && <span>From <b>{item.panelist}</b></span>}
          <span>{item.assignee ? <>For <b>{item.assignee.name}</b></> : 'Not assigned'}</span>
          <span>Added by {item.by}</span>
        </p>
        <p className="rec-tags">
          <span className={`rec-pill ${isDone ? 'ok' : 'todo'}`}>{isDone ? 'Implemented' : 'To do'}</span>
          {item.review?.state === 'confirmed' && <span className="rec-pill confirmed">Confirmed by {item.review.by}</span>}
          {item.review?.state === 'returned' && <span className="rec-pill returned">Sent back</span>}
        </p>
        {item.review?.state === 'returned' && <p className="rec-note returned"><b>{item.review.by}:</b> {item.review.note}</p>}

        {isDone && (
          <div className="rec-done">
            <p><b>What we changed</b> <small>{item.doneBy}{item.doneAt && ` · ${shortDay(item.doneAt)}`}</small></p>
            <p>{item.comment}</p>
          </div>
        )}
        {item.proof.length > 0 && (
          <ul className="rec-proof">{item.proof.map((p) => (
            <li key={p.id}>
              <button type="button" onClick={() => onView(p.url)} aria-label="Open the screenshot"><img src={p.url} alt="" loading="lazy" /></button>
              {team && <button type="button" className="rec-proof-x" aria-label="Remove this screenshot" disabled={!!busy} onClick={() => run('unproof', p.id)}>✕</button>}
            </li>
          ))}</ul>
        )}

        {mode === 'done' && (
          <form className="rec-form" onSubmit={(e) => { e.preventDefault(); run('done'); }}>
            <Field label="What did your team change?" autoFocus area maxLength="1000" required value={comment} onChange={(e) => setComment(e.target.value)} hint="Say where in the system it is, so the panel can check it." error={error?.fields?.comment} />
            <div className="row">
              <button className="btn" disabled={!!busy || comment.trim().length < 5}>{busy === 'done' ? 'Saving…' : 'Mark implemented'}</button>
              <button type="button" className="btn line" onClick={() => change('')}>Cancel</button>
            </div>
          </form>
        )}
        {mode === 'return' && (
          <form className="rec-form" onSubmit={(e) => { e.preventDefault(); run('return'); }}>
            <Field label="What is still missing?" autoFocus area maxLength="500" required value={note} onChange={(e) => setNote(e.target.value)} error={error?.fields?.note} />
            <div className="row">
              <button className="btn" disabled={!!busy || note.trim().length < 3}>{busy === 'return' ? 'Sending…' : 'Send back to the team'}</button>
              <button type="button" className="btn line" onClick={() => change('')}>Cancel</button>
            </div>
          </form>
        )}

        {!mode && (
          <div className="rec-actions">
            {team && !isDone && <button type="button" className="btn small" disabled={!!busy} onClick={() => change('done')}>Mark implemented</button>}
            {team && isDone && <button type="button" className="btn line small" disabled={!!busy} onClick={() => change('done')}>Edit comment</button>}
            {team && isDone && <button type="button" className="btn line small" disabled={!!busy} onClick={() => run('reopen')}>Reopen</button>}
            {team && item.proof.length < data.limits.proof && <>
              <input ref={proofInput} type="file" accept="image/*" multiple hidden onChange={(e) => { const files = [...e.target.files].slice(0, data.limits.proof - item.proof.length); e.target.value = ''; if (files.length) run('proof', files); }} />
              <button type="button" className="btn line small" disabled={!!busy} onClick={() => proofInput.current?.click()}>{busy === 'proof' ? 'Uploading…' : 'Add screenshot'}</button>
            </>}
            {team && item.canEdit && <button type="button" className="link" onClick={() => change('edit')}>Edit</button>}
            {team && item.canEdit && <button type="button" className="link rec-del" disabled={!!busy} onClick={() => run('remove')}>Delete</button>}
            {staff && isDone && item.review?.state !== 'confirmed' && <button type="button" className="btn small" disabled={!!busy} onClick={() => run('confirm')}>Confirm</button>}
            {staff && isDone && <button type="button" className="btn line small" disabled={!!busy} onClick={() => change('return')}>Send back</button>}
          </div>
        )}
        {mode !== 'edit' && <Problem>{mode ? '' : errorOf(error)}</Problem>}
      </div>
    </li>
  );
}

/* ---------- Full-size picture ---------- */
function Viewer({ src, onClose }) {
  const close = useRef(null);
  useEffect(() => {
    close.current?.focus();
    const key = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, [onClose]);
  // Drawn on the page body, so no card or blur around it can trap it.
  return createPortal(
    <div className="rec-viewer" role="dialog" aria-modal="true" aria-label="Photo" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <img src={src} alt="The uploaded photo" />
      <div className="rec-viewer-bar">
        <a className="btn line small" href={src} target="_blank" rel="noreferrer">Open in a new tab</a>
        <button ref={close} type="button" className="btn small" onClick={onClose}>Close</button>
      </div>
    </div>,
    document.body,
  );
}
