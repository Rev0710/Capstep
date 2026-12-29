import mongoose from 'mongoose';
import { config, checkConfig } from './config.js';
import { createApp } from './app.js';
import { seedTemplates } from './data/seed.js';
import { startMonitor } from './lib/monitor.js';
import { startReminders } from './routes/notifications.js';

checkConfig();
await startMonitor();
await mongoose.connect(config.mongoUri);
await seedTemplates();
startReminders();
createApp().listen(config.port, () => console.log(`Capstep API is running on port ${config.port}`));
