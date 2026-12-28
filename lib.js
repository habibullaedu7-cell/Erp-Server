import mongoose from 'mongoose';
import { AuditLog } from './models/index.js';

export const fail = (status, message) => { throw Object.assign(new Error(message), { status }); };
export const today = () => new Date(Date.now() + 6 * 36e5).toISOString().slice(0, 10); // Asia/Dhaka
export const isDate = d => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d)
  && !Number.isNaN(Date.parse(d)) && new Date(d).toISOString().startsWith(d);
export const isId = id => typeof id === 'string' && mongoose.isValidObjectId(id);
export const text = (v, name, max = 200) => {
  if (typeof v !== 'string' || !v.trim() || v.trim().length > max) fail(400, `Enter a valid ${name}`);
  return v.trim();
};
export const checkPassword = p => {
  if (typeof p !== 'string' || p.length < 8 || p.length > 72) fail(400, 'Password needs 8 to 72 characters');
  return p;
};
export const audit = (req, action, targetId) => AuditLog.create({ userId: req.user._id, action, targetId });
