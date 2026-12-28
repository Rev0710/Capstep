import { useState } from 'react';
import { Link, NavLink, Outlet } from 'react-router-dom';
import { useSession } from '../session.jsx';
import { api } from '../api.js';
import { Confirm, Logo, useAction } from './ui.jsx';

export default function Shell() {
  const { user, install } = useSession();
  const [asking, setAsking] = useState(false);
  const { run, busy, error, setError } = useAction(async () => { await api.post('/auth/logout'); location.assign('/'); });
  return (
    <>
      <a className="skip" href="#content">Skip to content</a>
      <header className="top">
        <Link to="/app" aria-label="Capstep, my projects"><Logo /></Link>
        <nav aria-label="Main">
          <NavLink to="/app" end>Projects</NavLink>
          {user.role === 'admin' && <NavLink to="/admin">Admin</NavLink>}
          <NavLink to="/account">Account</NavLink>
          {install && <button onClick={install}>Install app</button>}
          <button onClick={() => { setError(null); setAsking(true); }}>Log out</button>
        </nav>
      </header>
      <div id="content"><Outlet /></div>
      {asking && <Confirm title="Do you want to log out?" yes="Yes, log out" no="Stay logged in" busy={!!busy} error={error?.message} onYes={() => run()} onClose={() => setAsking(false)}>Your saved work is safe. If you are still typing a note or a log, save it first.</Confirm>}
    </>
  );
}
