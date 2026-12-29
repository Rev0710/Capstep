import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useMatch } from 'react-router-dom';
import ProjectNav from './ProjectNav.jsx';
import Avatar from './Avatar.jsx';
import Bell from './Bell.jsx';
import ProfileMenu from './ProfileMenu.jsx';
import TourHost from './Tour.jsx';
import SearchHost, { SearchButton, clearRecent } from './Search.jsx';
import { useSession } from '../session.jsx';
import { api } from '../api.js';
import { Confirm, Logo, useAction } from './ui.jsx';
import '../pages/Choose.css';
import './Glass.css';

// Pages that sit on the soft colour backdrop with glass cards.
const GLASS = /^\/(app\/?$|app\/new\/?$|join(\/|$)|account\/?$|help\/?$)/;

export default function Shell() {
  const { user, install } = useSession();
  const [asking, setAsking] = useState(false);
  const { run, busy, error, setError } = useAction(async () => {
    // This device stops getting the alerts of the person who logs out.
    await import('../push.js').then((m) => m.turnOff()).catch(() => {});
    clearRecent(); // the next person on this device should not see what you opened
    await api.post('/auth/logout');
    location.assign('/');
  });
  // A dot on Help when an admin answered one of your technical reports.
  const { pathname } = useLocation();
  const [unread, setUnread] = useState(0);
  useEffect(() => {
    let live = true;
    if (pathname !== '/help') api.get('/reports/unread').then((r) => live && setUnread(r.unread)).catch(() => {});
    const seen = () => setUnread(0);
    window.addEventListener('capstep:reports-seen', seen);
    return () => { live = false; window.removeEventListener('capstep:reports-seen', seen); };
  }, [pathname]);
  // On phones the links fold into a menu behind a three-line button.
  const [menu, setMenu] = useState(false);
  const toggle = useRef(null);
  const drawer = useRef(null);
  const inProject = useMatch('/app/p/:id/*')?.params.id;
  useEffect(() => setMenu(false), [pathname]);
  useEffect(() => {
    if (!menu) return;
    const close = (e) => { if (e.key === 'Escape') { setMenu(false); toggle.current?.focus(); } };
    const outside = (e) => { if (!e.target.closest('.top')) setMenu(false); };
    // The page behind the drawer should not scroll, and keyboard users start inside the drawer.
    const phone = matchMedia('(max-width: 720px)').matches;
    if (phone) { document.body.style.overflow = 'hidden'; drawer.current?.querySelector('a,button')?.focus(); }
    document.addEventListener('keydown', close);
    document.addEventListener('pointerdown', outside);
    return () => { document.body.style.overflow = ''; document.removeEventListener('keydown', close); document.removeEventListener('pointerdown', outside); };
  }, [menu]);
  return (
    <>
      <a className="skip" href="#content">Skip to content</a>
      <header className="top app-top">
        <Link to="/app" aria-label="Capstep, my projects"><Logo /></Link>
        <button ref={toggle} className={`menu-toggle${menu ? ' is-open' : ''}`} aria-expanded={menu} aria-controls="main-nav" aria-label={menu ? 'Close menu' : 'Open menu'} onClick={() => setMenu(!menu)}>
          <span aria-hidden="true" /><span aria-hidden="true" /><span aria-hidden="true" />
          {unread > 0 && !menu && <span className="dot-badge" aria-hidden="true">{unread}</span>}
        </button>
        {menu && <div className="menu-backdrop" aria-hidden="true" onClick={() => setMenu(false)} />}
        <nav id="main-nav" ref={drawer} aria-label="Main" data-tour="nav" className={menu ? 'is-open' : ''} onClick={(e) => { if (e.target.closest('a,button')) setMenu(false); }}>
          <div className="drawer-head"><Logo /><button className="drawer-close" aria-label="Close menu">✕</button></div>
          {inProject && <div className="drawer-project"><p className="side-label">This project</p><ProjectNav id={inProject} /><p className="side-label">Account</p></div>}
          <NavLink to="/app" end>Projects</NavLink>
          {(user.role === 'instructor' || user.role === 'admin') && <NavLink to="/sections">Sections</NavLink>}
          <NavLink to="/help" aria-label={unread ? `Help, ${unread} new ${unread === 1 ? 'answer' : 'answers'}` : undefined}>Help{unread > 0 && <span className="dot-badge" aria-hidden="true">{unread}</span>}</NavLink>
          {/* On phones the account items live in the drawer; on wider screens they are in the avatar menu. */}
          {user.role === 'admin' && <Link to="/admin" className="drawer-only">Admin console</Link>}
          <NavLink to="/account" className="account-link drawer-only"><Avatar name={user.name} src={user.avatar} className="tiny" />Account</NavLink>
          {install && <button className="drawer-only" onClick={install}>Install app</button>}
          <button className="drawer-only" onClick={() => { setError(null); setAsking(true); }}>Log out</button>
        </nav>
        <div className="top-actions">
          <SearchButton className="search-button search-field" label tour="search" />
          <Bell />
          <ProfileMenu user={user} install={install} onLogout={() => { setError(null); setAsking(true); }} />
        </div>
      </header>
      <SearchHost />
      <TourHost />
      {GLASS.test(pathname)
        ? <div id="content" className="choose glass-page"><div className="choose-blobs" aria-hidden="true"><i /><i /><i /></div><Outlet /></div>
        : <div id="content"><Outlet /></div>}
      {asking && <Confirm title="Do you want to log out?" yes="Yes, log out" no="Stay logged in" busy={!!busy} error={error?.message} onYes={() => run()} onClose={() => setAsking(false)}>Your saved work is safe. If you are still typing a note or a log, save it first.</Confirm>}
    </>
  );
}
