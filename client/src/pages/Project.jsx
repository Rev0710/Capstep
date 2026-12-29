import { useCallback, useEffect, useState } from 'react';
import { Outlet, useParams, Link } from 'react-router-dom';
import { api } from '../api.js';
import ProjectNav from '../components/ProjectNav.jsx';
import { setUnread } from '../chatUnread.js';
import { Loading, Problem, useTitle } from '../components/ui.jsx';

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
  // Unread chat messages: from the project, then a light check every 30 seconds while the tab is open.
  useEffect(() => { if (project) setUnread(id, project.chatUnread || 0); }, [id, project]);
  useEffect(() => {
    const check = () => { if (document.visibilityState === 'visible' && !location.pathname.endsWith('/chat')) api.get(`/projects/${id}/chat/unread`).then((r) => setUnread(id, r.unread)).catch(() => {}); };
    const timer = setInterval(check, 30_000);
    return () => clearInterval(timer);
  }, [id]);
  if (error) return <main className="page"><Problem onRetry={error.status === 404 ? undefined : load}>{error.message}</Problem><Link to="/app">Back to my projects</Link></main>;
  if (!project) return <Loading />;
  return (
    <div className="project-layout">
      {/* On phones these sections are in the three-line menu instead. */}
      <nav className="project-side" aria-label="Project sections" data-tour="p-side">
        <p className="side-label">Project</p>
        <ProjectNav id={project._id} />
        <div className="side-progress"><span>Progress</span><b>{project.progress.percent}%</b><span className="mini" aria-hidden="true"><span style={{ width: `${project.progress.percent}%` }} /></span></div>
      </nav>
      <div className="project-main">
        <div className="project-bar">
          <div className="project-name" data-tour="p-team"><span>{project.title}</span><Link to="team">Team ({project.people.length})</Link><Link to="details">Details</Link></div>
        </div>
        <Outlet context={{ project, setProject, reload: () => { setProject(null); load(); } }} />
      </div>
    </div>
  );
}
