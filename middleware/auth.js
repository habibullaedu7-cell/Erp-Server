import jwt from 'jsonwebtoken';
import { User } from '../models/index.js';
import { fail } from '../lib.js';

export async function auth(req, res, next) {
  let data;
  try { data = jwt.verify(req.headers.authorization?.split(' ')[1], process.env.JWT_SECRET); }
  catch { fail(401, 'Please log in again'); }
  const user = await User.findById(data.id);
  if (!user?.isActive || user.tokenVersion !== data.v) fail(401, 'Please log in again');
  req.user = user;
  next();
}
export const only = role => (req, res, next) => req.user.role === role ? next() : fail(403, 'Not allowed');
