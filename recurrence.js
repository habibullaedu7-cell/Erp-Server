import { Task, Template, Calendar, User } from './models/index.js';
export const today = () => new Date(Date.now() + 6 * 36e5).toISOString().slice(0, 10); // Asia/Dhaka
const add = (d, n) => new Date(Date.parse(d) + n * 864e5).toISOString().slice(0, 10);
const diff = (a, b) => (Date.parse(b) - Date.parse(a)) / 864e5;
const dow = d => new Date(d).getUTCDay();
function off(d, cal, weekly = true, pub = true) {
  if (cal.workingDays.includes(d)) return false;
  return (weekly && cal.weeklyHolidays.includes(dow(d))) || (pub && cal.holidays.some(h => h.date === d));
}
export function scheduled(t, d, cal) {
  if (d < t.startDate || (t.endDate && d > t.endDate)) return false;
  const n = t.interval || 1, days = diff(t.startDate, d);
  if (t.frequency === 'daily') return days % n === 0;
  if (t.frequency === 'custom') return t.selectedDates?.includes(d) || false;
  if (t.frequency === 'weekly') {
    const week = x => add(x, -((dow(x) + 1) % 7)); // week starts Saturday
    return t.weekdays.includes(dow(d)) && (diff(week(t.startDate), week(d)) / 7) % n === 0;
  }
  if (t.frequency === 'monthly') {
    const month = x => Number(x.slice(0, 4)) * 12 + Number(x.slice(5, 7));
    if ((month(d) - month(t.startDate)) % n) return false;
    const date = Number(d.slice(8));
    const last = new Date(Number(d.slice(0,4)), Number(d.slice(5,7)), 0).getUTCDate();
    const all = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => off(d.slice(0, 8) + String(from + i).padStart(2, '0'), cal)).every(Boolean);
    if (t.monthDay === 'last') return date === last;
    if (t.monthDay === 'firstWorking') return !off(d, cal) && all(1, date - 1);
    if (t.monthDay === 'lastWorking') return !off(d, cal) && all(date + 1, last);
    if (t.monthDay === 'last') return date === last;
    return date === Math.min(Number(t.monthDay), last);
  }
  if (t.frequency === 'customWorking') {
    let count = 0;
    for (let x = t.startDate; x <= d; x = add(x, 1)) if (!off(x, cal)) count++;
    return !off(d, cal) && (count - 1) % n === 0;
  }
  return false;
}
export function target(t, d, cal) {
  if (!off(d, cal, true, true)) return d;
  if (t.frequency === 'daily' || t.skipHolidays) return null; // skip Fridays and public holidays
  for (let i = 0; i < 366; i++) {
    d = add(d, 1);
    if (!off(d, cal, true, true)) return d;
  }
  return null;
}
export async function generate() {
  const cal = await Calendar.findOne() || await Calendar.create({});
  const now = today();
  for (const t of await Template.find({ isActive: true, paused: { $ne: true } })) {
    const users = await User.find({ _id: { $in: t.assignees }, active: true }).select('_id');
    if (!users.length) continue;
    // 30 days back recovers missed runs; 30 ahead keeps schedules ready
    for (let d = add(now, -30); d <= add(now, 30); d = add(d, 1)) {
      if (d < t.activeFrom || !scheduled(t, d, cal)) continue;
      const day = target(t, d, cal);
      if (!day) continue;
      const dueDate = new Date(`${day}T${t.dueTime || '17:00'}:00+06:00`);
      const duplicate = await Task.exists({
        template: t._id,
        dueDate: { $gte: new Date(`${day}T00:00:00+06:00`), $lte: new Date(`${day}T23:59:59+06:00`) }
      });
      if (duplicate) continue;
      await Task.updateOne({ template: t._id, occurrence: d }, { $setOnInsert: {
        type: t.frequency, title: t.title, description: t.description, assignedBy: t.createdBy,
        startDate: new Date(`${day}T00:00:00.000Z`), dueDate,
        assignees: users.map(u => ({ user: u._id })) } }, { upsert: true });
    }
  }
}
