import express from 'express';
import cors from 'cors';
import { connect } from './config/db.js';
import users from './routes/users.js';
import templates from './routes/templates.js';
import assignments from './routes/assignments.js';
import myTasks from './routes/myTasks.js';
import reports from './routes/reports.js';
import holidays from './routes/holidays.js';
import { generateDaily } from './generate.js';

if (!process.env.JWT_SECRET) throw new Error('Set JWT_SECRET in .env');
const app = express();
app.set('trust proxy', 1); // real client IP behind Vercel or one proxy
app.use(cors({ origin: process.env.CLIENT_URL }), express.json({ limit: '100kb' }));
app.use((req, res, next) => { req.body ??= {}; next(); });
app.get('/api/cron', async (req, res) => {
  if (!process.env.CRON_SECRET || req.headers.authorization !== `Bearer ${process.env.CRON_SECRET}`) return res.status(401).end();
  await generateDaily();
  res.json({ ok: true });
});
app.use('/api/templates', templates);
app.use('/api/assignments', assignments);
app.use('/api/my-tasks', myTasks);
app.use('/api/reports', reports);
app.use('/api/holidays', holidays);
app.use('/api', users);
app.use((err, req, res, next) => {
  const status = err.status || (err.code === 11000 || ['ValidationError', 'CastError'].includes(err.name) ? 400 : 500);
  if (status === 500) console.error(new Date().toISOString(), req.method, req.path, err);
  res.status(status).json({ message: status === 500 ? 'Server error' : err.code === 11000 ? 'That value already exists' : err.message });
});

await connect();
const daily = () => generateDaily().catch(console.error);
await daily(); // on startup
const atMidnight = () => { // 00:00 Dhaka, then schedule the next one
  const day = 864e5, wait = day - ((Date.now() + 6 * 36e5) % day);
  setTimeout(() => { daily(); atMidnight(); }, wait + 1000).unref();
};
atMidnight();
app.listen(process.env.PORT || 5000, () => console.log('API running'));
