import { useRef, useState } from 'react';
import { Link, Navigate, useLocation } from 'react-router-dom';
import { api } from '../api.js';
import { useSession } from '../session.jsx';
import { Check, Circle, Field, Loading, Logo, Problem, useAction, useTitle } from '../components/ui.jsx';

export const passwordRules = [
  ['8 to 64 characters', (p) => p.length >= 8 && p.length <= 64],
  ['At least one letter', (p) => /\p{L}/u.test(p)],
  ['At least one number', (p) => /\d/.test(p)],
];
// New accounts need a Gmail address. The server checks the same rule in routes/auth.js.
const isGmail = (e) => /^[a-z0-9](?:[a-z0-9.+]*[a-z0-9])?@gmail\.com$/i.test(e.trim());
const gmailError = (e) => (!e.trim() ? 'Your Gmail address is required.' : isGmail(e) ? '' : 'Use your Gmail address, such as ana@gmail.com.');

export function PasswordRules({ value }) {
  return <ul className="rules">{passwordRules.map(([t, ok]) => <li key={t}>{ok(value) ? <Check size={22} /> : <Circle size={22} />}<span>{t}<span className="sr">{ok(value) ? ', done' : ', not yet'}</span></span></li>)}</ul>;
}
export function PasswordField({ label = 'Password', ...props }) {
  const [show, setShow] = useState(false);
  return (
    <div className="password">
      <Field label={label} type={show ? 'text' : 'password'} required {...props} />
      <button type="button" className="link" onClick={() => setShow(!show)} aria-pressed={show}>{show ? 'Hide password' : 'Show password'}</button>
    </div>
  );
}

function Frame({ title, side, children }) {
  useTitle(title);
  return (
    <div className="entry">
      <aside><Link to="/" aria-label="Capstep home"><Logo size={40} /></Link><p>{side}</p></aside>
      <main><h1>{title}</h1>{children}</main>
    </div>
  );
}

export function Signup() {
  const { user, setUser } = useSession();
  const { state } = useLocation();
  const [from] = useState(state?.from); // for example, a team link they opened first
  const isNew = useRef(false);
  const [f, setF] = useState({ name: '', email: '', password: '', consent: false });
  const set = (k) => (e) => {
    setF({ ...f, [k]: k === 'consent' ? e.target.checked : e.target.value });
    // Hide the message as soon as the student starts fixing that field.
    if (error?.fields?.[k]) { const { [k]: _, ...rest } = error.fields; setError(Object.keys(rest).length ? { ...error, fields: rest } : null); }
  };
  const [leftEmail, setLeftEmail] = useState(false); // show the message after they leave the box, not while they type
  const { run, busy, error, setError } = useAction(async () => {
    const r = await api.post('/auth/signup', f);
    isNew.current = true;
    setUser(r.user);
  });
  if (user === undefined) return <Loading />;
  // New students go straight to the first question.
  if (user) return <Navigate to={from || (isNew.current ? '/app/new' : '/app')} replace />;
  const e = error?.fields || {};
  return (
    <Frame title="Create your account" side="Your work is saved online, so a broken laptop will never cost you your thesis progress.">
      <form noValidate onSubmit={(ev) => { ev.preventDefault(); setLeftEmail(true); if (gmailError(f.email)) ev.currentTarget.elements.email.focus(); else run(); }}>
        {error && !Object.keys(e).length && <Problem>{error.message}</Problem>}
        <Field label="Full name" autoComplete="name" required value={f.name} onChange={set('name')} error={e.name} />
        <Field label="Gmail address" name="email" type="email" autoComplete="email" required placeholder="ana@gmail.com" value={f.email} onChange={set('email')} onBlur={() => setLeftEmail(Boolean(f.email))} error={(leftEmail && gmailError(f.email)) || e.email} />
        <PasswordField autoComplete="new-password" value={f.password} onChange={set('password')} error={e.password} />
        <PasswordRules value={f.password} />
        <label className="tick"><input type="checkbox" checked={f.consent} onChange={set('consent')} /><span>I have read the <Link to="/privacy" target="_blank">privacy notice</Link> and agree that Capstep saves my project records.</span></label>
        {e.consent && <p className="field-error">{e.consent}</p>}
        <button className="btn wide" disabled={!!busy}>{busy ? 'Creating…' : 'Create account'}</button>
      </form>
      <p>Already have an account? <Link to="/login" state={{ from }}>Log in</Link></p>
    </Frame>
  );
}

export function Login() {
  const { user, setUser, offline } = useSession();
  const { state } = useLocation();
  const [from] = useState(state?.from || '/app'); // the page they wanted before we asked them to log in
  const [f, setF] = useState({ email: '', password: '' });
  const { run, busy, error } = useAction(async () => setUser((await api.post('/auth/login', f)).user));
  if (user === undefined) return <Loading />;
  if (user) return <Navigate to={from} replace />;
  return (
    <Frame title="Log in" side="Welcome back. Your next step is waiting for you.">
      <form noValidate onSubmit={(ev) => { ev.preventDefault(); run(); }}>
        <Problem>{error?.message || offline}</Problem>
        <Field label="Email" type="email" autoComplete="email" required value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} />
        <PasswordField autoComplete="current-password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} />
        <button className="btn wide" disabled={!!busy}>{busy ? 'Logging in…' : 'Log in'}</button>
      </form>
      <p>New to Capstep? <Link to="/signup" state={{ from: state?.from }}>Create an account</Link></p>
      <p>Forgot your password? Ask your Capstep admin for a temporary one.</p>
    </Frame>
  );
}

export function Privacy() {
  return (
    <Frame title="Privacy notice" side="We keep only what your roadmap and report need.">
      <div className="prose">
        <h2>What we save</h2><p>Your name, email, project details, task proof, screenshots and daily log. Your password is saved only as a hash, so nobody can read it.</p>
        <h2>Why we save it</h2><p>To show your roadmap, compute your progress and make the report you export.</p>
        <h2>Who can see it</h2><p>You can see everything in your projects. Teammates who join a project can see your name and everything in that project. Admins can see your name, email, project title and percentage. They cannot open your daily log or proof inside Capstep.</p>
        <h2>The AI guide</h2><p>When you ask the AI guide, the project title and description, the task, your question, note, links and screenshots for that task are sent to the AI service. Do not include private data about other people.</p>
        <h2>Your choices</h2><p>You can edit your records at any time. On the Account page you can delete your account, along with the projects that only you use. Work you added to a team project stays with the team, without your name.</p>
      </div>
    </Frame>
  );
}
