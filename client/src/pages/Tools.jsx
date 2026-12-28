import { useOutletContext } from 'react-router-dom';
import { Guide } from '../components/ui.jsx';

export default function Tools() {
  const { project } = useOutletContext();
  const parts = [...new Set(project.tools.map((t) => t.part))];
  return (
    <main className="page">
      <div className="head"><div><p className="eyebrow">{project.tools.length} tools in {parts.length} steps</p><h1>Tools and languages</h1><p className="lead">Suggested for: {project.typeTitle.toLowerCase()}{project.installable && ', installable'}.</p></div></div>
      <Guide id="tools" why="Beginners often jump into a framework too early. The order here saves you from that." steps={['Start with “Learn first”, even if you want to code right away.', 'Read why each tool is needed. You may have to explain this in your defense.', 'Open the study link and try one small exercise before you use the tool in your project.']} />
      <div className="tools">{parts.map((part, i) => <section key={part} className={part === 'Learn first' ? 'first' : ''}><div className="tools-head"><span className="step">{i + 1}</span><h2>{part}</h2></div><ul>{project.tools.filter((t) => t.part === part).map((t) => <li key={t.name}><span className="mono" aria-hidden="true">{t.name.replace(/[^A-Za-z0-9]/g, '').slice(0, 2)}</span><div><h3>{t.name}</h3><p>{t.why}</p><a href={t.learnUrl} target="_blank" rel="noreferrer">Study {t.name} <span aria-hidden="true">↗</span></a></div></li>)}</ul></section>)}</div>
      <p className="hint">These are good starting points, not the only right answers. If your adviser or school requires another tool, follow them.</p>
    </main>
  );
}
