import { Router } from 'express';
import { Task } from '../models/index.js';
import { auth, only } from '../middleware/auth.js';
import { fail, today } from '../lib.js';
import { generateDaily } from '../generate.js';

const r = Router();
r.use(auth, only('employee'));
export const view = t => ({ ...t.toObject(),
  shown: t.status !== 'completed' && t.date < today() ? 'missed' : t.status });
const NEXT = { pending: ['in_progress'], in_progress: ['completed', 'pending'], completed: ['in_progress'] };

r.get('/today', async (req, res) => {
  await generateDaily(); // covers a sleeping or serverless host
  res.json((await Task.find({ userId: req.user._id, date: today() }).sort('createdAt')).map(view));
});
r.get('/history', async (req, res) => {
  const page = Math.max(0, parseInt(req.query.page, 10) || 0);
  const list = await Task.find({ userId: req.user._id, date: { $lt: today() } })
    .sort({ date: -1, createdAt: 1 }).skip(page * 50).limit(51);
  res.json({ tasks: list.slice(0, 50).map(view), more: list.length > 50 });
});
r.patch('/:id/status', async (req, res) => {
  const t = await Task.findOne({ _id: req.params.id, userId: req.user._id }) || fail(404, 'Task not found');
  if (t.date !== today()) fail(400, 'Status can only be changed on the task date');
  const { status } = req.body;
  if (!NEXT[t.status].includes(status)) fail(400, 'Status not allowed');
  t.status = status;
  t.completedAt = status === 'completed' ? new Date() : null;
  await t.save();
  res.json({ ok: true });
});
export default r;
