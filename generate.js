import { Assignment, Holiday, Task, TaskTemplate, User } from './models/index.js';
import { today } from './lib.js';

// Creates the tasks of one assignment for the given dates. Safe to run repeatedly.
export async function createTasks(a, dates) {
  const off = await Holiday.distinct('date', { isActive: true });
  const workDates = dates.filter(d => !off.includes(d)); // only these get tasks
  if (!workDates.length) return 0;
  const [users, templates] = await Promise.all([
    User.find({ _id: { $in: a.userIds }, role: 'employee', isActive: true }),
    TaskTemplate.find({ _id: { $in: a.templateIds }, isActive: true })
  ]);
  const ops = [];
  for (const date of workDates) for (const t of templates) for (const u of users) {
    const key = { assignmentId: a._id, templateId: t._id, userId: u._id, date };
    ops.push({ updateOne: { filter: key, upsert: true, update: { $setOnInsert: {
      title: t.title, description: t.description,
      startAt: new Date(`${date}T00:00:00+06:00`), endAt: new Date(`${date}T23:59:59+06:00`)
    } } } });
  }
  if (!ops.length) return 0;
  try { return (await Task.bulkWrite(ops, { ordered: false })).upsertedCount; }
  catch (e) { // two runs at once: the unique index already blocked the duplicate
    if (e.writeErrors?.every(w => w.code === 11000)) return 0;
    throw e;
  }
}

export const dueOn = (a, d) => a.type === 'daily' && a.isActive && d >= a.startDate
  && (!a.endDate || d <= a.endDate) && a.repeatDays.includes(new Date(d).getUTCDay());

export async function generateDaily() {
  const d = today();
  for (const a of await Assignment.find({ type: 'daily', isActive: true, startDate: { $lte: d } }))
    if (dueOn(a, d)) await createTasks(a, [d]);
}
