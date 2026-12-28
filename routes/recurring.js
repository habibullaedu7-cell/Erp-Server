import { Router } from 'express';
import { Calendar, Task, TaskTemplate, User } from '../models/index.js';
import { auth, admin, fail } from '../middleware/auth.js';
import { today } from '../recurrence.js';
const r = Router(); r.use(auth, admin);
const isDate = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(d)) && new Date(d).toISOString().startsWith(d);
r.post('/', async (req, res) => {
  const b = req.body, assignees = [...new Set([].concat(b.assignees || []).filter(Boolean))];
  if (!assignees.length) fail(400, 'Choose employees');
  if (!await User.countDocuments({ _id: { $in: assignees }, role: 'Employee', active: true }).then(n => n === assignees.length)) fail(400, 'Choose active employees');
  if (b.frequency !== 'custom') fail(400, 'Use /api/task-assignments for recurring tasks');
  const dates = [...new Set((b.selectedDates || []).map(String))].sort();
  if (!dates.length) fail(400, 'Select at least one date');
  if (dates.some(d => !isDate(d))) fail(400, 'Enter valid dates');
  const now = today();
  if (dates.some(d => d < now)) fail(400, 'Past dates are not allowed');
  const templateIds = [...new Set([].concat(b.templateIds || []).filter(Boolean))];
  let items;
  if (templateIds.length) {
    const found = await TaskTemplate.find({ _id: { $in: templateIds }, isActive: true });
    if (found.length !== templateIds.length) fail(404, 'One or more task templates were not found');
    items = found.map(t => ({ title: t.title, description: t.description }));
  } else {
    if (!String(b.title || '').trim()) fail(400, 'Select at least one task template');
    items = [{ title: String(b.title).trim(), description: b.description }];
  }
  const docs = [];
  for (const item of items) {
    for (const date of dates) {
      docs.push(await Task.create({
        type: 'custom', title: item.title, description: item.description, startDate: new Date(`${date}T00:00:00.000Z`),
        dueDate: new Date(`${date}T${b.dueTime || '17:00'}:00+06:00`),
        assignedBy: req.user._id, assignees: assignees.map(user => ({ user }))
      }));
    }
  }
  return res.status(201).json({ ok: true, created: docs.length });
});
r.get('/holidays', async (req, res) => res.json(await Calendar.findOne() || await Calendar.create({})));
r.post('/holidays', async (req, res) => {
  const { date, name } = req.body;
  if (!date || !name) fail(400, 'Date and name are required');
  const calendar = await Calendar.findOne() || await Calendar.create({});
  if (calendar.holidays.some(h => h.date === date)) fail(400, 'That date is already a holiday');
  calendar.holidays.push({ date, name });
  await calendar.save(); res.status(201).json({ ok: true });
});
r.put('/holidays/:index', async (req, res) => {
  const calendar = await Calendar.findOne() || fail(404, 'Calendar not found');
  const index = Number(req.params.index);
  if (!calendar.holidays[index]) fail(404, 'Holiday not found');
  const { date, name } = req.body;
  if (!date || !name) fail(400, 'Date and name are required');
  calendar.holidays[index] = { date, name }; await calendar.save(); res.json({ ok: true });
});
r.delete('/holidays/:index', async (req, res) => {
  const calendar = await Calendar.findOne() || fail(404, 'Calendar not found');
  const index = Number(req.params.index);
  if (!calendar.holidays[index]) fail(404, 'Holiday not found');
  calendar.holidays.splice(index, 1); await calendar.save(); res.json({ ok: true });
});
export default r;
