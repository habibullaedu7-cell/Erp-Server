import express from 'express';
import cors from 'cors';
import { connect } from './config/db.js';
import users from './routes/users.js';
import tasks from './routes/tasks.js';
import recurring from './routes/recurring.js';
import { generate } from './recurrence.js';
const app = express();
app.use(cors({ origin: process.env.CLIENT_URL }), express.json({ limit: '100kb' }));
app.get('/api/cron', async (req, res) => {
  if (!process.env.CRON_SECRET || req.headers.authorization !== `Bearer ${process.env.CRON_SECRET}`) return res.status(401).end();
  await generate(); res.json({ ok: true });
});
app.use('/api/recurring', recurring);
app.use('/api/tasks', tasks);
app.use('/api', users);
app.use((err, req, res, next) => {
  const status = err.status || (err.code === 11000 || ['ValidationError','CastError'].includes(err.name) ? 400 : 500);
  if (status === 500) console.error(err);
  res.status(status).json({ message: status === 500 ? 'Server error' : err.code === 11000 ? 'That value already exists' : err.message });
});
await connect();
app.listen(process.env.PORT || 5000, () => console.log('API running'));
