import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import './AdminShell.css';
import '../pages/Choose.css';
import './Glass.css';
import Avatar from './Avatar.jsx';
import SearchHost, { SearchButton, clearRecent } from './Search.jsx';
import TourHost, { startTour } from './Tour.jsx';
import { useSession } from '../session.jsx';
import { api } from '../api.js';
import { Confirm, Logo, useAction, useTitle } from './ui.jsx';

const ICONS = {
  home: 'M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z',
  projects: 'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z',
  sections: 'M4 19V8l8-5 8 5v11M9 19v-6h6v6M2 19h20',
  users: 'M16 19v-1a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v1M9 10a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7M22 19v-1a4 4 0 0 0-3-3.9M16 3.1a3.5 3.5 0 0 1 0 6.8',
  reports: 'M12 8v5M12 16h.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0',
  news: 'M3 11v2a1 1 0 0 0 1 1h2l5 4V6L6 10H4a1 1 0 0 0-1 1zM15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13',
  roadmaps: 'M9 4 3 6v14l6-2 6 2 6-2V4l-6 2zM9 4v14M15 6v14',
  activity: 'M22 12h-4l-3 9L9 3l-3 9H2',
  student: 'M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4M10 17l5-5-5-5M15 12H3',
  account: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8M4 21a8 8 0 0 1 16 0',
  logout: 'M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9',
  tour: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20M16.2 7.8l-2.1 6.3-6.3 2.1 2.1-6.3z',
};
export const Icon = ({ name, size = 18 }) => <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={ICONS[name]} /></svg>;

const GROUPS = [
  { label: 'Overview', links: [['', 'Dashboard', 'home']] },
  { label: 'People and work', links: [['projects', 'Projects', 'projects'], ['sections', 'Sections', 'sections'], ['users', 'Users', 'users', 'passwords']] },
  { label: 'Support', links: [['reports', 'Reports', 'reports', 'reports'], ['announcements', 'Announcements', 'news']] },
  { label: 'Setup', links: [['roadmaps', 'Roadmaps', 'roadmaps'], ['activity', 'Activity log', 'activity']] },
];

// The heading every console page starts with.
export function AdminPage({ title, lead, actions, children, narrow }) {
  useTitle(`${title} · Admin`);
  return (
    <main className={`page admin-page${narrow ? ' narrow' : ''}`}>
      <div className="head"><div><p className="eyebrow">Admin console</p><h1>{title}</h1>{lead && <p className="lead-hint">{lead}</p>}</div>{actions && <div className="row">{actions}</div>}</div>
      {children}
    </main>
  );
}

// The admin side of Capstep: its own sidebar and pages. Student pages stay one click away.
export default function AdminShell() {
  const { user } = useSession();
  const { pathname } = useLocation();
  const [menu, setMenu] = useState(false);
  const [asking, setAsking] = useState(false);
  const [badges, setBadges] = useState({});
  const navigate = useNavigate();
  const toggle = useRef(null);
  const side = useRef(null);
  const { run, busy, error, setError } = useAction(async () => {
    await import('../push.js').then((m) => m.turnOff()).catch(() => {});
    clearRecent();
    await api.post('/auth/logout');
    location.assign('/');
  });

  useEffect(() => { setMenu(false); api.get('/admin/badges').then(setBadges).catch(() => {}); }, [pathname]);
  useEffect(() => {
    if (!menu) return undefined;
    const close = (e) => { if (e.key === 'Escape') { setMenu(false); toggle.current?.focus(); } };
    document.addEventListener('keydown', close);
    document.body.style.overflow = 'hidden';
    side.current?.querySelector('a,button')?.focus();
    return () => { document.removeEventListener('keydown', close); document.body.style.overflow = ''; };
  }, [menu]);

  return (
    <div className="admin choose glass-page">
      <div className="choose-blobs" aria-hidden="true"><i /><i /><i /></div>
      <a className="skip" href="#admin-content">Skip to content</a>
      <header className="admin-bar">
        <button ref={toggle} className="admin-menu" aria-expanded={menu} aria-controls="admin-side" aria-label={menu ? 'Close menu' : 'Open menu'} onClick={() => setMenu(!menu)}>
          <span aria-hidden="true" /><span aria-hidden="true" /><span aria-hidden="true" />
          {(badges.reports > 0 || badges.passwords > 0) && !menu && <span className="dot-badge" aria-hidden="true">{(badges.reports || 0) + (badges.passwords || 0)}</span>}
        </button>
        <Link to="/admin" className="admin-brand" aria-label="Capstep admin console"><Logo size={28} /><span className="admin-tag">Admin</span></Link>
        <SearchButton />
      </header>
      <SearchHost />
      <TourHost />
      {menu && <div className="admin-backdrop" aria-hidden="true" onClick={() => setMenu(false)} />}
      <aside id="admin-side" ref={side} className={`admin-side${menu ? ' is-open' : ''}`} aria-label="Admin console">
        <div className="admin-side-head">
          <Link to="/admin" className="admin-brand" aria-label="Capstep admin console"><Logo size={30} /><span className="admin-tag">Admin</span></Link>
          <button className="admin-close" aria-label="Close menu" onClick={() => setMenu(false)}>✕</button>
        </div>
        <SearchButton className="search-wide" label tour="a-search" />
        <nav aria-label="Admin pages">
          {GROUPS.map((g) => (
            <div key={g.label} className="admin-group">
              <p className="admin-label">{g.label}</p>
              {g.links.map(([to, label, icon, badge]) => (
                <NavLink key={label} data-tour={`a-${to || 'home'}`} to={`/admin${to && `/${to}`}`} end={!to} aria-label={badge && badges[badge] ? `${label}, ${badges[badge]} waiting` : undefined}>
                  <Icon name={icon} /><span>{label}</span>{badge && badges[badge] > 0 && <span className="admin-count" aria-hidden="true">{badges[badge]}</span>}
                </NavLink>
              ))}
            </div>
          ))}
        </nav>
        <div className="admin-foot">
          <Link to="/app" data-tour="a-student"><Icon name="student" /><span>Student view</span></Link>
          <NavLink to="/admin/account"><Avatar name={user.name} src={user.avatar} className="tiny" /><span className="admin-me"><b>{user.name}</b><small>Account</small></span></NavLink>
          <button onClick={() => { setMenu(false); if (pathname !== '/admin') navigate('/admin'); startTour('admin'); }}><Icon name="tour" /><span>Take the tour</span></button>
          <button onClick={() => { setError(null); setAsking(true); }}><Icon name="logout" /><span>Log out</span></button>
        </div>
      </aside>
      <div id="admin-content" className="admin-main"><Outlet /></div>
      {asking && <Confirm title="Do you want to log out?" yes="Yes, log out" no="Stay logged in" busy={!!busy} error={error?.message} onYes={() => run()} onClose={() => setAsking(false)}>You will need your password and the code from your phone to come back.</Confirm>}
    </div>
  );
}
