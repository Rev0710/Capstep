import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { api, niceDate, today } from '../api.js';
import { useSession } from '../session.jsx';
import { Loading, Problem, Ring, useTitle } from '../components/ui.jsx';

const daysUntil = (d) => Math.round((Date.parse(d) - Date.parse(today())) / 86_400_000);
const greeting = () => { const h = new Date().getHours(); return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'; };

function Countdown({ date }) {
  const left = daysUntil(date);
  const text = left > 1 ? `Pre-oral in ${left} days` : left === 1 ? 'Pre-oral tomorrow' : left === 0 ? 'Pre-oral today' : `Pre-oral was ${niceDate(date)}`;
  return <span className={`pill${left >= 0 && left <= 14 ? ' soon' : ''}`}>{text}</span>;
}

export default function Projects() {
  useTitle('My projects');
  const { user } = useSession();
  const notice = useLocation().state?.notice; // for example, after a new password
  const [list, setList] = useState(null);
  const [error, setError] = useState('');
  const load = useCallback(() => { setError(''); api.get('/projects').then((r) => setList(r.projects)).catch((e) => setError(e.message)); }, []);
  useEffect(load, [load]);
  return (
    <main className="page">
      <div className="head">
        <div><p className="eyebrow">{greeting()}</p><h1>Hello, {user.name.split(' ')[0]}</h1>{list?.length > 0 && <p className="lead">You have {list.length} {list.length === 1 ? 'project' : 'projects'}. Pick up where you left off.</p>}</div>
        {list?.length > 0 && <div className="row"><Link className="btn line" to="/join">Join a team</Link></div>}
      </div>
      {!user.expertise && <p className="tip">Tell your team what you are best at, like Programmer or Generalist. <Link to="/account#expertise">Choose your expertise</Link></p>}
      {notice && <p className="notice anim-in" role="status">{notice}</p>}
      <Problem onRetry={load}>{error}</Problem>
      {!list && !error && <Loading />}
      {list?.length === 0 && (
        <div className="empty"><h2>Let’s set up your first project</h2><p>Answer a few short questions. Capstep then prepares your roadmap, tools and tracker.</p><div className="row" data-tour="start"><Link className="btn" to="/app/new">Create a project</Link><Link className="btn line" to="/join">Join a team with a code</Link></div></div>
      )}
      {list?.length > 0 && (
        <ul className="projects">
          {list.map((p) => (
            <li key={p._id}><Link to={`/app/p/${p._id}`} className="project-card">
              <div className="project-top">
                <div className="chips"><span className="chip">{p.typeTitle}</span>{p.installable && <span className="chip">Installable</span>}{p.people > 1 && <span className="chip">Team of {p.people}</span>}</div>
                <Ring percent={p.percent} size={64} />
              </div>
              <h2>{p.title}</h2>
              <p className="hint">{p.people > 1 ? (p.role === 'owner' ? 'You are the owner' : 'You are a member') : 'Solo project'}</p>
              <div className="project-foot">{p.preOralDate ? <Countdown date={p.preOralDate} /> : <span className="pill">No pre-oral date yet</span>}<span className="open">Open <span aria-hidden="true">→</span></span></div>
            </Link></li>
          ))}
          <li className="add-card" data-tour="start"><Link to="/app/new"><span className="plus" aria-hidden="true">+</span><b>Start a new project</b><span className="hint">Get a roadmap made for your stack</span></Link></li>
        </ul>
      )}
    </main>
  );
}
