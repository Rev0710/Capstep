import { useCallback, useEffect, useState } from 'react';
import { api } from '../api.js';
import { AdminPage } from '../components/AdminShell.jsx';
import { ask, Field, Loading, Problem, useAction } from '../components/ui.jsx';

const when = (d) => new Date(d).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
const AUDIENCE = [['all', 'Everyone'], ['user', 'Students'], ['instructor', 'Instructors']];
const EMPTY = { title: '', body: '', audience: 'all', push: false };

// Notices that show in the bell of every student or instructor for 30 days.
export default function AdminNews() {
  const [list, setList] = useState(null);
  const [error, setError] = useState('');
  const [f, setF] = useState(EMPTY);
  const [done, setDone] = useState('');
  const load = useCallback(() => { setError(''); return api.get('/admin/announcements').then((r) => setList(r.announcements)).catch((e) => setError(e.message)); }, []);
  useEffect(() => { load(); }, [load]);
  const post = useAction(async () => {
    const r = await api.post('/admin/announcements', f);
    setF(EMPTY);
    setDone(r.quiet ? 'Posted. It is quiet hours (10 PM to 7 AM), so no push alerts were sent; people will see it in the bell.' : f.push ? `Posted, and sent as a push alert to ${r.announcement.pushed} ${r.announcement.pushed === 1 ? 'device' : 'devices'}.` : 'Posted. It now shows in the bell.');
    await load();
  });
  const remove = useAction(async (_, a) => { await api.del(`/admin/announcements/${a.id}`); setDone(''); await load(); });
  const e = post.error?.fields || {};
  return (
    <AdminPage title="Announcements" lead="Post a short notice. It shows in the bell for 30 days. Push alerts are sent only if you tick the box, and never from 10 PM to 7 AM.">
      <form className="panel news-form" onSubmit={(ev) => { ev.preventDefault(); setDone(''); post.run('post'); }}>
        <h2>New announcement</h2>
        <Field label="Title" maxLength="120" placeholder="For example: Pre-oral week starts Monday" value={f.title} onChange={(ev) => setF({ ...f, title: ev.target.value })} error={e.title} />
        <Field label="Message (optional)" area maxLength="1000" value={f.body} onChange={(ev) => setF({ ...f, body: ev.target.value })} error={e.body} hint="Plain text. Line breaks are kept." />
        <fieldset className="audience"><legend>Who should see it</legend>
          {AUDIENCE.map(([k, label]) => <label key={k} className="tick"><input type="radio" name="audience" value={k} checked={f.audience === k} onChange={() => setF({ ...f, audience: k })} /><span>{label}</span></label>)}
        </fieldset>
        <label className="tick"><input type="checkbox" checked={f.push} onChange={(ev) => setF({ ...f, push: ev.target.checked })} /><span>Also send it as a push alert to people who turned alerts on</span></label>
        <Problem>{!Object.keys(e).length && post.error?.message}</Problem>
        {done && <p className="notice" role="status">{done}</p>}
        <div className="row"><button className="btn" disabled={!!post.busy || f.title.trim().length < 3}>{post.busy ? 'Posting…' : 'Post announcement'}</button></div>
      </form>
      <section className="panel">
        <div className="panel-head"><h2>Posted</h2><span className="hint">Newest first</span></div>
        <Problem onRetry={load}>{error || remove.error?.message}</Problem>
        {!list ? !error && <Loading /> : list.length === 0 ? <p className="hint">Nothing posted yet.</p> : (
          <ul className="news-list">{list.map((a) => {
            const old = Date.now() - new Date(a.at) > 30 * 86_400_000;
            return (
              <li key={a.id}>
                <b>{a.title}</b>
                {a.body && <p>{a.body}</p>}
                <div className="news-meta">
                  <span className="admin-chip">{a.audienceLabel}</span>
                  <span>{when(a.at)} · {a.by}</span>
                  {a.pushed > 0 && <span>Push: {a.pushed} {a.pushed === 1 ? 'device' : 'devices'}</span>}
                  {old && <span>No longer in the bell</span>}
                  <button className="link" disabled={!!remove.busy} onClick={() => ask(`Remove "${a.title}"? It disappears from everyone's bell.`, { yes: 'Remove', danger: true }).then((ok) => ok && remove.run('remove', a))}>Remove</button>
                </div>
              </li>
            );
          })}</ul>
        )}
      </section>
    </AdminPage>
  );
}
