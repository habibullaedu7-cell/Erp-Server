import jwt from 'jsonwebtoken';
import { User } from '../models/index.js';
export const fail = (status, message) => { throw Object.assign(new Error(message), { status }); };
export async function auth(req, res, next) {
  let data;
  try { data = jwt.verify(req.headers.authorization?.split(' ')[1], process.env.JWT_SECRET); }
  catch { fail(401, 'Please log in again'); }
  const user = await User.findById(data.id);
  if (!user?.active || user.tokenVersion !== data.v) fail(401, 'Please log in again');
  req.user = user; next();
}
export const admin = (req, res, next) => req.user.role === 'Admin' ? next() : fail(403, 'Admin only');
export const checkPassword = (p) => { if (typeof p !== 'string' || p.length < 8) fail(400, 'Password needs at least 8 characters'); return p; };
