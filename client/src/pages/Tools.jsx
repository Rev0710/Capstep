import { useOutletContext } from 'react-router-dom';
import { Guide } from '../components/ui.jsx';

export default function Tools() {
  const { project } = useOutletContext();
  const parts = [...new Set(project.tools.map((t) => t.part))];
  return (
    <main className="page">
      <h1>Tools and languages</h1>
      <p>Suggested for: {project.typeTitle.toLowerCase()}{project.installable && ', installable'}.</p>
      <Guide id="tools" why="Beginners often jump into a framework too early. The order here saves you from that." steps={['Start with “Learn first”, even if you want to code right away.', 'Read why each tool is needed. You may have to explain this in your defense.', 'Open the study link and try one small exercise before you use the tool in your project.']} />
      <div className="tools">{parts.map((part) => <section key={part} className={part === 'Learn first' ? 'first' : ''}><h2>{part}</h2><ul>{project.tools.filter((t) => t.part === part).map((t) => <li key={t.name}><h3>{t.name}</h3><p>{t.why}</p><a href={t.learnUrl} target="_blank" rel="noreferrer">Study {t.name}</a></li>)}</ul></section>)}</div>
      <p className="hint">These are good starting points, not the only right answers. If your adviser or school requires another tool, follow them.</p>
    </main>
  );
}
