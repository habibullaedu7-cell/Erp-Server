import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { connect } from './config/db.js';
import { User } from './models/index.js';

const { ADMIN_EMAIL, ADMIN_PASSWORD } = process.env;
if (!ADMIN_EMAIL || !ADMIN_PASSWORD || ADMIN_PASSWORD.length < 8 || ADMIN_PASSWORD.startsWith('replace-'))
  throw new Error('Set your own ADMIN_EMAIL and ADMIN_PASSWORD in .env');
await connect();
if (await User.exists({ role: 'admin' })) console.log('Admin already exists, nothing changed');
else {
  await User.create({ name: 'Administrator', email: ADMIN_EMAIL, role: 'admin', passwordHash: await bcrypt.hash(ADMIN_PASSWORD, 12) });
  console.log('Admin created');
}
await mongoose.disconnect();
