// npm run seed            adds missing roadmaps
// npm run seed -- --reset  replaces every roadmap with the original ones
import mongoose from 'mongoose';
import { config } from '../src/config.js';
import { seedTemplates } from '../src/data/seed.js';

await mongoose.connect(config.mongoUri);
console.log(`Added ${await seedTemplates({ reset: process.argv.includes('--reset') })} roadmaps.`);
await mongoose.disconnect();
