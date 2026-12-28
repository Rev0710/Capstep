import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { api, niceDate } from '../api.js';
import { useSession } from '../session.jsx';
import { Bar, Loading, Problem, useTitle } from '../components/ui.jsx';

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
      <div className="head"><h1>Hello, {user.name.split(' ')[0]}</h1>{list?.length > 0 && <div className="row"><Link className="btn" to="/app/new">New project</Link><Link className="btn line" to="/join">Join a team</Link></div>}</div>
      {notice && <p className="notice anim-in" role="status">{notice}</p>}
      <Problem onRetry={load}>{error}</Problem>
      {!list && !error && <Loading />}
      {list?.length === 0 && (
        <div className="empty"><h2>Let’s set up your first project</h2><p>Answer a few short questions. Capstep then prepares your roadmap, tools and tracker.</p><div className="row"><Link className="btn" to="/app/new">Create a project</Link><Link className="btn line" to="/join">Join a team with a code</Link></div></div>
      )}
      <ul className="projects">
        {list?.map((p) => (
          <li key={p._id}><Link to={`/app/p/${p._id}`}>
            <h2>{p.title}</h2>
            <p>{p.typeTitle}{p.installable && ', installable'}</p>
            {p.people > 1 && <p>Team of {p.people}{p.role === 'owner' && ', you are the owner'}</p>}
            <div className="bar-row"><Bar percent={p.percent} label={`${p.title} progress`} /><b>{p.percent}%</b></div>
            {p.preOralDate && <p>Pre-oral: {niceDate(p.preOralDate)}</p>}
          </Link></li>
        ))}
      </ul>
    </main>
  );
}
