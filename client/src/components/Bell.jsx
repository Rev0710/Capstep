import { useCallback, useEffect, useRef, useState } from 'react';
import './Bell.css';
import { useLocation, useNavigate } from 'react-router-dom';
import { api } from '../api.js';
import { pushState, turnOn } from '../push.js';

const HINT_KEY = 'capstep-push-hint';
// A small offer at the bottom of the bell to get alerts on this device. It shows only when push can be turned on here.
function PushHint() {
  const [show, setShow] = useState(false);
  const [msg, setMsg] = useState('');
  useEffect(() => {
    let live = true;
    try { if (localStorage.getItem(HINT_KEY)) return undefined; } catch { /* private mode */ }
    pushState().then((s) => live && setShow(s.state === 'off')).catch(() => {});
    return () => { live = false; };
  }, []);
  const hide = () => { try { localStorage.setItem(HINT_KEY, 'no'); } catch { /* private mode */ } setShow(false); };
  if (!show && !msg) return null;
  if (msg) return <p className="bell-push hint" role="status">{msg}</p>;
  const on = async () => {
    const s = await turnOn().catch(() => 'error');
    setShow(false);
    setMsg(s === 'on' ? 'Alerts are on for this device.' : s === 'blocked' ? 'Notifications are blocked in this browser. You can allow them in the site settings.' : 'We could not turn on alerts. Try again in Account.');
    if (s === 'on') hide();
  };
  return (
    <div className="bell-push">
      <p><b>Get alerts on this device</b><span className="hint">Even when Capstep is closed.</span></p>
      <div className="row"><button className="btn" onClick={on}>Turn on</button><button className="link" onClick={hide}>Not now</button></div>
    </div>
  );
}

const CHECK_EVERY = 30_000;
const dayName = (d) => {
  const today = new Date().toLocaleDateString('en-CA');
  const tomorrow = new Date(Date.now() + 86_400_000).toLocaleDateString('en-CA');
  return d === today ? 'today' : d === tomorrow ? 'tomorrow' : new Date(`${d}T00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
};
const ago = (at) => {
  const s = (Date.now() - new Date(at)) / 1000;
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86_400) return `${Math.floor(s / 3600)} h ago`;
  return new Date(at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
};
const names = (list) => (list.length <= 2 ? list.join(' and ') : `${list.slice(0, -1).join(', ')} and ${list.at(-1)}`);

// What each item says, and where it goes.
function describe(n) {
  const task = <b>{n.taskTitle}</b>;
  if (n.kind === 'assigned') return { icon: 'task', text: <>{n.by} gave you {task}{n.text && <>, due {dayName(n.text)}</>}.</> };
  if (n.kind === 'due') return { icon: 'clock', text: <>{task} is due {dayName(n.text)}.</> };
  if (n.kind === 'defense') return { icon: 'defense', text: <>Your defense for <b>{n.projectTitle}</b> is {dayName(n.text) === 'tomorrow' || dayName(n.text) === 'today' ? dayName(n.text) : `on ${dayName(n.text)}`}{n.by && <>, {n.by}</>}.</> };
  if (n.kind === 'chapter') {
    if (n.by === 'due' || n.by === 'late') { const [name, d] = n.text.split('|'); return { icon: n.by === 'late' ? 'late' : 'clock', text: <><b>{name}</b> {n.by === 'late' ? 'is late. It was' : 'is'} due {dayName(d)}.</> }; }
    return { icon: 'task', text: <>{n.by} reviewed <b>{n.text}</b></> };
  }
  if (n.kind === 'recommendation') return { icon: 'defense', text: <>{n.by} gave you a panel recommendation: <q>{n.text}</q></> };
  if (n.kind === 'late') return { icon: 'late', text: <>{task} is late. It was due {dayName(n.text)}.</> };
  return { icon: 'comment', text: <>{n.count > 1 ? `${n.count} new comments` : `${n.by} commented`} on {task}: <q>{n.text}</q></> };
}
const icons = {
  task: 'M9 11l3 3L22 4M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11',
  clock: 'M12 7v5l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0',
  late: 'M12 8v5M12 16h.01M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0',
  comment: 'M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z',
  chat: 'M4 5h16v11H9l-5 4zM8 9h8M8 12h5',
  defense: 'M12 3l9 4-9 4-9-4zM7 9v5c0 1.7 2.2 3 5 3s5-1.3 5-3V9M21 7v6',
  news: 'M3 11v2a1 1 0 0 0 1 1h2l5 4V6L6 10H4a1 1 0 0 0-1 1zM15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13',
};
const Icon = ({ d }) => <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>;

// The bell in the top bar: tasks given to you, deadlines, comments on your tasks, and new chat messages.
export default function Bell() {
  const [data, setData] = useState(null);
  const [open, setOpen] = useState(false);
  const [shown, setShown] = useState(null); // the announcement opened in the panel
  const box = useRef(null);
  const button = useRef(null);
  const navigate = useNavigate();
  const { pathname } = useLocation();

  const load = useCallback(() => api.get('/notifications').then(setData).catch(() => {}), []);
  useEffect(() => { load(); }, [load, pathname]);
  useEffect(() => {
    const timer = setInterval(() => { if (document.visibilityState === 'visible') load(); }, CHECK_EVERY);
    const back = () => { if (document.visibilityState === 'visible') load(); };
    document.addEventListener('visibilitychange', back);
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', back); };
  }, [load]);
  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => { if (e.key === 'Escape') { setOpen(false); button.current?.focus(); } };
    const outside = (e) => { if (!box.current?.contains(e.target)) setOpen(false); };
    document.addEventListener('keydown', close);
    document.addEventListener('pointerdown', outside);
    return () => { document.removeEventListener('keydown', close); document.removeEventListener('pointerdown', outside); };
  }, [open]);

  const unread = data?.unread || 0;
  const go = (to, id) => {
    setOpen(false);
    if (id) {
      setData((d) => ({ ...d, unread: Math.max(0, d.unread - 1), items: d.items.map((n) => (n.id === id && !n.read ? { ...n, read: true } : n)) }));
      api.post('/notifications/read', { ids: [id] }).catch(() => {});
    }
    navigate(to);
  };
  // An announcement opens in place. Reading it marks it, and the older ones, as read.
  const openNews = (a) => {
    setShown(shown === a.id ? null : a.id);
    if (a.read) return;
    setData((d) => {
      const news = d.news.map((x) => (new Date(x.at) <= new Date(a.at) ? { ...x, read: true } : x));
      return { ...d, news, unread: Math.max(0, d.unread - (d.news.filter((x) => !x.read).length - news.filter((x) => !x.read).length)) };
    });
    api.post('/notifications/read', { ids: [a.id] }).catch(() => {});
  };
  const readAll = () => {
    setData((d) => ({ ...d, unread: d.chats.reduce((s, c) => s + c.count, 0), items: d.items.map((n) => ({ ...n, read: true })), news: (d.news || []).map((a) => ({ ...a, read: true })) }));
    api.post('/notifications/read', {}).then(load).catch(() => {});
  };
  const empty = data && !data.items.length && !data.chats.length && !data.news?.length;

  return (
    <div className="bell" ref={box} data-tour="bell">
      <button ref={button} className="bell-button" aria-expanded={open} aria-controls="bell-panel" aria-label={unread ? `Notifications, ${unread} new` : 'Notifications'} onClick={() => { setOpen(!open); if (!open) load(); }}>
        <svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.94 1.94 0 0 0 3.4 0" /></svg>
        {unread > 0 && <span className="dot-badge" aria-hidden="true">{unread > 99 ? '99+' : unread}</span>}
      </button>
      {open && (
        <section id="bell-panel" className="bell-panel" aria-label="Notifications">
          <div className="bell-head"><h2>Notifications</h2>{(data?.items.some((n) => !n.read) || data?.news?.some((a) => !a.read)) && <button className="link" onClick={readAll}>Mark all as read</button>}</div>
          {!data && <p className="hint bell-empty">Loading…</p>}
          {empty && <div className="bell-empty"><b>You are all caught up.</b><p className="hint">Tasks given to you, deadlines, comments on your tasks and new chat messages show here.</p></div>}
          <ul className="bell-list">
            {data?.news?.map((a) => (
              <li key={`news-${a.id}`}><button className={`bell-item${a.read ? '' : ' unread'}`} aria-expanded={shown === a.id} onClick={() => openNews(a)}>
                <span className="bell-icon news"><Icon d={icons.news} /></span>
                <span className="bell-text"><span><b>{a.title}</b></span>{shown === a.id && a.body && <span className="bell-news-body">{a.body}</span>}<small>Announcement{a.by && ` from ${a.by}`} · {ago(a.at)}</small></span>
                {!a.read && <span className="bell-dot" aria-label="New" />}
              </button></li>
            ))}
            {data?.chats.map((c) => (
              <li key={`chat-${c.project}`}><button className="bell-item unread" onClick={() => go(`/app/p/${c.project}/chat`)}>
                <span className="bell-icon chat"><Icon d={icons.chat} /></span>
                <span className="bell-text"><span>{c.count} new {c.count === 1 ? 'message' : 'messages'} from {names(c.from)}</span><small>{c.projectTitle} · {ago(c.at)}</small></span>
              </button></li>
            ))}
            {data?.items.map((n) => {
              const { icon, text } = describe(n);
              return (
                <li key={n.id}><button className={`bell-item${n.read ? '' : ' unread'}`} onClick={() => go(n.kind === 'defense' ? `/app/p/${n.project}/defense` : n.kind === 'recommendation' ? `/app/p/${n.project}/defense#recommendations` : n.kind === 'chapter' ? `/app/p/${n.project}/chapters` : `/app/p/${n.project}/roadmap?task=${n.task}`, n.id)}>
                  <span className={`bell-icon ${icon}`}><Icon d={icons[icon]} /></span>
                  <span className="bell-text"><span>{text}</span><small>{n.projectTitle} · {ago(n.at)}</small></span>
                  {!n.read && <span className="bell-dot" aria-label="New" />}
                </button></li>
              );
            })}
          </ul>
          <PushHint />
        </section>
      )}
    </div>
  );
}
