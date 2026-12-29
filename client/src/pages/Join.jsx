import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { api } from '../api.js';
import { Field, Loading, Problem, useAction, useTitle } from '../components/ui.jsx';
import { Backdrop } from './NewProject.jsx';
import './Choose.css';

export default function Join() {
  useTitle('Join a team');
  const { code: fromLink } = useParams();
  const go = useNavigate();
  const came = useLocation().state; // set when they skipped the new-project questions
  const fromNew = Boolean(came?.fromNew);
  const createOwn = <Link className="btn line" to="/app/new" state={{ draft: came?.draft }}>Create my own project instead</Link>;
  const [code, setCode] = useState(fromLink || '');
  const [found, setFound] = useState(null);
  const { run, busy, error } = useAction(async (what, value) => {
    const path = `/projects/join/${encodeURIComponent(value)}`;
    if (what === 'find') {
      const r = await api.get(path);
      if (r.id) return go(`/app/p/${r.id}`, { replace: true }); // already in this team
      setFound(r);
    } else go(`/app/p/${(await api.post(path)).id}`, { replace: true });
  });
  // A shared link looks up the project right away, but never joins by itself.
  useEffect(() => { if (fromLink) run('find', fromLink); }, [fromLink]);
  return (
    <div className="choose"><Backdrop />
    <main className="page narrow choose-step">
      <h1>Join a team</h1>
      <p className="choose-lead">Type the join code your project owner shared. Clicked here by mistake? You can go back and choose what to create.</p>
      {found ? <>
        <div className="empty"><h2>{found.title}</h2><p>Project owner: {found.owner}</p><p>You will be able to see and edit this project. Your teammates will see your name and the work you add.</p><div className="row"><button className="btn" disabled={!!busy} onClick={() => run('join', code)}>{busy ? 'Joining…' : 'Join this project'}</button><Link className="btn line" to="/app">Not now</Link></div></div>
        <Problem>{error?.message}</Problem>
      </> : busy === 'find' && fromLink ? <Loading /> : (
        <form onSubmit={(e) => { e.preventDefault(); run('find', code); }}>
          <Field label="Join code" hint="Ask your project owner for it. It looks like ABCD-2345." value={code} autoCapitalize="characters" autoComplete="off" spellCheck="false" maxLength="20" onChange={(e) => setCode(e.target.value)} />
          <Problem>{error?.message}</Problem>
          <div className="row"><button className="btn" disabled={!!busy || code.trim().length < 8}>{busy ? 'Checking…' : 'Find the project'}</button><Link className="btn line" to={fromNew ? '/app/new' : '/app'} state={fromNew ? { draft: came?.draft } : undefined}>Back</Link></div>
          <div className="choose-switch"><span>Not joining a team?</span>{createOwn}</div>
        </form>
      )}
    </main>
    </div>
  );
}
