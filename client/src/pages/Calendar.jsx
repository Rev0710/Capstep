import { useMemo, useState } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import { due, niceDate, today } from '../api.js';

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const iso = (d) => d.toLocaleDateString('en-CA');
const monthName = (y, m) => new Date(y, m, 1).toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
const initials = (name) => name.split(' ').filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase();

// Due dates of assigned tasks and the pre-oral date, as a month grid (wide screens) or a list (phones).
export default function Calendar() {
  const { project } = useOutletContext();
  const now = today();
  const [view, setView] = useState(() => ({ y: Number(now.slice(0, 4)), m: Number(now.slice(5, 7)) - 1 }));
  const [picked, setPicked] = useState(now);
  const [mine, setMine] = useState(false);
  const team = project.people.length > 1;

  // Everything that has a date, grouped by day.
  const events = useMemo(() => {
    const list = project.tasks
      .filter((t) => t.dueDate && (!mine || t.assignee === project.me.id))
      .map((t) => {
        const d = due(t);
        const state = t.status === 'done' ? (d.late ? 'done-late' : 'done') : d.late ? 'late' : d.days <= 2 ? 'soon' : 'open';
        return { key: t._id, date: t.dueDate, kind: 'task', task: t, state, who: t.assignee === project.me.id ? 'You' : t.assigneeName };
      });
    // Chapter deadlines (not assigned to one person, so hidden when showing only my tasks).
    if (!mine) for (const c of project.chapters || []) {
      if (!c.due) continue;
      const d = due({ dueDate: c.due, status: c.status === 'approved' ? 'done' : 'open' });
      const state = c.status === 'approved' ? 'done' : d.late ? 'late' : d.days <= 2 ? 'soon' : 'open';
      list.push({ key: `ch-${c._id}`, date: c.due, kind: 'chapter', chapter: c, state });
    }
    if (project.preOralDate) list.push({ key: 'preoral', date: project.preOralDate, kind: 'preoral' });
    const byDay = {};
    for (const e of list) (byDay[e.date] ||= []).push(e);
    for (const day of Object.values(byDay)) day.sort((a, b) => (a.kind === 'preoral' ? -1 : b.kind === 'preoral' ? 1 : titleOf(a).localeCompare(titleOf(b))));
    return { list, byDay };
  }, [project, mine]);

  // Six weeks always, so the grid does not jump in height between months.
  const first = new Date(view.y, view.m, 1);
  const start = new Date(view.y, view.m, 1 - first.getDay());
  const days = Array.from({ length: 42 }, (_, i) => iso(new Date(start.getFullYear(), start.getMonth(), start.getDate() + i)));
  const inMonth = (d) => Number(d.slice(5, 7)) - 1 === view.m;
  const shift = (n) => setView(({ y, m }) => { const d = new Date(y, m + n, 1); return { y: d.getFullYear(), m: d.getMonth() }; });
  const thisMonth = events.list.filter((e) => e.kind !== 'preoral' && inMonth(e.date) && e.date.slice(0, 4) === String(view.y)).length;

  const late = events.list.filter((e) => e.state === 'late').sort((a, b) => a.date.localeCompare(b.date));
  const upcoming = events.list.filter((e) => e.date >= now && e.state !== 'late' && !e.state?.startsWith('done')).sort((a, b) => a.date.localeCompare(b.date));
  const noDates = !project.tasks.some((t) => t.dueDate);

  return (
    <main className="page">
      <div className="head">
        <div><p className="eyebrow">{late.length ? `${late.length} late · ` : ''}{upcoming.filter((e) => e.kind !== 'preoral').length} coming up</p><h1>Calendar</h1></div>
        {team && <label className="mine-toggle"><input type="checkbox" checked={mine} onChange={(e) => setMine(e.target.checked)} /> Only tasks assigned to me</label>}
      </div>

      {noDates && <p className="tip">No task has a due date yet. {project.me.role === 'owner' && team ? 'Open a task on the ' : 'The team leader assigns tasks with due dates on the '}<Link to="../roadmap">Roadmap</Link>{project.me.role === 'owner' && team ? ' to assign it with a due date.' : '.'}{!project.preOralDate && <> Add your pre-oral date in <Link to="../details">Details</Link>.</>}</p>}

      <ul className="cal-legend" aria-label="Colors">
        <li className="preoral">Pre-oral</li><li className="late">Late</li><li className="soon">Due in 2 days</li><li className="open">Upcoming</li><li className="done">Done</li>{(project.chapters || []).some((c) => c.due) && <li className="chapter">📘 Chapter deadline</li>}
      </ul>

      {/* Wide screens: month grid */}
      <section className="panel cal-month">
        <div className="cal-nav">
          <button className="btn line small" onClick={() => shift(-1)} aria-label="Previous month">‹</button>
          <h2 aria-live="polite">{monthName(view.y, view.m)}</h2>
          <button className="btn line small" onClick={() => shift(1)} aria-label="Next month">›</button>
          <button className="link" onClick={() => { setView({ y: Number(now.slice(0, 4)), m: Number(now.slice(5, 7)) - 1 }); setPicked(now); }}>Today</button>
          <span className="hint">{thisMonth} {thisMonth === 1 ? 'due date' : 'due dates'} this month</span>
        </div>
        <div className="cal-grid" role="grid" aria-label={monthName(view.y, view.m)}>
          {WEEKDAYS.map((w) => <div key={w} className="cal-wd" role="columnheader">{w}</div>)}
          {days.map((d) => {
            const list = events.byDay[d] || [];
            const cls = ['cal-day', inMonth(d) ? '' : 'other', d === now ? 'today' : '', d === picked ? 'picked' : '', list.some((e) => e.kind === 'preoral') ? 'has-preoral' : ''].join(' ');
            return (
              <div key={d} className={cls} role="gridcell">
                <button className="cal-date" onClick={() => setPicked(d)} aria-label={`${niceDate(d)}, ${list.length} ${list.length === 1 ? 'item' : 'items'}`}>{Number(d.slice(8))}</button>
                {list.slice(0, 3).map((e) => <Event key={e.key} e={e} compact team={team} />)}
                {list.length > 3 && <button className="cal-more" onClick={() => setPicked(d)}>+{list.length - 3} more</button>}
              </div>
            );
          })}
        </div>
        <div className="cal-picked">
          <h3>{niceDate(picked)}{picked === now ? ' (today)' : ''}</h3>
          {(events.byDay[picked] || []).length === 0 ? <p className="hint">Nothing due on this day.</p>
            : <ul className="cal-list-items">{events.byDay[picked].map((e) => <li key={e.key}><Event e={e} team={team} /></li>)}</ul>}
        </div>
      </section>

      {/* Phones: a simple list */}
      <section className="cal-phone">
        {late.length > 0 && <div className="panel"><h2>Late</h2><ul className="cal-list-items">{late.map((e) => <li key={e.key}><Event e={e} team={team} withDate /></li>)}</ul></div>}
        <div className="panel"><h2>Coming up</h2>
          {upcoming.length === 0 ? <p className="hint">Nothing coming up.</p>
            : <ul className="cal-list-items">{upcoming.map((e) => <li key={e.key}><Event e={e} team={team} withDate /></li>)}</ul>}
        </div>
      </section>
    </main>
  );
}

const titleOf = (e) => (e.kind === 'chapter' ? e.chapter.title : e.task.title);
function Event({ e, compact, team, withDate }) {
  if (e.kind === 'chapter') {
    const label = { late: 'Late', soon: 'Due soon', open: 'Upcoming', done: 'Approved' }[e.state];
    return (
      <Link className={`cal-event chapter ${e.state}${compact ? ' compact' : ''}`} to="../chapters" title={`Chapter: ${e.chapter.title} · ${label}`}>
        {withDate && <time>{niceDate(e.date)}</time>}
        <b>{compact ? '' : 'Chapter: '}{e.chapter.title}</b>
        {!compact && <small>Chapter deadline · {label}</small>}
      </Link>
    );
  }
  if (e.kind === 'preoral') return <span className={`cal-event preoral${compact ? ' compact' : ''}`}>{withDate && <time>{niceDate(e.date)}</time>}<b>Pre-oral defense</b></span>;
  const label = { late: 'Late', soon: 'Due soon', open: 'Upcoming', done: 'Done', 'done-late': 'Done late' }[e.state];
  return (
    <Link className={`cal-event ${e.state}${compact ? ' compact' : ''}`} to={`../roadmap?task=${e.task._id}`} title={`${e.task.title}${team ? ` · ${e.who}` : ''} · ${label}`}>
      {withDate && <time>{niceDate(e.date)}</time>}
      <b>{e.task.title}</b>
      {!compact && <small>{team ? `${e.who} · ` : ''}{label}</small>}
      {compact && team && <small className="cal-who" aria-hidden="true">{e.who === 'You' ? 'You' : initials(e.who)}</small>}
    </Link>
  );
}
