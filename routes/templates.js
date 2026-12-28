import { Router } from 'express';
import { TaskTemplate } from '../models/index.js';
import { auth, only } from '../middleware/auth.js';
import { audit, fail, text } from '../lib.js';

const r = Router();
r.use(auth, only('admin'));
const desc = v => String(v ?? '').trim().slice(0, 2000);

r.get('/', async (req, res) => res.json(await TaskTemplate.find().sort('title')));
r.post('/', async (req, res) => {
  const t = await TaskTemplate.create({ title: text(req.body.title, 'title'), description: desc(req.body.description), createdBy: req.user._id });
  await audit(req, 'template.create', t._id);
  res.status(201).json({ _id: t.id });
});
r.patch('/:id', async (req, res) => {
  const t = await TaskTemplate.findById(req.params.id) || fail(404, 'Template not found');
  const b = req.body;
  if (b.title !== undefined) t.title = text(b.title, 'title');
  if (b.description !== undefined) t.description = desc(b.description);
  if (typeof b.isActive === 'boolean') t.isActive = b.isActive;
  await t.save();
  await audit(req, 'template.update', t._id);
  res.json({ ok: true });
});
export default r;
