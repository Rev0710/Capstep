import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useMatch, useNavigate } from 'react-router-dom';
import './Search.css';
import { api } from '../api.js';
import { useSession } from '../session.jsx';
import { setTheme } from '../theme.js';
import { projectPages } from './ProjectNav.jsx';

// Ctrl+K (or ⌘K) search. A button anywhere opens it with an event, so there is only one box and one shortcut.
const OPEN = 'capstep:search';
const RECENT = 'capstep-recent';
export const openSearch = () => window.dispatchEvent(new Event(OPEN));
export const clearRecent = () => { try { localStorage.removeItem(RECENT); } catch { /* private mode */ } };
const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
export const shortcut = isMac ? '⌘K' : 'Ctrl K';

const ICONS = {
  search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14M21 21l-4.3-4.3',
  page: 'M6 3h8l4 4v14H6zM14 3v4h4',
  project: 'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z',
  task: 'M9 11l3 3L22 4M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11',
  chat: 'M4 5h16v11H9l-5 4zM8 9h8M8 12h5',
  log: 'M5 5h14v15H5zM5 10h14M9 3v4M15 3v4',
  user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8M4 21a8 8 0 0 1 16 0',
  action: 'M13 2 3 14h9l-1 8 10-12h-9z',
  recent: 'M12 7v5l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0',
};
const Icon = ({ name }) => <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={ICONS[name]} /></svg>;

export function SearchButton({ className = 'search-button', label = false, tour }) {
  return (
    <button type="button" className={className} data-tour={tour} onClick={openSearch} aria-label={`Search (${shortcut})`} aria-keyshortcuts={isMac ? 'Meta+K' : 'Control+K'}>
      <Icon name="search" />{label && <><span>Search…</span><kbd>{shortcut}</kbd></>}
    </button>
  );
}

const readRecent = () => { try { return JSON.parse(localStorage.getItem(RECENT) || '[]').slice(0, 6); } catch { return []; } };
function remember(item) {
  if (!item.to) return;
  const next = [{ label: item.label, sub: item.sub || '', to: item.to, icon: item.icon }, ...readRecent().filter((r) => r.to !== item.to)].slice(0, 6);
  try { localStorage.setItem(RECENT, JSON.stringify(next)); } catch { /* private mode */ }
}
const day = (d) => new Date(`${d}T00:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

// The words that match are shown in bold.
function Mark({ text, q }) {
  if (!q) return text;
  const i = text.toLowerCase().indexOf(q.toLowerCase());
  if (i < 0) return text;
  return <>{text.slice(0, i)}<mark>{text.slice(i, i + q.length)}</mark>{text.slice(i + q.length)}</>;
}

export default function SearchHost() {
  const { user } = useSession();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const inProject = useMatch('/app/p/:id/*')?.params.id;
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [found, setFound] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [active, setActive] = useState(0);
  const [recent, setRecent] = useState([]);
  const input = useRef(null);
  const list = useRef(null);
  const back = useRef(null);
  const ask = useRef(0);

  useEffect(() => {
    const show = () => { back.current = document.activeElement; setRecent(readRecent()); setOpen(true); };
    const key = (e) => {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'k') { e.preventDefault(); if (open) setOpen(false); else show(); }
    };
    window.addEventListener(OPEN, show);
    window.addEventListener('keydown', key);
    return () => { window.removeEventListener(OPEN, show); window.removeEventListener('keydown', key); };
  }, [open]);
  useEffect(() => { setOpen(false); }, [pathname]);
  useEffect(() => {
    if (!open) { setQ(''); setFound(null); setError(''); back.current?.focus?.(); return undefined; }
    input.current?.focus();
    const lock = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = lock; };
  }, [open]);

  // Ask the server after a short pause in typing. Older answers are ignored.
  useEffect(() => {
    const text = q.trim();
    setError('');
    if (text.length < 2) { setFound(null); setLoading(false); return undefined; }
    setLoading(true);
    const n = ++ask.current;
    const timer = setTimeout(() => {
      api.get(`/search?q=${encodeURIComponent(text)}`)
        .then((r) => { if (n === ask.current) setFound(r); })
        .catch((e) => { if (n === ask.current) setError(e.message); })
        .finally(() => { if (n === ask.current) setLoading(false); });
    }, 200);
    return () => clearTimeout(timer);
  }, [q]);

  const admin = user?.role === 'admin';
  const dark = typeof document !== 'undefined' && document.documentElement.dataset.theme === 'dark';
  const pages = useMemo(() => {
    const list = [];
    if (inProject) {
      for (const [to, title] of [...projectPages, ['team', 'Team'], ['details', 'Project details']]) list.push({ label: title, sub: 'This project', to: `/app/p/${inProject}${to ? `/${to}` : ''}`, icon: 'page' });
    }
    list.push({ label: 'My projects', to: '/app', icon: 'page' }, { label: 'Account', to: admin && pathname.startsWith('/admin') ? '/admin/account' : '/account', icon: 'page' }, { label: 'Help', to: '/help', icon: 'page' });
    if (user?.role === 'instructor' || admin) list.push({ label: 'Class sections', to: '/sections', icon: 'page' });
    if (admin) {
      for (const [to, title] of [['', 'Admin dashboard'], ['projects', 'All projects'], ['sections', 'All sections'], ['users', 'Users'], ['reports', 'Technical reports'], ['announcements', 'Announcements'], ['roadmaps', 'Roadmaps'], ['activity', 'Activity log']]) list.push({ label: title, sub: 'Admin console', to: `/admin${to && `/${to}`}`, icon: 'page' });
    }
    return list;
  }, [inProject, admin, user?.role, pathname]);
  const actions = useMemo(() => [
    { label: 'New project', to: '/app/new', icon: 'action', keep: false },
    ...(inProject ? [{ label: 'Write today’s log', sub: 'Daily log', to: `/app/p/${inProject}/daily`, icon: 'action', keep: false }] : []),
    { label: dark ? 'Switch to light mode' : 'Switch to dark mode', icon: 'action', run: () => setTheme(dark ? 'light' : 'dark') },
    { label: 'Report a problem', sub: 'Help', to: '/help', icon: 'action', keep: false },
  ], [inProject, dark]);

  // Everything shown, in order, with a group name on the first item of each group.
  const groups = useMemo(() => {
    const text = q.trim();
    const match = (i) => `${i.label} ${i.sub || ''}`.toLowerCase().includes(text.toLowerCase());
    const out = [];
    const add = (name, items) => { if (items.length) out.push({ name, items }); };
    if (!text) {
      add('Recent', recent.map((r) => ({ ...r, icon: 'recent' })));
      add('Quick actions', actions);
      add('Pages', pages.slice(0, inProject ? 11 : 8));
      return out;
    }
    add('Quick actions', actions.filter(match));
    add('Pages', pages.filter(match).slice(0, 8));
    if (found) {
      add('Projects', found.projects.map((p) => ({ label: p.title, sub: p.sub, to: `/app/p/${p.id}`, icon: 'project' })));
      add('Tasks', found.tasks.map((t) => ({ label: t.title, sub: `${t.projectTitle}${t.done ? ' · done' : ''}`, to: `/app/p/${t.project}/roadmap?task=${t.id}`, icon: 'task' })));
      add('Chat messages', found.messages.map((m) => ({ label: m.text, sub: `${m.by} · ${m.projectTitle}`, to: `/app/p/${m.project}/chat`, icon: 'chat' })));
      add('Daily logs', found.logs.map((l) => ({ label: l.text, sub: `${l.by} · ${day(l.date)} · ${l.projectTitle}`, to: `/app/p/${l.project}/daily#log-${l.id}`, icon: 'log' })));
      add('Users', found.users.map((u) => ({ label: u.name, sub: `${u.email} · ${u.role === 'user' ? 'student' : u.role}`, to: `/admin/users?q=${encodeURIComponent(u.email)}`, icon: 'user' })));
      add('Every project (admin)', found.all.map((p) => ({ label: p.title, sub: p.leader, to: `/admin/projects/${p.id}`, icon: 'project' })));
    }
    return out;
  }, [q, found, recent, actions, pages, inProject]);
  const flat = groups.flatMap((g) => g.items);
  useEffect(() => { setActive(0); }, [q, found]);
  useEffect(() => { list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' }); }, [active]);

  if (!open || !user) return null;
  const choose = (item) => {
    if (!item) return;
    if (item.run) { item.run(); setOpen(false); return; }
    if (item.keep !== false) remember(item);
    setOpen(false);
    navigate(item.to);
  };
  const onKey = (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => (flat.length ? (a + 1) % flat.length : 0)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => (flat.length ? (a - 1 + flat.length) % flat.length : 0)); }
    else if (e.key === 'Home' && e.ctrlKey) { e.preventDefault(); setActive(0); }
    else if (e.key === 'Enter') { e.preventDefault(); choose(flat[active]); }
    else if (e.key === 'Escape') { e.preventDefault(); setOpen(false); }
    else if (e.key === 'Tab') e.preventDefault(); // the box keeps focus while it is open
  };
  const text = q.trim();
  let n = -1;
  return (
    <div className="search-layer" onPointerDown={(e) => { if (e.target === e.currentTarget) setOpen(false); }}>
      <div className="search-box" role="dialog" aria-modal="true" aria-label="Search Capstep">
        <div className="search-input">
          <Icon name="search" />
          <input ref={input} role="combobox" aria-expanded="true" aria-controls="search-results" aria-autocomplete="list" aria-activedescendant={flat.length ? `search-opt-${active}` : undefined}
            placeholder={admin ? 'Search tasks, chats, logs, users, projects…' : 'Search tasks, chats, logs and pages…'} value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={onKey} maxLength="60" autoComplete="off" spellCheck="false" />
          {loading && <span className="search-spin" aria-hidden="true" />}
          <button type="button" className="search-close" onClick={() => setOpen(false)}>Esc</button>
        </div>
        <ul id="search-results" ref={list} role="listbox" aria-label="Results" className="search-results">
          {groups.map((g) => (
            <li key={g.name} role="presentation">
              <p className="search-group" aria-hidden="true">{g.name}</p>
              <ul role="presentation">{g.items.map((item) => {
                n += 1;
                const i = n;
                return (
                  <li key={`${g.name}-${item.to || item.label}-${i}`} id={`search-opt-${i}`} role="option" aria-selected={i === active} className="search-item" onPointerMove={() => setActive(i)} onClick={() => choose(item)}>
                    <span className={`search-icon is-${item.icon}`}><Icon name={item.icon} /></span>
                    <span className="search-text"><span><Mark text={item.label} q={text} /></span>{item.sub && <small>{item.sub}</small>}</span>
                    {i === active && <span className="search-enter" aria-hidden="true">↵</span>}
                  </li>
                );
              })}</ul>
            </li>
          ))}
        </ul>
        <div className="search-status" role="status">
          {error ? error : text.length === 1 ? 'Type one more letter to search your projects.' : text && found && !loading && flat.length === 0 ? `Nothing found for “${text}”.` : text && found && !loading ? `${flat.length} ${flat.length === 1 ? 'result' : 'results'}` : ''}
        </div>
        <p className="search-keys" aria-hidden="true"><span><kbd>↑</kbd><kbd>↓</kbd> to move</span><span><kbd>Enter</kbd> to open</span><span><kbd>Esc</kbd> to close</span><span className="search-keys-k"><kbd>{shortcut}</kbd> anywhere</span></p>
      </div>
    </div>
  );
}
