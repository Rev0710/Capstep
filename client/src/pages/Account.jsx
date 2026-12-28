import { useState } from 'react';
import { api } from '../api.js';
import { useSession } from '../session.jsx';
import { Field, Problem, useAction, useTitle } from '../components/ui.jsx';
import { PasswordField, PasswordRules } from './Entry.jsx';

export default function Account() {
  useTitle('Account');
  const { user, setUser } = useSession();
  const [name, setName] = useState(user.name);
  const [pw, setPw] = useState({ current: '', password: '' });
  const [confirmPw, setConfirmPw] = useState('');
  const [saved, setSaved] = useState('');
  const a = useAction(async () => { setUser((await api.patch('/auth/me', { name })).user); setSaved('name'); });
  const b = useAction(async () => { await api.post('/auth/password', pw); setPw({ current: '', password: '' }); setSaved('password'); });
  const c = useAction(async () => { await api.post('/auth/delete', { current: confirmPw }); location.assign('/'); });
  const submit = (x) => (e) => { e.preventDefault(); setSaved(''); x.run(); };
  return (
    <main className="page narrow">
      <h1>Account</h1><p>{user.email}</p>
      <form onSubmit={submit(a)}><Field label="Full name" value={name} onChange={(e) => setName(e.target.value)} error={a.error?.message} /><div className="row"><button className="btn" disabled={!!a.busy}>Save name</button><span role="status">{saved === 'name' && 'Saved.'}</span></div></form>
      <form onSubmit={submit(b)}><h2>Change password</h2>
        <PasswordField label="Current password" autoComplete="current-password" value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} error={b.error?.fields?.current} />
        <PasswordField label="New password" autoComplete="new-password" value={pw.password} onChange={(e) => setPw({ ...pw, password: e.target.value })} error={b.error?.fields?.password} />
        <PasswordRules value={pw.password} />
        {b.error && !Object.keys(b.error.fields || {}).length && <Problem>{b.error.message}</Problem>}
        <div className="row"><button className="btn" disabled={!!b.busy}>Change password</button><span role="status">{saved === 'password' && 'Changed. Other devices were signed out.'}</span></div>
      </form>
      <form className="danger" onSubmit={(e) => { e.preventDefault(); if (confirm('Delete your account and all of your projects? You cannot undo this.')) c.run(); }}><h2>Delete my account</h2><p>This removes the projects that only you use, with their proof, screenshots and daily logs. Team projects stay with your teammates, without your name. Download your reports first.</p>
        <PasswordField label="Current password" autoComplete="current-password" value={confirmPw} onChange={(e) => setConfirmPw(e.target.value)} error={c.error?.message} />
        <button className="btn line" disabled={!confirmPw || !!c.busy}>Delete my account</button>
      </form>
    </main>
  );
}
