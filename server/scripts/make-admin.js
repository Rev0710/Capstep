// First sign up in the app, then run: npm run make-admin -- you@example.com
import mongoose from 'mongoose';
import { config } from '../src/config.js';
import { User } from '../src/models/index.js';

const email = process.argv[2]?.trim().toLowerCase();
if (!email) {
  console.error('Type the email too: npm run make-admin -- you@example.com');
  process.exit(1);
}
await mongoose.connect(config.mongoUri);
const result = await User.updateOne({ email }, { role: 'admin' });
console.log(result.matchedCount ? `${email} is now an admin.` : `No account uses ${email}. Sign up in the app first.`);
await mongoose.disconnect();
