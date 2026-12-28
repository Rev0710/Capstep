import mongoose from 'mongoose';
import { config, checkConfig } from './config.js';
import { createApp } from './app.js';
import { seedTemplates } from './data/seed.js';

checkConfig();
await mongoose.connect(config.mongoUri);
await seedTemplates();
createApp().listen(config.port, () => console.log(`Capstep API is running on port ${config.port}`));
