import { NavLink } from 'react-router-dom';
import { useUnread } from '../chatUnread.js';

const icon = (d) => <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>;
export const projectPages = [
  ['', 'Dashboard', 'M4 13h6V4H4zM14 20h6V11h-6zM4 20h6v-3H4zM14 7h6V4h-6z'],
  ['roadmap', 'Roadmap', 'M4 20h4v-5h5v-5h5V4h2'],
  ['timeline', 'Timeline', 'M4 6h9M8 12h10M6 18h7M4 3v18'],
  ['chat', 'Chat', 'M4 5h16v11H9l-5 4zM8 9h8M8 12h5'],
  ['calendar', 'Calendar', 'M4 6h16v14H4zM4 10h16M8 3v5M16 3v5M8 14h.01M12 14h.01M16 14h.01M8 17h.01M12 17h.01'],
  ['daily', 'Daily log', 'M5 5h14v15H5zM5 10h14M9 3v4M15 3v4'],
  ['chapters', 'Chapters', 'M4 4h6a2 2 0 0 1 2 2v14a2 2 0 0 0-2-2H4zM20 4h-6a2 2 0 0 0-2 2v14a2 2 0 0 1 2-2h6zM7 8h2M15 8h2'],
  ['tools', 'Tools', 'M8 7l-5 5 5 5M16 7l5 5-5 5'],
  ['defense', 'Defense', 'M12 3l9 4-9 4-9-4zM7 9v5c0 1.7 2.2 3 5 3s5-1.3 5-3V9M21 7v6'],
  ['history', 'History', 'M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5M12 7v5l3 2'],
  ['report', 'Report', 'M6 3h8l4 4v14H6zM9 12h6M9 16h6'],
];

// The project sections, used by the side panel on wide screens and the phone menu.
export default function ProjectNav({ id, className = 'side-nav' }) {
  const unread = useUnread(id);
  return (
    <ul className={className}>
      {projectPages.map(([to, title, d]) => <li key={title} data-tour={`p-${to || 'dashboard'}`}><NavLink to={`/app/p/${id}${to ? `/${to}` : ''}`} end={!to} aria-label={to === 'chat' && unread ? `Chat, ${unread} unread` : undefined}>{icon(d)}<span>{title}</span>{to === 'chat' && unread > 0 && <span className="dot-badge" aria-hidden="true">{unread > 99 ? '99+' : unread}</span>}</NavLink></li>)}
    </ul>
  );
}
