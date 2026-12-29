import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, due, niceDate } from '../api.js';
import Comments from '../components/Comments.jsx';
import Contributions from '../components/Contributions.jsx';
import HistoryFeed from '../components/History.jsx';
import DefensePanel from '../components/DefensePanel.jsx';
import Recommendations from '../components/Recommendations.jsx';
import ChapterList from '../components/Chapters.jsx';
import { Bar, Check, Circle, Loading, Logo, Problem, Ring, useTitle } from '../components/ui.jsx';

const NAME_KEY = 'capstep:adviser-name';

function DefenseBrief({ d }) {
  return (
    <section className="panel">
      <h2>Defense</h2>
      <p><b>{niceDate(d.date)}</b>{d.time && ` · ${d.time}`}{d.room && ` · ${d.room}`}</p>
      {d.panel.length > 0 && <p className="hint">Panel: {d.panel.join(', ')}</p>}
      {d.summary ? <p>Panel average: <b>{d.summary.averagePoints}</b> ({d.summary.average}%). Decision of most panelists: <b>{d.summary.verdictLabel}</b>.</p> : <p className="hint">The scores show here after the team types in every panelist’s sheet.</p>}
    </section>
  );
}

// What the adviser sees through the secret link: read-only, plus comments on tasks.
// Instructors see the same page inside the app (staff), commenting with their account name.
export default function Adviser({ staff }) {
  const { token } = useParams();
  const base = staff ? staff.base : `/adviser/${token}`;
  const [project, setProject] = useState(null);
  const [logs, setLogs] = useState(null);
  const [error, setError] = useState('');
  const [tab, setTab] = useState(() => (new URLSearchParams(window.location.search).get('tab') === 'defense' ? 'defense' : new URLSearchParams(window.location.search).get('tab') === 'chapters' ? 'chapters' : 'roadmap'));
  const [name, setName] = useState(() => (staff ? 'staff' : localStorage.getItem(NAME_KEY) || ''));
  const [draft, setDraft] = useState(staff ? '' : name);
  const [editing, setEditing] = useState(!staff && !name);
  const [open, setOpen] = useState(null);
  const load = () => api.get(base).then((r) => setProject(r.project)).catch((e) => setError(e.message));
  useEffect(() => { load(); }, [base]);
  useEffect(() => { if (tab === 'logs' && !logs) api.get(`${base}/logs`).then((r) => setLogs(r.logs)).catch((e) => setError(e.message)); }, [tab]);
  useTitle(project ? `${project.title} (${staff ? 'instructor' : 'adviser'} view)` : staff ? 'Team' : 'Adviser view');
  const saveName = (e) => { e.preventDefault(); const n = draft.trim(); if (n.length < 2) return; localStorage.setItem(NAME_KEY, n); setName(n); setEditing(false); };

  if (error && !project) return staff ? <main className="page narrow"><Problem>{error}</Problem><Link to={staff.back}>Back to the section</Link></main> : <div className="adviser-page"><header className="adviser-top"><Logo /></header><main className="page narrow"><h1>Link not working</h1><Problem>{error}</Problem></main></div>;
  if (!project) return <Loading />;
  const p = project.progress;
  const titleOf = (id) => project.tasks.find((t) => t._id === id)?.title || '';
  const waiting = Object.values(project.comments).filter((c) => c.waiting).length;
  return (
    <div className={staff ? 'staff-view' : 'adviser-page'}>
      {!staff && <header className="adviser-top"><Logo /><span className="badge open">Adviser view · read only</span></header>}
      <main className="page">
        {staff && <p className="back-row"><Link to={staff.back}>‹ {staff.sectionName || 'Back to the section'}</Link><span className="badge open">Instructor view · read only</span></p>}
        <section className="adviser-hero panel">
          <Ring percent={p.percent} size={120} />
          <div>
            <p className="eyebrow">{project.typeTitle}{project.school ? ` · ${project.school}` : ''}</p>
            <h1>{project.title}</h1>
            <p>{p.doneTasks} of {p.totalTasks} tasks finished.{project.preOralDate ? ` Pre-oral: ${niceDate(project.preOralDate)}.` : ''}</p>
            <ul className="adviser-team">{project.people.map((x) => <li key={x.name}><b>{x.name}</b>{x.leader ? ' (leader)' : ''}{x.teamRole && <span className="chip">{x.teamRole}</span>}</li>)}</ul>
            <a className="btn line" href={`/api${base}/report.pdf`}>Download the PDF report</a>
          </div>
        </section>

        {!staff && <section className="panel adviser-name">
          {editing ? <form onSubmit={saveName}>
            <label htmlFor="adviser-name"><b>Your name</b> <span className="hint">It shows with your comments, so the team knows who wrote them. This browser remembers it.</span></label>
            <div className="row"><input id="adviser-name" autoComplete="name" maxLength="80" placeholder="For example: Dr. Maria Santos" value={draft} onChange={(e) => setDraft(e.target.value)} /><button className="btn small" disabled={draft.trim().length < 2}>Save name</button></div>
          </form> : <p>Commenting as <b>{name}</b>. <button className="link" onClick={() => setEditing(true)}>Change name</button></p>}
        </section>}

        <div className="adviser-tabs" role="tablist">
          <button role="tab" aria-selected={tab === 'roadmap'} className={tab === 'roadmap' ? 'on' : ''} onClick={() => setTab('roadmap')}>Roadmap and proof</button>
          <button role="tab" aria-selected={tab === 'logs'} className={tab === 'logs' ? 'on' : ''} onClick={() => setTab('logs')}>Daily log</button>
          {(staff || project.defense?.date) && <button role="tab" aria-selected={tab === 'defense'} className={tab === 'defense' ? 'on' : ''} onClick={() => setTab('defense')}>Defense</button>}
          {staff && <button role="tab" aria-selected={tab === 'chapters'} className={tab === 'chapters' ? 'on' : ''} onClick={() => setTab('chapters')}>Chapters</button>}
          {staff && <button role="tab" aria-selected={tab === 'history'} className={tab === 'history' ? 'on' : ''} onClick={() => setTab('history')}>History</button>}
          {project.people.length > 1 && <button role="tab" aria-selected={tab === 'contrib'} className={tab === 'contrib' ? 'on' : ''} onClick={() => setTab('contrib')}>Who did what</button>}
        </div>

        {tab === 'roadmap' && <>
          <p className="hint">Open a task to see the proof and leave a comment.{waiting ? ` Your comments on ${waiting} ${waiting === 1 ? 'task are' : 'tasks are'} waiting for the team's reply.` : ''}</p>
          {p.phases.map((phase) => (
            <section key={phase.key} className="panel adviser-phase">
              <div className="phase-title"><h2>{phase.title}</h2><span className={`badge ${phase.percent === 100 ? 'complete' : phase.unlocked ? 'open' : 'locked'}`}>{phase.done} of {phase.total} done</span></div>
              <div className="phase-progress"><Bar percent={phase.percent} label={`${phase.title} progress`} /><b>{phase.percent}%</b></div>
              <ul className="tasks">{project.tasks.filter((t) => t.phaseKey === phase.key).map((t) => {
                const c = project.comments[t._id];
                const d = due(t);
                const isOpen = open === t._id;
                return (
                  <li key={t._id} className={`task ${isOpen ? 'is-open' : ''}`}>
                    <button className="task-head" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : t._id)}>
                      {t.status === 'done' ? <Check /> : <Circle alert={t.status === 'needs_fix'} />}
                      <span>{t.title}<small className="assigned">
                        {t.assigneeName && <span className="who">{t.assigneeName}</span>}
                        {d && <span className={`due ${d.late ? 'late' : d.finished ? 'ok' : ''}`}>{d.finished ? (d.late ? 'Finished late' : 'On time') : d.late ? 'Late' : `Due ${niceDate(t.dueDate)}`}</span>}
                        {c && <span className={`talk ${c.waiting ? 'waiting' : ''}`}>{c.count} {c.count === 1 ? 'comment' : 'comments'}{c.waiting ? ', waiting for reply' : ''}</span>}
                      </small></span>
                      <b className={`state ${t.status}`}>{t.status === 'done' ? 'Done' : t.status === 'needs_fix' ? 'Needs a fix' : 'Not yet'}</b>
                    </button>
                    {isOpen && <div className="task-body">
                      <p><b>What the task asks:</b> {t.how}</p>
                      <p><b>Proof expected:</b> {t.proof}</p>
                      {t.status === 'done' && <p className="hint">Finished {niceDate(t.completedAt)}{t.completedByName ? ` by ${t.completedByName}` : ''}.{t.countedAnyway ? ' Counted by the student although the AI guide suggested changes.' : ''}</p>}
                      {t.note ? <div className="proof"><b>What the team wrote</b><p className="keep">{t.note}</p></div> : <p className="hint">No proof written yet.</p>}
                      {t.links.length > 0 && <ul className="proof-links">{t.links.map((l) => <li key={l}><a href={l} target="_blank" rel="noreferrer noopener">{l}</a></li>)}</ul>}
                      {t.images.length > 0 && <div className="shots">{t.images.map((id, i) => <a key={id} href={`/api${base}/images/${id}`} target="_blank" rel="noreferrer"><img src={`/api${base}/images/${id}`} alt={`Screenshot ${i + 1} for ${t.title}`} /></a>)}</div>}
                      <Comments
                        load={() => api.get(`${base}/tasks/${t._id}/comments`)}
                        send={(text) => api.post(`${base}/tasks/${t._id}/comments`, { name, text })}
                        onSent={load}
                        placeholder="Write feedback for the team"
                        disabledReason={name ? '' : 'Type your name above before you comment.'}
                      />
                    </div>}
                  </li>
                );
              })}</ul>
            </section>
          ))}
        </>}

        {tab === 'contrib' && <Contributions base={base} />}
        {tab === 'chapters' && staff && <ChapterList base={`${base}/chapters`} />}
        {tab === 'history' && staff && <section className="panel"><HistoryFeed base={`${base}/activity`} exportName={project.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50) || 'team'} /></section>}
        {tab === 'defense' && (staff ? <><DefensePanel base={`${base}/defense`} /><Recommendations base={`${base}/recommendations`} staff /></> : <DefenseBrief d={project.defense} />)}
        {tab === 'logs' && <section className="panel">
          <h2>Daily log</h2>
          {!logs && <Loading />}
          {logs?.length === 0 && <p className="hint">The team has not written any daily logs yet.</p>}
          <ul className="mini-logs">{logs?.map((l) => <li key={l._id}><b>{niceDate(l.date)} · {l.by}{l.hours ? ` · ${l.hours} h` : ''}</b>{l.task && <p className="hint">Task: {titleOf(l.task)}</p>}<p>{l.done}</p>{l.problem && <p>Problem: {l.problem}</p>}{l.next && <p>Next: {l.next}</p>}</li>)}</ul>
        </section>}
      </main>
    </div>
  );
}
