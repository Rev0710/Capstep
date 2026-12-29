import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import './Timeline.css';
import { Link, useOutletContext } from 'react-router-dom';
import { api, due, niceDate, today } from '../api.js';
import { Guide, Problem, useAction } from '../components/ui.jsx';

// Dates as whole day numbers (UTC), so moving a bar never trips over daylight saving.
const dn = (iso) => Math.round(Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) / 864e5);
const iso = (n) => new Date(n * 864e5).toISOString().slice(0, 10);
const weekday = (n) => (new Date(n * 864e5).getUTCDay() + 6) % 7; // Monday = 0
const short = (n) => new Date(n * 864e5).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
const ZOOM = { weeks: 32, months: 9 };
const firstName = (name = '') => name.split(' ')[0];

function stateOf(t) {
  if (t.status === 'done') return 'done';
  if (due(t)?.late) return 'late';
  if (t.status === 'needs_fix') return 'fix';
  return 'open';
}

export default function Timeline() {
  const { project, setProject } = useOutletContext();
  const owner = project.me.role === 'owner';
  const team = project.people.length > 1;
  const [zoom, setZoom] = useState('weeks');
  const [who, setWho] = useState('');
  const [draft, setDraft] = useState(null); // { id, start, due } while a bar is dragged or saving
  const [editing, setEditing] = useState(null);
  const scroller = useRef(null);
  const px = ZOOM[zoom];
  const now = dn(today());

  const save = useAction(async (t, body) => {
    try {
      setProject((await api.patch(`/projects/${project._id}/tasks/${t._id}/assign`, body)).project);
      return true;
    } finally { setDraft(null); }
  });

  const name = (id) => (id === project.me.id ? 'You' : project.people.find((p) => p.id === id)?.name || '');
  const shown = (t) => !who || t.assignee === who;
  const scheduled = project.tasks.filter((t) => t.dueDate && shown(t));
  const waiting = project.tasks.filter((t) => !t.dueDate && t.status !== 'done');
  const late = scheduled.filter((t) => stateOf(t) === 'late').length;

  // The days the chart covers: a little before the first task, past the last one and the pre-oral.
  const range = useMemo(() => {
    const points = [now];
    for (const t of project.tasks) if (t.dueDate) { points.push(dn(t.dueDate)); if (t.startDate) points.push(dn(t.startDate)); }
    if (project.preOralDate) points.push(dn(project.preOralDate));
    let from = Math.min(...points) - 3;
    from -= weekday(from);
    let to = Math.max(...points) + 10;
    to = Math.max(to, from + (zoom === 'weeks' ? 42 : 120));
    return { from, days: to - from + 1 };
  }, [project, now, zoom]);
  const x = (n) => (n - range.from) * px;

  const phases = project.phases.map((p) => {
    const tasks = scheduled.filter((t) => t.phaseKey === p.key)
      .map((t) => {
        const d = draft?.id === t._id ? draft : { start: t.startDate, due: t.dueDate };
        return { t, start: dn(d.start || d.due), end: dn(d.due), state: stateOf(t) };
      })
      .sort((a, b) => a.start - b.start || a.end - b.end);
    const all = project.tasks.filter((t) => t.phaseKey === p.key);
    return { ...p, tasks, done: all.filter((t) => t.status === 'done').length, total: all.length };
  }).filter((p) => p.tasks.length);

  // Open at today the first time, and when the zoom changes.
  const goToday = (smooth) => { const el = scroller.current; if (el) el.scrollTo({ left: Math.max(0, x(now) - el.clientWidth / 3), behavior: smooth ? 'smooth' : 'auto' }); };
  useLayoutEffect(() => goToday(false), [zoom]); // eslint-disable-line react-hooks/exhaustive-deps

  // Month labels and the day or week numbers under them.
  const months = [];
  const ticks = [];
  for (let n = range.from; n < range.from + range.days; n++) {
    const d = iso(n);
    // The first column gets a month name too, unless a new month starts too close to it for both to fit.
    const roomy = n === range.from && Array.from({ length: Math.ceil(120 / px) }, (_, i) => iso(n + i + 1)).every((x) => !x.endsWith('-01'));
    if (roomy || d.endsWith('-01')) months.push({ n, label: new Date(n * 864e5).toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' }) });
    if (zoom === 'weeks' || weekday(n) === 0) ticks.push({ n, label: zoom === 'weeks' ? String(+d.slice(8)) : short(n), weekend: zoom === 'weeks' && weekday(n) > 4 });
  }

  // Dragging: the middle moves the whole bar, the ends change the start or the due date.
  const drag = useRef(null);
  const down = (e, row, mode) => {
    if (!owner || save.busy || e.button !== 0) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { row, mode, x0: e.clientX, moved: false };
  };
  const move = (e) => {
    const g = drag.current;
    if (!g) return;
    const days = Math.round((e.clientX - g.x0) / px);
    if (Math.abs(e.clientX - g.x0) > 3) g.moved = true;
    const { row, mode } = g;
    const hadStart = !!row.t.startDate;
    let s = row.start; let d = row.end;
    if (mode === 'move') { s += days; d += days; }
    if (mode === 'start') s = Math.min(row.start + days, d);
    if (mode === 'end') d = Math.max(row.end + days, s);
    const start = mode === 'start' || hadStart ? iso(s) : '';
    setDraft({ id: row.t._id, start, due: iso(d) });
  };
  const up = (e) => {
    const g = drag.current;
    drag.current = null;
    if (!g) return;
    if (!g.moved) { setDraft(null); setEditing(g.row.t); return; }
    const d = draftRef.current;
    if (!d || (d.start === (g.row.t.startDate || '') && d.due === g.row.t.dueDate)) { setDraft(null); return; }
    save.run(g.row.t, { assignee: g.row.t.assignee, startDate: d.start, dueDate: d.due });
  };
  const draftRef = useRef(draft);
  draftRef.current = draft;

  const label = (row) => {
    const t = row.t;
    const when = t.startDate ? `${niceDate(iso(row.start))} to ${niceDate(iso(row.end))}` : `due ${niceDate(iso(row.end))}`;
    const st = { done: ', done', late: ', late', fix: ', needs a fix', open: '' }[row.state];
    return `${t.title}: ${name(t.assignee)}, ${when}${st}.${owner ? ' Drag to move, or press Enter to change the dates.' : ' Press Enter for details.'}`;
  };

  return (
    <main className="page timeline-page">
      <div className="head">
        <div><p className="eyebrow">{scheduled.length} scheduled{late ? ` · ${late} late` : ''}</p><h1>Timeline</h1></div>
        <div className="tl-controls">
          {team && (
            <label className="tl-who"><span className="sr">Show tasks of</span>
              <select value={who} onChange={(e) => setWho(e.target.value)}>
                <option value="">Everyone</option>
                {project.people.map((p) => <option key={p.id} value={p.id}>{p.id === project.me.id ? 'Only me' : p.name}</option>)}
              </select>
            </label>
          )}
          <div className="seg" role="radiogroup" aria-label="Scale">
            {[['weeks', 'Weeks'], ['months', 'Months']].map(([v, l]) => (
              <label key={v}><input type="radio" name="zoom" value={v} checked={zoom === v} onChange={() => setZoom(v)} />{l}</label>
            ))}
          </div>
          <button className="btn line small" onClick={() => goToday(true)}>Today</button>
        </div>
      </div>

      <Guide id="timeline" why="Seeing every task on one line of days shows what overlaps, what is late and whether you will make the pre-oral." steps={owner
        ? ['Each bar runs from a task’s start date to its due date.', 'Drag a bar to move it, or drag its ends to change the start or due date.', 'Click a bar, or press Enter on it, to pick dates and who does it.']
        : ['Each bar runs from a task’s start date to its due date.', 'Red bars are late. Filled bars are finished.', 'Click a bar to see who does it and open it on the roadmap.']} />

      <Problem>{save.error?.fields?.startDate || save.error?.fields?.dueDate || save.error?.fields?.assignee || save.error?.message}</Problem>

      <ul className="tl-legend" aria-label="Colors">
        <li className="open">Planned</li><li className="done">Finished</li><li className="late">Late</li><li className="fix">Needs a fix</li>
        <li className="today">Today</li>{project.preOralDate && <li className="preoral">Pre-oral · {niceDate(project.preOralDate)}</li>}
      </ul>

      {phases.length === 0 ? (
        <div className="empty-soft"><p><b>{who ? 'No dated tasks for this person.' : 'No task has dates yet.'}</b></p>
          <p className="hint">{owner ? 'Pick a task below and give it a start and due date. It then appears here as a bar.' : 'Your team leader gives tasks a start and due date. They then appear here.'}</p></div>
      ) : (
        <div className={`gantt ${zoom}${owner ? ' can-edit' : ''}${draft ? ' dragging' : ''}`} ref={scroller} style={{ '--day': `${px}px`, '--width': `${range.days * px}px` }}>
          <div className="g-row g-head" aria-hidden="true">
            <div className="g-name">Task</div>
            <div className="g-track">
              {months.map((m) => <span key={m.n} className="g-month" style={{ left: x(m.n) }}>{m.label}</span>)}
              {ticks.map((t) => <span key={t.n} className={`g-tick${t.weekend ? ' weekend' : ''}${t.n === now ? ' now' : ''}`} style={{ left: x(t.n) }}>{t.label}</span>)}
            </div>
          </div>
          <div className="g-body" style={{ '--today': `${x(now) + px / 2}px`, '--preoral': project.preOralDate ? `${x(dn(project.preOralDate)) + px / 2}px` : undefined }}>
            {phases.map((p) => {
              const from = Math.min(...p.tasks.map((r) => r.start));
              const to = Math.max(...p.tasks.map((r) => r.end));
              const pct = p.total ? Math.round((p.done / p.total) * 100) : 0;
              return (
                <section key={p.key} className="g-phase" aria-label={`${p.title}, ${p.done} of ${p.total} tasks done`}>
                  <div className="g-row g-phase-row">
                    <div className="g-name"><b>{p.title}</b><span>{p.done}/{p.total}</span></div>
                    <div className="g-track"><span className="g-sum" style={{ left: x(from), width: (to - from + 1) * px }}><span style={{ width: `${pct}%` }} /></span></div>
                  </div>
                  {p.tasks.map((row) => {
                    const t = row.t;
                    const w = (row.end - row.start + 1) * px;
                    return (
                      <div key={t._id} className="g-row">
                        <div className="g-name"><span className="g-title" title={t.title}>{t.title}</span>{team && <small>{name(t.assignee)}</small>}</div>
                        <div className="g-track">
                          <button type="button" className={`g-bar ${row.state}${t.startDate ? '' : ' point'}${draft?.id === t._id ? ' moving' : ''}`} style={{ left: x(row.start), width: w }}
                            aria-label={label(row)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setEditing(t); } }}
                            onPointerDown={(e) => (owner ? down(e, row, 'move') : null)} onPointerMove={move} onPointerUp={up} onPointerCancel={() => { drag.current = null; setDraft(null); }}
                            onClick={(e) => { if (!owner && e.detail !== 0) setEditing(t); }}>
                            {owner && <span className="g-handle start" onPointerDown={(e) => { e.stopPropagation(); down(e, row, 'start'); }} onPointerMove={move} onPointerUp={up} />}
                            <span className="g-label">{w >= 70 ? (team ? firstName(name(t.assignee)) : short(row.end)) : ''}</span>
                            {owner && <span className="g-handle end" onPointerDown={(e) => { e.stopPropagation(); down(e, row, 'end'); }} onPointerMove={move} onPointerUp={up} />}
                          </button>
                          {draft?.id === t._id && <span className="g-tip" style={{ left: x(row.start) }}>{draft.start ? `${short(row.start)} – ${short(row.end)}` : `Due ${short(row.end)}`}</span>}
                        </div>
                      </div>
                    );
                  })}
                </section>
              );
            })}
            <span className="g-line today" aria-hidden="true" />
            {project.preOralDate && <span className="g-line preoral" aria-hidden="true"><b>Pre-oral</b></span>}
          </div>
        </div>
      )}

      {waiting.length > 0 && (
        <details className="panel tl-waiting" open={phases.length === 0}>
          <summary><b>Not scheduled yet</b><span className="pill">{waiting.length}</span></summary>
          <ul>
            {waiting.map((t) => (
              <li key={t._id}>
                <span>{t.title}<small>{project.phases.find((p) => p.key === t.phaseKey)?.title}</small></span>
                {owner ? <button className="btn line small" onClick={() => setEditing(t)}>Schedule</button> : <Link to={`../roadmap?task=${t._id}`}>Open</Link>}
              </li>
            ))}
          </ul>
        </details>
      )}

      {editing && <Schedule t={editing} project={project} owner={owner} name={name} onSave={(body) => save.run(editing, body).then((ok) => ok && setEditing(null))} busy={!!save.busy} onClose={() => { setEditing(null); save.setError(null); }} error={save.error} />}
    </main>
  );
}

// The same change as dragging, as a form. Members see the details only.
function Schedule({ t, project, owner, name, onSave, onClose, busy, error }) {
  const box = useRef(null);
  const [who, setWho] = useState(t.assignee || (project.people.length === 1 ? project.me.id : ''));
  const [start, setStart] = useState(t.startDate || '');
  const [end, setEnd] = useState(t.dueDate || '');
  useEffect(() => { box.current.showModal(); }, []);
  const wrong = start && end && start > end;
  const submit = (e) => { e.preventDefault(); if (!wrong) onSave({ assignee: who, startDate: start, dueDate: end }); };
  const d = t.dueDate ? due(t) : null;
  return (
    <dialog ref={box} className="confirm tl-dialog" aria-labelledby="tl-title" onClose={onClose}>
      <h2 id="tl-title">{t.title}</h2>
      {owner ? (
        <form onSubmit={submit}>
          {project.people.length > 1 && (
            <div className="field"><label htmlFor="tl-who">Who will do it</label>
              <select id="tl-who" value={who} onChange={(e) => setWho(e.target.value)} required>
                <option value="">Choose a teammate</option>
                {project.people.map((p) => <option key={p.id} value={p.id}>{p.name}{p.teamRole ? ` (${p.teamRole})` : ''}</option>)}
              </select>
            </div>
          )}
          <div className="tl-dates">
            <div className="field"><label htmlFor="tl-start">Start date <span className="hint">(optional)</span></label><input id="tl-start" type="date" value={start} max={end || undefined} onChange={(e) => setStart(e.target.value)} /></div>
            <div className="field"><label htmlFor="tl-end">Due date</label><input id="tl-end" type="date" value={end} min={start || undefined} onChange={(e) => setEnd(e.target.value)} required /></div>
          </div>
          {wrong && <p className="field-error">The start date must be on or before the due date.</p>}
          <Problem>{error?.fields?.startDate || error?.fields?.dueDate || error?.fields?.assignee || error?.message}</Problem>
          <div className="row">
            <button type="button" className="btn line" onClick={() => box.current.close()}>Cancel</button>
            <button className="btn" disabled={busy || !who || !end || wrong}>{busy ? 'Saving…' : 'Save dates'}</button>
            {t.dueDate && <button type="button" className="link" disabled={busy} onClick={() => onSave({ assignee: '', dueDate: '', startDate: '' })}>Remove from timeline</button>}
          </div>
        </form>
      ) : (
        <>
          <dl className="tl-facts">
            <dt>Assigned to</dt><dd>{name(t.assignee) || 'No one yet'}</dd>
            {t.startDate && <><dt>Start</dt><dd>{niceDate(t.startDate)}</dd></>}
            <dt>Due</dt><dd>{niceDate(t.dueDate) || 'No date yet'}{d?.late && t.status !== 'done' ? ' (late)' : ''}</dd>
            <dt>Status</dt><dd>{t.status === 'done' ? 'Finished' : t.status === 'needs_fix' ? 'Needs a fix' : 'Not finished'}</dd>
          </dl>
          <div className="row"><button className="btn line" autoFocus onClick={() => box.current.close()}>Close</button></div>
        </>
      )}
      <p className="hint"><Link to={`../roadmap?task=${t._id}`}>Open this task on the roadmap</Link></p>
    </dialog>
  );
}
