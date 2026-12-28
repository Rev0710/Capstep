import { Router } from 'express';
import { User } from '../models/index.js';
import { HttpError, checkId } from '../lib/http.js';

// Profile pictures, for people who are logged in. The address changes with each new picture, so it can be cached.
const router = Router();
router.get('/:id/avatar', async (req, res) => {
  const user = await User.findById(checkId(req.params.id)).select('+avatar avatarAt');
  if (!user?.avatar?.length) throw new HttpError(404, 'No picture.');
  res.set({ 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, max-age=86400' }).send(user.avatar);
});
export default router;
