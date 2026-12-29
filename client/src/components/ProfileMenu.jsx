import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { startTour, useTourHere } from './Tour.jsx';
import Avatar from './Avatar.jsx';
import { getTheme, setTheme } from '../theme.js';

const ROLE = { user: 'Student', instructor: 'Instructor', admin: 'Admin' };
const THEMES = [['system', 'System'], ['light', 'Light'], ['dark', 'Dark']];
const icon = (d) => <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>;
const ICON = {
  account: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8M4 21a8 8 0 0 1 16 0',
  admin: 'M12 3l8 3v6c0 4.5-3.4 8.3-8 9-4.6-.7-8-4.5-8-9V6z M9 12l2 2 4-4',
  install: 'M12 3v12M7 10l5 5 5-5M5 21h14',
  logout: 'M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9',
  tour: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20M16.2 7.8l-2.1 6.3-6.3 2.1 2.1-6.3z',
};

// The avatar at the right of the top bar. It holds everything about you: account, admin, install, theme and log out.
export default function ProfileMenu({ user, install, onLogout }) {
  const [open, setOpen] = useState(false);
  const here = useTourHere();
  const navigate = useNavigate();
  const [theme, pickTheme] = useState(getTheme);
  const box = useRef(null);
  const button = useRef(null);
  const items = () => [...(box.current?.querySelectorAll('[role="menuitem"],[role="menuitemradio"]') || [])];

  useEffect(() => {
    if (!open) return undefined;
    pickTheme(getTheme());
    items()[0]?.focus();
    const outside = (e) => { if (!box.current?.contains(e.target)) setOpen(false); };
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [open]);

  const close = (focus = true) => { setOpen(false); if (focus) button.current?.focus(); };
  const onKey = (e) => {
    const list = items();
    const i = list.indexOf(document.activeElement);
    if (e.key === 'Escape') { e.preventDefault(); close(); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); list[(i + 1) % list.length]?.focus(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); list[(i - 1 + list.length) % list.length]?.focus(); }
    else if (e.key === 'Home') { e.preventDefault(); list[0]?.focus(); }
    else if (e.key === 'End') { e.preventDefault(); list.at(-1)?.focus(); }
    else if (e.key === 'Tab') setOpen(false);
  };
  const first = user.name.split(' ')[0];

  return (
    <div className="profile" ref={box} data-tour="profile" onKeyDown={open ? onKey : undefined}>
      <button ref={button} type="button" className="profile-button" aria-haspopup="menu" aria-expanded={open} aria-controls="profile-menu" aria-label={`Your account, ${user.name}`}
        onClick={() => setOpen(!open)} onKeyDown={(e) => { if (e.key === 'ArrowDown' && !open) { e.preventDefault(); setOpen(true); } }}>
        <Avatar name={user.name} src={user.avatar} className="nav-avatar" />
        <span className="profile-first">{first}</span>
        <svg className="profile-chev" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
      </button>
      {open && (
        <div id="profile-menu" className="profile-menu" role="menu" aria-label="Your account">
          <div className="profile-head">
            <Avatar name={user.name} src={user.avatar} />
            <div><b>{user.name}</b><span>{user.email}</span></div>
            <span className="profile-role">{ROLE[user.role] || 'Student'}</span>
          </div>
          <Link role="menuitem" to="/account" onClick={() => close(false)}>{icon(ICON.account)}Account settings</Link>
          {user.role === 'admin' && <Link role="menuitem" to="/admin" onClick={() => close(false)}>{icon(ICON.admin)}Admin console</Link>}
          {install && <button role="menuitem" type="button" onClick={() => { close(); install(); }}>{icon(ICON.install)}Install app</button>}
          <button role="menuitem" type="button" onClick={() => { close(false); if (!here) navigate('/app'); startTour(here || 'welcome'); }}>{icon(ICON.tour)}Take the tour</button>
          <div className="profile-theme" role="group" aria-label="Theme">
            <span>Theme</span>
            <div className="profile-seg">{THEMES.map(([k, label]) => (
              <button key={k} type="button" role="menuitemradio" aria-checked={theme === k} onClick={() => { setTheme(k); pickTheme(k); }}>{label}</button>
            ))}</div>
          </div>
          <hr />
          <button role="menuitem" type="button" className="profile-out" onClick={() => { close(false); onLogout(); }}>{icon(ICON.logout)}Log out</button>
        </div>
      )}
    </div>
  );
}
