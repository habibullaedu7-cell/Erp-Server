import mongoose from 'mongoose';
const { Schema, model } = mongoose;
const ref = (r) => ({ type: Schema.Types.ObjectId, ref: r });
const opts = { timestamps: true };
export const STATUS = ['Pending','In Progress','On Hold','Submitted for Review','Revision Required','Completed','Cancelled'];
export const Department = model('Department', new Schema({ name: { type: String, required: true, unique: true, trim: true } }, opts));
export const User = model('User', new Schema({
  employeeId: { type: String, required: true, unique: true }, name: { type: String, required: true },
  email: { type: String, required: true, unique: true, lowercase: true }, password: { type: String, required: true, select: false },
  role: { type: String, enum: ['Admin','Employee'], default: 'Employee' }, designation: String, phone: String,
  department: ref('Department'), joiningDate: Date, active: { type: Boolean, default: true }, tokenVersion: { type: Number, default: 0 }
}, opts));
const task = new Schema({
  title: { type: String, required: true }, description: String, category: String,
  priority: { type: String, enum: ['Low','Medium','High','Urgent'], default: 'Medium' },
  startDate: Date, dueDate: { type: Date, required: true, index: true }, cancelled: { type: Boolean, default: false },
  assignedBy: ref('User'),
  assignees: [{ user: { ...ref('User'), required: true }, progress: { type: Number, default: 0, min: 0, max: 100 },
    status: { type: String, enum: STATUS, default: 'Pending' }, completedAt: Date }]
}, opts);
task.index({ 'assignees.user': 1 });
export const Task = model('Task', task);
export const Activity = model('Activity', new Schema({
  task: { ...ref('Task'), index: true }, actor: ref('User'), assignee: ref('User'), text: String,
  from: { progress: Number, status: String }, to: { progress: Number, status: String }
}, opts));
