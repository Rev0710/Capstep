import { useOutletContext } from 'react-router-dom';
import HistoryFeed from '../components/History.jsx';
import { Guide, useTitle } from '../components/ui.jsx';

// Where an entry opens inside the project.
export const projectLink = (prefix = '') => (a) => {
  if (a.task && !a.action.endsWith('deleted')) return `${prefix}roadmap?task=${a.task}`;
  if (a.kind === 'defense') return `${prefix}defense`;
  if (a.action.startsWith('log.')) return `${prefix}daily`;
  if (a.kind === 'team') return `${prefix}team`;
  return null;
};

export default function History() {
  const { project, setProject } = useOutletContext();
  useTitle(`History · ${project.title}`);
  const slug = project.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50) || 'project';
  return (
    <main className="page">
      <div className="head"><div><p className="eyebrow">Project</p><h1>History</h1><p className="lead">Everything your team did, in order. It is kept for the whole project, so you can show it at your defense.</p></div></div>
      <Guide id="history" why="A clear record shows the panel who did what and when." steps={['Filter by person, type or dates.', 'Undo a finish or reopen within 10 minutes if you clicked by mistake.', 'Download a CSV, or add the history to the PDF on the Report page.']} />
      <section className="panel">
        <HistoryFeed base={`/projects/${project._id}/activity`} linkTo={projectLink('../')} onUndone={(r) => setProject(r.project)} exportName={slug} />
      </section>
    </main>
  );
}
