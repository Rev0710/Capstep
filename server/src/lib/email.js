import { config } from '../config.js';

// Sends email through Resend (resend.com). Without RESEND_API_KEY nothing is sent and email checks stay off.
export const emailOn = () => !!config.email.key;

let send = async ({ to, subject, html, text }) => {
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${config.email.key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: config.email.from, to: [to], subject, html, text }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`Resend answered ${res.status}: ${(await res.text()).slice(0, 200)}`);
};
// Tests replace the sender, so they never reach the real service.
export const setSender = (fn) => { send = fn; };

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export async function sendVerifyEmail(user, token) {
  const link = `${config.appUrl}/verify#t=${token}`;
  const text = `Hi ${user.name},\n\nPlease confirm your email for Capstep by opening this link within 24 hours:\n${link}\n\nIf you did not create a Capstep account, you can ignore this email.`;
  const html = `<div style="font-family:Arial,sans-serif;max-width:480px;color:#0e1f33">
<h2 style="margin:0 0 12px">Confirm your email</h2>
<p>Hi ${esc(user.name)}, please confirm this email for your Capstep account.</p>
<p><a href="${esc(link)}" style="display:inline-block;background:#0a84ff;color:#fff;padding:12px 20px;border-radius:10px;text-decoration:none;font-weight:bold">Confirm my email</a></p>
<p style="color:#5b6b80;font-size:13px">The link works for 24 hours. If you did not create a Capstep account, you can ignore this email.</p></div>`;
  await send({ to: user.email, subject: 'Confirm your email for Capstep', html, text });
}
