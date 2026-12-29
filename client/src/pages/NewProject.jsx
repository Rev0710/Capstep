import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { api } from '../api.js';
import { Field, Guide, Loading, Problem, useAction, useTitle } from '../components/ui.jsx';
import './Choose.css';

// Simple line icons for each choice (24px grid, stroke only).
const ICONS = {
  website: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3 12h18M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.6-3.8-9s1.3-6.4 3.8-9z',
  webapp: 'M3 5h18v14H3zM3 9h18M7 7h.01M10 7h.01M8 14l2 2 4-4',
  mobile: 'M7 2h10a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1zM11 18h2',
  desktop: 'M3 4h18v12H3zM8 20h8M12 16v4',
  prototype: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM15 16.5h4M17 14.5v4',
  other: 'M9 3v3M15 3v3M9 18v3M15 18v3M3 9h3M3 15h3M18 9h3M18 15h3M6 6h12v12H6zM10 10h4v4h-4z',
  agile: 'M20 12a8 8 0 1 1-2.3-5.6M20 4v4h-4',
  waterfall: 'M4 5h6v4H4zM9 11h6v4H9zM14 17h6v4h-6zM7 9v4h2M12 15v4h2',
  kanban: 'M4 4h4v16H4zM10 4h4v10h-4zM16 4h4v6h-4z',
  prototyping: 'M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.6 2.6-2.4-.6-.6-2.4z',
  vmodel: 'M3 4l9 16 9-16M7.5 4h9',
  spiral: 'M12 12a1 1 0 1 1 1-1 3 3 0 0 1-3 3 5 5 0 0 1-5-5 7 7 0 0 1 7-7 9 9 0 0 1 9 9',
  yes: 'M12 3v12M7 10l5 5 5-5M4 19h16',
  no: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3 12h18M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9',
};
const Glyph = ({ name }) => <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={ICONS[name] || ICONS.other} /></svg>;

const Option = ({ name, checked, onPick, title, icon, children }) => (
  <label className={`option ${checked ? 'on' : ''}`}>
    <input type="radio" name={name} checked={checked} onChange={onPick} />
    <span className="option-icon"><Glyph name={icon} /></span>
    <span><b>{title}</b>{children}</span>
    <span className="option-check" aria-hidden="true"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg></span>
  </label>
);

// The glass backdrop shared by the new-project questions and the Join page.
export const Backdrop = () => <div className="choose-blobs" aria-hidden="true"><i /><i /><i /></div>;

export default function NewProject() {
  useTitle('New project');
  const go = useNavigate();
  const draft = useLocation().state?.draft; // answers kept when coming back from the Join page
  const [info, setInfo] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [step, setStep] = useState(0);
  const [f, setF] = useState(() => ({ type: '', installable: null, method: '', title: '', description: '', team: '', adviser: '', school: '', preOralDate: '', ...draft }));
  const load = () => { setLoadError(''); api.get('/templates').then(setInfo).catch((e) => setLoadError(e.message)); };
  useEffect(load, []);
  const heading = useRef(null);
  const moved = useRef(false);
  useEffect(() => { if (moved.current) { scrollTo(0, 0); heading.current?.focus({ preventScroll: true }); } }, [step]);

  const { run, busy, error } = useAction(async () => {
    const r = await api.post('/projects', { ...f, installable: Boolean(f.installable), team: f.team.split(/[,\n]/).map((s) => s.trim()).filter(Boolean) });
    go(`/app/p/${r.project._id}`, { replace: true });
  });
  if (!info) return <div className="choose"><Backdrop /><main className="page narrow"><Problem onRetry={load}>{loadError}</Problem>{!loadError && <Loading />}</main></div>;

  const picked = info.types.find((t) => t.type === f.type);
  const steps = ['type', ...(picked?.installQuestion ? ['install'] : []), 'method', 'details'];
  const now = steps[step];
  const ready = { type: f.type, install: f.installable !== null, method: f.method, details: f.title.trim().length > 2 }[now];
  const move = (n) => { moved.current = true; setStep(step + n); };
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  return (
    <div className="choose"><Backdrop />
    <main className="page narrow">
      <div className="choose-progress">
        <p className="count" aria-live="polite">Question {step + 1} of {steps.length}</p>
        <div className="choose-bar" role="presentation"><i style={{ width: `${((step + 1) / steps.length) * 100}%` }} /></div>
      </div>
      <form key={now} className="choose-step" onSubmit={(e) => { e.preventDefault(); if (ready) now === 'details' ? run() : move(1); }}>
        {now === 'type' && <>
          <h1 ref={heading} tabIndex="-1">What do you want to create?</h1>
          <Guide id="new" title="How to choose" why="The answer decides your tasks and tools, so a good start saves you weeks." steps={['Think about where your users will open it: a browser, a phone or an office computer.', 'Read the short description under each choice.', 'If you are not sure, ask your adviser before you continue.']} />
          <fieldset className="options"><legend className="sr">Project type</legend>{info.types.map((t) => <Option key={t.type} name="type" checked={f.type === t.type} title={t.title} icon={t.type} onPick={() => setF({ ...f, type: t.type, installable: null })}><span>{t.about}</span><span>Example: {t.example}</span></Option>)}</fieldset>
        </>}
        {now === 'install' && <>
          <h1 ref={heading} tabIndex="-1">Should people be able to install it?</h1>
          <fieldset className="options"><legend className="sr">Installable</legend>
            <Option name="install" checked={f.installable === true} title="Yes, make it installable" icon="yes" onPick={() => setF({ ...f, installable: true })}><span>Users can add it to their phone or computer with its own icon. You will also learn about the web app manifest and service workers.</span></Option>
            <Option name="install" checked={f.installable === false} title="No, browser only" icon="no" onPick={() => setF({ ...f, installable: false })}><span>Users open it with a link. This is simpler, and you can still add the install feature later.</span></Option>
          </fieldset>
        </>}
        {now === 'method' && <>
          <h1 ref={heading} tabIndex="-1">How will your team work?</h1>
          <p>Panels often ask why you chose your development model. Pick the one that matches your situation.</p>
          <fieldset className="options"><legend className="sr">Development model</legend>{info.methods.map((m) => <Option key={m.key} name="method" checked={f.method === m.key} title={m.title} icon={m.key} onPick={() => setF({ ...f, method: m.key })}><span>{m.about}</span><span>Choose it when: {m.when.charAt(0).toLowerCase() + m.when.slice(1)}</span></Option>)}</fieldset>
        </>}
        {now === 'details' && <>
          <h1 ref={heading} tabIndex="-1">Tell us about the study</h1>
          <p>These appear on your panel report. You can change them later.</p>
          <Field label="Project title" required maxLength="140" value={f.title} onChange={set('title')} error={error?.fields?.title} />
          <Field label="Short description (optional)" area maxLength="1500" value={f.description} onChange={set('description')} hint="What problem does it solve, and for whom?" />
          <Field label="Researchers (optional)" value={f.team} onChange={set('team')} hint="Separate names with a comma." error={error?.fields?.team} />
          <Field label="Adviser (optional)" maxLength="80" value={f.adviser} onChange={set('adviser')} />
          <Field label="School (optional)" maxLength="120" value={f.school} onChange={set('school')} />
          <Field label="Pre-oral date (optional)" type="date" value={f.preOralDate} onChange={set('preOralDate')} />
          <Problem>{error?.message}</Problem>
        </>}
        <div className="row actions choose-actions">{step > 0 && <button type="button" className="btn line" onClick={() => move(-1)}>Back</button>}<button className="btn" disabled={!ready || !!busy}>{now === 'details' ? (busy ? 'Preparing…' : 'Create my roadmap') : 'Continue'}</button>{step === 0 && <Link className="btn line" to="/join" state={{ fromNew: true, draft: f }}>Skip, I'm joining a team</Link>}</div>
      </form>
    </main>
    </div>
  );
}
