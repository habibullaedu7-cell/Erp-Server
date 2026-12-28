import { Router } from 'express';
import { Holiday, Task } from '../models/index.js';
import { auth, only } from '../middleware/auth.js';
import { audit, fail, isDate, isId, text, today } from '../lib.js';

const r = Router();
r.use(auth, only('admin'));

r.get('/', async (req, res) => res.json(await Holiday.find({ isActive: true }).sort('date')));

r.post('/', async (req, res) => {
  const date = String(req.body.date || '').trim();
  const name = text(req.body.name, 'name');
  if (!isDate(date) || date < today()) fail(400, 'Choose today or a future date');
  if (await Task.exists({ date })) fail(400, 'Tasks already exist on this date. Stop those assignments first.');
  if (await Holiday.exists({ date, isActive: true })) fail(400, 'That date is already a holiday');
  const h = await Holiday.create({ date, name, createdBy: req.user._id, isActive: true });
  await audit(req, 'holiday.create', h._id);
  res.status(201).json({ _id: h.id });
});

r.delete('/:id', async (req, res) => {
  if (!isId(req.params.id)) fail(400, 'Invalid holiday ID');
  const h = await Holiday.findById(req.params.id) || fail(404, 'Holiday not found');
  if (h.date < today()) fail(400, 'Past holidays cannot be removed');
  await h.deleteOne();
  await audit(req, 'holiday.delete', h._id);
  res.json({ ok: true });
});

export default r;
