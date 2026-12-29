import { useOutletContext } from 'react-router-dom';
import { api } from '../api.js';
import DefensePanel from '../components/DefensePanel.jsx';
import Recommendations from '../components/Recommendations.jsx';
import { Guide } from '../components/ui.jsx';

export default function Defense() {
  const { project, setProject } = useOutletContext();
  const leader = project.me.role === 'owner';
  return (
    <main className="page">
      <div className="head"><div><p className="eyebrow">Pre-oral and final defense</p><h1>Defense</h1></div></div>
      <Guide id="defense" why="Everyone knows when and where the defense is, and the panel's revisions become tasks so nothing is forgotten."
        steps={[
          project.section ? 'Your instructor sets the date, room and panel. The leader can send a proposal.' : 'The leader sets the date, time, room and the panelists.',
          'Check the score sheet. The leader or instructor can change its parts before scoring starts.',
          'After the defense, the leader types in each panelist\u2019s scores, decision and revisions from the paper sheets.',
          'Teammates see the scores once every panelist\u2019s sheet is in. Then add the revisions to the roadmap as tasks.',
          'Anyone in the team can upload a photo of the panel\u2019s hard copy under Panel recommendations, list each one, and mark it implemented with a comment.',
        ]} />
      <DefensePanel base={`/projects/${project._id}/defense`} phases={leader ? project.phases : undefined}
        onTasksAdded={() => api.get(`/projects/${project._id}`).then((r) => setProject(r.project)).catch(() => {})} />
      <Recommendations base={`/projects/${project._id}/recommendations`} />
    </main>
  );
}
