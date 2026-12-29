import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useLocation, useMatch, useNavigate } from 'react-router-dom';
import './Tour.css';
import { api } from '../api.js';
import { useSession } from '../session.jsx';
import { shortcut } from './Search.jsx';

// Guided tours. Each step points at an element marked with data-tour="…".
// phone: a different element on small screens (things inside the menu point at the menu button).
// wide: the step is shown only on wide screens; phone cards say the same thing in fewer steps.
const MENU = '.menu-toggle';
export const TOURS = {
  welcome: [
    { title: 'Welcome to Capstep', body: 'A quick look around. It takes less than a minute, and you can skip it any time.' },
    { target: '[data-tour="nav"]', phone: MENU, title: 'Your main pages', body: 'Projects lists every thesis project you lead or joined. Help is where you report a problem to the admins.', phoneBody: 'Open this menu for your projects, Help, your account and logging out.' },
    { target: '[data-tour="search"]', title: 'Search anything', body: `Press ${shortcut} on any page to find tasks, chat messages, daily logs and pages.`, phoneBody: 'Tap the magnifier to find tasks, chat messages, daily logs and pages.' },
    { target: '[data-tour="bell"]', title: 'Notifications', body: 'Tasks given to you, deadlines, comments, chat messages and announcements show here. You can turn on phone alerts too.' },
    { target: '[data-tour="profile"]', phone: MENU, title: 'Your account', body: 'Account settings, light or dark theme, installing the app and logging out. You can take this tour again from here.', phoneBody: 'Your account, installing the app and logging out are at the bottom of this menu.' },
    { target: '[data-tour="start"]', title: 'Start here', body: 'Create a project to get a roadmap made for your type of system, or join your team with the code from your leader.' },
  ],
  project: [
    { target: '[data-tour="p-side"]', phone: MENU, title: 'Your project', body: 'Everything for this project is in this panel. Your progress is at the bottom.', phoneBody: 'This menu holds every part of the project: Roadmap, Chat, Timeline, Calendar, Daily log, Tools, Defense and Report.' },
    { target: '[data-tour="p-roadmap"]', wide: true, title: 'Roadmap', body: 'Your phases and tasks. Finish a task by showing proof, like a note, link or screenshot. The next phase opens when 80% of this one is done.' },
    { target: '[data-tour="p-chat"]', wide: true, title: 'Team chat', body: 'Talk with your team. You can attach a picture or link a task to a message.' },
    { target: '[data-tour="p-timeline"]', wide: true, title: 'Timeline and Calendar', body: 'See who does what and when. Drag a bar on the Timeline to move its dates.' },
    { target: '[data-tour="p-daily"]', wide: true, title: 'Daily log', body: 'Write what you did, the problem you met and your next step. Small notes become strong proof at your defense.' },
    { target: '[data-tour="p-defense"]', wide: true, title: 'Defense', body: 'The schedule, the panel, the score sheet and the revisions the panel asks for.' },
    { target: '[data-tour="p-report"]', wide: true, title: 'Report', body: 'A PDF of your progress for your adviser or instructor.' },
    { target: '[data-tour="p-team"]', title: 'Team and details', body: 'Invite teammates with a code, give roles, and share a read-only link with your adviser.' },
  ],
  instructor: [
    { target: '[data-tour="s-new"]', title: 'Create a section', body: 'Make one section for each class, such as BSIT 4A.' },
    { target: '[data-tour="s-list"]', title: 'Share the code', body: 'Each section has a code. Team leaders type it in their project’s Details to join your class.' },
    { title: 'Follow every team', body: 'Open a section to see each team’s progress, late tasks and last activity. You can set defense schedules and accept proposals. Project pages are read-only for you.' },
  ],
  admin: [
    { target: '[data-tour="a-home"]', phone: '.admin-menu', title: 'Admin console', body: 'This is your own side of Capstep. The dashboard counts students, activity, progress and defenses live.', phoneBody: 'Open this menu for every admin page.' },
    { target: '[data-tour="a-search"]', phone: '.admin-bar .search-button', title: 'Search', body: `Press ${shortcut} to find users and projects by name or email.` },
    { target: '[data-tour="a-projects"]', wide: true, title: 'People and work', body: 'Every project and section, and every user. Change roles, turn accounts off and give password reset codes.' },
    { target: '[data-tour="a-reports"]', wide: true, title: 'Support', body: 'Answer technical reports from students, and post announcements that show in everyone’s bell.' },
    { target: '[data-tour="a-roadmaps"]', wide: true, title: 'Setup', body: 'Edit the roadmaps new projects start with. Every admin change is saved in the Activity log.' },
    { target: '[data-tour="a-student"]', wide: true, title: 'Student view', body: 'Open the student side any time, for example to check your own projects.' },
  ],
};

const NEXT = 'capstep-tour-next';
// Starts a tour on the page it belongs to, even if it was finished before.
export function startTour(id) {
  try { sessionStorage.setItem(NEXT, id); } catch { /* private mode */ }
  window.dispatchEvent(new CustomEvent('capstep:tour', { detail: id }));
}
const phoneNow = () => matchMedia('(max-width: 720px)').matches;

// Which tour belongs to the page you are on.
export function useTourHere() {
  const { pathname } = useLocation();
  const { user } = useSession();
  const inProject = useMatch('/app/p/:id/*');
  if (pathname === '/admin') return 'admin';
  if (inProject) return 'project';
  if (pathname === '/sections' && (user?.role === 'instructor' || user?.role === 'admin')) return 'instructor';
  if (pathname === '/app') return 'welcome';
  return null;
}

export default function TourHost() {
  const { user, setUser } = useSession();
  const here = useTourHere();
  const [run, setRun] = useState(null); // { id, steps, i }
  const pending = useRef(null);

  const begin = useCallback((id) => {
    const steps = TOURS[id].filter((s) => !(s.wide && phoneNow()));
    setRun({ id, steps, i: 0 });
  }, []);

  // Start on its own the first time, or when asked from Help or the avatar menu.
  useEffect(() => {
    if (!user || !here || run) return undefined;
    let asked = null;
    try { asked = sessionStorage.getItem(NEXT); } catch { /* private mode */ }
    const want = asked === here || (!asked && !(user.tours || []).includes(here) && user.emailVerified !== false);
    if (!want) return undefined;
    // Wait until the page has drawn the first thing the tour points at (at most 4 seconds).
    const first = TOURS[here].find((s) => s.target)?.target;
    let tries = 0;
    const timer = setInterval(() => {
      tries += 1;
      if (!first || document.querySelector(first) || tries > 20) {
        clearInterval(timer);
        try { sessionStorage.removeItem(NEXT); } catch { /* private mode */ }
        begin(here);
      }
    }, 200);
    pending.current = timer;
    return () => clearInterval(timer);
  }, [user, here, run, begin]);
  useEffect(() => {
    const ask = (e) => { if (e.detail === here) { clearInterval(pending.current); try { sessionStorage.removeItem(NEXT); } catch { /* */ } begin(here); } };
    window.addEventListener('capstep:tour', ask);
    return () => window.removeEventListener('capstep:tour', ask);
  }, [here, begin]);
  // Leaving the page ends the tour without saving it, so it can show again there.
  const { pathname } = useLocation();
  useEffect(() => { setRun(null); }, [pathname]);

  const finish = () => {
    const id = run.id;
    setRun(null);
    if ((user.tours || []).includes(id)) return;
    setUser({ ...user, tours: [...(user.tours || []), id] });
    api.put('/auth/me/tours', { id, done: true }).then((r) => setUser(r.user)).catch(() => {});
  };
  if (!run) return null;
  return <TourStep key={`${run.id}-${run.i}`} step={run.steps[run.i]} n={run.i} total={run.steps.length}
    onNext={() => (run.i + 1 < run.steps.length ? setRun({ ...run, i: run.i + 1 }) : finish())}
    onBack={() => setRun({ ...run, i: Math.max(0, run.i - 1) })} onSkip={finish} name={user.name.split(' ')[0]} />;
}

const GAP = 12;
function TourStep({ step, n, total, onNext, onBack, onSkip, name }) {
  const phone = phoneNow();
  const selector = (phone && step.phone) || step.target;
  const [rect, setRect] = useState(null);
  const [pos, setPos] = useState(null);
  const card = useRef(null);
  const last = n === total - 1;

  // Find the element, bring it into view and keep the spotlight on it while the page scrolls or resizes.
  useLayoutEffect(() => {
    const el = selector && [...document.querySelectorAll(selector)].find((e) => e.getClientRects().length);
    if (!el) { setRect(null); return undefined; }
    const r0 = el.getBoundingClientRect();
    if (r0.top < 70 || r0.bottom > innerHeight - (phone ? 220 : 40)) el.scrollIntoView({ block: 'center', behavior: 'instant' });
    const measure = () => { const r = el.getBoundingClientRect(); setRect({ top: r.top, left: r.left, width: r.width, height: r.height }); };
    measure();
    addEventListener('resize', measure);
    addEventListener('scroll', measure, true);
    return () => { removeEventListener('resize', measure); removeEventListener('scroll', measure, true); };
  }, [selector, phone]);

  // Put the card below the element, or above it, or beside it; on phones it sits at the bottom.
  useLayoutEffect(() => {
    if (phone || !card.current) { setPos(null); return; }
    const c = card.current.getBoundingClientRect();
    if (!rect) { setPos({ top: Math.max(GAP, (innerHeight - c.height) / 2), left: (innerWidth - c.width) / 2 }); return; }
    const clampX = (x) => Math.min(Math.max(GAP, x), innerWidth - c.width - GAP);
    const clampY = (y) => Math.min(Math.max(GAP, y), innerHeight - c.height - GAP);
    let p;
    if (rect.top + rect.height + GAP + c.height < innerHeight) p = { top: rect.top + rect.height + GAP, left: clampX(rect.left) };
    else if (rect.top - GAP - c.height > 0) p = { top: rect.top - GAP - c.height, left: clampX(rect.left) };
    else if (rect.left + rect.width + GAP + c.width < innerWidth) p = { top: clampY(rect.top), left: rect.left + rect.width + GAP };
    else p = { top: clampY(rect.top), left: clampX(rect.left - c.width - GAP) };
    setPos(p);
  }, [rect, phone]);

  useEffect(() => { card.current?.focus(); }, []);
  // Keys work even if a click moved focus off the card.
  const keys = useRef();
  keys.current = (e) => {
    if (e.key === 'Escape') { e.preventDefault(); onSkip(); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); onNext(); }
    else if (e.key === 'ArrowLeft' && n > 0) { e.preventDefault(); onBack(); }
    else if (e.key === 'Tab') {
      // Keep the keyboard inside the card while the tour is open.
      const list = [...card.current.querySelectorAll('button')];
      const i = list.indexOf(document.activeElement);
      if (e.shiftKey && i <= 0) { e.preventDefault(); list.at(-1).focus(); }
      else if (!e.shiftKey && i === list.length - 1) { e.preventDefault(); list[0].focus(); }
      else if (i < 0) { e.preventDefault(); list[0].focus(); }
    }
  };
  useEffect(() => {
    const on = (e) => keys.current(e);
    addEventListener('keydown', on, true);
    return () => removeEventListener('keydown', on, true);
  }, []);
  const title = n === 0 && step.title === 'Welcome to Capstep' ? `Welcome to Capstep, ${name}` : step.title;
  const pad = 6;
  return (
    <div className="tour">
      <div className="tour-block" aria-hidden="true" />
      {rect ? <div className="tour-spot" aria-hidden="true" style={{ top: rect.top - pad, left: rect.left - pad, width: rect.width + pad * 2, height: rect.height + pad * 2 }} />
        : <div className="tour-dim" aria-hidden="true" />}
      <div ref={card} className={`tour-card${phone ? ' is-phone' : ''}`} role="dialog" aria-modal="true" aria-labelledby="tour-title" aria-describedby="tour-body" tabIndex={-1}
        style={pos ? { top: pos.top, left: pos.left } : phone ? undefined : { visibility: 'hidden' }}>
        <p className="tour-count">Step {n + 1} of {total}</p>
        <h2 id="tour-title">{title}</h2>
        <p id="tour-body">{(phone && step.phoneBody) || step.body}</p>
        <div className="tour-dots" aria-hidden="true">{Array.from({ length: total }, (_, i) => <i key={i} className={i === n ? 'on' : ''} />)}</div>
        <div className="tour-actions">
          <button type="button" className="link" onClick={onSkip}>{last ? 'Close' : 'Skip tour'}</button>
          <span>
            {n > 0 && <button type="button" className="btn line" onClick={onBack}>Back</button>}
            <button type="button" className="btn" onClick={onNext}>{last ? 'Done' : 'Next'}</button>
          </span>
        </div>
      </div>
    </div>
  );
}
