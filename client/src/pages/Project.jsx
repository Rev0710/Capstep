import { useCallback, useEffect, useState } from 'react';
import { NavLink, Outlet, useParams, Link } from 'react-router-dom';
import { api } from '../api.js';
import { Loading, Problem, useTitle } from '../components/ui.jsx';

const icon = (d) => <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>;
const tabs = [
  ['', 'Dashboard', 'M4 13h6V4H4zM14 20h6V11h-6zM4 20h6v-3H4zM14 7h6V4h-6z'],
  ['roadmap', 'Roadmap', 'M4 20h4v-5h5v-5h5V4h2'],
  ['daily', 'Daily log', 'M5 5h14v15H5zM5 10h14M9 3v4M15 3v4'],
  ['tools', 'Tools', 'M8 7l-5 5 5 5M16 7l5 5-5 5'],
  ['report', 'Report', 'M6 3h8l4 4v14H6zM9 12h6M9 16h6'],
];

export default function Project() {
  const { id } = useParams();
  const [project, setProject] = useState(null);
  const [error, setError] = useState(null);
  const load = useCallback(() => { setError(null); api.get(`/projects/${id}`).then((r) => setProject(r.project)).catch(setError); }, [id]);
  useEffect(load, [load]);
  // Get the latest work of your teammates when you come back to this tab.
  useEffect(() => {
    const refresh = () => { if (document.visibilityState === 'visible') api.get(`/projects/${id}`).then((r) => setProject(r.project)).catch(() => {}); };
    document.addEventListener('visibilitychange', refresh);
    return () => document.removeEventListener('visibilitychange', refresh);
  }, [id]);
  useTitle(project?.title);
  if (error) return <main className="page"><Problem onRetry={error.status === 404 ? undefined : load}>{error.message}</Problem><Link to="/app">Back to my projects</Link></main>;
  if (!project) return <Loading />;
  return (
    <>
      <div className="project-bar">
        <div className="project-name"><span>{project.title}</span><Link to="team">Team ({project.people.length})</Link><Link to="details">Details</Link></div>
        <nav className="tabs" aria-label="Project">{tabs.map(([to, t, d]) => <NavLink key={t} to={to} end={!to}>{icon(d)}<span>{t}</span></NavLink>)}</nav>
      </div>
      <Outlet context={{ project, setProject, reload: () => { setProject(null); load(); } }} />
    </>
  );
}
