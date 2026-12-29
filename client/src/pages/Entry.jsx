import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { getTheme, setTheme } from '../theme.js';
import './Auth.css';
import { api } from '../api.js';
import { useSession } from '../session.jsx';
import { Check, Circle, Field, Loading, Logo, Problem, Ring, useAction, useTitle } from '../components/ui.jsx';
import ExpertisePicker from '../components/Expertise.jsx';
const TwoFactor = lazy(() => import('../components/TwoFactor.jsx'));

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

// Forgot password, Privacy, Confirm email and two-step login: one glass card on the same background as Log in.
export function Frame({ title, side, wide, children }) {
  useTitle(title);
  return (
    <div className="auth is-single">
      <div className="auth-blobs" aria-hidden="true"><i /><i /><i /><i /></div>
      <header className="auth-top">
        <Link to="/" aria-label="Capstep home"><Logo size={36} /></Link>
        <ThemeButton />
      </header>
      <main className="auth-main">
        <div className={`auth-card single${wide ? ' wide' : ''}`}>
          <div className="auth-pane-inner">
            <h1>{title}</h1>
            {side && <p className="auth-lead">{side}</p>}
            {children}
          </div>
        </div>
        <p className="auth-note">Your password is stored as a secure hash. <Link to="/privacy">Privacy notice</Link></p>
      </main>
    </div>
  );
}

// Log in and Create account share one glass card. A coloured panel slides over one form to show the other.
// /login and /signup both show this page, so switching keeps what was typed and plays the slide.
export function Auth() {
  const { user, setUser } = useSession();
  const { pathname, state } = useLocation();
  const navigate = useNavigate();
  const mode = pathname.startsWith('/signup') ? 'signup' : 'login';
  const [from] = useState(state?.from || ''); // the page they wanted before we asked them to log in
  const isNew = useRef(false);
  const [step, setStep] = useState(null); // admins: the two-step login screen
  const heads = { login: useRef(null), signup: useRef(null) };
  const first = useRef(true);
  useTitle(mode === 'login' ? 'Log in' : 'Create your account');
  // After the slide, move the reader to the new form's heading.
  useEffect(() => {
    if (first.current) { first.current = false; return undefined; }
    const t = setTimeout(() => heads[mode].current?.focus({ preventScroll: true }), 420);
    return () => clearTimeout(t);
  }, [mode]); // eslint-disable-line react-hooks/exhaustive-deps
  const go = (to) => navigate(to === 'signup' ? '/signup' : '/login', { state: { from } });

  if (user === undefined) return <Loading />;
  // New students go straight to the first question; admins start in their console.
  if (user) return <Navigate to={from || (isNew.current ? '/app/new' : user.role === 'admin' ? '/admin' : '/app')} replace />;
  if (step) return (
    <Frame title={step.twoFactor === 'setup' ? 'Set up two-step login' : 'Two-step login'} side="Admin accounts can see every student, so they need a code from your phone too.">
      <Suspense fallback={<Loading />}><TwoFactor step={step} onDone={setUser} onCancel={() => setStep(null)} /></Suspense>
    </Frame>
  );
  const login = mode === 'login';
  return (
    <div className={`auth is-${mode}`}>
      <div className="auth-blobs" aria-hidden="true"><i /><i /><i /><i /></div>
      <header className="auth-top">
        <Link to="/" aria-label="Capstep home"><Logo size={36} /></Link>
        <ThemeButton />
      </header>
      <main className="auth-main">
        <div className="auth-tabs" role="tablist" aria-label="Log in or create an account">
          <button role="tab" type="button" aria-selected={login} onClick={() => go('login')}>Log in</button>
          <button role="tab" type="button" aria-selected={!login} onClick={() => go('signup')}>Sign up</button>
          <span className="auth-tabs-pill" aria-hidden="true" />
        </div>
        <div className="auth-card">
          <section className="auth-pane auth-signup" aria-labelledby="signup-title" inert={login ? true : undefined} aria-hidden={login || undefined}>
            <div className="auth-pane-inner">
              <h1 id="signup-title" ref={heads.signup} tabIndex={-1}>Create your account</h1>
              <p className="auth-lead">Free for students. Your work is saved online, so a broken laptop never costs you your progress.</p>
              <SignupForm onCreated={() => { isNew.current = true; }} />
              <p className="auth-switch">Already have an account? <button type="button" className="link" onClick={() => go('login')}>Log in</button></p>
            </div>
          </section>
          <section className="auth-pane auth-login" aria-labelledby="login-title" inert={login ? undefined : true} aria-hidden={!login || undefined}>
            <div className="auth-pane-inner">
              <h1 id="login-title" ref={heads.login} tabIndex={-1}>Log in</h1>
              <p className="auth-lead">Welcome back. Your next step is waiting for you.</p>
              <LoginForm notice={state?.notice} onTwoFactor={setStep} />
              <p className="auth-switch">New to Capstep? <button type="button" className="link" onClick={() => go('signup')}>Create an account</button></p>
              <p className="auth-switch"><Link to="/forgot">Forgot your password?</Link></p>
            </div>
          </section>
          <div className="auth-cover" aria-hidden="true">
            <div className="auth-cover-track">
              <div className="auth-cover-side for-login">
                <MiniPreview />
                <h2>New to Capstep?</h2>
                <p>Get a roadmap made for your system, track honest progress and export your pre-oral report.</p>
                <button type="button" tabIndex={-1} className="btn ghost" onClick={() => go('signup')}>Create an account</button>
              </div>
              <div className="auth-cover-side for-signup">
                <h2>Welcome back</h2>
                <ul className="auth-perks">
                  <li><Check size={20} /><span><b>A roadmap for your stack.</b> Tools and tasks for your project.</span></li>
                  <li><Check size={20} /><span><b>Honest progress.</b> Every percent comes from finished work.</span></li>
                  <li><Check size={20} /><span><b>Ready for your pre-oral.</b> A PDF report for the panel.</span></li>
                </ul>
                <button type="button" tabIndex={-1} className="btn ghost" onClick={() => go('login')}>Log in instead</button>
              </div>
            </div>
          </div>
        </div>
        <p className="auth-note">Your password is stored as a secure hash. <Link to="/privacy">Privacy notice</Link></p>
      </main>
    </div>
  );
}
export const Login = Auth;
export const Signup = Auth;

// The small example project on the sliding panel. The numbers are an example.
function MiniPreview() {
  const phases = [['Plan', 15, 15], ['Design', 9, 15], ['Build', 0, 40]];
  return (
    <div className="auth-mini">
      <div className="auth-mini-top"><Ring percent={42} size={64} /><div><b>Clinic booking</b><span>Example project</span></div></div>
      <ul>{phases.map(([name, got, of]) => <li key={name}><span>{name}</span><i><i style={{ width: `${Math.round((got / of) * 100)}%` }} /></i><b>{got}/{of}</b></li>)}</ul>
    </div>
  );
}

// System, light or dark, right on the login page.
function ThemeButton() {
  const [theme, pick] = useState(getTheme);
  const next = { system: 'light', light: 'dark', dark: 'system' }[theme];
  const label = { system: 'Theme: follows your device', light: 'Theme: light', dark: 'Theme: dark' }[theme];
  const d = { system: 'M3 5h18v11H3zM8 20h8M12 16v4', light: 'M12 4V2M12 22v-2M4.9 4.9 3.5 3.5M20.5 20.5l-1.4-1.4M4 12H2M22 12h-2M4.9 19.1l-1.4 1.4M20.5 3.5l-1.4 1.4M12 17a5 5 0 1 0 0-10 5 5 0 0 0 0 10', dark: 'M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8' }[theme];
  return (
    <button type="button" className="auth-theme" onClick={() => { setTheme(next); pick(next); }} aria-label={`${label}. Change theme`} title={label}>
      <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>
    </button>
  );
}

function SignupForm({ onCreated }) {
  const { setUser } = useSession();
  const [f, setF] = useState({ name: '', email: '', password: '', expertise: '', consent: false });
  const set = (k) => (e) => {
    setF({ ...f, [k]: k === 'consent' ? e.target.checked : e.target.value });
    // Hide the message as soon as the student starts fixing that field.
    if (error?.fields?.[k]) { const { [k]: _, ...rest } = error.fields; setError(Object.keys(rest).length ? { ...error, fields: rest } : null); }
  };
  const [leftEmail, setLeftEmail] = useState(false); // show the message after they leave the box, not while they type
  const { run, busy, error, setError } = useAction(async () => {
    const r = await api.post('/auth/signup', f);
    onCreated();
    setUser(r.user);
  });
  const e = error?.fields || {};
  return (
    <form noValidate onSubmit={(ev) => { ev.preventDefault(); setLeftEmail(true); if (gmailError(f.email)) ev.currentTarget.elements.email.focus(); else run(); }}>
      {error && !Object.keys(e).length && <Problem>{error.message}</Problem>}
      <Field label="Full name" autoComplete="name" required value={f.name} onChange={set('name')} error={e.name} />
      <Field label="Gmail address" name="email" type="email" autoComplete="email" required placeholder="ana@gmail.com" value={f.email} onChange={set('email')} onBlur={() => setLeftEmail(Boolean(f.email))} error={(leftEmail && gmailError(f.email)) || e.email} />
      <PasswordField autoComplete="new-password" value={f.password} onChange={set('password')} error={e.password} />
      <PasswordRules value={f.password} />
      <ExpertisePicker value={f.expertise} onChange={(expertise) => setF({ ...f, expertise })} legend="What are you best at? (optional)" hint="Your team leader sees this as your role. You can change it later in Account." />
      <label className="tick"><input type="checkbox" checked={f.consent} onChange={set('consent')} /><span>I have read the <Link to="/privacy" target="_blank">privacy notice</Link> and agree that Capstep saves my project records.</span></label>
      {e.consent && <p className="field-error">{e.consent}</p>}
      <button className="btn wide" disabled={!!busy}>{busy ? 'Creating…' : 'Create account'}</button>
    </form>
  );
}

function LoginForm({ notice, onTwoFactor }) {
  const { setUser, offline } = useSession();
  const [f, setF] = useState({ email: '', password: '' });
  const { run, busy, error } = useAction(async () => {
    const r = await api.post('/auth/login', f);
    if (r.twoFactor) { onTwoFactor(r); setF({ ...f, password: '' }); } else setUser(r.user);
  });
  return (
    <form noValidate onSubmit={(ev) => { ev.preventDefault(); run(); }}>
      {notice && !error && <p className="notice" role="status">{notice}</p>}
      <Problem>{error?.message || offline}</Problem>
      <Field label="Email" type="email" autoComplete="email" required value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} />
      <PasswordField autoComplete="current-password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} />
      <button className="btn wide" disabled={!!busy}>{busy ? 'Logging in…' : 'Log in'}</button>
    </form>
  );
}

export function Privacy() {
  return (
    <Frame title="Privacy notice" side="We keep only what your roadmap and report need." wide>
      <div className="prose">
        <h2>What we save</h2><p>Your name, email, project details, task proof, screenshots and daily log. Your password is saved only as a hash, so nobody can read it.</p>
        <h2>Why we save it</h2><p>To show your roadmap, compute your progress and make the report you export.</p>
        <h2>Who can see it</h2><p>You can see everything in your projects. Teammates who join a project can see your name and everything in that project. Admins can see your name, email, project title, teammates, progress numbers and key dates, such as your pre-oral and defense. They cannot open your task notes, daily log or proof inside the admin console.</p>
        <h2>The AI guide</h2><p>When you ask the AI guide, the project title and description, the task, your question, note, links and screenshots for that task are sent to the AI service. Do not include private data about other people.</p>
        <h2>Your choices</h2><p>You can edit your records at any time. On the Account page you can delete your account, along with the projects that only you use. Work you added to a team project stays with the team, without your name.</p>
      </div>
    </Frame>
  );
}
