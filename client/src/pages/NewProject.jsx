import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../api.js';
import { Field, Guide, Loading, Problem, useAction, useTitle } from '../components/ui.jsx';

const Option = ({ name, checked, onPick, title, children }) => (
  <label className={`option ${checked ? 'on' : ''}`}><input type="radio" name={name} checked={checked} onChange={onPick} /><span><b>{title}</b>{children}</span></label>
);

export default function NewProject() {
  useTitle('New project');
  const go = useNavigate();
  const [info, setInfo] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [step, setStep] = useState(0);
  const [f, setF] = useState({ type: '', installable: null, method: '', title: '', description: '', team: '', adviser: '', school: '', preOralDate: '' });
  const load = () => { setLoadError(''); api.get('/templates').then(setInfo).catch((e) => setLoadError(e.message)); };
  useEffect(load, []);
  const heading = useRef(null);
  const moved = useRef(false);
  useEffect(() => { if (moved.current) { scrollTo(0, 0); heading.current?.focus({ preventScroll: true }); } }, [step]);

  const { run, busy, error } = useAction(async () => {
    const r = await api.post('/projects', { ...f, installable: Boolean(f.installable), team: f.team.split(/[,\n]/).map((s) => s.trim()).filter(Boolean) });
    go(`/app/p/${r.project._id}`, { replace: true });
  });
  if (!info) return <main className="page narrow"><Problem onRetry={load}>{loadError}</Problem>{!loadError && <Loading />}</main>;

  const picked = info.types.find((t) => t.type === f.type);
  const steps = ['type', ...(picked?.installQuestion ? ['install'] : []), 'method', 'details'];
  const now = steps[step];
  const ready = { type: f.type, install: f.installable !== null, method: f.method, details: f.title.trim().length > 2 }[now];
  const move = (n) => { moved.current = true; setStep(step + n); };
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  return (
    <main className="page narrow">
      <p className="count" aria-live="polite">Question {step + 1} of {steps.length}</p>
      <form onSubmit={(e) => { e.preventDefault(); if (ready) now === 'details' ? run() : move(1); }}>
        {now === 'type' && <>
          <h1 ref={heading} tabIndex="-1">What do you want to create?</h1>
          <Guide id="new" title="How to choose" why="The answer decides your tasks and tools, so a good start saves you weeks." steps={['Think about where your users will open it: a browser, a phone or an office computer.', 'Read the short description under each choice.', 'If you are not sure, ask your adviser before you continue.']} />
          <fieldset className="options"><legend className="sr">Project type</legend>{info.types.map((t) => <Option key={t.type} name="type" checked={f.type === t.type} title={t.title} onPick={() => setF({ ...f, type: t.type, installable: null })}><span>{t.about}</span><span>Example: {t.example}</span></Option>)}</fieldset>
        </>}
        {now === 'install' && <>
          <h1 ref={heading} tabIndex="-1">Should people be able to install it?</h1>
          <fieldset className="options"><legend className="sr">Installable</legend>
            <Option name="install" checked={f.installable === true} title="Yes, make it installable" onPick={() => setF({ ...f, installable: true })}><span>Users can add it to their phone or computer with its own icon. You will also learn about the web app manifest and service workers.</span></Option>
            <Option name="install" checked={f.installable === false} title="No, browser only" onPick={() => setF({ ...f, installable: false })}><span>Users open it with a link. This is simpler, and you can still add the install feature later.</span></Option>
          </fieldset>
        </>}
        {now === 'method' && <>
          <h1 ref={heading} tabIndex="-1">How will your team work?</h1>
          <p>Panels often ask why you chose your development model. Pick the one that matches your situation.</p>
          <fieldset className="options"><legend className="sr">Development model</legend>{info.methods.map((m) => <Option key={m.key} name="method" checked={f.method === m.key} title={m.title} onPick={() => setF({ ...f, method: m.key })}><span>{m.about}</span><span>Choose it when: {m.when.charAt(0).toLowerCase() + m.when.slice(1)}</span></Option>)}</fieldset>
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
        <div className="row actions">{step > 0 && <button type="button" className="btn line" onClick={() => move(-1)}>Back</button>}<button className="btn" disabled={!ready || !!busy}>{now === 'details' ? (busy ? 'Preparing…' : 'Create my roadmap') : 'Continue'}</button>{step === 0 && <Link className="btn line" to="/join">Skip, I'm joining a team</Link>}</div>
      </form>
    </main>
  );
}
