import { AdminLog } from '../models/index.js';

// Records an admin's change. A failure here must not undo the change itself, so it only warns.
export async function audit(req, action, target = '', details = '') {
  try {
    await AdminLog.create({ actor: req.user._id, actorName: req.user.name, action, target: String(target).slice(0, 300), details: String(details).slice(0, 500) });
  } catch (err) {
    console.error('Could not save the admin log entry:', err.message);
  }
}
