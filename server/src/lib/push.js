// Push notifications to phones and computers, through the browser's push service.
// Off until VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY are set. Never sends between 10 PM and 7 AM, Philippine time;
// the bell still has everything.
import webpush from 'web-push';
import { config } from '../config.js';
import { PushSub } from '../models/index.js';

export const pushReady = () => !!(config.push.publicKey && config.push.privateKey);
if (pushReady()) webpush.setVapidDetails(config.push.subject, config.push.publicKey, config.push.privateKey);

let clock = () => new Date();
export const setClock = (fn) => { clock = fn; }; // for tests
const hourInManila = (d = clock()) => Number(d.toLocaleString('en-US', { timeZone: 'Asia/Manila', hour: 'numeric', hourCycle: 'h23' }));
export const quietNow = (d = clock()) => { const h = hourInManila(d); return h >= 22 || h < 7; };

// Kept for tests, so they can see what would be sent without a real push service.
export const sent = [];
let sender = (sub, body, options) => webpush.sendNotification(sub, body, options);
export const setSender = (fn) => { sender = fn; };

// message: { title, body, url, tag }. Users who left the project or turned push off simply have no devices.
export async function push(userIds, message, { now = clock() } = {}) {
  if (!pushReady() && !process.env.PUSH_TEST) return 0;
  if (quietNow(now)) return 0;
  const ids = [...new Set(userIds.filter(Boolean).map(String))];
  if (!ids.length) return 0;
  const subs = await PushSub.find({ user: { $in: ids } }).lean();
  const body = JSON.stringify({ title: message.title.slice(0, 80), body: (message.body || '').slice(0, 180), url: message.url || '/app', tag: message.tag || '' });
  let count = 0;
  await Promise.all(subs.map(async (s) => {
    try {
      await sender({ endpoint: s.endpoint, keys: s.keys }, body, { TTL: 6 * 3600, urgency: 'normal' });
      sent.push({ user: String(s.user), ...JSON.parse(body) });
      count += 1;
    } catch (err) {
      // 404 and 410 mean the browser dropped this subscription.
      if (err?.statusCode === 404 || err?.statusCode === 410) await PushSub.deleteOne({ _id: s._id });
      else console.error('Push failed:', err?.statusCode || err?.message);
    }
  }));
  return count;
}

// For callers that should not wait or fail because of a push.
export const pushLater = (userIds, message) => { push(userIds, message).catch((err) => console.error('Push failed:', err?.message)); };
