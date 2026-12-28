// Installs Capstep on this computer. Double-click setup.bat to run it.
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createInterface } from 'node:readline/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';

const root = path.dirname(fileURLToPath(import.meta.url));
const at = (...p) => path.join(root, ...p);
const stop = (message) => { console.error(`\n${message}`); process.exit(1); };

const [major, minor] = process.versions.node.split('.').map(Number);
if (!((major === 20 && minor >= 19) || (major === 22 && minor >= 12) || major > 22)) {
  stop(`Your Node.js is version ${process.versions.node}. Install the LTS version from https://nodejs.org, then run setup again.`);
}

for (const folder of ['server', 'client']) {
  console.log(`\nInstalling the ${folder}. This can take a few minutes.`);
  const done = spawnSync('npm ci --no-fund --no-audit', { cwd: at(folder), stdio: 'inherit', shell: true });
  if (done.status !== 0) stop(`The ${folder} did not install. Check your internet connection, close other programs that use this folder, then run setup again.`);
}

const envFile = at('server', '.env');
if (!existsSync(envFile)) {
  const example = readFileSync(at('server', '.env.example'), 'utf8');
  writeFileSync(envFile, example.replace(/^JWT_SECRET=.*$/m, () => `JWT_SECRET=${randomBytes(48).toString('hex')}`));
  console.log('\nCreated server/.env with a new secret key.');
}

// The connection string stays in server/.env on this computer.
export function readConnection(value) {
  const uri = value.trim().replace(/^["']|["']$/g, '');
  if (!/^mongodb(\+srv)?:\/\/\S+$/.test(uri)) return { error: 'It should start with mongodb+srv:// or mongodb://' };
  if (/<[^>]*>/.test(uri)) return { error: 'Replace <db_password> with your real database password first, without the < and >.' };
  const [, start, , query = ''] = uri.match(/^(mongodb(?:\+srv)?:\/\/[^/?]+)(\/[^?]*)?(\?.*)?$/) || [];
  if (!start) return { error: 'This does not look complete. Copy it again from MongoDB Atlas.' };
  const name = uri.slice(start.length).split('?')[0].replace('/', '');
  return { uri: `${start}/${name || 'capstep'}${query}` };
}

const env = readFileSync(envFile, 'utf8');
const saved = env.match(/^MONGODB_URI=(.*)$/m)?.[1].trim() || '';
if (!saved || saved.includes('127.0.0.1')) {
  const ask = createInterface({ input: process.stdin, output: process.stdout });
  console.log('\nPaste your MongoDB Atlas connection string, then press Enter.');
  console.log('No database yet? Just press Enter. You can run setup again later.');
  while (true) {
    const typed = await ask.question('> ');
    if (!typed.trim()) { console.log('Skipped. Capstep will not start until you add a database.'); break; }
    const { uri, error } = readConnection(typed);
    if (error) { console.log(error); continue; }
    console.log('Testing the connection...');
    const { default: mongoose } = await import(pathToFileURL(at('server', 'node_modules', 'mongoose', 'index.js')).href);
    try {
      await mongoose.connect(uri, { serverSelectionTimeoutMS: 15000 });
      await mongoose.disconnect();
      // A function keeps special characters in the password unchanged.
      writeFileSync(envFile, readFileSync(envFile, 'utf8').replace(/^MONGODB_URI=.*$/m, () => `MONGODB_URI=${uri}`));
      console.log('Connected and saved.');
      break;
    } catch (err) {
      await mongoose.disconnect().catch(() => {});
      console.log(/auth/i.test(err.message) ? 'The database user or password is not correct. Try again.' : 'We could not reach the database. In Atlas, open Network Access and allow your current IP address, then try again.');
    }
  }
  ask.close();
}
console.log('\nSetup is finished. Double-click start.bat to open Capstep.');
