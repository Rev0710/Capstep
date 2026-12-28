import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { useSession } from '../session.jsx';
import { Loading, Problem, useAction, useTitle } from '../components/ui.jsx';
import { Frame } from './Entry.jsx';

// Opened from the link in the email: /verify#t=...
export default function VerifyLink() {
  useTitle('Confirm your email');
  const { user, setUser } = useSession();
  const [state, setState] = useState('working');
  const [error, setError] = useState('');
  const once = useRef(false);
  useEffect(() => {
    if (once.current) return;
    once.current = true;
    const token = new URLSearchParams(location.hash.slice(1)).get('t') || '';
    history.replaceState(null, '', location.pathname); // keep the code out of the address bar
    api.post('/auth/verify', { token })
      .then(() => { setState('done'); return api.get('/auth/me').then((r) => setUser(r.user)).catch(() => {}); })
      .catch((e) => { setError(e.message); setState('failed'); });
  }, [setUser]);
  return (
    <Frame title="Confirm your email" side="One quick check keeps every account real.">
      {state === 'working' && <Loading />}
      {state === 'done' && <><p className="notice" role="status">Your email is confirmed. Thank you!</p><Link className="btn wide" to={user ? '/app' : '/login'}>{user ? 'Go to my projects' : 'Log in'}</Link></>}
      {state === 'failed' && <><Problem>{error}</Problem><Link className="btn wide" to={user ? '/app' : '/login'}>{user ? 'Send a new link' : 'Log in to get a new link'}</Link></>}
    </Frame>
  );
}

// Shown instead of the projects until the email is confirmed.
export function ConfirmEmail() {
  useTitle('Confirm your email');
  const { user, setUser } = useSession();
  const [note, setNote] = useState('');
  const { run, busy, error } = useAction(async (what) => {
    setNote('');
    if (what === 'send') { await api.post('/auth/verify/resend'); setNote(`We sent a new link to ${user.email}.`); }
    const r = await api.get('/auth/me');
    if (r.user.emailVerified) setUser(r.user);
    else if (what === 'check') setNote('Not confirmed yet. Open the link in the email, then try again.');
  });
  return (
    <main className="page narrow-page">
      <section className="panel confirm-email anim-in">
        <p className="eyebrow">One last step</p>
        <h1>Check your Gmail</h1>
        <p>We sent a link to <b>{user.email}</b>. Open it to confirm your email, then you can start your project.</p>
        <p className="hint">Not there? Check the Spam and Promotions folders. The link works for 24 hours.</p>
        <Problem>{error?.message}</Problem>
        {note && <p className="notice" role="status">{note}</p>}
        <div className="row"><button className="btn" disabled={!!busy} onClick={() => run('check')}>{busy === 'check' ? 'Checking…' : 'I confirmed it'}</button><button className="btn line" disabled={!!busy} onClick={() => run('send')}>{busy === 'send' ? 'Sending…' : 'Send a new link'}</button></div>
        <p className="hint">Wrong email? <Link to="/account">Delete this account on the Account page</Link> and sign up again.</p>
      </section>
    </main>
  );
}
