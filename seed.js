import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { connect } from './config/db.js';
import { User, Department, Task } from './models/index.js';
const { ADMIN_EMAIL, ADMIN_PASSWORD } = process.env;
if (!ADMIN_PASSWORD || ADMIN_PASSWORD.length < 8 || ADMIN_PASSWORD.startsWith('choose-')) throw new Error('Set your own ADMIN_PASSWORD in .env');
await connect();
if (await User.exists({ role: 'Admin' })) console.log('Admin already exists, nothing changed');
else {
  const password = await bcrypt.hash(ADMIN_PASSWORD, 12);
  const department = await Department.create({ name: 'Accounts' });
  const boss = await User.create({ employeeId: 'ADM-001', name: 'Administrator', email: ADMIN_EMAIL, password, role: 'Admin' });
  const emp = await User.create({ employeeId: 'EMP-001', name: 'Sample Employee', email: 'employee@example.com', password, department });
  await Task.create({ title: 'Prepare monthly payroll', dueDate: new Date(Date.now() + 7 * 864e5), assignedBy: boss, assignees: [{ user: emp }] });
  console.log('Seeded. Both accounts use ADMIN_PASSWORD.');
}
await mongoose.disconnect();
