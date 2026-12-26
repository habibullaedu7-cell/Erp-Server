import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { User, Department } from '../models/index.js';
import { auth, admin, fail, checkPassword } from '../middleware/auth.js';
const r = Router();
const pick = (b) => Object.fromEntries(['employeeId','name','email','designation','phone','department','joiningDate','active']
  .filter(k => b[k] !== undefined && b[k] !== '').map(k => [k, b[k]]));
r.post('/login', async (req, res) => {
  const u = await User.findOne({ email: String(req.body.email).toLowerCase() }).select('+password');
  if (!u?.active || !await bcrypt.compare(String(req.body.password), u.password)) fail(401, 'Wrong email or password');
  const token = jwt.sign({ id: u.id, v: u.tokenVersion }, process.env.JWT_SECRET, { expiresIn: '7d' });
  res.json({ token, user: { _id: u.id, name: u.name, role: u.role } });
});
r.use(auth);
r.get('/me', (req, res) => res.json(req.user));
r.put('/password', async (req, res) => {
  const u = await User.findById(req.user.id).select('+password');
  if (!await bcrypt.compare(String(req.body.current), u.password)) fail(400, 'Current password is wrong');
  u.password = await bcrypt.hash(checkPassword(req.body.next), 12); u.tokenVersion++; await u.save();
  res.json({ ok: true });
});
r.use(admin);
r.get('/users', async (req, res) => res.json(await User.find().populate('department').sort('name')));
r.post('/users', async (req, res) => {
  const password = await bcrypt.hash(checkPassword(req.body.password), 12);
  const u = await User.create({ ...pick(req.body), password, role: 'Employee' });
  res.status(201).json({ _id: u.id });
});
r.put('/users/:id', async (req, res) => {
  const u = await User.findOne({ _id: req.params.id, role: 'Employee' }) || fail(404, 'Employee not found');
  u.set(pick(req.body));
  if (req.body.password) { u.password = await bcrypt.hash(checkPassword(req.body.password), 12); u.tokenVersion++; }
  await u.save(); res.json({ ok: true });
});
r.get('/departments', async (req, res) => res.json(await Department.find().sort('name')));
r.post('/departments', async (req, res) => res.status(201).json(await Department.create({ name: req.body.name })));
export default r;
