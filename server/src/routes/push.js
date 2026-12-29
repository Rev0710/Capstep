import { Router } from 'express';
import { z } from 'zod';
import { PushSub } from '../models/index.js';
import { config } from '../config.js';
import { HttpError, parse } from '../lib/http.js';
import { push, pushReady, quietNow } from '../lib/push.js';

// Turning push notifications on and off for one device.
const router = Router();
const MAX_DEVICES = 10;
const endpoint = z.string().url('This browser sent a wrong address.').max(1000).refine((u) => u.startsWith('https://'), 'This browser sent a wrong address.');

router.get('/', async (req, res) => {
  res.json({ ready: pushReady() || !!process.env.PUSH_TEST, key: config.push.publicKey, devices: await PushSub.countDocuments({ user: req.user._id }) });
});

router.post('/subscribe', async (req, res) => {
  if (!pushReady() && !process.env.PUSH_TEST) throw new HttpError(503, 'Push notifications are not set up on this server yet.');
  const data = parse(z.object({
    endpoint,
    keys: z.object({ p256dh: z.string().min(20).max(200), auth: z.string().min(8).max(100) }),
    device: z.string().trim().max(60).default(''),
  }), req.body);
  // A device belongs to whoever turned it on last, for example after a different person logs in.
  await PushSub.deleteOne({ endpoint: data.endpoint });
  const count = await PushSub.countDocuments({ user: req.user._id });
  if (count >= MAX_DEVICES) {
    const oldest = await PushSub.find({ user: req.user._id }).sort('createdAt').limit(count - MAX_DEVICES + 1).select('_id');
    await PushSub.deleteMany({ _id: { $in: oldest.map((s) => s._id) } });
  }
  await PushSub.create({ user: req.user._id, ...data });
  res.status(201).json({ ok: true });
});

router.post('/unsubscribe', async (req, res) => {
  const { endpoint: url } = parse(z.object({ endpoint: z.string().max(1000) }), req.body);
  await PushSub.deleteOne({ user: req.user._id, endpoint: url });
  res.json({ ok: true });
});

router.post('/test', async (req, res) => {
  if (quietNow()) throw new HttpError(409, 'It is quiet hours (10 PM to 7 AM), so Capstep does not send push notifications now. Try again after 7 AM.');
  const n = await push([req.user._id], { title: 'Capstep', body: 'Push notifications work on this device.', url: '/account', tag: 'test' });
  if (!n) throw new HttpError(400, 'This device is not turned on yet.');
  res.json({ ok: true, devices: n });
});

export default router;
