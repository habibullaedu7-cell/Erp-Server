import { Router } from 'express';
import { Template, Calendar, Task, User } from '../models/index.js';
import { auth, admin, fail } from '../middleware/auth.js';
import { generate, today } from '../recurrence.js';
const r = Router(); r.use(auth, admin);
r.get('/', async (req, res) => res.json({
  templates: await Template.find().populate('assignees', 'name').sort('-createdAt'),
  calendar: await Calendar.findOne() || await Calendar.create({}) }));
r.post('/', async (req, res) => {
  const b = req.body, assignees = [].concat(b.assignees || []);
  if (!assignees.length) fail(400, 'Choose employees');
  if (!await User.countDocuments({ _id: { $in: assignees }, role: 'Employee', active: true }).then(n => n === assignees.length)) fail(400, 'Choose active employees');
  if (b.frequency === 'custom') {
    const dates = [...new Set((b.selectedDates || []).map(String))].sort();
    if (!dates.length) fail(400, 'Select at least one date');
    const docs = await Promise.all(dates.map(async date => Task.create({
      title: b.title, description: b.description, startDate: new Date(`${date}T00:00:00+06:00`),
      dueDate: new Date(`${date}T${b.dueTime || '17:00'}:00+06:00`),
      assignedBy: req.user._id, assignees: assignees.map(user => ({ user }))
    })));
    return res.status(201).json({ ok: true, created: docs.length });
  }
  if (b.frequency === 'weekly' && !b.weekdays?.length) fail(400, 'Choose weekdays');
  if (b.endDate && b.endDate < b.startDate) fail(400, 'End date is before start date');
  await Template.create({ ...b, assignees, frequency: b.frequency === 'once' ? 'daily' : b.frequency, endDate: b.endDate || undefined, weekdays: (b.weekdays || []).map(Number),
    skipWeekly: b.skipWeekly === 'yes', skipPublic: b.skipPublic === 'yes', isActive: true, activeFrom: today(), createdBy: req.user._id });
  await generate(); res.status(201).json({ ok: true });
});
r.put('/calendar', async (req, res) => {
  const { holidays, weeklyHolidays, workingDays } = req.body;
  await Calendar.findOneAndUpdate({}, { holidays, weeklyHolidays, workingDays }, { upsert: true, runValidators: true });
  res.json({ ok: true });
});
r.get('/holidays', async (req, res) => res.json(await Calendar.findOne() || await Calendar.create({})));
r.post('/holidays', async (req, res) => {
  const { date, name } = req.body;
  if (!date || !name) fail(400, 'Date and name are required');
  const calendar = await Calendar.findOne() || await Calendar.create({});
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
r.put('/:id', async (req, res) => {
  const template = await Template.findById(req.params.id) || fail(404, 'Recurring task not found');
  const b = req.body;
  await Task.deleteMany({ template: template._id, dueDate: { $gt: new Date(`${today()}T23:59:59+06:00`) } });
  template.set({ ...b, assignees: [].concat(b.assignees || []), weekdays: (b.weekdays || []).map(Number),
    skipWeekly: b.skipWeekly === 'yes', skipPublic: b.skipPublic === 'yes', activeFrom: today(), isActive: true });
  await template.save(); await generate(); res.json({ ok: true });
});
r.patch('/:id', async (req, res) => {
  const isActive = req.body.isActive === true;
  await Template.findByIdAndUpdate(req.params.id, { isActive, ...(isActive && { activeFrom: today() }) });
  if (isActive) await generate();
  res.json({ ok: true });
});
export default r;
