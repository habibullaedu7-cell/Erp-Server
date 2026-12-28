import { Router } from 'express';
import { Assignment, Holiday, Task, TaskTemplate, User } from '../models/index.js';
import { auth, only } from '../middleware/auth.js';
import { audit, fail, isDate, isId, today } from '../lib.js';
import { createTasks, dueOn, generateDaily } from '../generate.js';

const r = Router();
r.use(auth, only('admin'));

async function ids(value, Model, filter, message) {
  const list = [...new Set([].concat(value ?? []))];
  if (!list.length || !list.every(isId) || await Model.countDocuments({ _id: { $in: list }, ...filter }) !== list.length) fail(400, message);
  return list;
}
const future = d => {
  if (!isDate(d)) fail(400, 'Enter a valid date');
  if (d < today()) fail(400, 'Past dates are not allowed');
  return d;
};
function schedule(b) {
  if (b.type === 'one_time') return { startDate: future(b.startDate) };
  if (b.type === 'custom') {
    const dates = [...new Set([].concat(b.dates ?? []))].map(future).sort();
    if (!dates.length || dates.length > 100) fail(400, 'Select 1 to 100 dates');
    return { dates, startDate: dates[0], endDate: dates.at(-1) };
  }
  if (b.type === 'daily') {
    const repeatDays = [...new Set([].concat(b.repeatDays ?? []))];
    if (!repeatDays.length || !repeatDays.every(n => Number.isInteger(n) && n >= 0 && n <= 6)) fail(400, 'Choose the days');
    const startDate = future(b.startDate);
    const endDate = b.endDate ? future(b.endDate) : null;
    if (endDate && endDate < startDate) fail(400, 'End date is before start date');
    return { repeatDays, startDate, endDate };
  }
  fail(400, 'Choose a task type');
}

r.get('/', async (req, res) => {
  const date = req.query.date ? String(req.query.date) : null;
  if (date && !isDate(date)) fail(400, 'Enter a valid date');
  if (date === today()) await generateDaily();
  const list = await Assignment.find()
    .populate('templateIds', 'title')
    .populate('userIds', 'name')
    .sort('-createdAt')
    .limit(200)
    .lean();
  const isDay = date ? { $eq: ['$date', date] } : true;
  const stats = await Task.aggregate([
    { $match: { assignmentId: { $in: list.map(a => a._id) } } },
    { $group: {
      _id: '$assignmentId',
      taskCount: { $sum: 1 },
      pendingCount: { $sum: { $cond: [{ $eq: ['$status', 'pending'] }, 1, 0] } },
      inProgressCount: { $sum: { $cond: [{ $eq: ['$status', 'in_progress'] }, 1, 0] } },
      completedCount: { $sum: { $cond: [{ $eq: ['$status', 'completed'] }, 1, 0] } },
      dayTaskCount: { $sum: { $cond: [isDay, 1, 0] } },
      dayPendingCount: { $sum: { $cond: [{ $and: [isDay, { $eq: ['$status', 'pending'] }] }, 1, 0] } },
      dayInProgressCount: { $sum: { $cond: [{ $and: [isDay, { $eq: ['$status', 'in_progress'] }] }, 1, 0] } },
      dayCompletedCount: { $sum: { $cond: [{ $and: [isDay, { $eq: ['$status', 'completed'] }] }, 1, 0] } }
    } }
  ]);
  const byId = new Map(stats.map(s => [String(s._id), s]));
  res.json(list.map(a => {
    const s = byId.get(String(a._id));
    return {
      ...a,
      taskCount: s?.taskCount || 0,
      pendingCount: s?.pendingCount || 0,
      inProgressCount: s?.inProgressCount || 0,
      completedCount: s?.completedCount || 0,
      dayTaskCount: s?.dayTaskCount || 0,
      dayPendingCount: s?.dayPendingCount || 0,
      dayInProgressCount: s?.dayInProgressCount || 0,
      dayCompletedCount: s?.dayCompletedCount || 0
    };
  }));
});
r.post('/', async (req, res) => {
  const b = req.body;
  const plan = schedule(b);
  if (b.type !== 'daily') {
    const hit = await Holiday.findOne({ date: { $in: plan.dates ?? [plan.startDate] }, isActive: true });
    if (hit) fail(400, `${hit.date} is a holiday (${hit.name})`);
  }
  const a = await Assignment.create({
    type: b.type, ...plan,
    templateIds: await ids(b.templateIds, TaskTemplate, { isActive: true }, 'Choose active templates'),
    userIds: await ids(b.userIds, User, { role: 'employee', isActive: true }, 'Choose active employees'),
    assignedBy: req.user._id
  });
  const dates = a.type === 'one_time' ? [a.startDate] : a.type === 'custom' ? a.dates : [today()].filter(d => dueOn(a, d));
  const created = await createTasks(a, dates);
  await audit(req, 'assignment.create', a._id);
  res.status(201).json({ _id: a.id, created });
});
// Stop: future untouched tasks are the only records that are ever deleted
r.patch('/:id', async (req, res) => {
  if (req.body.isActive !== false) fail(400, 'An assignment can only be stopped');
  const a = await Assignment.findOneAndUpdate({ _id: req.params.id, isActive: true }, { isActive: false })
    || fail(404, 'Active assignment not found');
  const { deletedCount } = await Task.deleteMany({ assignmentId: a._id, date: { $gt: today() }, status: 'pending' });
  await audit(req, 'assignment.stop', a._id);
  res.json({ ok: true, removed: deletedCount });
});
// Delete: only allowed when no tasks in the assignment are completed
r.delete('/:id', async (req, res) => {
  if (!isId(req.params.id)) fail(400, 'Invalid assignment ID');
  const a = await Assignment.findById(req.params.id) || fail(404, 'Assignment not found');
  if (await Task.exists({ assignmentId: a._id, status: 'completed' })) {
    fail(400, 'Completed assignments cannot be deleted');
  }
  const { deletedCount } = await Task.deleteMany({ assignmentId: a._id });
  await a.deleteOne();
  await audit(req, 'assignment.delete', a._id);
  res.json({ ok: true, removed: deletedCount });
});
export default r;
