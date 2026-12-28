import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { api } from '../api.js';
import { Field, Problem, useAction } from './ui.jsx';

// The second login step for admins: set up the authenticator app the first time, then type its code.
export default function TwoFactor({ step, onDone, onCancel }) {
  const [code, setCode] = useState('');
  const [qr, setQr] = useState('');
  const [backup, setBackup] = useState(null); // shown once after setup
  const [saved, setSaved] = useState(false);
  const [user, setUser] = useState(null);
  useEffect(() => { if (step.url) QRCode.toDataURL(step.url, { margin: 1, width: 220 }).then(setQr).catch(() => setQr('')); }, [step.url]);
  const { run, busy, error } = useAction(async () => {
    const r = await api.post('/auth/2fa', { ticket: step.ticket, code });
    if (r.backupCodes) { setUser(r.user); setBackup(r.backupCodes); } else onDone(r.user);
  });
  const fieldError = error?.fields?.code || error?.message;

  if (backup) return (
    <div className="two-factor">
      <p className="tip">Two-step login is on. Save these 8 backup codes somewhere safe, such as a password manager or a printed page. Each works once, if you lose your phone.</p>
      <ol className="backup-codes">{backup.map((c) => <li key={c}><code>{c}</code></li>)}</ol>
      <div className="row"><button className="btn line" type="button" onClick={() => navigator.clipboard?.writeText(backup.join('\n')).catch(() => {})}>Copy the codes</button></div>
      <label className="tick"><input type="checkbox" checked={saved} onChange={(e) => setSaved(e.target.checked)} /><span>I saved my backup codes.</span></label>
      <button className="btn wide" disabled={!saved} onClick={() => onDone(user)}>Continue</button>
    </div>
  );

  return (
    <form className="two-factor" noValidate onSubmit={(e) => { e.preventDefault(); run(); }}>
      {step.twoFactor === 'setup' ? <>
        <p>Admin accounts need two-step login. It takes one minute, once.</p>
        <ol className="setup-steps">
          <li>Install an authenticator app on your phone, such as <b>Google Authenticator</b> or <b>Microsoft Authenticator</b>.</li>
          <li>In the app, add an account and scan this code.
            {qr ? <img className="qr" src={qr} width="220" height="220" alt="QR code for your authenticator app" /> : <span className="hint"> (The picture could not load. Use the key below.)</span>}
            <details><summary>Cannot scan? Type this key instead</summary><code className="secret">{step.secret.match(/.{1,4}/g).join(' ')}</code></details>
          </li>
          <li>Type the 6-digit code the app shows.</li>
        </ol>
      </> : <p>Open your authenticator app and type the 6-digit code for Capstep. Lost your phone? Type one of your backup codes instead.</p>}
      <Field label={step.twoFactor === 'setup' ? '6-digit code' : 'Code'} inputMode={step.twoFactor === 'setup' ? 'numeric' : 'text'} autoComplete="one-time-code" maxLength="12" autoFocus value={code} onChange={(e) => setCode(e.target.value)} error={fieldError} />
      <button className="btn wide" disabled={!!busy || code.trim().length < 6}>{busy ? 'Checking…' : step.twoFactor === 'setup' ? 'Turn on and log in' : 'Log in'}</button>
      <button className="link" type="button" onClick={onCancel}>Back to the password</button>
      {step.twoFactor === 'verify' && <p className="hint">No phone and no backup codes? Ask another admin to reset your two-step login.</p>}
    </form>
  );
}
