import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { useSession } from '../session.jsx';
import Avatar, { squarePicture } from '../components/Avatar.jsx';
import { ask, Field, Problem, useAction, useTitle } from '../components/ui.jsx';
import { PasswordField, PasswordRules } from './Entry.jsx';
import ExpertisePicker from '../components/Expertise.jsx';
import HistoryFeed from '../components/History.jsx';
import { getTheme, setTheme } from '../theme.js';
import { pushState, turnOn, turnOff } from '../push.js';

export default function Account() {
  useTitle('Account');
  const { user, setUser } = useSession();
  const [name, setName] = useState(user.name);
  const [expertise, setExpertise] = useState(user.expertise || '');
  const x = useAction(async () => { setUser((await api.patch('/auth/me', { expertise })).user); setSaved('expertise'); });
  const [pw, setPw] = useState({ current: '', password: '' });
  const [confirmPw, setConfirmPw] = useState('');
  const [saved, setSaved] = useState('');
  const a = useAction(async () => { setUser((await api.patch('/auth/me', { name })).user); setSaved('name'); });
  const b = useAction(async () => { await api.post('/auth/password', pw); setPw({ current: '', password: '' }); setSaved('password'); });
  const c = useAction(async () => { await api.post('/auth/delete', { current: confirmPw }); location.assign('/'); });
  // Links such as the reminder on My projects open this page at the expertise part.
  useEffect(() => { if (location.hash === '#expertise') document.getElementById('expertise')?.scrollIntoView({ block: 'start' }); }, []);
  const submit = (x) => (e) => { e.preventDefault(); setSaved(''); x.run(); };
  return (
    <main className="page narrow">
      <h1>Account</h1><p>{user.email}</p>
      <ProfilePicture user={user} setUser={setUser} />
      <form onSubmit={submit(a)}><Field label="Full name" value={name} onChange={(e) => setName(e.target.value)} error={a.error?.message} /><div className="row"><button className="btn" disabled={!!a.busy}>Save name</button><span role="status">{saved === 'name' && 'Saved.'}</span></div></form>
      <Appearance />
      <PushSwitch />
      <form id="expertise" onSubmit={submit(x)}>
        <h2>Your expertise</h2>
        {!user.expertise && <p className="tip">You have not chosen one yet. Pick what you are best at, so your team leader knows your role.</p>}
        <ExpertisePicker value={expertise} onChange={setExpertise} legend="What are you best at?" hint="In team projects this becomes your role. Your leader can still change it for one project." />
        <Problem>{x.error?.message}</Problem>
        <div className="row"><button className="btn" disabled={!!x.busy || expertise === (user.expertise || '')}>{x.busy ? 'Saving…' : 'Save expertise'}</button><span role="status">{saved === 'expertise' && 'Saved.'}</span></div>
      </form>
      <form onSubmit={submit(b)}><h2>Change password</h2>
        <PasswordField label="Current password" autoComplete="current-password" value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} error={b.error?.fields?.current} />
        <PasswordField label="New password" autoComplete="new-password" value={pw.password} onChange={(e) => setPw({ ...pw, password: e.target.value })} error={b.error?.fields?.password} />
        <PasswordRules value={pw.password} />
        {b.error && !Object.keys(b.error.fields || {}).length && <Problem>{b.error.message}</Problem>}
        <div className="row"><button className="btn" disabled={!!b.busy}>Change password</button><span role="status">{saved === 'password' && 'Changed. Other devices were signed out.'}</span></div>
      </form>
      <section className="panel my-activity" aria-labelledby="mine-title">
        <h2 id="mine-title">My activity</h2>
        <p className="hint">What you did in all your projects, newest first.</p>
        <HistoryFeed base="/activity" mine linkTo={(a) => (a.task && !a.action.endsWith('deleted') ? `/app/p/${a.project}/roadmap?task=${a.task}` : `/app/p/${a.project}/history`)} />
      </section>
      <form className="danger" onSubmit={(e) => { e.preventDefault(); ask('Delete your account and all of your projects? You cannot undo this.', { yes: 'Delete my account', danger: true }).then((ok) => ok && c.run()); }}><h2>Delete my account</h2><p>This removes the projects that only you use, with their proof, screenshots and daily logs. Team projects stay with your teammates, without your name. Download your reports first.</p>
        <PasswordField label="Current password" autoComplete="current-password" value={confirmPw} onChange={(e) => setConfirmPw(e.target.value)} error={c.error?.message} />
        <button className="btn line" disabled={!confirmPw || !!c.busy}>Delete my account</button>
      </form>
    </main>
  );
}

// Light, dark, or follow the phone or laptop setting. Saved on this device only.
function Appearance() {
  const [theme, pick] = useState(getTheme);
  const choose = (t) => { setTheme(t); pick(t); };
  const options = [['system', 'System'], ['light', 'Light'], ['dark', 'Dark']];
  return (
    <section className="appearance">
      <h2>Appearance</h2>
      <fieldset>
        <legend className="hint">Choose how Capstep looks on this device. System follows your phone or laptop setting.</legend>
        <div className="theme-switch">
          {options.map(([value, label]) => (
            <label key={value}><input type="radio" name="theme" value={value} checked={theme === value} onChange={() => choose(value)} />{label}</label>
          ))}
        </div>
      </fieldset>
    </section>
  );
}

const PUSH_HELP = {
  install: 'On iPhone and iPad, first add Capstep to your Home Screen: tap Share, then Add to Home Screen. Open Capstep from there and turn this on.',
  unsupported: 'This browser cannot show push notifications. Try Chrome, Edge or Firefox, or install Capstep as an app.',
  unavailable: 'Push notifications are not set up on the server yet.',
  blocked: 'Notifications are blocked for Capstep in this browser. Allow them in the site settings (the icon left of the address), then come back.',
};

// Push notifications for this device only. Other devices have their own switch.
function PushSwitch() {
  const [state, setState] = useState('');
  const [note, setNote] = useState('');
  useEffect(() => { pushState().then((s) => setState(s.state)).catch(() => setState('unsupported')); }, []);
  const { run, busy, error } = useAction(async (what) => {
    setNote('');
    if (what === 'on') { const s = await turnOn(); setState(s); if (s === 'on') setNote('Turned on for this device.'); }
    if (what === 'off') { setState(await turnOff()); setNote('Turned off for this device.'); }
    if (what === 'test') { await api.post('/push/test'); setNote('Sent. It should appear in a few seconds.'); }
  });
  if (!state) return null;
  const on = state === 'on';
  return (
    <section className="appearance push-switch" aria-labelledby="push-title">
      <h2 id="push-title">Notifications on this device</h2>
      <p className="hint">Get alerts on this phone or computer for tasks given to you, comments on your tasks, new chat messages, due and late tasks, and your defense. Capstep stays quiet from 10 PM to 7 AM.</p>
      {PUSH_HELP[state] ? <p className="push-help">{PUSH_HELP[state]}</p> : (
        <div className="row">
          <label className="toggle"><input type="checkbox" role="switch" checked={on} disabled={!!busy} onChange={() => run(on ? 'off' : 'on')} /><span aria-hidden="true" />{on ? 'On' : 'Off'}</label>
          {on && <button className="link" disabled={!!busy} onClick={() => run('test')}>Send a test</button>}
        </div>
      )}
      <Problem>{error?.message}</Problem>
      <p role="status" className="hint">{note}</p>
    </section>
  );
}

// Optional profile picture. It shows instead of your initials to your teammates.
function ProfilePicture({ user, setUser }) {
  const [note, setNote] = useState('');
  const { run, busy, error } = useAction(async (what, file) => {
    setNote('');
    if (what === 'tooBig') throw new Error('That picture is over 5 MB. Choose a smaller one.');
    if (what === 'upload') { setUser((await api.put('/auth/me/avatar', await squarePicture(file))).user); setNote('Saved. Your team sees it now.'); }
    if (what === 'remove') { setUser((await api.del('/auth/me/avatar')).user); setNote('Removed. Your initials show again.'); }
  });
  const pick = (e) => { const file = e.target.files?.[0]; e.target.value = ''; if (!file) return; run(file.size > 5 * 1024 * 1024 ? 'tooBig' : 'upload', file); };
  return (
    <section className="panel profile-picture" aria-labelledby="pic-title">
      <Avatar name={user.name} src={user.avatar} className="big" />
      <div>
        <h2 id="pic-title">Profile picture</h2>
        <p className="hint">Optional. A square from the middle of your photo is used. JPG, PNG or WebP, up to 5 MB.</p>
        <div className="row">
          <label className={`btn line small${busy ? ' is-busy' : ''}`}>
            <input className="sr" type="file" accept="image/jpeg,image/png,image/webp" disabled={!!busy} onChange={pick} />
            {busy === 'upload' ? 'Uploading…' : user.avatar ? 'Change picture' : 'Choose a picture'}
          </label>
          {user.avatar && <button type="button" className="link" disabled={!!busy} onClick={() => run('remove')}>Remove</button>}
        </div>
        <Problem>{error?.message}</Problem>
        <p role="status" className="hint">{note}</p>
      </div>
    </section>
  );
}
