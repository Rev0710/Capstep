import { useEffect, useId, useRef, useState } from 'react';
import { countUp, rise } from '../motion.js';

export function Logo({ size = 32, word = true, onLight = false }) {
  return (
    <span className="logo">
      <svg width={size} height={size} viewBox="16 20 224 212" aria-hidden="true">
        <path d="M128 28L232 80L128 132L24 80Z" fill="var(--sky)" />
        <path d="M84 124L128 146L172 124V152H196V188H220V224H36V188H60V152H84Z" fill={onLight ? 'var(--navy)' : 'var(--on-night)'} />
      </svg>
      {word && <span>Capstep</span>}
    </span>
  );
}

export const Check = ({ size = 26 }) => (
  <svg width={size} height={size} viewBox="0 0 26 26" aria-hidden="true"><circle cx="13" cy="13" r="13" fill="var(--sky)" /><path d="M7.5 13.5l4 4 7-8" fill="none" stroke="var(--navy)" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" /></svg>
);
export const Circle = ({ size = 26, alert }) => (
  <svg width={size} height={size} viewBox="0 0 26 26" aria-hidden="true"><circle cx="13" cy="13" r="11.5" fill="none" stroke="currentColor" strokeWidth="2.5" />{alert && <path d="M13 7v7M13 18v.5" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />}</svg>
);

export function Ring({ percent, size = 148 }) {
  const r = 62;
  const c = 2 * Math.PI * r;
  // Counts up from 0 the first time, then from the old number when progress changes.
  const [shown, setShown] = useState(0);
  const last = useRef(0);
  useEffect(() => {
    const stop = countUp(last.current, percent, setShown);
    last.current = percent;
    return stop;
  }, [percent]);
  return (
    <svg className="ring" width={size} height={size} viewBox="0 0 148 148" role="img" aria-label={`${percent} percent complete`}>
      <circle cx="74" cy="74" r={r} fill="none" stroke="var(--ring-rest, var(--light))" strokeWidth="20" />
      <circle cx="74" cy="74" r={r} fill="none" stroke="var(--sky)" strokeWidth="20" strokeLinecap={shown > 0 && shown < 100 ? 'round' : 'butt'} strokeDasharray={`${(c * shown) / 100} ${c}`} transform="rotate(-90 74 74)" />
      <text x="74" y="74" textAnchor="middle" dominantBaseline="central" fill="currentColor" aria-hidden="true">{shown}%</text>
    </svg>
  );
}

export const Bar = ({ percent, label }) => (
  <div className="bar" role="progressbar" aria-label={label} aria-valuenow={percent} aria-valuemin="0" aria-valuemax="100"><span style={{ width: `${percent}%` }} /></div>
);

export const Problem = ({ children, onRetry, retryLabel = 'Try again' }) =>
  children ? (
    <div className="problem" role="alert"><Circle alert size={24} /><span>{children}</span>{onRetry && <button className="btn line small" onClick={onRetry}>{retryLabel}</button>}</div>
  ) : null;

// A pop-up that asks before something important happens. Esc closes it.
export function Confirm({ title, children, yes, no = 'Cancel', busy, error, danger, onYes, onClose }) {
  const box = useRef(null);
  const id = useId();
  useEffect(() => { box.current.showModal(); rise(box.current); }, []);
  return (
    <dialog ref={box} className="confirm" aria-labelledby={id} onClose={onClose} onCancel={(e) => { if (busy) e.preventDefault(); }}>
      <h2 id={id}>{title}</h2>
      {children && <p>{children}</p>}
      <Problem>{error}</Problem>
      <div className="row"><button className="btn line" autoFocus disabled={busy} onClick={() => box.current.close()}>{no}</button><button className={`btn${danger ? ' danger' : ''}`} disabled={busy} onClick={onYes}>{busy ? 'Please wait…' : yes}</button></div>
    </dialog>
  );
}

// ask('Delete this? More details.', { yes: 'Delete', danger: true }) shows the app's own confirm box and resolves to true or false.
// The first sentence ending in "?" becomes the title, the rest the details.
let showAsk = null;
export function ask(text, { yes = 'Yes', no = 'Cancel', danger = false } = {}) {
  const cut = text.indexOf('?') + 1;
  const title = cut ? text.slice(0, cut) : text;
  const body = cut ? text.slice(cut).trim() : '';
  return new Promise((resolve) => (showAsk ? showAsk({ title, body, yes, no, danger, resolve }) : resolve(window.confirm(text))));
}
export function AskHost() {
  const [q, setQ] = useState(null);
  useEffect(() => { showAsk = setQ; return () => { showAsk = null; }; }, []);
  if (!q) return null;
  const done = (ok) => { q.resolve(ok); setQ(null); };
  return <Confirm key={q.title} title={q.title} yes={q.yes} no={q.no} danger={q.danger} onYes={() => done(true)} onClose={() => done(false)}>{q.body}</Confirm>;
}

export const Loading = () => <p className="loading" role="status">Loading…</p>;

export function Field({ label, hint, error, area, children, ...props }) {
  const id = useId();
  const described = [hint && `${id}h`, error && `${id}e`].filter(Boolean).join(' ') || undefined;
  const shared = { id, 'aria-describedby': described, 'aria-invalid': error ? true : undefined, ...props };
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {hint && <p className="hint" id={`${id}h`}>{hint}</p>}
      {children ? <select {...shared}>{children}</select> : area ? <textarea rows="4" {...shared} /> : <input {...shared} />}
      {error && <p className="field-error" id={`${id}e`}>{error}</p>}
    </div>
  );
}

// The steps guide that appears on every feature. It opens on the first visit only.
export function Guide({ id, title = 'How this page works', why, steps }) {
  const key = `capstep-guide-${id}`;
  const [open, setOpen] = useState(() => { try { return !localStorage.getItem(key); } catch { return true; } });
  useEffect(() => { try { localStorage.setItem(key, 'seen'); } catch { /* private mode */ } }, [key]);
  return (
    <details className="guide" open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>
        <span className="guide-icon" aria-hidden="true"><svg viewBox="0 0 20 20" width="18" height="18"><circle cx="10" cy="10" r="8.25" fill="none" stroke="currentColor" strokeWidth="1.5" /><path d="M10 9v5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" /><circle cx="10" cy="6.2" r="1.05" fill="currentColor" /></svg></span>
        <span className="guide-title">{title}</span>
        <span className="guide-meta">{steps.length} {steps.length === 1 ? 'step' : 'steps'}</span>
        <span className="guide-chev" aria-hidden="true"><svg viewBox="0 0 16 16" width="16" height="16"><path d="M4 6l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" /></svg></span>
      </summary>
      <div className="guide-body">
        <ol>{steps.map((s) => <li key={s}>{s}</li>)}</ol>
        {why && <p className="guide-why"><b>Why it matters</b><span>{why}</span></p>}
      </div>
    </details>
  );
}

// Runs an action once at a time and keeps its error message.
export function useAction(fn) {
  const [busy, setBusy] = useState('');
  const [error, setError] = useState(null);
  const run = async (...args) => {
    const name = typeof args[0] === 'string' ? args[0] : 'busy';
    setBusy(name);
    setError(null);
    try { return await fn(...args); } catch (e) { setError(e); } finally { setBusy(''); }
  };
  return { run, busy, error, setError };
}
export const useTitle = (t) => useEffect(() => { document.title = t ? `${t} | Capstep` : 'Capstep'; }, [t]);
