import { Router } from 'express';
import { Task, Activity, User } from '../models/index.js';
import { auth, admin, fail } from '../middleware/auth.js';
const r = Router(); r.use(auth);
const isAdmin = (req) => req.user.role === 'Admin';
const endOfDay = (d) => new Date(`${d}T23:59:59+06:00`);
const log = (req, task, data) => Activity.create({ task: task._id, actor: req.user._id, ...data });
function view(t, req) {
  const o = t.toObject();
  if (!isAdmin(req)) o.assignees = o.assignees.filter(a => String(a.user._id) === req.user.id);
  o.assignees.forEach(a => a.overdue = !t.cancelled && a.status !== 'Completed' && t.dueDate < new Date());
  return o;
}
async function find(req) {
  const q = { _id: req.params.id, ...(!isAdmin(req) && { 'assignees.user': req.user._id }) };
  return await Task.findOne(q).populate('assignees.user', 'name') || fail(404, 'Task not found');
}
async function body(b) {
  const ids = [...new Set([].concat(b.assignees || []))];
  if (!ids.length || await User.countDocuments({ _id: { $in: ids }, role: 'Employee', active: true }) !== ids.length) fail(400, 'Choose active employees');
  return { title: b.title, description: b.description, category: b.category, priority: b.priority,
    startDate: b.startDate || undefined, dueDate: b.dueDate ? endOfDay(b.dueDate) : undefined, ids };
}
r.get('/', async (req, res) => {
  const tasks = await Task.find(isAdmin(req) ? {} : { 'assignees.user': req.user._id }).populate('assignees.user', 'name').sort('dueDate');
  res.json(tasks.map(t => view(t, req)));
});
r.post('/', admin, async (req, res) => {
  const { ids, ...data } = await body(req.body);
  const t = await Task.create({ ...data, assignedBy: req.user._id, assignees: ids.map(user => ({ user })) });
  await log(req, t, { text: 'Task created and assigned' });
  res.status(201).json({ _id: t.id });
});
r.put('/:id', admin, async (req, res) => {
  const t = await find(req); const { ids, ...data } = await body(req.body);
  t.set(data);
  t.assignees = ids.map(id => t.assignees.find(a => String(a.user._id) === id) || { user: id });
  await t.save(); await log(req, t, { text: 'Task details or assignees changed' }); res.json({ ok: true });
});
r.patch('/:id/cancel', admin, async (req, res) => {
  const t = await find(req); t.cancelled = true; t.assignees.forEach(a => a.status = 'Cancelled');
  await t.save(); await log(req, t, { text: 'Task cancelled' }); res.json({ ok: true });
});
r.delete('/:id', admin, async (req, res) => {
  const t = await find(req); await log(req, t, { text: `Task deleted: ${t.title}` }); await t.deleteOne(); res.json({ ok: true });
});
r.patch('/:id/progress', async (req, res) => {
  const t = await find(req);
  const a = t.assignees.find(x => String(x.user._id) === req.user.id) || fail(403, 'Only the assignee can update progress');
  if (t.cancelled || ['Submitted for Review','Completed'].includes(a.status)) fail(400, 'This task is locked');
  const { progress, status } = req.body;
  if (!Number.isInteger(progress) || progress < 0 || progress > 100) fail(400, 'Progress must be 0 to 100');
  if (!['In Progress','On Hold','Submitted for Review'].includes(status)) fail(400, 'Status not allowed');
  if (status === 'Submitted for Review' && progress !== 100) fail(400, 'Reach 100% before submitting');
  const from = { progress: a.progress, status: a.status };
  Object.assign(a, { progress, status }); await t.save();
  await log(req, t, { assignee: req.user._id, text: String(req.body.remarks || ''), from, to: { progress, status } });
  res.json({ ok: true });
});
r.patch('/:id/review', admin, async (req, res) => {
  const t = await find(req);
  const a = t.assignees.find(x => String(x.user._id) === req.body.user);
  if (a?.status !== 'Submitted for Review') fail(400, 'Nothing to review');
  const from = { progress: a.progress, status: a.status };
  a.status = req.body.approve === true ? 'Completed' : 'Revision Required';
  if (a.status === 'Completed') a.completedAt = new Date();
  await t.save();
  await log(req, t, { assignee: a.user._id, text: String(req.body.remarks || ''), from, to: { progress: a.progress, status: a.status } });
  res.json({ ok: true });
});
r.get('/:id/activity', async (req, res) => {
  const t = await find(req); const me = req.user._id;
  const q = { task: t._id, ...(!isAdmin(req) && { $or: [{ actor: me }, { assignee: me }, { assignee: null }] }) };
  res.json(await Activity.find(q).populate('actor', 'name').sort('-createdAt'));
});
r.post('/:id/comments', async (req, res) => {
  const t = await find(req); const text = String(req.body.text || '').trim() || fail(400, 'Write a comment');
  await log(req, t, { text, assignee: isAdmin(req) ? null : req.user._id }); res.status(201).json({ ok: true });
});
export default r;
