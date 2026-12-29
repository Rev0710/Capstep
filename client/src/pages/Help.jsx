import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useSession } from '../session.jsx';
import { startTour } from '../components/Tour.jsx';
import '../components/Tour.css';
import { api, shrinkImage } from '../api.js';
import { Confirm, Field, Loading, Problem, useAction, useTitle } from '../components/ui.jsx';

const MAX_SHOTS = 3;
const STATUS = { open: 'Waiting', in_progress: 'In progress', resolved: 'Resolved' };
const when = (d) => new Date(d).toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });

// Some problems have a faster answer than waiting for an admin.
const TIPS = {
  forgot_password: <>You are logged in, so you can choose a new password yourself on the <Link to="/account">Account page</Link>. If you are logged out, use <b>Forgot your password?</b> on the login page.</>,
  change_name: <>You can change your name yourself on the <Link to="/account">Account page</Link>.</>,
  change_email: <>Write your new Gmail address in the details. An admin will check that it is really you before changing it.</>,
  join_team: <>Ask the project owner for a new join code. Codes stop working when the owner replaces them or turns joining off.</>,
  upload: <>Screenshots must be pictures (JPG or PNG). Capstep makes them smaller for you. Add the picture that fails here, if you can.</>,
};

export default function Help() {
  useTitle('Technical report');
  const [data, setData] = useState(null);
  const [loadError, setLoadError] = useState('');
  const load = useCallback(() => {
    setLoadError('');
    return api.get('/reports').then((r) => {
      setData(r);
      // Opening this page means the student read the replies.
      if (r.reports.some((x) => !x.replySeen)) api.post('/reports/seen').then(() => window.dispatchEvent(new Event('capstep:reports-seen'))).catch(() => {});
    }).catch((e) => setLoadError(e.message));
  }, []);
  useEffect(() => { load(); }, [load]);

  return (
    <main className="page">
      <div className="head"><div><p className="eyebrow">Help and support</p><h1>Technical report</h1><p className="lead">Something is not working? Tell the Capstep admins. Add a screenshot so they can see what you see.</p></div></div>
      <GuidedTours />
      <Problem onRetry={load}>{loadError}</Problem>
      {!data && !loadError && <Loading />}
      {data && <div className="columns help-columns">
        <ReportForm groups={data.groups} waiting={data.reports.filter((r) => r.status !== 'resolved').length} onSent={load} />
        <MyReports reports={data.reports} onChange={load} />
      </div>}
    </main>
  );
}

function ReportForm({ groups, waiting, onSent }) {
  const blank = { type: '', subject: '', details: '' };
  const [f, setF] = useState(blank);
  const [shots, setShots] = useState([]); // { blob, url }
  const [sent, setSent] = useState('');
  const picker = useRef(null);
  useEffect(() => () => shots.forEach((s) => URL.revokeObjectURL(s.url)), [shots]);
  const set = (k) => (e) => { setSent(''); setF({ ...f, [k]: e.target.value }); };

  const add = useAction(async (file) => {
    const blob = await shrinkImage(file);
    setShots((old) => [...old, { blob, url: URL.createObjectURL(blob) }]);
  });
  const send = useAction(async () => {
    const { report } = await api.post('/reports', f);
    let failed = 0;
    for (const s of shots) { try { await api.post(`/reports/${report.id}/images`, s.blob); } catch { failed += 1; } }
    setF(blank);
    setShots([]);
    setSent(failed ? `Your report is sent, but ${failed} ${failed === 1 ? 'screenshot' : 'screenshots'} did not upload. You can describe it in a new report.` : 'Your report is sent. An admin will answer here, under My reports.');
    await onSent();
  });
  const e = send.error?.fields || {};
  const full = waiting >= 5;

  return (
    <form className="panel report-form" onSubmit={(ev) => { ev.preventDefault(); send.run('send'); }} noValidate>
      <h2>Report a problem</h2>
      {full && <p className="notice">You have 5 reports waiting. Please wait for an admin to answer them before you send another.</p>}
      <fieldset className="issue-pick" aria-describedby={e.type ? 'type-error' : undefined}>
        <legend>What kind of problem is it?</legend>
        {groups.map((g) => (
          <div key={g.title} className="issue-group">
            <p className="issue-group-title">{g.title}</p>
            <div className="issue-options">{g.types.map((t) => (
              <label key={t.key} className={`issue-option${f.type === t.key ? ' on' : ''}`}>
                <input type="radio" name="type" value={t.key} checked={f.type === t.key} onChange={set('type')} />
                <span>{t.label}</span>
              </label>
            ))}</div>
          </div>
        ))}
        {e.type && <p className="field-error" id="type-error">{e.type}</p>}
      </fieldset>
      {TIPS[f.type] && <p className="tip anim-in"><b>Tip:</b> {TIPS[f.type]}</p>}
      <Field label="Short title" maxLength="120" placeholder="For example: PDF download stops" value={f.subject} onChange={set('subject')} error={e.subject} />
      <Field label="What happened?" area rows="5" maxLength="2000" hint="What did you do, what did you expect, and what happened instead?" value={f.details} onChange={set('details')} error={e.details} />
      <div>
        <p className="label">Screenshots (optional, up to {MAX_SHOTS})</p>
        <div className="shots">
          {shots.map((s, i) => <figure key={s.url}><img src={s.url} alt={`Screenshot ${i + 1} to send`} /><button type="button" className="link" onClick={() => setShots(shots.filter((x) => x !== s))}>Remove</button></figure>)}
          {shots.length < MAX_SHOTS && <button type="button" className="btn line" disabled={!!add.busy} onClick={() => picker.current.click()}>{add.busy ? 'Preparing…' : 'Add a screenshot'}</button>}
          <input ref={picker} type="file" accept="image/*" hidden onChange={(ev) => { const file = ev.target.files[0]; ev.target.value = ''; if (file) add.run(file); }} />
        </div>
        <Problem>{add.error?.message}</Problem>
      </div>
      <Problem>{send.error && !Object.keys(e).length && send.error.message}</Problem>
      <button className="btn" disabled={!!send.busy || full}>{send.busy ? 'Sending…' : 'Send report'}</button>
      <p role="status" className={sent ? 'notice anim-in' : ''}>{sent}</p>
      <p className="hint">Do not write your password or other secrets in a report.</p>
    </form>
  );
}

function MyReports({ reports, onChange }) {
  const [asking, setAsking] = useState(null);
  const del = useAction(async (r) => { await api.del(`/reports/${r.id}`); setAsking(null); await onChange(); });
  return (
    <section className={`my-reports${reports.length ? " has-reports" : ""}`}>
      <h2>My reports</h2>
      {reports.length === 0 && <div className="empty-soft"><p><b>No reports yet.</b></p><p className="hint">When you send one, you can follow it here and read the admin’s answer.</p></div>}
      <ul className="report-list">{reports.map((r) => (
        <li key={r.id} className={`report-card ${r.status}`}>
          <div className="report-top"><span className={`badge status-${r.status}`}>{STATUS[r.status]}</span>{!r.replySeen && <span className="pill soon">New answer</span>}<time dateTime={r.createdAt}>{when(r.createdAt)}</time></div>
          <h3>{r.subject}</h3>
          <p className="chip">{r.typeLabel}</p>
          <p className="keep">{r.details}</p>
          {r.images.length > 0 && <div className="shots small">{r.images.map((img, i) => <a key={img} href={`/api/reports/${r.id}/images/${img}`} target="_blank" rel="noreferrer"><img src={`/api/reports/${r.id}/images/${img}`} alt={`Screenshot ${i + 1} for ${r.subject}`} /></a>)}</div>}
          {r.reply ? <div className="admin-reply"><p className="who">Answer from {r.repliedBy || 'an admin'}{r.repliedAt && <span> · {when(r.repliedAt)}</span>}</p><p className="keep">{r.reply}</p></div>
            : r.status !== 'resolved' && <p className="hint">No answer yet. Admins usually reply within a few days.</p>}
          {r.status === 'open' && <button className="link" onClick={() => { del.setError(null); setAsking(r); }}>Delete this report</button>}
        </li>
      ))}</ul>
      {asking && <Confirm title="Delete this report?" yes="Delete report" busy={!!del.busy} error={del.error?.message} onYes={() => del.run(asking)} onClose={() => setAsking(null)}>“{asking.subject}” and its screenshots will be removed. The admins will no longer see it.</Confirm>}
    </section>
  );
}

// Take any guided tour again. Each one opens on the page it explains.
function GuidedTours() {
  const { user } = useSession();
  const navigate = useNavigate();
  const [note, setNote] = useState('');
  const go = async (id) => {
    setNote('');
    let to = { welcome: '/app', instructor: '/sections', admin: '/admin' }[id];
    if (id === 'project') {
      const list = await api.get('/projects').then((r) => r.projects).catch(() => null);
      if (!list) return setNote('We could not open your projects. Check your connection and try again.');
      if (!list.length) return setNote('Create or join a project first, then take the project tour.');
      to = `/app/p/${list[0]._id}`;
    }
    startTour(id);
    navigate(to);
  };
  const staff = user.role === 'instructor' || user.role === 'admin';
  return (
    <section className="panel">
      <div className="panel-head"><h2>Guided tours</h2><span className="hint">A short walk through the screens. Take one again any time.</span></div>
      <div className="tour-list">
        <button className="btn line" onClick={() => go('welcome')}>Welcome tour</button>
        <button className="btn line" onClick={() => go('project')}>Project tour</button>
        {staff && <button className="btn line" onClick={() => go('instructor')}>Instructor tour</button>}
        {user.role === 'admin' && <button className="btn line" onClick={() => go('admin')}>Admin tour</button>}
      </div>
      {note && <p className="hint" role="status">{note}</p>}
    </section>
  );
}
