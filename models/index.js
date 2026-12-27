import mongoose from 'mongoose';
const { Schema, model } = mongoose;
const ref = (r) => ({ type: Schema.Types.ObjectId, ref: r });
const opts = { timestamps: true };
export const STATUS = ['Pending','In Progress','On Hold','Submitted for Review','Revision Required','Completed','Cancelled'];
export const User = model('User', new Schema({
  employeeId: { type: String, required: true, unique: true }, name: { type: String, required: true },
  email: { type: String, required: true, unique: true, lowercase: true }, password: { type: String, required: true, select: false },
  role: { type: String, enum: ['Admin','Employee'], default: 'Employee' },
  joiningDate: Date, active: { type: Boolean, default: true }, tokenVersion: { type: Number, default: 0 }
}, opts));
export const Template = model('Template', new Schema({
  title: { type: String, required: true }, description: String, assignees: [ref('User')],
  frequency: { type: String, enum: ['once','daily','weekly','monthly','custom','customWorking'], required: true },
  interval: { type: Number, default: 1, min: 1 }, weekdays: [Number], monthDay: String,
  selectedDates: [String],
  startDate: { type: String, required: true }, endDate: String, activeFrom: String, dueTime: { type: String, required: true },
  holidayAction: { type: String, enum: ['skip','next','previous','keep'], default: 'skip' },
  skipWeekly: Boolean, skipPublic: Boolean, isActive: Boolean, createdBy: ref('User')
}, opts));
export const Calendar = model('Calendar', new Schema({
  weeklyHolidays: { type: [Number], default: [5] }, holidays: [{ _id: false, date: String, name: String }], workingDays: [String]
}));
const task = new Schema({
  template: ref('Template'), occurrence: String,
  title: { type: String, required: true }, description: String, category: String,
  startDate: Date, dueDate: { type: Date, required: true, index: true }, cancelled: { type: Boolean, default: false },
  assignedBy: ref('User'),
  assignees: [{ user: { ...ref('User'), required: true }, status: { type: String, enum: STATUS, default: 'Pending' }, remarks: { type: String, default: '', maxlength: 500 }, completedAt: Date }]
}, opts);
task.index({ 'assignees.user': 1 });
task.index({ template: 1, occurrence: 1 }, { unique: true, partialFilterExpression: { template: { $exists: true } } });
export const Task = model('Task', task);
export const Activity = model('Activity', new Schema({
  task: { ...ref('Task'), index: true }, actor: ref('User'), assignee: ref('User'), text: String,
  from: { status: String }, to: { status: String }
}, opts));
