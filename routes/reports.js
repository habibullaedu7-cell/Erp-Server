import { Router } from 'express';
import { Task } from '../models/index.js';
import { auth, only } from '../middleware/auth.js';
import { fail, isDate, today } from '../lib.js';
import { generateDaily } from '../generate.js';
import { view } from './myTasks.js';

const r = Router();
r.use(auth, only('admin'));
r.get('/', async (req, res) => {
  const from = req.query.from || today(), to = req.query.to || from;
  if (!isDate(from) || !isDate(to) || from > to) fail(400, 'Choose a valid date range');
  if (Date.parse(to) - Date.parse(from) > 92 * 864e5) fail(400, 'Choose at most 3 months');
  await generateDaily();
  const list = await Task.find({ date: { $gte: from, $lte: to } }).populate('userId', 'name').sort({ date: -1, createdAt: 1 });
  res.json(list.map(view));
});
export default r;
