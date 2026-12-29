import { useEffect, useState } from 'react';
import './DefensePanel.css';
import { api, niceDate, today } from '../api.js';
import { ask, Loading, Problem, useAction } from './ui.jsx';

const DAY = 86_400_000;
const daysUntil = (d) => Math.round((Date.parse(d) - Date.parse(today())) / DAY);
const VERDICT_CLASS = { passed: 'ok', revisions: 'warn', redefense: 'bad' };
const clock = (t) => {
  if (!t) return '';
  const [h, m] = t.split(':').map(Number);
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
};
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const errorOf = (e) => e && (Object.values(e.fields || {})[0] || e.message);

function Verdict({ v, label }) {
  return <span className={`verdict ${VERDICT_CLASS[v]}`}><i aria-hidden="true">{v === 'passed' ? '✓' : v === 'revisions' ? '!' : '↺'}</i>{label}</span>;
}

// The date tile, time, room and panel.
function Slot({ s, big }) {
  const d = new Date(`${s.date}T00:00:00`);
  return (
    <div className={`slot${big ? ' big' : ''}`}>
      <div className="date-tile" aria-hidden="true"><span>{d.toLocaleDateString('en-US', { month: 'short' })}</span><b>{d.getDate()}</b><small>{d.toLocaleDateString('en-US', { weekday: 'short' })}</small></div>
      <div>
        <p className="slot-when">{niceDate(s.date)}{s.time && ` · ${clock(s.time)}`}</p>
        <p className="hint">{s.room || 'Room not set yet'}</p>
        {s.panel.length > 0 && <ul className="panel-chips" aria-label="Panel">{s.panel.map((n) => <li key={n}>{n}</li>)}</ul>}
      </div>
    </div>
  );
}

function ScheduleForm({ start, title, saveLabel, onSave, onCancel, busy, error }) {
  const [date, setDate] = useState(start?.date || '');
  const [time, setTime] = useState(start?.time || '');
  const [room, setRoom] = useState(start?.room || '');
  const [panel, setPanel] = useState(start?.panel?.length ? start.panel : ['']);
  const setOne = (i, v) => setPanel((list) => list.map((x, j) => (j === i ? v : x)));
  const submit = (e) => { e.preventDefault(); onSave({ date, time, room: room.trim(), panel: panel.map((n) => n.trim()).filter(Boolean) }); };
  return (
    <form className="d-form" onSubmit={submit}>
      <p className="label">{title}</p>
      <div className="d-grid">
        <label><span>Date</span><input type="date" required min={today()} value={date} onChange={(e) => setDate(e.target.value)} /></label>
        <label><span>Time (optional)</span><input type="time" value={time} onChange={(e) => setTime(e.target.value)} /></label>
        <label className="wide"><span>Room or link (optional)</span><input maxLength="80" placeholder="For example: Room 301 or AVR" value={room} onChange={(e) => setRoom(e.target.value)} /></label>
      </div>
      <fieldset className="d-panel">
        <legend>Panelists</legend>
        {panel.map((n, i) => (
          <div className="row" key={i}>
            <input aria-label={`Panelist ${i + 1}`} maxLength="80" placeholder="For example: Dr. Maria Santos" value={n} onChange={(e) => setOne(i, e.target.value)} />
            {panel.length > 1 && <button type="button" className="link" onClick={() => setPanel((list) => list.filter((_, j) => j !== i))} aria-label={`Remove panelist ${i + 1}`}>Remove</button>}
          </div>
        ))}
        {panel.length < 7 && <button type="button" className="link" onClick={() => setPanel((list) => [...list, ''])}>+ Add a panelist</button>}
      </fieldset>
      <Problem>{errorOf(error)}</Problem>
      <div className="row"><button className="btn" disabled={!!busy || !date}>{busy ? 'Saving…' : saveLabel}</button>{onCancel && <button type="button" className="btn line" onClick={onCancel}>Cancel</button>}</div>
    </form>
  );
}

function RubricForm({ rubric, onSave, onCancel, busy, error, defaults }) {
  const [rows, setRows] = useState(rubric.map(({ title, points }) => ({ title, points: String(points) })));
  const total = rows.reduce((s, r) => s + (Number(r.points) || 0), 0);
  const set = (i, k, v) => setRows((list) => list.map((r, j) => (j === i ? { ...r, [k]: v } : r)));
  const submit = (e) => { e.preventDefault(); onSave(rows.map((r) => ({ title: r.title.trim(), points: Number(r.points) }))); };
  return (
    <form className="d-form" onSubmit={submit}>
      <table className="rubric edit">
        <thead><tr><th scope="col">Part</th><th scope="col">Points</th><th><span className="sr-only">Remove</span></th></tr></thead>
        <tbody>{rows.map((r, i) => (
          <tr key={i}>
            <td><input aria-label={`Part ${i + 1} name`} maxLength="80" value={r.title} onChange={(e) => set(i, 'title', e.target.value)} /></td>
            <td><input aria-label={`Part ${i + 1} points`} type="number" min="1" max="100" inputMode="numeric" value={r.points} onChange={(e) => set(i, 'points', e.target.value)} /></td>
            <td>{rows.length > 1 && <button type="button" className="link" onClick={() => setRows((list) => list.filter((_, j) => j !== i))} aria-label={`Remove ${r.title || `part ${i + 1}`}`}>Remove</button>}</td>
          </tr>
        ))}</tbody>
        <tfoot><tr><th scope="row">Total</th><td><b>{total}</b></td><td /></tr></tfoot>
      </table>
      <div className="row">
        {rows.length < 10 && <button type="button" className="link" onClick={() => setRows((list) => [...list, { title: '', points: '10' }])}>+ Add a part</button>}
        <button type="button" className="link" onClick={() => setRows(defaults.map(({ title, points }) => ({ title, points: String(points) })))}>Use the ready-made sheet</button>
      </div>
      <Problem>{errorOf(error)}</Problem>
      <div className="row"><button className="btn" disabled={!!busy}>{busy ? 'Saving…' : 'Save score sheet'}</button><button type="button" className="btn line" onClick={onCancel}>Cancel</button></div>
    </form>
  );
}

// The leader types one panelist's paper sheet.
function SheetForm({ d, panelist, sheet, onSave, onCancel, busy, error }) {
  const [scores, setScores] = useState(d.rubric.map((_, i) => (sheet ? String(sheet.scores[i]) : '')));
  const [verdict, setVerdict] = useState(sheet?.verdict || '');
  const [revisions, setRevisions] = useState(sheet?.revisions.join('\n') || '');
  const total = scores.reduce((s, x) => s + (Number(x) || 0), 0);
  const submit = (e) => {
    e.preventDefault();
    onSave({ panelist, scores: scores.map(Number), verdict, revisions: revisions.split('\n').map((x) => x.trim()).filter(Boolean) });
  };
  return (
    <form className="d-form sheet-form" onSubmit={submit}>
      <p className="label">Score sheet of {panelist}</p>
      <table className="rubric">
        <thead><tr><th scope="col">Part</th><th scope="col">Score</th></tr></thead>
        <tbody>{d.rubric.map((c, i) => (
          <tr key={c.title + i}>
            <th scope="row">{c.title}</th>
            <td><span className="of"><input aria-label={`${c.title}, out of ${c.points}`} type="number" min="0" max={c.points} step="0.5" required inputMode="decimal" value={scores[i]} aria-invalid={Number(scores[i]) > c.points || undefined} onChange={(e) => setScores((list) => list.map((x, j) => (j === i ? e.target.value : x)))} /> <small>of {c.points}</small></span></td>
          </tr>
        ))}</tbody>
        <tfoot><tr><th scope="row">Total</th><td><b>{Math.round(total * 10) / 10}</b> <small>of {d.max}</small></td></tr></tfoot>
      </table>
      <fieldset className="verdict-pick">
        <legend>Decision</legend>
        {Object.entries(d.verdicts).map(([v, label]) => <label key={v} className={verdict === v ? 'on' : ''}><input type="radio" name="verdict" value={v} required checked={verdict === v} onChange={() => setVerdict(v)} />{label}</label>)}
      </fieldset>
      <label className="d-area"><span>Revisions asked (one per line, optional)</span><textarea rows="4" maxLength="4800" placeholder={'For example:\nAdd a way to cancel a booking.\nExplain how you chose the respondents.'} value={revisions} onChange={(e) => setRevisions(e.target.value)} /></label>
      <Problem>{errorOf(error)}</Problem>
      <div className="row"><button className="btn" disabled={!!busy}>{busy ? 'Saving…' : 'Save scores'}</button><button type="button" className="btn line" onClick={onCancel}>Cancel</button></div>
    </form>
  );
}

function Result({ d }) {
  const s = d.summary;
  return (
    <div className="d-result">
      <div className="d-score">
        <p className="eyebrow">Panel average</p>
        <p className="big-num"><b>{s.averagePoints}</b><span>of {d.max}</span></p>
        <Verdict v={s.verdict} label={s.verdictLabel} />
        <p className="hint">Decision of most panelists. {['passed', 'revisions', 'redefense'].filter((v) => s.count[v]).map((v) => `${d.verdicts[v]}: ${s.count[v]}`).join(' · ')}</p>
      </div>
      <ul className="d-parts" aria-label="Average score by part">
        {d.rubric.map((c, i) => {
          const pct = c.points ? (s.byPart[i] / c.points) * 100 : 0;
          return (
            <li key={c.title + i}>
              <span className="d-part-name">{c.title}</span>
              <span className="d-track" role="img" aria-label={`${c.title}: ${s.byPart[i]} of ${c.points}`}><span style={{ width: `${pct}%` }} /></span>
              <span className="d-part-num"><b>{s.byPart[i]}</b> / {c.points}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

// Defense schedule, score sheet and scores. base is the API path, such as /projects/:id/defense.
// The leader types in scores; an instructor sets the schedule; teammates read.
export default function DefensePanel({ base, phases, onTasksAdded }) {
  const [d, setD] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [editing, setEditing] = useState(''); // 'schedule', 'rubric', or a panelist's name
  const [phase, setPhase] = useState(phases?.at(-1)?.key || '');
  const [notice, setNotice] = useState('');
  useEffect(() => { api.get(base).then((r) => setD(r.defense)).catch((e) => setLoadError(e.message)); }, [base]);
  const { run, busy, error, setError } = useAction(async (name, fn) => {
    const r = await fn();
    setD(r.defense);
    setEditing('');
    return r;
  });
  const open = (what) => { setError(null); setNotice(''); setEditing(what); };

  if (loadError) return <Problem>{loadError}</Problem>;
  if (!d) return <Loading />;
  const leader = d.role === 'leader';
  const instructor = d.role === 'instructor';
  const canSchedule = leader || instructor;
  const proposeOnly = leader && d.inSection;
  const left = d.date ? daysUntil(d.date) : null;
  const sheetOf = (n) => d.sheets.find((s) => s.panelist.toLowerCase() === n.toLowerCase());
  const pending = d.summary?.pending || 0;

  return (
    <div className="defense">
      <section className="panel d-schedule" aria-labelledby="d-when">
        <div className="panel-head">
          <h2 id="d-when">Schedule</h2>
          {d.date && <span className={`badge ${left < 0 ? 'locked' : left <= 7 ? 'open' : 'complete'}`}>{left < 0 ? 'Done' : left === 0 ? 'Today' : left === 1 ? 'Tomorrow' : `In ${left} days`}</span>}
        </div>
        {editing === 'schedule' ? (
          <ScheduleForm start={d.proposal && proposeOnly ? d.proposal : d.date ? d : d.proposal} title={proposeOnly ? 'Propose a schedule to your instructor' : 'Defense schedule'} saveLabel={proposeOnly ? 'Send proposal' : 'Save schedule'} busy={busy === 'schedule'} error={error}
            onSave={(body) => run('schedule', () => api.put(`${base}/schedule`, body))} onCancel={() => setEditing('')} />
        ) : (
          <>
            {d.date ? <Slot s={d} big /> : <p className="d-empty">{instructor ? 'No schedule yet. Set the date, room and panel for this team.' : d.inSection ? 'Your instructor has not set the defense schedule yet.' : 'No schedule yet.'}</p>}
            {d.date && <p className="hint">{d.setBy === 'instructor' ? 'Set by the instructor.' : 'Set by the team leader.'}</p>}
            {d.proposal && (
              <div className="proposal">
                <p className="label">{instructor ? 'The team proposes' : 'Proposal waiting for the instructor'}</p>
                <Slot s={d.proposal} />
                <Problem>{busy === 'proposal' && errorOf(error)}</Problem>
                {instructor && <div className="row"><button className="btn" disabled={!!busy} onClick={() => run('proposal', () => api.post(`${base}/proposal/accept`))}>Accept</button><button className="btn line" disabled={!!busy} onClick={async () => { if (await ask('Turn down this proposal? The team can send another one.', { yes: 'Turn down' })) run('proposal', () => api.del(`${base}/proposal`)); }}>Turn down</button></div>}
                {leader && <button className="link" disabled={!!busy} onClick={() => run('proposal', () => api.del(`${base}/proposal`))}>Take back the proposal</button>}
              </div>
            )}
            {canSchedule && <div className="row"><button className="btn line" onClick={() => open('schedule')}>{proposeOnly ? (d.proposal ? 'Change the proposal' : d.date ? 'Propose a new schedule' : 'Propose a schedule') : d.date ? 'Change schedule' : 'Set the schedule'}</button></div>}
            {proposeOnly && !d.proposal && <p className="hint">Your team is in a class section, so the instructor sets the official schedule. You can send a proposal.</p>}
          </>
        )}
      </section>

      <section className="panel" aria-labelledby="d-rubric">
        <div className="panel-head"><h2 id="d-rubric">Score sheet</h2><span className="hint">{d.max} points</span></div>
        {editing === 'rubric' ? (
          <RubricForm rubric={d.rubric} defaults={DEFAULTS} busy={busy === 'rubric'} error={error} onSave={(rubric) => run('rubric', () => api.put(`${base}/rubric`, { rubric }))} onCancel={() => setEditing('')} />
        ) : (
          <>
            <table className="rubric">
              <thead><tr><th scope="col">Part</th><th scope="col">Points</th></tr></thead>
              <tbody>{d.rubric.map((c, i) => <tr key={c.title + i}><th scope="row">{c.title}</th><td>{c.points}</td></tr>)}</tbody>
            </table>
            {canSchedule && (d.entered ? <p className="hint">The parts are locked because scores are already typed in.</p> : <button className="link" onClick={() => open('rubric')}>Change the parts</button>)}
          </>
        )}
      </section>

      <section className="panel d-scores" aria-labelledby="d-scores">
        <div className="panel-head"><h2 id="d-scores">Panel scores</h2>{d.panel.length > 0 && <span className="hint">{d.entered} of {d.panel.length} sheets in</span>}</div>
        {!d.panel.length && <p className="d-empty">Add the panelists to the schedule first. Then {leader ? 'you can type in each panelist\u2019s scores from the paper sheet.' : 'the team leader types in their scores after the defense.'}</p>}
        {d.panel.length > 0 && !d.summary && !leader && <p className="d-empty">Scores show here after the team leader types in the sheets of all {plural(d.panel.length, 'panelist', 'panelists')}. {d.entered ? `${d.entered} of ${d.panel.length} so far.` : ''}</p>}
        {d.summary && <Result d={d} />}
        {d.panel.length > 0 && (leader || d.sheets.length > 0) && (
          <ul className="sheets">
            {d.panel.map((n) => {
              const s = sheetOf(n);
              if (editing === n) return <li key={n}><SheetForm d={d} panelist={n} sheet={s} busy={busy === 'sheet'} error={error} onSave={(body) => run('sheet', () => api.put(`${base}/sheets`, body))} onCancel={() => setEditing('')} /></li>;
              return (
                <li key={n} className="sheet-row">
                  <div><b>{n}</b>{s ? <p className="hint">{s.total} of {d.max} points · {s.percent}%</p> : <p className="hint">Not typed in yet</p>}</div>
                  {s && <Verdict v={s.verdict} label={s.verdictLabel} />}
                  {leader && <div className="row">
                    <button className="link" onClick={() => open(n)}>{s ? 'Edit' : 'Type in scores'}</button>
                    {s && <button className="link" disabled={!!busy} onClick={async () => { if (await ask(`Delete the scores of ${n}? You can type them in again.`, { yes: 'Delete', danger: true })) run('del', () => api.del(`${base}/sheets/${s.id}`)); }}>Delete</button>}
                  </div>}
                </li>
              );
            })}
          </ul>
        )}
        {busy === 'del' || (error && !editing) ? <Problem>{errorOf(error)}</Problem> : null}
      </section>

      {d.sheets.some((s) => s.revisions.length) && (
        <section className="panel" aria-labelledby="d-revs">
          <div className="panel-head"><h2 id="d-revs">Revisions asked</h2><span className="hint">{plural(d.summary?.revisions || 0, 'item', 'items')}</span></div>
          {d.sheets.filter((s) => s.revisions.length).map((s) => (
            <div key={s.id} className="rev-group">
              <p className="label">{s.panelist}</p>
              <ul className="rev-list">{s.revisions.map((t, i) => <li key={i} className={i < s.added ? 'added' : ''}>{t}{i < s.added && <span className="chip">Task added</span>}</li>)}</ul>
            </div>
          ))}
          {leader && pending > 0 && (
            <div className="rev-add">
              <label><span>Add to phase</span><select value={phase} onChange={(e) => setPhase(e.target.value)}>{phases.map((p) => <option key={p.key} value={p.key}>{p.title}</option>)}</select></label>
              <button className="btn" disabled={!!busy || !phase} onClick={async () => {
                const r = await run('revs', () => api.post(`${base}/revisions`, { phaseKey: phase }));
                if (r) { setNotice(`${plural(r.added, 'revision was', 'revisions were')} added to the roadmap.`); onTasksAdded?.(); }
              }}>{busy === 'revs' ? 'Adding…' : `Add ${plural(pending, 'revision', 'revisions')} as tasks`}</button>
            </div>
          )}
          <p role="status" className="hint">{notice}</p>
        </section>
      )}
    </div>
  );
}

const DEFAULTS = [
  { title: 'Problem and objectives', points: 15 },
  { title: 'Review of related systems', points: 10 },
  { title: 'System design and method', points: 20 },
  { title: 'System demo', points: 30 },
  { title: 'Presentation and documents', points: 15 },
  { title: 'Answers to questions', points: 10 },
];
