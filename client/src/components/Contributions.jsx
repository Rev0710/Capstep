import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import './Contributions.css';
import { api } from '../api.js';
import Avatar from './Avatar.jsx';
import { Problem } from './ui.jsx';

const RANGES = [['all', 'All time'], ['30', '30 days'], ['7', '7 days']];
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

// Who did what. base is the API path of the project: /projects/:id, /adviser/:token or the instructor's path.
// One stacked bar per person: its length is the tasks they finished, its parts are the phases.
export default function Contributions({ base, meId, compact = false, teamLink }) {
  const [days, setDays] = useState('all');
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [table, setTable] = useState(false);
  useEffect(() => {
    let live = true;
    setError('');
    api.get(`${base}/contributions?days=${compact ? 'all' : days}`).then((r) => live && setData(r)).catch((e) => live && setError(e.message));
    return () => { live = false; };
  }, [base, days, compact]);

  if (error) return <section className="panel contrib"><h2>Who did what</h2><Problem>{error}</Problem></section>;
  if (!data) return <section className="panel contrib" aria-busy="true"><h2>Who did what</h2><div className="contrib-skeleton" /></section>;

  const people = [...data.people].sort((a, b) => b.tasks - a.tasks || b.hours - a.hours || a.name.localeCompare(b.name));
  const max = Math.max(1, ...people.map((p) => p.tasks));
  const used = data.phases.filter((ph) => people.some((p) => p.byPhase[ph.key]));
  const phaseIndex = Object.fromEntries(data.phases.map((ph, i) => [ph.key, i]));
  const range = RANGES.find(([v]) => v === data.days)[1].toLowerCase();
  const who = (p) => (p.id === meId ? `${p.name} (you)` : p.name);

  if (compact) {
    return (
      <section className="panel contrib compact">
        <div className="panel-head"><h2>Who did what</h2>{teamLink && <Link to={teamLink}>See details</Link>}</div>
        <ul className="contrib-mini">
          {people.map((p) => (
            <li key={p.id}>
              <span className="who">{who(p)}</span>
              <span className="c-track" aria-hidden="true"><span className="c-fill" style={{ width: `${(p.tasks / max) * 100}%` }} /></span>
              <span className="num">{plural(p.tasks, 'task', 'tasks')}</span>
            </li>
          ))}
        </ul>
      </section>
    );
  }

  return (
    <section className="panel contrib" aria-labelledby="contrib-title">
      <div className="contrib-head">
        <div><h2 id="contrib-title">Who did what</h2>
          <p className="hint">{plural(data.totals.tasks, 'task', 'tasks')} finished and {plural(data.totals.hours, 'hour', 'hours')} logged, {range === 'all time' ? 'since the start' : `in the last ${range}`}.</p></div>
        <div className="seg" role="radiogroup" aria-label="Time range">
          {RANGES.map(([v, l]) => <label key={v}><input type="radio" name="contrib-range" value={v} checked={days === v} onChange={() => setDays(v)} />{l}</label>)}
        </div>
      </div>

      {used.length > 0 && (
        <ul className="contrib-legend" aria-label="Phases">
          {used.map((ph) => <li key={ph.key}><span className={`sw p${phaseIndex[ph.key] % 6}`} />{ph.title}</li>)}
        </ul>
      )}

      {table ? (
        <div className="scroll">
          <table className="contrib-table">
            <thead><tr><th scope="col">Name</th><th scope="col">Tasks</th><th scope="col">Share</th>{used.map((ph) => <th key={ph.key} scope="col">{ph.title}</th>)}<th scope="col">On time</th><th scope="col">Hours</th></tr></thead>
            <tbody>{people.map((p) => (
              <tr key={p.id}><th scope="row">{who(p)}</th><td>{p.tasks}</td><td>{p.share}%</td>{used.map((ph) => <td key={ph.key}>{p.byPhase[ph.key] || 0}</td>)}<td>{p.dated ? `${p.onTime} of ${p.dated}` : '–'}</td><td>{p.hours}</td></tr>
            ))}</tbody>
          </table>
        </div>
      ) : (
        <ul className="contrib-rows">
          {people.map((p) => {
            const rate = p.dated ? Math.round((p.onTime / p.dated) * 100) : null;
            return (
              <li key={p.id}>
                <div className="c-person">
                  <Avatar name={p.name} src={p.avatar} className="tiny" />
                  <div><b>{who(p)}</b><span className="hint">{p.leader ? 'Leader' : p.current ? (p.role || 'Member') : 'Left the project'}{p.leader && p.role ? ` · ${p.role}` : ''}</span></div>
                </div>
                <div className="c-bar" role="img" aria-label={`${p.name} finished ${plural(p.tasks, 'task', 'tasks')}, ${p.share}% of the team's${p.tasks ? `: ${used.filter((ph) => p.byPhase[ph.key]).map((ph) => `${ph.title} ${p.byPhase[ph.key]}`).join(', ')}` : ''}.`}>
                  <span className="c-track">
                    <span className="c-stack" style={{ width: `${(p.tasks / max) * 100}%` }}>
                      {used.filter((ph) => p.byPhase[ph.key]).map((ph) => (
                        <span key={ph.key} className={`c-seg p${phaseIndex[ph.key] % 6}`} style={{ flexGrow: p.byPhase[ph.key] }} data-tip={`${ph.title}: ${plural(p.byPhase[ph.key], 'task', 'tasks')}`} />
                      ))}
                    </span>
                  </span>
                  <span className="c-value"><b>{p.tasks}</b> {p.tasks === 1 ? 'task' : 'tasks'} · {p.share}%</span>
                </div>
                <dl className="c-stats">
                  <div><dt>Hours</dt><dd>{p.hours}</dd></div>
                  <div><dt>On time</dt><dd>{rate === null ? <span className="hint">No due dates</span> : <>{p.onTime} of {p.dated} <small className={rate >= 80 ? 'good' : rate >= 50 ? 'mid' : 'low'}>{rate}%</small></>}</dd></div>
                </dl>
              </li>
            );
          })}
        </ul>
      )}

      <div className="contrib-foot">
        <p className="hint">Tasks count for the person who finished them. On time counts tasks the leader gave them with a due date; a task still open after its due date counts as not on time.</p>
        <button className="link" onClick={() => setTable((t) => !t)}>{table ? 'Show as a chart' : 'Show as a table'}</button>
      </div>
    </section>
  );
}
