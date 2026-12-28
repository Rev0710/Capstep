import { createHmac, randomBytes } from 'node:crypto';

// Time-based one-time codes (RFC 6238), the 6-digit codes of Google Authenticator and similar apps.
const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const STEP = 30; // seconds per code

export function base32(buf) {
  let bits = '';
  for (const b of buf) bits += b.toString(2).padStart(8, '0');
  let out = '';
  for (let i = 0; i < bits.length; i += 5) out += ALPHABET[parseInt(bits.slice(i, i + 5).padEnd(5, '0'), 2)];
  return out;
}
function unbase32(text) {
  let bits = '';
  for (const ch of text.replace(/[\s=]/g, '').toUpperCase()) {
    const v = ALPHABET.indexOf(ch);
    if (v < 0) throw new Error('Not base32');
    bits += v.toString(2).padStart(5, '0');
  }
  const out = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) out.push(parseInt(bits.slice(i, i + 8), 2));
  return Buffer.from(out);
}

export const newSecret = () => base32(randomBytes(20));
export const currentStep = (now = Date.now()) => Math.floor(now / 1000 / STEP);

export function codeAt(secret, step) {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const h = createHmac('sha1', unbase32(secret)).update(counter).digest();
  const o = h[h.length - 1] & 0xf;
  const n = ((h[o] & 0x7f) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3];
  return String(n % 1_000_000).padStart(6, '0');
}

// Accepts the code for now, 30 seconds before or after (phone clocks drift), but never one used already.
// Returns the step it matched, to save as the last one used.
export function checkCode(secret, code, lastStep = -1, now = Date.now()) {
  const clean = String(code || '').replace(/\D/g, '');
  if (clean.length !== 6) return null;
  const step = currentStep(now);
  for (const s of [step, step - 1, step + 1]) if (s > lastStep && codeAt(secret, s) === clean) return s;
  return null;
}

export const otpauthUrl = (secret, email) => `otpauth://totp/${encodeURIComponent(`Capstep:${email}`)}?secret=${secret}&issuer=Capstep&algorithm=SHA1&digits=6&period=${STEP}`;
