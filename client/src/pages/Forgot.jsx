import { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { api } from '../api.js';
import { useSession } from '../session.jsx';
import { Field, Loading, Problem, useAction } from '../components/ui.jsx';
import { Frame, PasswordField, PasswordRules } from './Entry.jsx';

const STEPS = ['Ask your admin', 'Type the code', 'New password'];

// Forgot password: 1. ask the admin, 2. type the code from the admin, 3. choose a new password.
export default function Forgot() {
  const { user, setUser } = useSession();
  const go = useNavigate();
  const [step, setStep] = useState(0);
  const [done, setDone] = useState(false);
  const [sent, setSent] = useState(false);
  const [f, setF] = useState({ email: '', code: '', password: '' });
  const set = (k) => (e) => { setF({ ...f, [k]: e.target.value }); if (error) setError(null); };
  const { run, busy, error, setError } = useAction(async (what) => {
    if (what === 'ask') { await api.post('/auth/forgot', { email: f.email }); setSent(true); }
    if (what === 'check') { await api.post('/auth/reset/check', { email: f.email, code: f.code }); setStep(2); }
    if (what === 'save') {
      const r = await api.post('/auth/reset', f);
      // Admins still need their authenticator code, so they log in again.
      if (!r.user) return go('/login', { replace: true, state: { notice: 'Your new password is saved. Log in with it, then type the code from your authenticator app.' } });
      setDone(true);
      setUser(r.user);
    }
  });
  if (user === undefined) return <Loading />;
  // After a new password: go to the projects with a message. Someone already logged in goes to the Account page instead.
  if (user) return done ? <Navigate to="/app" replace state={{ notice: 'Your new password is saved. You are logged in.' }} /> : <Navigate to="/account" replace />;
  const e = error?.fields || {};
  const submit = (what) => (ev) => { ev.preventDefault(); run(what); };
  const email = <Field label="Gmail address" type="email" autoComplete="email" required placeholder="ana@gmail.com" value={f.email} onChange={set('email')} error={e.email} />;
  return (
    <Frame title="Forgot password" side="No email needed. Your Capstep admin gives you a one-time code, and you choose a new password.">
        <ol className="stepper" aria-label="Steps">{STEPS.map((s, i) => <li key={s} className={i === step ? 'now' : i < step ? 'done' : ''} aria-current={i === step ? 'step' : undefined}><b>{i + 1}</b><span>{s}</span></li>)}</ol>

        {step === 0 && (sent ? (
          <div className="notice anim-in" role="status">
            <h2>Your request is sent</h2>
            <p>Your admin will see it on their Users page. Ask them for your code in person or in a private message. The code works for 24 hours.</p>
            <button className="btn wide" onClick={() => setStep(1)}>I have my code</button>
          </div>
        ) : (
          <form noValidate onSubmit={submit('ask')}>
            <p>Type the Gmail you use for Capstep. We will tell your admin that you need a reset code.</p>
            {error && !Object.keys(e).length && <Problem>{error.message}</Problem>}
            {email}
            <button className="btn wide" disabled={!!busy}>{busy ? 'Sending…' : 'Ask for a reset code'}</button>
            <button type="button" className="link" onClick={() => setStep(1)}>I already have a code</button>
          </form>
        ))}

        {step === 1 && (
          <form noValidate onSubmit={submit('check')} className="anim-in">
            <p>Type the code your admin gave you. It has 8 letters and numbers, such as <b>ABCD-2345</b>.</p>
            {error && !Object.keys(e).length && <Problem>{error.message}</Problem>}
            {email}
            <Field label="Reset code" autoComplete="one-time-code" autoCapitalize="characters" spellCheck="false" required placeholder="ABCD-2345" maxLength={12} value={f.code} onChange={set('code')} error={e.code} />
            <button className="btn wide" disabled={!!busy}>{busy ? 'Checking…' : 'Check my code'}</button>
            <button type="button" className="link" onClick={() => { setError(null); setStep(0); }}>Back</button>
          </form>
        )}

        {step === 2 && (
          <form noValidate onSubmit={submit('save')} className="anim-in">
            <p>Your code is correct. Choose a new password for <b>{f.email.trim()}</b>.</p>
            {error && !Object.keys(e).length && <Problem>{error.message}</Problem>}
            {e.code && <Problem>{e.code}</Problem>}
            <PasswordField label="New password" autoComplete="new-password" value={f.password} onChange={set('password')} error={e.password} />
            <PasswordRules value={f.password} />
            <button className="btn wide" disabled={!!busy}>{busy ? 'Saving…' : 'Save my new password'}</button>
          </form>
        )}

        <p>Remembered it? <Link to="/login">Log in</Link></p>
    </Frame>
  );
}
