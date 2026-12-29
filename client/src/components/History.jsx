import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import './History.css';
import { api, download, today } from '../api.js';
import Avatar from './Avatar.jsx';
import { Field, Loading, Problem, useAction } from './ui.jsx';

export const KINDS = [['task', 'Tasks'], ['team', 'Team'], ['defense', 'Defense'], ['files', 'Logs and files'], ['chapters', 'Chapters']];
const ICON = {
  task: 'M20 6 9 17l-5-5',
  team: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8M22 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8',
  defense: 'M12 3l9 4-9 4-9-4zM7 9v5c0 1.7 2.2 3 5 3s5-1.3 5-3V9',
  files: 'M5 5h14v15H5zM5 10h14M9 3v4M15 3v4',
  chapters: 'M4 4h6a2 2 0 0 1 2 2v14a2 2 0 0 0-2-2H4zM20 4h-6a2 2 0 0 0-2 2v14a2 2 0 0 1 2-2h6z',
};
const icon = (kind) => <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={ICON[kind]} /></svg>;

// Manila day of an entry, and the words for its heading.
const dayOf = (at) => new Date(at).toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' });
function dayTitle(d) {
  const t = today();
  const y = new Date(Date.parse(`${t}T00:00:00`) - 86_400_000).toLocaleDateString('en-CA');
  if (d === t) return 'Today';
  if (d === y) return 'Yesterday';
  return new Date(`${d}T00:00:00`).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: d.slice(0, 4) === t.slice(0, 4) ? undefined : 'numeric' });
}
const clock = (at) => new Date(at).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Manila' });

// A list of what happened, grouped by day, with filters and "Show more".
// base: the API address. linkTo(item): where an entry opens, if anywhere. onUndone(result): after an undo.
// mine: the "My activity" list across projects, filtered by project instead of person.
export default function HistoryFeed({ base, linkTo, onUndone, compact = false, filters = true, exportName, mine = false, limit }) {
  const [f, setF] = useState({ kind: '', person: '', project: '', from: '', to: '', q: '' });
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [more, setMore] = useState(false);
  const [extra, setExtra] = useState({ people: [], projects: [] });
  const params = useMemo(() => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries(f)) if (v) p.set(k, v);
    if (limit) p.set('limit', limit);
    return p;
  }, [f, limit]);

  const load = useCallback(() => {
    let live = true;
    setError('');
    api.get(`${base}?${params}`).then((r) => {
      if (!live) return;
      setData(r.items);
      setMore(r.more);
      setExtra((x) => ({ people: r.people || x.people, projects: r.projects || x.projects }));
    }).catch((e) => live && setError(e.message));
    return () => { live = false; };
  }, [base, params]);
  useEffect(load, [load]);

  const next = useAction(async () => {
    const p = new URLSearchParams(params);
    p.set('before', data.at(-1).id);
    const r = await api.get(`${base}?${p}`);
    setData([...data, ...r.items]);
    setMore(r.more);
  });
  const undo = useAction(async (_, item) => {
    const r = await api.post(`${base}/${item.id}/undo`);
    onUndone?.(r);
    load();
  });
  const csv = useAction(async () => {
    const p = new URLSearchParams(params);
    p.delete('limit');
    await download(`${base}/export.csv?${p}`, `${exportName || 'project'}-history.csv`, 'text/csv');
  });

  const groups = useMemo(() => {
    const out = [];
    for (const a of data || []) {
      const d = dayOf(a.at);
      if (out.at(-1)?.day !== d) out.push({ day: d, items: [] });
      out.at(-1).items.push(a);
    }
    return out;
  }, [data]);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const filtered = Object.entries(f).some(([, v]) => v);

  return (
    <div className={`history${compact ? ' compact' : ''}`}>
      {filters && <div className="history-filters" role="search" aria-label="Filter the history">
        <Field label="Type" value={f.kind} onChange={set('kind')}><option value="">Everything</option>{KINDS.map(([k, t]) => <option key={k} value={k}>{t}</option>)}</Field>
        {mine
          ? extra.projects.length > 1 && <Field label="Project" value={f.project} onChange={set('project')}><option value="">All my projects</option>{extra.projects.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}</Field>
          : extra.people.length > 1 && <Field label="Person" value={f.person} onChange={set('person')}><option value="">Everyone</option>{extra.people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Field>}
        <Field label="From" type="date" value={f.from} max={f.to || today()} onChange={set('from')} />
        <Field label="Until" type="date" value={f.to} min={f.from || undefined} max={today()} onChange={set('to')} />
        <Field label="Task name" type="search" value={f.q} placeholder="Search tasks" maxLength="60" onChange={set('q')} />
        <div className="history-filter-actions">
          {filtered && <button type="button" className="link" onClick={() => setF({ kind: '', person: '', project: '', from: '', to: '', q: '' })}>Clear filters</button>}
          {exportName && <button type="button" className="btn line small" disabled={!!csv.busy || !data?.length} onClick={() => csv.run()}>{csv.busy ? 'Preparing…' : 'Download CSV'}</button>}
        </div>
      </div>}
      <Problem onRetry={load}>{error || csv.error?.message}</Problem>
      <Problem>{undo.error?.message}</Problem>
      {!data && !error && <Loading />}
      {data?.length === 0 && <p className="hint history-empty">{filtered ? 'Nothing matches these filters.' : 'Nothing has happened here yet. Finished tasks, team changes, logs and the defense will show here.'}</p>}
      {groups.map((g) => (
        <section key={g.day} className="history-day" aria-labelledby={`day-${g.day}`}>
          <h3 id={`day-${g.day}`}>{dayTitle(g.day)}</h3>
          <ol>
            {g.items.map((a) => {
              const to = linkTo?.(a);
              const words = <><b>{a.who.name}</b> {a.text}</>;
              return (
                <li key={a.id} className={`is-${a.kind}${a.undone ? ' undone' : ''}`}>
                  <span className="history-who"><Avatar name={a.who.name} src={a.who.avatar} /><span className="history-kind">{icon(a.kind)}</span></span>
                  <div className="history-body">
                    <p>{to ? <Link to={to}>{words}</Link> : words}</p>
                    {mine && a.projectTitle && <p className="hint">{a.projectTitle}</p>}
                  </div>
                  <span className="history-side">
                    <time dateTime={a.at}>{clock(a.at)}</time>
                    {a.canUndo && onUndone && <button type="button" className="btn line small" disabled={!!undo.busy} onClick={() => undo.run(a.id, a)}>{undo.busy === a.id ? 'Undoing…' : 'Undo'}</button>}
                  </span>
                </li>
              );
            })}
          </ol>
        </section>
      ))}
      {more && !compact && <div className="history-more"><button type="button" className="btn line" disabled={!!next.busy} onClick={() => next.run()}>{next.busy ? 'Loading…' : 'Show older'}</button><Problem>{next.error?.message}</Problem></div>}
    </div>
  );
}
