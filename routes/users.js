import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import rateLimit from 'express-rate-limit';
import { User } from '../models/index.js';
import { auth, only } from '../middleware/auth.js';
import { audit, checkPassword, fail, text } from '../lib.js';

const r = Router();
const limit = rateLimit({ windowMs: 15 * 60e3, limit: 10, skipSuccessfulRequests: true,
  message: { message: 'Too many attempts. Try again in 15 minutes.' } });
const email = v => {
  const e = text(v, 'email').toLowerCase();
  if (!/^\S+@\S+\.\S+$/.test(e)) fail(400, 'Enter a valid email');
  return e;
};

r.post('/login', limit, async (req, res) => {
  const u = await User.findOne({ email: String(req.body.email).toLowerCase() }).select('+passwordHash');
  if (!u?.isActive || !await bcrypt.compare(String(req.body.password), u.passwordHash)) fail(401, 'Wrong email or password');
  const token = jwt.sign({ id: u.id, v: u.tokenVersion }, process.env.JWT_SECRET, { expiresIn: '12h' });
  res.json({ token, user: { _id: u.id, name: u.name, role: u.role } });
});
r.patch('/password', auth, async (req, res) => {
  const u = await User.findById(req.user.id).select('+passwordHash');
  if (!await bcrypt.compare(String(req.body.current), u.passwordHash)) fail(400, 'Current password is wrong');
  u.passwordHash = await bcrypt.hash(checkPassword(req.body.next), 12);
  u.tokenVersion++;
  await u.save();
  res.json({ ok: true });
});

r.get('/users', auth, only('admin'), async (req, res) => res.json(await User.find({ role: 'employee' }).sort('name')));
r.post('/users', auth, only('admin'), async (req, res) => {
  const u = await User.create({ name: text(req.body.name, 'name'), email: email(req.body.email),
    passwordHash: await bcrypt.hash(checkPassword(req.body.password), 12) });
  await audit(req, 'user.create', u._id);
  res.status(201).json({ _id: u.id });
});
r.patch('/users/:id', auth, only('admin'), async (req, res) => {
  const u = await User.findOne({ _id: req.params.id, role: 'employee' }) || fail(404, 'Employee not found');
  const b = req.body;
  if (b.name !== undefined) u.name = text(b.name, 'name');
  if (b.email !== undefined) u.email = email(b.email);
  if (typeof b.isActive === 'boolean') u.isActive = b.isActive;
  if (b.password) { u.passwordHash = await bcrypt.hash(checkPassword(b.password), 12); u.tokenVersion++; }
  await u.save();
  await audit(req, 'user.update', u._id);
  res.json({ ok: true });
});
export default r;
