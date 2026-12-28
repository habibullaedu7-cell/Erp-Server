// Removes untouched future occurrences made by the old generator.
// node cleanup-future.js          (only counts)
// node cleanup-future.js --apply  (deletes; back up the database first)
import mongoose from 'mongoose';
import { connect } from './config/db.js';
import { Task } from './models/index.js';
import { today } from './recurrence.js';
await connect();
const q = { template: { $exists: true }, cancelled: false, occurrence: { $gt: today() },
  assignees: { $not: { $elemMatch: { status: { $ne: 'Pending' } } } } };
console.log('Matching future tasks:', await Task.countDocuments(q));
if (process.argv.includes('--apply')) console.log('Deleted:', (await Task.deleteMany(q)).deletedCount);
await mongoose.disconnect();
