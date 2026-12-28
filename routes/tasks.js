import { Router } from 'express';
import { Task, Activity, User, Template, TaskTemplate } from '../models/index.js';
import { auth, admin, fail } from '../middleware/auth.js';
import { generate, today } from '../recurrence.js';
const r = Router(); r.use(auth);
const isAdmin = (req) => req.user.role === 'Admin';
const isDate = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(d)) && new Date(d).toISOString().startsWith(d);
const endOfDay = (d) => new Date(`${d}T23:59:59+06:00`);
const log = (req, task, data) => Activity.create({ task: task._id, actor: req.user._id, ...data });
function view(t, req) {
  const o = t.toObject();
  if (!isAdmin(req)) o.assignees = o.assignees.filter(a => String(a.user._id) === req.user.id);
  o.assignees.forEach(a => a.overdue = !t.cancelled && !['Completed','Skipped'].includes(a.status) && t.dueDate < new Date());
  return o;
}
async function find(req) {
  const q = { _id: req.params.id, ...(!isAdmin(req) && { 'assignees.user': req.user._id }) };
  return await Task.findOne(q).populate('assignees.user', 'name') || fail(404, 'Task not found');
}
async function body(b) {
  const ids = [...new Set([].concat(b.assignees || []))];
  if (!ids.length || await User.countDocuments({ _id: { $in: ids }, role: 'Employee', active: true }) !== ids.length) fail(400, 'Choose active employees');
  return { title: b.title, description: b.description,
    startDate: b.startDate || undefined, dueDate: b.dueDate ? endOfDay(b.dueDate) : undefined, ids };
}
r.get('/', async (req, res) => {
  await generate(); // creates recurring tasks that are due
  const tasks = await Task.find(isAdmin(req) ? {} : { 'assignees.user': req.user._id }).populate('assignees.user', 'name').sort('dueDate');
  res.json(tasks.map(t => view(t, req)));
});
r.post('/', admin, async (req, res) => {
  const b = req.body;
  const ids = [...new Set([].concat(b.assignees || []).filter(Boolean))];
  if (!ids.length || await User.countDocuments({ _id: { $in: ids }, role: 'Employee', active: true }) !== ids.length) fail(400, 'Choose active employees');
  const templateIds = [...new Set([].concat(b.templateIds || []).filter(Boolean))];
  if (templateIds.length) {
    if (!b.startDate || !isDate(b.startDate)) fail(400, 'Enter a valid start date');
    if (b.startDate < today()) fail(400, 'Past dates are not allowed');
    const found = await TaskTemplate.find({ _id: { $in: templateIds }, isActive: true });
    if (found.length !== templateIds.length) fail(404, 'One or more task templates were not found');
    const startDate = new Date(`${b.startDate}T00:00:00.000Z`);
    const dueDate = b.dueDate ? endOfDay(b.dueDate) : endOfDay(b.startDate);
    const docs = [];
    for (const tpl of found) {
      const t = await Task.create({
        type: 'once', title: tpl.title, description: tpl.description, startDate, dueDate,
        assignedBy: req.user._id, assignees: ids.map(user => ({ user }))
      });
      await log(req, t, { text: 'Task created and assigned' });
      docs.push(t._id);
    }
    return res.status(201).json({ ok: true, created: docs.length });
  }
  const { ids: _, ...data } = await body(b);
  if (b.startDate && isDate(b.startDate) && b.startDate < today()) fail(400, 'Past dates are not allowed');
  const t = await Task.create({
    type: 'once',
    ...data,
    dueDate: data.dueDate || (b.startDate ? endOfDay(b.startDate) : undefined),
    assignedBy: req.user._id, assignees: ids.map(user => ({ user }))
  });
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
r.patch('/:id/skip', admin, async (req, res) => {
  const t = await find(req);
  if (t.cancelled) fail(400, 'This task is locked');
  t.assignees.forEach(a => { if (a.status !== 'Completed') a.status = 'Skipped'; });
  await t.save(); await log(req, t, { text: 'Task skipped' }); res.json({ ok: true });
});
r.delete('/:id', admin, async (req, res) => {
  const t = await find(req);
  if (t.template) {
    await Template.findByIdAndUpdate(t.template, { isActive: false });
  }
  await log(req, t, { text: `Task deleted: ${t.title}` }); await t.deleteOne(); res.json({ ok: true });
});
r.patch('/:id/status', async (req, res) => {
  const t = await find(req);
  const a = t.assignees.find(x => String(x.user._id) === req.user.id) || fail(403, 'Only the assignee can update status');
  if (t.cancelled || ['Submitted for Review','Completed','Skipped'].includes(a.status)) fail(400, 'This task is locked');
  const { status } = req.body;
  if (!['In Progress','On Hold','Completed'].includes(status)) fail(400, 'Status not allowed');
  const remarks = status === 'On Hold' ? String(req.body.remarks || '').trim() : '';
  if (status === 'On Hold' && !remarks) fail(400, 'Enter remarks for On Hold');
  const from = { status: a.status };
  Object.assign(a, { status, remarks, completedAt: status === 'Completed' ? new Date() : undefined });
  await t.save();
  await log(req, t, { assignee: req.user._id, text: remarks, from, to: { status } });
  res.json({ ok: true });
});
r.patch('/:id/review', admin, async (req, res) => {
  const t = await find(req);
  const a = t.assignees.find(x => String(x.user._id) === req.body.user);
  if (a?.status !== 'Submitted for Review') fail(400, 'Nothing to review');
  const from = { status: a.status };
  a.status = req.body.approve === true ? 'Completed' : 'Revision Required';
  if (a.status === 'Completed') a.completedAt = new Date();
  await t.save();
  await log(req, t, { assignee: a.user._id, text: String(req.body.remarks || ''), from, to: { status: a.status } });
  res.json({ ok: true });
});
r.get('/:id/activity', async (req, res) => {
  const t = await find(req); const me = req.user._id;
  const q = { task: t._id, ...(!isAdmin(req) && { $or: [{ actor: me }, { assignee: me }, { assignee: null }] }) };
  res.json(await Activity.find(q).populate('actor', 'name').sort('-createdAt'));
});
export default r;
