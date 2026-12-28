import mongoose from 'mongoose';
const { Schema, model } = mongoose;
const Id = Schema.Types.ObjectId;
const opts = { timestamps: true };
const active = { type: Boolean, default: true };

export const User = model('User', new Schema({
  name: { type: String, required: true, trim: true },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  passwordHash: { type: String, required: true, select: false },
  role: { type: String, enum: ['admin', 'employee'], default: 'employee' },
  isActive: active,
  tokenVersion: { type: Number, default: 0 } // ends old sessions after a password change
}, opts));

export const TaskTemplate = model('TaskTemplate', new Schema({
  title: { type: String, required: true, trim: true },
  description: String,
  createdBy: { type: Id, ref: 'User' },
  isActive: active
}, opts));

export const Assignment = model('Assignment', new Schema({
  templateIds: [{ type: Id, ref: 'TaskTemplate' }],
  userIds: [{ type: Id, ref: 'User' }],
  type: { type: String, enum: ['one_time', 'daily', 'custom'], required: true },
  repeatDays: [{ type: Number, min: 0, max: 6 }], // 0 = Sunday
  dates: [String], // custom only
  startDate: { type: String, required: true }, // YYYY-MM-DD
  endDate: { type: String, default: null },
  assignedBy: { type: Id, ref: 'User' },
  isActive: active
}, opts));

const taskSchema = new Schema({
  assignmentId: { type: Id, ref: 'Assignment' },
  templateId: { type: Id, ref: 'TaskTemplate' },
  userId: { type: Id, ref: 'User' },
  title: String,
  description: String,
  date: String,
  startAt: Date,
  endAt: Date,
  status: { type: String, enum: ['pending', 'in_progress', 'completed'], default: 'pending' },
  completedAt: { type: Date, default: null }
}, opts);
taskSchema.index({ assignmentId: 1, templateId: 1, userId: 1, date: 1 }, { unique: true });
taskSchema.index({ userId: 1, date: 1 });
export const Task = model('Task', taskSchema);

export const Holiday = model('Holiday', new Schema({
  date: { type: String, required: true, unique: true }, // YYYY-MM-DD
  name: { type: String, required: true, trim: true },
  createdBy: { type: Id, ref: 'User' },
  isActive: active
}, opts));

export const AuditLog = model('AuditLog', new Schema({
  userId: { type: Id, ref: 'User' },
  action: String,
  targetId: Id
}, opts));
