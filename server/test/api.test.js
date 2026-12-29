// Needs a test database. Set TEST_MONGODB_URI, or run MongoDB on your computer.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import mongoose from 'mongoose';
process.env.JWT_SECRET = 'test-secret-test-secret-test-secret-1234';
process.env.PUSH_TEST = '1'; // push goes to a fake push service below
const { config } = await import('../src/config.js');
const { createApp } = await import('../src/app.js');
const { seedTemplates, removeLearnPhase, replaceAstro } = await import('../src/data/seed.js');
const { User, Project, Template, Comment, Activity } = await import('../src/models/index.js');
const { getProgress } = await import('../src/lib/progress.js');
const { readReview } = await import('../src/lib/ai.js');
const totp = await import('../src/lib/totp.js');
const pushLib = await import('../src/lib/push.js');
const NOON = new Date('2026-06-15T04:00:00Z'); // 12:00 in Manila
pushLib.setClock(() => NOON);
pushLib.setSender(async (sub) => { if (sub.endpoint.includes('/gone')) throw Object.assign(new Error('gone'), { statusCode: 410 }); });

let server, base;
before(async () => {
  await mongoose.connect(process.env.TEST_MONGODB_URI || 'mongodb://127.0.0.1:27017/capstep_test');
  for (const m of Object.values(mongoose.models)) { await m.deleteMany({}); await m.init(); }
  await seedTemplates();
  server = http.createServer(createApp()).listen(0);
  base = `http://127.0.0.1:${server.address().port}/api`;
});
after(async () => { server.close(); await mongoose.disconnect(); });

function client() {
  let cookie = '';
  return async (method, path, body, headers = {}) => {
    const raw = Buffer.isBuffer(body);
    const res = await fetch(base + path, { method, headers: { 'X-Capstep': '1', cookie, ...(body && !raw ? { 'Content-Type': 'application/json' } : {}), ...headers }, body: raw ? body : body && JSON.stringify(body) });
    const set = res.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0];
    const type = res.headers.get('content-type') || '';
    return { status: res.status, headers: res.headers, body: type.includes('json') ? await res.json() : Buffer.from(await res.arrayBuffer()) };
  };
}
const signup = async (email, extra = {}) => { const c = client(); const r = await c('POST', '/auth/signup', { name: 'Ana Cruz', email, password: 'thesis2026a', consent: true, ...extra }); return [c, r]; };
// An admin, logged in the real way: password, then setting up the authenticator app with a code.
const signupAdmin = async (email, extra = {}) => {
  const [, r] = await signup(email, extra);
  await User.updateOne({ email }, { role: 'admin' });
  const c = client();
  const step1 = await c('POST', '/auth/login', { email, password: 'thesis2026a' });
  const step2 = await c('POST', '/auth/2fa', { ticket: step1.body.ticket, code: totp.codeAt(step1.body.secret, totp.currentStep()) });
  if (step2.status !== 200) throw new Error('admin login failed: ' + JSON.stringify(step2.body));
  return [c, r, { secret: step1.body.secret, backupCodes: step2.body.backupCodes }];
};
const newProject = (c, extra = {}) => c('POST', '/projects', { title: 'Clinic booking', type: 'webapp', installable: true, method: 'agile', ...extra });

test('password must have 8 to 64 characters, a letter and a number', async () => {
  for (const [password, ok] of [['abc1234', false], ['a'.repeat(64) + '1', false], ['abcdefgh', false], ['12345678', false], ['abcd1234', true], ['a'.repeat(63) + '1', true]]) {
    const [, r] = await signup(`p${password.length}${ok}${password[0]}@gmail.com`, { password });
    assert.equal(r.status, ok ? 201 : 400, password);
  }
});
test('sign up needs consent, a valid email and an unused email', async () => {
  assert.equal((await signup('c@gmail.com', { consent: false }))[1].status, 400);
  for (const bad of ['not-an-email', '', 'jrevdelarosa@123', 'ana@yahoo.com', 'ana@gmail.com.ph', 'ana@fakegmail.com', '@gmail.com']) assert.equal((await signup(bad))[1].status, 400, bad);
  const [, first] = await signup('dup@gmail.com');
  assert.equal(first.status, 201);
  assert.equal(first.body.user.passwordHash, undefined);
  assert.equal(first.body.user.role, 'user');
  assert.equal((await signup('DUP@Gmail.com'))[1].status, 409);
});
test('nobody can make themselves an admin', async () => {
  const [c, r] = await signup('sneaky@gmail.com', { role: 'admin' });
  assert.equal(r.body.user.role, 'user');
  assert.equal((await c('GET', '/admin/overview')).status, 403);
});
test('login works, hides the reason for failure and blocks many wrong tries', async () => {
  await signup('login@gmail.com');
  const c = client();
  const wrong = await c('POST', '/auth/login', { email: 'login@gmail.com', password: 'nope12345' });
  const nobody = await c('POST', '/auth/login', { email: 'nobody@gmail.com', password: 'nope12345' });
  assert.equal(wrong.status, 401);
  assert.equal(wrong.body.error, nobody.body.error);
  const good = await c('POST', '/auth/login', { email: 'login@gmail.com', password: 'thesis2026a' });
  assert.equal(good.status, 200);
  assert.match(good.headers.get('set-cookie'), /HttpOnly/);
  assert.equal((await c('POST', '/auth/login', { email: { $gt: '' }, password: 'x' })).status, 400);
  // 5 wrong in a row lock the account for 15 minutes, saved in the database.
  for (let i = 0; i < 5; i++) await c('POST', '/auth/login', { email: 'login@gmail.com', password: 'nope12345' });
  assert.ok((await User.findOne({ email: 'login@gmail.com' })).lockedUntil > new Date());
  const last = await c('POST', '/auth/login', { email: 'login@gmail.com', password: 'thesis2026a' });
  assert.equal(last.status, 429);
  assert.match(last.body.error, /Try again in 1[45] minutes/);
  // Emails without an account get the same answer, so the lock does not reveal who has an account.
  for (let i = 0; i < 5; i++) await c('POST', '/auth/login', { email: 'ghost@gmail.com', password: 'nope12345' });
  assert.match((await c('POST', '/auth/login', { email: 'ghost@gmail.com', password: 'nope12345' })).body.error, /Too many wrong tries. Try again in/);
});
test('a lockout saved in the database still works after a restart, and a reset code ends it', async () => {
  await signup('locked@gmail.com');
  await User.updateOne({ email: 'locked@gmail.com' }, { lockedUntil: new Date(Date.now() + 3 * 60_000) });
  const r = await client()('POST', '/auth/login', { email: 'locked@gmail.com', password: 'thesis2026a' });
  assert.equal(r.status, 429);
  assert.match(r.body.error, /Try again in 3 minutes/);
  await User.updateOne({ email: 'locked@gmail.com' }, { lockedUntil: new Date(Date.now() - 1000), failedLogins: 2 });
  assert.equal((await client()('POST', '/auth/login', { email: 'locked@gmail.com', password: 'thesis2026a' })).status, 200);
  const u = await User.findOne({ email: 'locked@gmail.com' });
  assert.deepEqual([u.failedLogins, u.lockedUntil], [0, undefined]);
});
test('requests from other websites are blocked', async () => {
  const res = await fetch(`${base}/auth/logout`, { method: 'POST' });
  assert.equal(res.status, 403);
});
test('the install answer changes the tools and the tasks', async () => {
  const [c] = await signup('install@gmail.com');
  const yes = (await newProject(c)).body.project;
  const no = (await newProject(c, { installable: false })).body.project;
  assert.ok(yes.tools.some((t) => t.name === 'Progressive Web App'));
  assert.ok(!no.tools.some((t) => t.name === 'Progressive Web App'));
  assert.ok(yes.tasks.some((t) => t.key === 'install') && !no.tasks.some((t) => t.key === 'install'));
  const site = (await newProject(c, { type: 'website', installable: true })).body.project;
  assert.equal(site.installable, false);
});
test('a student cannot open or change the project of another student', async () => {
  const [a] = await signup('a@gmail.com');
  const [b] = await signup('b@gmail.com');
  const p = (await newProject(a)).body.project;
  const task = p.tasks[0]._id;
  for (const [m, path, body] of [['GET', ''], ['PATCH', '', { title: 'Hacked' }], ['DELETE', ''], ['GET', '/logs'], ['GET', '/report'], ['GET', '/report.pdf'], ['GET', '/report.csv'], ['PATCH', `/tasks/${task}`, { finish: true }], ['POST', '/ask', { question: 'Hello there' }]])
    assert.equal((await b(m, `/projects/${p._id}${path}`, body)).status, 404, `${m} ${path}`);
  assert.equal((await client()('GET', `/projects/${p._id}`)).status, 401);
});
test('tasks need proof, phases open in order and points follow the formula', async () => {
  const [c] = await signup('flow@gmail.com');
  let p = (await newProject(c)).body.project;
  const url = `/projects/${p._id}`;
  const plan = p.tasks.filter((t) => t.phaseKey === 'plan');
  const design = p.tasks.filter((t) => t.phaseKey === 'design');
  assert.equal((await c('PATCH', `${url}/tasks/${plan[0]._id}`, { finish: true })).status, 400);
  assert.equal((await c('PATCH', `${url}/tasks/${design[0]._id}`, { finish: true, note: 'I wrote the whole problem.' })).status, 409);
  assert.equal((await c('PATCH', `${url}/tasks/${plan[0]._id}`, { links: ['javascript:alert(1)'] })).status, 400);
  for (const t of plan.slice(0, 5)) {
    const r = await c('PATCH', `${url}/tasks/${t._id}`, { note: 'I built and styled a page.', links: ['https://github.com/ana/x'], finish: true });
    assert.equal(r.status, 200);
    p = r.body.project;
  }
  // 5 of 6 tasks in a phase worth 15 points is 12.5 points, shown as 12. 83% opens the next phase.
  assert.equal(p.progress.percent, 12);
  assert.equal(p.progress.phases[1].unlocked, true);
  assert.equal(p.progress.phases[2].unlocked, false);
  p = (await c('PATCH', `${url}/tasks/${plan[0]._id}`, { finish: false })).body.project;
  assert.equal(p.progress.percent, 10);
  assert.equal(p.progress.phases[1].unlocked, false);
});
test('every roadmap adds up to exactly 100%', async () => {
  for (const t of await Template.find().lean()) {
    assert.equal(t.phases.reduce((s, p) => s + p.weight, 0), 100, t.type);
    for (const p of t.phases) assert.equal(new Set(p.tasks.map((x) => x.key)).size, p.tasks.length, `${t.type} ${p.key}`);
    const tasks = t.phases.flatMap((p) => p.tasks.map((x, i) => ({ ...x, _id: `${p.key}${i}`, phaseKey: p.key, status: 'done' })));
    assert.equal(getProgress({ phases: t.phases, tasks }).percent, 100, t.type);
    tasks.at(-1).status = 'todo';
    assert.ok(getProgress({ phases: t.phases, tasks }).percent < 100);
  }
});
test('the tracker works without AI', async () => {
  const [c] = await signup('noai@gmail.com');
  const p = (await newProject(c)).body.project;
  assert.equal(p.ai, false);
  await c('PATCH', `/projects/${p._id}/tasks/${p.tasks[0]._id}`, { note: 'My work on the first task.' });
  assert.equal((await c('POST', `/projects/${p._id}/tasks/${p.tasks[0]._id}/review`)).status, 503);
});
test('AI can ask for a fix, the student can count it anyway, and the report says so', async (ctx) => {
  const real = globalThis.fetch;
  let answer = 'Here: {"verdict":"needs_fix","feedback":"Nothing connects them.","question":"Who owns it?","study":["References"]}';
  let sent;
  ctx.mock.method(globalThis, 'fetch', (url, o) => {
    if (!String(url).includes('api.anthropic.com')) return real(url, o);
    sent = JSON.parse(o.body);
    return Promise.resolve(new Response(JSON.stringify({ content: [{ type: 'text', text: answer }] }), { status: 200 }));
  });
  Object.assign(config.ai, { key: 'test', model: 'test-model', dailyLimit: 2 });
  try {
    const [c] = await signup('ai@gmail.com');
    let p = (await newProject(c)).body.project;
    const url = `/projects/${p._id}/tasks/${p.tasks[0]._id}`;
    await c('PATCH', url, { note: 'A page with a form and pictures.' });
    p = (await c('POST', `${url}/review`)).body.project;
    assert.equal(p.tasks[0].status, 'needs_fix');
    assert.equal(p.progress.percent, 0);
    assert.match(sent.messages[0].content.at(-1).text, /A page with a form/);
    p = (await c('PATCH', url, { finish: true })).body.project;
    assert.equal(p.progress.percent, 2); // 1 of 6 Plan tasks: 2.5 points, rounded down
    assert.equal((await c('GET', `/projects/${p._id}/report`)).body.phases[0].finished[0].countedAnyway, true);
    answer = '{"verdict":"looks_good","feedback":"Nice.","question":"","study":[]}';
    p = (await c('POST', `${url}/review`)).body.project;
    assert.equal(p.tasks[0].status, 'done');
    assert.equal(p.tasks[0].countedAnyway, false);
    assert.equal((await c('POST', `${url}/review`)).status, 429);
  } finally {
    Object.assign(config.ai, { key: '', model: '', dailyLimit: 20 });
  }
  assert.throws(() => readReview('no json here'));
});
test('daily log, screenshots and all report files work', async () => {
  const [c] = await signup('report@gmail.com');
  const p = (await newProject(c, { title: 'Sistema ng Peña Clinic', team: ['Ana Peña', 'Ben Cruz'], preOralDate: '2027-02-10' })).body.project;
  const url = `/projects/${p._id}`;
  assert.equal((await c('POST', `${url}/logs`, { date: '2026-13-40', done: 'Something good' })).status, 400);
  assert.equal((await c('POST', `${url}/logs`, { date: '2026-02-31', done: 'Something good' })).status, 400);
  assert.equal((await c('POST', `${url}/logs`, { date: '2026-12-27', done: '=HYPERLINK("x")', hours: 2 })).status, 201);
  const log = (await c('POST', `${url}/logs`, { date: '2026-12-28', done: 'Learned HTML forms', hours: 1.5, task: p.tasks[0]._id, problem: 'Labels' })).body.log;
  assert.equal((await c('PUT', `${url}/logs/${log._id}`, { date: '2026-12-28', done: 'Learned HTML forms and labels', hours: 2.5 })).status, 200);
  const img = `${url}/tasks/${p.tasks[0]._id}/images`;
  assert.equal((await c('POST', img, Buffer.from('<svg onload=alert(1)>'), { 'Content-Type': 'image/jpeg' })).status, 400);
  assert.equal((await c('POST', img, Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16]), { 'Content-Type': 'image/jpeg' })).status, 201);
  await c('PATCH', `${url}/tasks/${p.tasks[0]._id}`, { note: 'I built a page with a form.', finish: true });
  const r = (await c('GET', `${url}/report`)).body;
  assert.equal(r.totals.hours, 4.5);
  assert.equal((await c('GET', `${url}/report?from=2026-12-28&to=2026-12-28`)).body.logs.length, 1);
  assert.equal((await c('GET', `${url}/report?from=2026-12-28&to=2026-12-01`)).status, 400);
  const pdf = await c('GET', `${url}/report.pdf`); // includes a damaged picture on purpose
  assert.equal(pdf.status, 200);
  assert.equal(pdf.body.subarray(0, 5).toString(), '%PDF-');
  const csv = (await c('GET', `${url}/report.csv`)).body.toString();
  assert.match(csv, /"'=HYPERLINK/);
});
test('admin can manage users and roadmaps, and old projects keep their weights', async () => {
  const [admin] = await signupAdmin('admin@gmail.com');
  const [stu] = await signup('stu@gmail.com');
  const before = (await newProject(stu, { type: 'website' })).body.project;
  const id = (await admin('GET', '/admin/users?q=stu@')).body.users[0].id;
  assert.equal((await admin('GET', '/admin/overview')).status, 200);
  const t = (await admin('GET', '/admin/templates')).body.templates.find((x) => x.type === 'website');
  t.phases[0].weight = 25;
  assert.equal((await admin('PUT', '/admin/templates/website', t)).status, 400);
  t.phases[2].weight = 30;
  assert.equal((await admin('PUT', '/admin/templates/website', t)).status, 200);
  assert.equal((await stu('GET', `/projects/${before._id}`)).body.project.phases[0].weight, 15);
  assert.equal((await newProject(stu, { type: 'website' })).body.project.phases[0].weight, 25);
  await admin('PATCH', `/admin/users/${id}`, { active: false });
  assert.equal((await stu('GET', '/auth/me')).status, 401);
});
test('deleting an account removes all of its data', async () => {
  const [c, r] = await signup('bye@gmail.com');
  await newProject(c);
  assert.equal((await c('POST', '/auth/delete', { current: 'wrong1234' })).status, 400);
  assert.equal((await c('POST', '/auth/delete', { current: 'thesis2026a' })).status, 200);
  assert.equal(await Project.countDocuments({ owner: r.body.user.id }), 0);
});
test('the old Learn phase is removed, but never from a project where it was started', async () => {
  const [c] = await signup('old@gmail.com');
  const learn = (status) => ({ phase: { key: 'learn', title: 'Learn', weight: 10 }, task: { key: 'html', title: 'Learn HTML', phaseKey: 'learn', status, note: status === 'done' ? 'I built a practice page.' : '' } });
  const ids = [];
  for (const status of ['todo', 'done']) {
    const p = await Project.findById((await newProject(c)).body.project._id);
    const old = learn(status);
    p.phases = [old.phase, ...p.phases.map((x) => ({ ...x.toObject(), weight: x.key === 'build' ? x.weight - 10 : x.weight }))];
    p.tasks.unshift(old.task);
    await p.save();
    ids.push(p._id);
  }
  await removeLearnPhase();
  await removeLearnPhase(); // running it again changes nothing
  const [fresh, started] = [await Project.findById(ids[0]), await Project.findById(ids[1])];
  assert.deepEqual(fresh.phases.map((p) => p.weight), [15, 15, 35, 10, 15, 10]);
  assert.ok(!fresh.tasks.some((t) => t.phaseKey === 'learn'));
  assert.equal(getProgress(fresh).phases[0].unlocked, true);
  assert.equal(started.tasks[0].note, 'I built a practice page.');
  assert.equal(started.phases[0].key, 'learn');
});
test('saved website roadmaps change from Astro to React with Vite', async () => {
  const [c] = await signup('astro@gmail.com');
  const id = (await newProject(c, { type: 'website' })).body.project._id;
  const astro = { part: 'Interface', name: 'Astro', why: 'x', learnUrl: 'https://docs.astro.build' };
  const oldSetup = 'Create the folder, start Git and make the first commit.';
  const project = await Project.findById(id);
  project.tools = [astro];
  project.tasks.find((t) => t.key === 'setup').how = oldSetup;
  await project.save();
  const template = await Template.findOne({ type: 'website' });
  template.tools = [astro];
  template.phases.find((p) => p.key === 'build').tasks[0].how = oldSetup;
  await template.save();
  await replaceAstro();
  const p = await Project.findById(id);
  const t = await Template.findOne({ type: 'website' });
  for (const doc of [p, t]) assert.deepEqual(doc.tools.map((x) => x.name), ['React', 'Vite']);
  assert.match(p.tasks.find((x) => x.key === 'setup').how, /Vite/);
  assert.match(t.phases.find((x) => x.key === 'build').tasks[0].how, /Vite/);
});
test('a team shares one project, with clear limits for teammates', async () => {
  const [ana] = await signup('ana.team@gmail.com');
  const [ben, benInfo] = await signup('ben.team@gmail.com', { name: 'Ben Santos' });
  const [eve] = await signup('eve.team@gmail.com', { name: 'Eve' });
  let p = (await newProject(ana)).body.project;
  const url = `/projects/${p._id}`;
  const benId = benInfo.body.user.id;
  assert.equal((await ben('GET', url)).status, 404);
  const code = (await ana('POST', `${url}/code`, { on: true })).body.project.joinCode;
  assert.match(code, /^[A-Z2-9]{8}$/);
  assert.equal((await ben('GET', '/projects/join/WRONG234')).status, 404);
  assert.equal((await ben('GET', `/projects/join/${code}`)).body.title, 'Clinic booking');
  assert.equal((await ben('GET', url)).status, 404); // looking is not joining
  assert.equal((await ben('POST', `/projects/join/${code.slice(0, 4).toLowerCase()}-${code.slice(4)}`)).status, 200);
  await ben('POST', `/projects/join/${code}`); // twice changes nothing
  p = (await ben('GET', url)).body.project;
  assert.equal(p.people.length, 2);
  assert.equal(p.joinCode, undefined);
  assert.equal(p.me.role, 'member');
  assert.equal((await ben('GET', '/projects')).body.projects[0].people, 2);

  // Both can work, and the server blocks an accidental overwrite.
  const task = `${url}/tasks/${p.tasks[0]._id}`;
  p = (await ben('PATCH', task, { note: 'Ben interviewed two nurses today.', finish: true, rev: 0 })).body.project;
  assert.equal(p.tasks[0].completedByName, 'Ben Santos');
  assert.equal((await ana('PATCH', task, { note: 'Ana has an old copy of this.', rev: 0 })).status, 409);
  const log = (await ben('POST', `${url}/logs`, { date: '2026-12-28', done: 'Interviewed the nurses', hours: 2 })).body.log;
  assert.equal((await ana('PUT', `${url}/logs/${log._id}`, { date: '2026-12-28', done: 'Changed by Ana' })).status, 404);
  assert.equal((await ana('DELETE', `${url}/logs/${log._id}`)).status, 404);
  assert.equal((await ana('GET', `${url}/logs`)).body.logs[0].by, 'Ben Santos');
  const picture = await ben('POST', `${task}/images`, Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16]), { 'Content-Type': 'image/jpeg' });
  const image = picture.body.project.tasks[0].images[0];
  assert.equal((await ana('GET', `${url}/images/${image}`)).status, 200);
  assert.equal((await eve('GET', `${url}/images/${image}`)).status, 404);
  const report = (await ana('GET', `${url}/report`)).body;
  assert.deepEqual(report.contributions, [{ name: 'Ana Cruz', role: '', assigned: 0, late: 0, tasks: 0, dated: 0, onTime: 0, byPhase: [], entries: 0, hours: 0 }, { name: 'Ben Santos', role: '', assigned: 0, late: 0, tasks: 1, dated: 0, onTime: 0, byPhase: [{ title: 'Plan', count: 1 }], entries: 1, hours: 2 }]);
  assert.equal((await ana('GET', `${url}/report.pdf`)).status, 200);

  // Teammates cannot do what only the owner may do.
  assert.equal((await ben('DELETE', url)).status, 403);
  assert.equal((await ben('POST', `${url}/code`, { on: true })).status, 403);
  await eve('POST', `/projects/join/${code}`);
  const eveId = (await ana('GET', url)).body.project.people[2].id;
  assert.equal((await ben('DELETE', `${url}/members/${eveId}`)).status, 403);
  assert.equal((await ana('DELETE', `${url}/members/${eveId}`)).status, 200);
  assert.equal((await eve('GET', url)).status, 404);
  await ana('POST', `${url}/code`, { on: false });
  assert.equal((await eve('POST', `/projects/join/${code}`)).status, 404);

  // When the owner deletes the account, the team keeps the project.
  assert.equal((await ana('POST', '/auth/delete', { current: 'thesis2026a' })).status, 200);
  p = (await ben('GET', url)).body.project;
  assert.equal(p.me.role, 'owner');
  assert.equal(p.people.length, 1);
  assert.equal(p.people[0].id, benId);
});
test('a team has at most 10 people, and a teammate can leave', async () => {
  const [owner] = await signup('full@gmail.com');
  const p = (await newProject(owner)).body.project;
  const code = (await owner('POST', `/projects/${p._id}/code`, { on: true })).body.project.joinCode;
  let last, info;
  for (let i = 1; i <= 9; i++) { [last, info] = await signup(`mate${i}x@gmail.com`); assert.equal((await last('POST', `/projects/join/${code}`)).status, 200); }
  const [extra] = await signup('mate10x@gmail.com');
  assert.equal((await extra('POST', `/projects/join/${code}`)).status, 400);
  assert.equal((await last('DELETE', `/projects/${p._id}/members/${info.body.user.id}`)).status, 200);
  assert.equal((await last('GET', `/projects/${p._id}`)).status, 404);
  assert.equal((await extra('POST', `/projects/join/${code}`)).status, 200);
});
test('forgot password: the student asks, the admin gives a one-time code, the student sets a new password', async () => {
  const [admin] = await signupAdmin('resetadmin@gmail.com');
  const [stu] = await signup('forgot@gmail.com');
  const guest = client();

  // Asking never shows whether an account exists.
  const real = await guest('POST', '/auth/forgot', { email: 'forgot@gmail.com' });
  const fake = await guest('POST', '/auth/forgot', { email: 'nobody-here@gmail.com' });
  assert.equal(real.status, 200);
  assert.deepEqual(real.body, fake.body);

  // The admin sees the request, and only admins can create codes.
  const list = (await admin('GET', '/admin/users')).body;
  const request = list.requests.find((u) => u.email === 'forgot@gmail.com');
  assert.ok(request.requestedAt);
  assert.equal(list.requests.some((u) => u.email === 'nobody-here@gmail.com'), false);
  assert.equal((await stu('POST', `/admin/users/${request.id}/reset`)).status, 403);
  const { code, expiresAt } = (await admin('POST', `/admin/users/${request.id}/reset`)).body;
  assert.match(code, /^[A-Z2-9]{4}-[A-Z2-9]{4}$/);
  assert.ok(new Date(expiresAt) - Date.now() > 23 * 60 * 60_000);
  assert.equal((await admin('GET', '/admin/users')).body.requests.length, 0);
  // A code alone changes nothing: the old password still works.
  assert.equal((await stu('GET', '/auth/me')).status, 200);
  const saved = await User.findOne({ email: 'forgot@gmail.com' }).select('+resetCodeHash');
  assert.ok(!saved.resetCodeHash.includes(code.replace('-', '')), 'the code is stored as a hash');

  // Wrong codes fail with one message, and a weak new password is refused.
  for (const bad of ['WRONG-CODE', '', 'ABC']) assert.equal((await guest('POST', '/auth/reset/check', { email: 'forgot@gmail.com', code: bad })).status, 400, bad);
  assert.equal((await guest('POST', '/auth/reset/check', { email: 'nobody-here@gmail.com', code })).status, 400);
  assert.equal((await guest('POST', '/auth/reset/check', { email: 'forgot@gmail.com', code: code.toLowerCase().replace('-', ' ') })).status, 200);
  assert.equal((await guest('POST', '/auth/reset', { email: 'forgot@gmail.com', code, password: 'short' })).status, 400);

  // The right code sets the new password, logs in, and signs out other devices.
  const done = await guest('POST', '/auth/reset', { email: 'forgot@gmail.com', code, password: 'newthesis2027' });
  assert.equal(done.status, 200);
  assert.equal(done.body.user.email, 'forgot@gmail.com');
  assert.equal((await guest('GET', '/auth/me')).status, 200);
  assert.equal((await stu('GET', '/auth/me')).status, 401);
  assert.equal((await client()('POST', '/auth/login', { email: 'forgot@gmail.com', password: 'thesis2026a' })).status, 401);
  assert.equal((await client()('POST', '/auth/login', { email: 'forgot@gmail.com', password: 'newthesis2027' })).status, 200);
  // The code works only once.
  assert.equal((await guest('POST', '/auth/reset', { email: 'forgot@gmail.com', code, password: 'another2028' })).status, 400);
});
test('a reset code ends after 5 wrong tries, after 24 hours, or when the admin cancels it', async () => {
  const [admin] = await signupAdmin('resetadmin2@gmail.com');
  const [, r] = await signup('tries@gmail.com');
  const id = r.body.user.id;
  const guest = client();
  const check = (code) => guest('POST', '/auth/reset/check', { email: 'tries@gmail.com', code });

  let { code } = (await admin('POST', `/admin/users/${id}/reset`)).body;
  for (let i = 0; i < 5; i++) assert.equal((await check('AAAA-AAAA')).status, 400);
  assert.equal((await check(code)).status, 400, 'too many wrong tries');

  ({ code } = (await admin('POST', `/admin/users/${id}/reset`)).body);
  assert.equal((await check(code)).status, 200, 'a new code starts fresh');
  await User.updateOne({ _id: id }, { resetCodeExpires: new Date(Date.now() - 1000) });
  assert.equal((await check(code)).status, 400, 'expired');

  ({ code } = (await admin('POST', `/admin/users/${id}/reset`)).body);
  assert.ok((await admin('GET', '/admin/users?q=tries@')).body.users[0].codeUntil);
  assert.equal((await admin('DELETE', `/admin/users/${id}/reset`)).status, 200);
  assert.equal((await check(code)).status, 400, 'cancelled');
  assert.equal((await admin('GET', '/admin/users?q=tries@')).body.users[0].codeUntil, null);
  assert.equal((await admin('POST', `/admin/users/${(await User.findOne({ email: 'resetadmin2@gmail.com' }))._id}/reset`)).status, 400, 'not for your own account');
});

test('technical reports: a student sends one with screenshots, an admin replies and resolves it', async () => {
  const jpg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16]);
  const [ana] = await signup('issue.ana@gmail.com');
  const [ben] = await signup('issue.ben@gmail.com');
  const [boss] = await signupAdmin('issue.admin@gmail.com');

  const list = await ana('GET', '/reports');
  assert.equal(list.status, 200);
  assert.ok(list.body.groups.some((g) => g.types.some((t) => t.key === 'change_email')));

  // The form is checked: a known type, a title and enough detail.
  assert.equal((await ana('POST', '/reports', { type: 'hack', subject: 'Help me', details: 'It does not work at all.' })).status, 400);
  assert.equal((await ana('POST', '/reports', { type: 'download', subject: 'PDF', details: 'It does not work at all.' })).status, 400);
  assert.equal((await ana('POST', '/reports', { type: 'download', subject: 'PDF stops', details: 'Broken' })).status, 400);
  const made = await ana('POST', '/reports', { type: 'download', subject: 'PDF download stops', details: 'I press Download PDF and nothing happens.', page: '/app/p/1/report', status: 'resolved', owner: 'x' });
  assert.equal(made.status, 201);
  assert.equal(made.body.report.status, 'open'); // a student cannot set the status
  const id = made.body.report.id;

  // Screenshots: real JPGs only, at most 3.
  assert.equal((await ana('POST', `/reports/${id}/images`, Buffer.from('<svg onload=alert(1)>'), { 'Content-Type': 'image/jpeg' })).status, 400);
  for (let i = 0; i < 3; i++) assert.equal((await ana('POST', `/reports/${id}/images`, jpg, { 'Content-Type': 'image/jpeg' })).status, 201);
  assert.equal((await ana('POST', `/reports/${id}/images`, jpg, { 'Content-Type': 'image/jpeg' })).status, 400);
  const [shot] = (await ana('GET', '/reports')).body.reports[0].images;

  // Other students cannot see, change or delete it. The admin can see the picture.
  assert.equal((await ben('GET', '/reports')).body.reports.length, 0);
  assert.equal((await ben('GET', `/reports/${id}/images/${shot}`)).status, 404);
  assert.equal((await ben('POST', `/reports/${id}/images`, jpg, { 'Content-Type': 'image/jpeg' })).status, 404);
  assert.equal((await ben('DELETE', `/reports/${id}`)).status, 404);
  assert.equal((await ben('GET', '/admin/reports')).status, 403);
  assert.equal((await boss('GET', `/reports/${id}/images/${shot}`)).status, 200);
  assert.equal((await ana('GET', `/reports/${id}/images/${shot}`)).status, 200);

  // The admin sees it with the sender, replies and resolves it.
  const inbox = await boss('GET', '/admin/reports');
  assert.equal(inbox.body.count.open, 1);
  assert.equal(inbox.body.reports[0].from.email, 'issue.ana@gmail.com');
  assert.equal((await boss('GET', '/admin/overview')).body.openReports, 1);
  assert.equal((await boss('PATCH', `/admin/reports/${id}`, { status: 'finished' })).status, 400);
  const answered = await boss('PATCH', `/admin/reports/${id}`, { status: 'in_progress', reply: 'Thanks! Please try again in Chrome while we fix it.' });
  assert.equal(answered.status, 200);
  assert.equal(answered.body.report.repliedBy, 'Ana Cruz');

  // The student sees the reply as unread until they open their reports.
  assert.equal((await ana('GET', '/reports/unread')).body.unread, 1);
  const mine = (await ana('GET', '/reports')).body.reports[0];
  assert.equal(mine.status, 'in_progress');
  assert.match(mine.reply, /Chrome/);
  await ana('POST', '/reports/seen');
  assert.equal((await ana('GET', '/reports/unread')).body.unread, 0);

  // Once an admin started, the student cannot delete it or change its pictures.
  assert.equal((await ana('DELETE', `/reports/${id}`)).status, 400);
  assert.equal((await ana('DELETE', `/reports/${id}/images/${shot}`)).status, 400);
  await boss('PATCH', `/admin/reports/${id}`, { status: 'resolved' });
  assert.equal((await ana('POST', `/reports/${id}/images`, jpg, { 'Content-Type': 'image/jpeg' })).status, 400);
  assert.equal((await boss('GET', '/admin/reports?status=resolved')).body.reports.length, 1);
});

test('a student can delete an open report, and has at most 5 waiting at once', async () => {
  const [c] = await signup('issue.many@gmail.com');
  const send = (n) => c('POST', '/reports', { type: 'bug', subject: `Broken button ${n}`, details: 'The save button does nothing when I press it.' });
  const first = await send(1);
  await c('POST', `/reports/${first.body.report.id}/images`, Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16]), { 'Content-Type': 'image/jpeg' });
  assert.equal((await c('DELETE', `/reports/${first.body.report.id}`)).status, 200);
  const { ReportImage } = await import('../src/models/index.js');
  assert.equal(await ReportImage.countDocuments({ report: first.body.report.id }), 0);
  for (let i = 0; i < 5; i++) assert.equal((await send(i + 2)).status, 201);
  assert.equal((await send(9)).status, 400);
});

test('web, mobile and desktop roadmaps include what capstone panels ask for', async () => {
  const [c] = await signup('capstone@gmail.com');
  for (const type of ['webapp', 'mobile', 'desktop']) {
    const p = (await newProject(c, { type, installable: false })).body.project;
    const keys = p.tasks.map((t) => `${t.phaseKey}.${t.key}`);
    for (const k of ['plan.related', 'design.diagrams', 'build.early', 'build.admin', 'test.evaluation', 'launch.maintain']) assert.ok(keys.includes(k), `${type} ${k}`);
    assert.deepEqual(p.phases.map((x) => x.weight), [15, 15, 35, 10, 15, 10], type);
    const tools = p.tools.map((t) => t.name);
    for (const name of ['Figma', 'draw.io']) assert.ok(tools.includes(name), `${type} ${name}`);
  }
  const desktop = (await newProject(c, { type: 'desktop' })).body.project.tools.map((t) => t.name);
  assert.ok(desktop.includes('Inno Setup') && desktop.includes('.NET (WinForms or WPF)') && desktop.includes('C#'));
  // The other types did not change.
  const site = (await newProject(c, { type: 'website' })).body.project;
  assert.ok(!site.tasks.some((t) => t.key === 'evaluation'));
});

test('saved roadmaps get the new tasks once, and admin edits stay', async () => {
  const { addCapstoneTasks } = await import('../src/data/seed.js');
  const NEW = ['related', 'diagrams', 'early', 'admin', 'evaluation', 'maintain'];
  // Make the saved web app and desktop roadmaps look like the old version, with admin edits.
  const old = async (type, weights) => {
    const t = await Template.findOne({ type });
    t.upgrades = [];
    t.phases = t.toObject().phases.map((p) => ({ ...p, weight: weights[p.key], tasks: p.tasks.filter((x) => !NEW.includes(x.key)) }));
    t.phases[0].tasks[0].title = 'Problem statement (edited by admin)';
    t.tools = t.toObject().tools.filter((x) => !['Figma', 'draw.io', 'Vitest', 'Inno Setup', 'xUnit'].includes(x.name)).map((x) => (x.name === 'WinForms or WPF (.NET)' ? { ...x, name: '.NET' } : x));
    await t.save();
  };
  await old('webapp', { plan: 15, design: 15, build: 40, secure: 10, test: 10, launch: 10 });
  await old('desktop', { plan: 20, design: 10, build: 40, secure: 10, test: 10, launch: 10 }); // an admin changed these

  await addCapstoneTasks();
  const web = await Template.findOne({ type: 'webapp' }).lean();
  const plan = web.phases[0].tasks.map((x) => x.key);
  assert.deepEqual(plan.slice(0, 2), ['problem', 'related']); // put in the right place
  assert.equal(web.phases[0].tasks[0].title, 'Problem statement (edited by admin)');
  for (const k of NEW) assert.ok(web.phases.some((p) => p.tasks.some((x) => x.key === k)), k);
  assert.deepEqual(web.phases.map((p) => p.weight), [15, 15, 35, 10, 15, 10]);
  assert.ok(web.tools.some((x) => x.name === 'Figma'));
  const desk = await Template.findOne({ type: 'desktop' }).lean();
  assert.deepEqual(desk.phases.map((p) => p.weight), [20, 10, 40, 10, 10, 10]); // admin weights kept
  assert.ok(desk.tools.some((x) => x.name === 'WinForms or WPF (.NET)') && !desk.tools.some((x) => x.name === '.NET'));

  // It runs once: a task an admin removes later does not come back.
  const t = await Template.findOne({ type: 'webapp' });
  t.phases[4].tasks = t.phases[4].tasks.filter((x) => x.key !== 'evaluation');
  await t.save();
  await addCapstoneTasks();
  const again = await Template.findOne({ type: 'webapp' }).lean();
  assert.ok(!again.phases[4].tasks.some((x) => x.key === 'evaluation'));
  assert.equal(again.phases.flatMap((p) => p.tasks).length, web.phases.flatMap((p) => p.tasks).length - 1);
});

test('the leader gives roles and assigns tasks with due dates; late work shows on the report', async () => {
  const [lead, leadInfo] = await signup('lead.roles@gmail.com', { name: 'Lia Leader' });
  const [mem, memInfo] = await signup('mem.roles@gmail.com', { name: 'Max Member' });
  const [out] = await signup('out.roles@gmail.com', { name: 'Olive Outside' });
  let p = (await newProject(lead)).body.project;
  const url = `/projects/${p._id}`;
  const code = (await lead('POST', `${url}/code`, { on: true })).body.project.joinCode;
  await mem('POST', `/projects/join/${code}`);
  const [leadId, memId] = [leadInfo.body.user.id, memInfo.body.user.id];
  const [t1, t2, t3] = p.tasks;

  // Roles: only the leader, for people in the team.
  assert.equal((await mem('PATCH', `${url}/people/${memId}`, { teamRole: 'Leader now' })).status, 403);
  assert.equal((await lead('PATCH', `${url}/people/${memId}`, { teamRole: 'x'.repeat(41) })).status, 400);
  assert.equal((await lead('PATCH', `${url}/people/${leadId}`, { teamRole: 'Project Manager' })).status, 200);
  p = (await lead('PATCH', `${url}/people/${memId}`, { teamRole: 'Programmer' })).body.project;
  assert.deepEqual(p.people.map((x) => x.teamRole), ['Project Manager', 'Programmer']);

  // Assigning: only the leader, one person from the team, with a due date.
  const assign = (who, task, body) => who('PATCH', `${url}/tasks/${task._id}/assign`, body);
  assert.equal((await assign(mem, t1, { assignee: memId, dueDate: '2026-01-10' })).status, 403);
  assert.equal((await assign(out, t1, { assignee: memId, dueDate: '2026-01-10' })).status, 404);
  assert.equal((await assign(lead, t1, { assignee: memId, dueDate: '' })).status, 400);
  assert.equal((await assign(lead, t1, { assignee: '', dueDate: '2026-01-10' })).status, 400);
  const outsider = (await out('GET', '/auth/me')).body.user.id;
  assert.equal((await assign(lead, t1, { assignee: outsider, dueDate: '2026-01-10' })).status, 400);
  assert.equal((await assign(lead, t1, { assignee: memId, dueDate: '2026-02-30' })).status, 400);
  p = (await assign(lead, t1, { assignee: memId, dueDate: '2000-01-01' })).body.project; // already past
  assert.equal(p.tasks[0].assigneeName, 'Max Member');
  await assign(lead, t2, { assignee: memId, dueDate: '2999-12-31' });
  await assign(lead, t3, { assignee: leadId, dueDate: '2999-12-31' });

  // The member still finishes the work. Assigning does not touch the proof.
  const proof = { note: 'Interviewed two nurses about the queue.', finish: true };
  assert.equal((await mem('PATCH', `${url}/tasks/${t1._id}`, proof)).status, 200);
  assert.equal((await mem('PATCH', `${url}/tasks/${t2._id}`, proof)).status, 200);
  const r = (await lead('GET', `${url}/report?today=2026-12-28`)).body;
  const done = r.phases[0].finished;
  assert.equal(done.find((t) => t.id === t1._id).late, true);
  assert.equal(done.find((t) => t.id === t2._id).late, false);
  const max = r.contributions.find((c) => c.name === 'Max Member');
  assert.deepEqual([max.role, max.assigned, max.late, max.tasks], ['Programmer', 2, 1, 2]);
  assert.equal((await lead('GET', `${url}/report.pdf`)).status, 200);

  // Unassigning, and a member who leaves gives their tasks back.
  p = (await assign(lead, t3, { assignee: '', dueDate: '' })).body.project;
  assert.equal(p.tasks[2].assignee, undefined);
  await assign(lead, t3, { assignee: memId, dueDate: '2999-12-31' });
  await mem('DELETE', `${url}/members/${memId}`);
  p = (await lead('GET', url)).body.project;
  assert.ok(!p.tasks.some((t) => t.assignee === memId));
  assert.equal(p.tasks.find((t) => t._id === t1._id).completedByName, 'Max Member'); // their finished work stays
});

test('expertise: chosen at sign-up or later, and used as the team role unless the leader picks one', async () => {
  const [lead] = await signup('lead.exp@gmail.com', { name: 'Lia Leader', expertise: 'Project Manager' });
  const [mem, memInfo] = await signup('mem.exp@gmail.com', { name: 'Max Member' });
  assert.equal(memInfo.body.user.expertise, '');
  assert.equal((await signup('bad.exp@gmail.com', { expertise: 'Wizard' }))[1].status, 400);
  // Added later from the Account page. Changing only the expertise keeps the name.
  assert.equal((await mem('PATCH', '/auth/me', { expertise: 'Hacker' })).status, 400);
  const me = (await mem('PATCH', '/auth/me', { expertise: 'Programmer' })).body.user;
  assert.deepEqual([me.name, me.expertise], ['Max Member', 'Programmer']);

  const p = (await newProject(lead)).body.project;
  const url = `/projects/${p._id}`;
  const code = (await lead('POST', `${url}/code`, { on: true })).body.project.joinCode;
  await mem('POST', `/projects/join/${code}`);
  let people = (await lead('GET', url)).body.project.people;
  assert.deepEqual(people.map((x) => x.teamRole), ['Project Manager', 'Programmer']);
  // The leader picks another role, then goes back to the member's own expertise.
  people = (await lead('PATCH', `${url}/people/${memInfo.body.user.id}`, { teamRole: 'QA Tester' })).body.project.people;
  assert.deepEqual([people[1].teamRole, people[1].expertise], ['QA Tester', 'Programmer']);
  people = (await lead('PATCH', `${url}/people/${memInfo.body.user.id}`, { teamRole: '' })).body.project.people;
  assert.equal(people[1].teamRole, 'Programmer');
  assert.equal((await lead('GET', `${url}/report`)).body.contributions.find((c) => c.name === 'Max Member').role, 'Programmer');
});

test('adviser link: read-only view, comments both ways, and the leader can turn it off', async () => {
  const [lead] = await signup('lead.adv@gmail.com', { name: 'Lia Leader', expertise: 'Project Manager' });
  const [mem] = await signup('mem.adv@gmail.com', { name: 'Max Member' });
  let p = (await newProject(lead, { adviser: 'Dr. Santos' })).body.project;
  const url = `/projects/${p._id}`;
  const code = (await lead('POST', `${url}/code`, { on: true })).body.project.joinCode;
  await mem('POST', `/projects/join/${code}`);
  const task = p.tasks[0]._id;
  await mem('PATCH', `${url}/tasks/${task}`, { note: 'Interviewed two nurses about the queue.', finish: true });
  await mem('POST', `${url}/logs`, { date: '2026-12-20', done: 'Wrote the problem statement.', hours: 2 });

  // Only the leader makes the link, and only the leader sees it.
  assert.equal((await mem('POST', `${url}/adviser`, { on: true })).status, 403);
  p = (await lead('POST', `${url}/adviser`, { on: true })).body.project;
  const token = p.adviserToken;
  assert.match(token, /^[A-Za-z0-9_-]{32}$/);
  const seen = (await mem('GET', url)).body.project;
  assert.equal(seen.adviserToken, undefined);
  assert.equal(seen.adviserOn, true);

  // The adviser needs no account. The view has no emails, codes or the link itself.
  const adv = client();
  const v = await adv('GET', `/adviser/${token}`);
  assert.equal(v.status, 200);
  assert.equal(v.body.project.tasks[0].note, 'Interviewed two nurses about the queue.');
  assert.deepEqual(v.body.project.people.map((x) => [x.name, x.teamRole]), [['Lia Leader', 'Project Manager'], ['Max Member', '']]);
  const raw = JSON.stringify(v.body);
  for (const secret of ['@gmail.com', code, token]) assert.ok(!raw.includes(secret), secret);
  assert.equal((await adv('GET', `/adviser/${token}/logs`)).body.logs[0].by, 'Max Member');
  const pdf = await adv('GET', `/adviser/${token}/report.pdf`);
  assert.equal(pdf.status, 200);
  assert.equal(pdf.body.subarray(0, 4).toString(), '%PDF');
  // Still no way to change anything or reach the normal project routes.
  assert.equal((await adv('PATCH', `/adviser/${token}/tasks/${task}`, { finish: false })).status, 404);
  assert.equal((await adv('GET', url)).status, 401);
  assert.equal((await adv('GET', '/adviser/short')).status, 404);
  assert.equal((await adv('GET', `/adviser/${'x'.repeat(32)}`)).status, 404);

  // Comments: the adviser writes with a name, the team replies.
  assert.equal((await adv('POST', `/adviser/${token}/tasks/${task}/comments`, { text: 'Add the source of the numbers.' })).status, 400); // no name
  assert.equal((await adv('POST', `/adviser/${token}/tasks/${task}/comments`, { name: 'Dr. Santos', text: '' })).status, 400);
  assert.equal((await adv('POST', `/adviser/${token}/tasks/${task}/comments`, { name: 'Dr. Santos', text: 'Add the source of the numbers.' })).status, 201);
  p = (await lead('GET', url)).body.project;
  assert.deepEqual(p.comments[task], { ...p.comments[task], count: 1, waiting: true });
  const reply = await mem('POST', `${url}/tasks/${task}/comments`, { text: 'Added, it is from the barangay health office.' });
  assert.equal(reply.status, 201);
  assert.deepEqual(reply.body.comments.map((c) => [c.by, c.fromAdviser, c.mine]), [['Dr. Santos', true, false], ['Max Member', false, true]]);
  assert.equal(reply.body.project.comments[task].waiting, false);
  assert.equal((await adv('GET', `/adviser/${token}/tasks/${task}/comments`)).body.comments.length, 2);
  const [out] = await signup('out.adv@gmail.com');
  assert.equal((await out('POST', `${url}/tasks/${task}/comments`, { text: 'Hello there' })).status, 404);

  // A new link stops the old one; turning it off stops it too.
  const second = (await lead('POST', `${url}/adviser`, { on: true })).body.project.adviserToken;
  assert.notEqual(second, token);
  assert.equal((await adv('GET', `/adviser/${token}`)).status, 404);
  await lead('POST', `${url}/adviser`, { on: false });
  assert.equal((await adv('GET', `/adviser/${second}`)).status, 404);

  // Deleting the project removes its comments.
  await lead('DELETE', url);
  assert.equal(await Comment.countDocuments({ project: p._id }), 0);
});

test('admins need two-step login: setup with a QR secret, codes work once, backup codes work once', async () => {
  const email = 'mfa.admin@gmail.com';
  await signup(email);
  await User.updateOne({ email }, { role: 'admin' });
  const c = client();
  const s1 = await c('POST', '/auth/login', { email, password: 'thesis2026a' });
  assert.equal(s1.body.twoFactor, 'setup');
  assert.match(s1.body.url, /^otpauth:\/\/totp\/Capstep%3Amfa\.admin%40gmail\.com\?secret=[A-Z2-7]{32}&issuer=Capstep/);
  assert.equal(s1.headers.get('set-cookie'), null); // no session before the code
  assert.equal((await c('GET', '/admin/overview')).status, 401);
  assert.equal((await c('POST', '/auth/2fa', { ticket: s1.body.ticket, code: '000000' })).status, 400);
  assert.equal((await c('POST', '/auth/2fa', { ticket: 'forged', code: '123456' })).status, 401);
  const done = await c('POST', '/auth/2fa', { ticket: s1.body.ticket, code: totp.codeAt(s1.body.secret, totp.currentStep()) });
  assert.equal(done.status, 200);
  assert.equal(done.body.backupCodes.length, 8);
  assert.match(done.body.backupCodes[0], /^[A-Z2-9]{4}-[A-Z2-9]{4}$/);
  assert.equal((await c('GET', '/admin/overview')).status, 200);

  // Next login asks for a code. The same code cannot be used twice.
  const d = client();
  const v1 = await d('POST', '/auth/login', { email, password: 'thesis2026a' });
  assert.equal(v1.body.twoFactor, 'verify');
  assert.equal(v1.body.secret, undefined);
  const usedCode = totp.codeAt(s1.body.secret, totp.currentStep());
  assert.equal((await d('POST', '/auth/2fa', { ticket: v1.body.ticket, code: usedCode })).status, 400);
  // A backup code works once.
  const backup = done.body.backupCodes[0];
  const ok = await d('POST', '/auth/2fa', { ticket: v1.body.ticket, code: backup.toLowerCase() });
  assert.equal(ok.status, 200);
  assert.equal(ok.body.backupLeft, 7);
  const e = client();
  const v2 = await e('POST', '/auth/login', { email, password: 'thesis2026a' });
  assert.equal((await e('POST', '/auth/2fa', { ticket: v2.body.ticket, code: backup })).status, 400);

  // A session without two-step login (for example, made admin while logged in) is refused.
  const [stu, stuInfo] = await signup('promoted@gmail.com');
  await User.updateOne({ _id: stuInfo.body.user.id }, { role: 'admin' });
  const refused = await stu('GET', '/admin/overview');
  assert.equal(refused.status, 403);
  assert.equal(refused.body.fields.code, 'needs_2fa');
});

test('the admin action log records changes, and another admin can reset two-step login', async () => {
  const [boss] = await signupAdmin('log.boss@gmail.com', { name: 'Bea Boss' });
  const [, other] = await signupAdmin('log.other@gmail.com', { name: 'Oli Other' });
  const [, stu] = await signup('log.student@gmail.com', { name: 'Sam Student' });
  await boss('PATCH', `/admin/users/${stu.body.user.id}`, { role: 'instructor' });
  await boss('PATCH', `/admin/users/${stu.body.user.id}`, { active: false });
  await boss('PATCH', `/admin/users/${stu.body.user.id}`, { active: false }); // no change, no entry
  await boss('PATCH', `/admin/users/${stu.body.user.id}`, { active: true });
  await boss('POST', `/admin/users/${stu.body.user.id}/reset`);
  assert.equal((await boss('DELETE', `/admin/users/${other.body.user.id}/two-factor`)).status, 200);
  const otherNow = await User.findById(other.body.user.id);
  assert.equal(otherNow.twoFactorOn, false);
  const log = (await boss('GET', '/admin/activity')).body.entries.filter((x) => x.actorName === 'Bea Boss');
  assert.deepEqual(log.map((x) => x.action), ['Reset two-step login', 'Created a password reset code', 'Changed a user', 'Changed a user', 'Changed a user']);
  assert.deepEqual(log.slice(2).map((x) => x.details), ['turned the account on', 'turned the account off', 'role: user → instructor']);
  assert.equal(log[1].target, 'Sam Student (log.student@gmail.com)');
  // Students cannot read it, and the app has no way to change it.
  const [stuClient] = await signup('log.nosy@gmail.com');
  assert.equal((await stuClient('GET', '/admin/activity')).status, 403);
  assert.equal((await boss('DELETE', '/admin/activity')).status, 404);
});

test('with email turned on, new accounts confirm their email before opening projects', async () => {
  const { setSender } = await import('../src/lib/email.js');
  const sent = [];
  setSender(async (m) => sent.push(m));
  config.email.key = 'test-key';
  config.email.from = 'Capstep <hello@example.com>';
  try {
    const [c, r] = await signup('verify.me@gmail.com');
    assert.equal(r.body.user.emailVerified, false);
    assert.equal(sent.length, 1);
    assert.equal(sent[0].to, 'verify.me@gmail.com');
    const token = sent[0].text.match(/#t=([A-Za-z0-9_-]+)/)[1];
    const blocked = await newProject(c);
    assert.equal(blocked.status, 403);
    assert.equal(blocked.body.fields.code, 'needs_verify');
    assert.equal((await c('POST', '/auth/verify/resend')).status, 200);
    assert.equal(sent.length, 2);
    // Only the newest link works.
    assert.equal((await client()('POST', '/auth/verify', { token })).status, 400);
    const newest = sent[1].text.match(/#t=([A-Za-z0-9_-]+)/)[1];
    assert.equal((await client()('POST', '/auth/verify', { token: newest })).status, 200);
    assert.equal((await client()('POST', '/auth/verify', { token: newest })).status, 400, 'works once');
    assert.equal((await c('GET', '/auth/me')).body.user.emailVerified, true);
    assert.equal((await newProject(c)).status, 201);
  } finally {
    config.email.key = '';
  }
  // With email off (the default), accounts are ready at once, as before.
  const [, plain] = await signup('no.email.check@gmail.com');
  assert.equal(plain.body.user.emailVerified, true);
});

test('instructors create class sections, teams join with the code, and the instructor follows them read-only', async () => {
  const [teacher, tInfo] = await signup('sec.teacher@gmail.com', { name: 'Tess Teacher' });
  await User.updateOne({ _id: tInfo.body.user.id }, { role: 'instructor' });
  const [other, oInfo] = await signup('sec.other@gmail.com');
  await User.updateOne({ _id: oInfo.body.user.id }, { role: 'instructor' });
  const [lead] = await signup('sec.lead@gmail.com', { name: 'Lea Lead' });
  const [student] = await signup('sec.student@gmail.com');

  assert.equal((await student('GET', '/sections')).status, 403);
  const made = await teacher('POST', '/sections', { name: 'BSIT 4A' });
  assert.equal(made.status, 201);
  assert.match(made.body.section.code, /^[A-Z2-9]{3}-[A-Z2-9]{3}$/);
  const sid = made.body.section.id;

  const p = (await newProject(lead)).body.project;
  assert.equal((await lead('POST', `/projects/${p._id}/section`, { code: 'WRONG1' })).status, 400);
  const joined = await lead('POST', `/projects/${p._id}/section`, { code: made.body.section.code.toLowerCase() });
  assert.equal(joined.status, 200);
  assert.deepEqual(joined.body.project.section, { name: 'BSIT 4A', instructorName: 'Tess Teacher' });

  // A late task shows on the section page.
  const task = p.tasks[0];
  await Project.updateOne({ _id: p._id, 'tasks._id': task._id }, { 'tasks.$.dueDate': '2020-01-01' });
  const page = await teacher('GET', `/sections/${sid}`);
  assert.equal(page.body.teams.length, 1);
  assert.deepEqual([page.body.teams[0].title, page.body.teams[0].leader, page.body.teams[0].late, page.body.teams[0].percent], ['Clinic booking', 'Lea Lead', 1, 0]);
  assert.equal((await other('GET', `/sections/${sid}`)).status, 404, 'another instructor cannot see it');
  assert.equal((await other('GET', `/sections/${sid}/projects/${p._id}`)).status, 404);

  // Read-only view, logs, PDF, and comments signed with the instructor's name.
  const view = await teacher('GET', `/sections/${sid}/projects/${p._id}`);
  assert.equal(view.body.project.title, 'Clinic booking');
  assert.equal(view.body.project.joinCode, undefined);
  assert.equal((await teacher('GET', `/sections/${sid}/projects/${p._id}/report.pdf`)).status, 200);
  const said = await teacher('POST', `/sections/${sid}/projects/${p._id}/tasks/${task._id}/comments`, { text: 'Please add your interview notes.' });
  assert.equal(said.status, 201);
  assert.equal(said.body.comments[0].by, 'Tess Teacher (instructor)');
  assert.equal((await teacher('PATCH', `/sections/${sid}/projects/${p._id}`, { title: 'x' })).status, 404, 'no way to change the project');

  // A new code stops the old one; teams stay. Leaving and deleting unlink the project.
  const renewed = await teacher('POST', `/sections/${sid}/code`);
  assert.notEqual(renewed.body.section.code, made.body.section.code);
  const p2 = (await newProject(student)).body.project;
  assert.equal((await student('POST', `/projects/${p2._id}/section`, { code: made.body.section.code })).status, 400);
  assert.equal((await teacher('GET', '/sections')).body.sections[0].teams, 1);
  assert.equal((await lead('DELETE', `/projects/${p._id}/section`)).body.project.section, null);
  await lead('POST', `/projects/${p._id}/section`, { code: renewed.body.section.code });
  assert.equal((await teacher('DELETE', `/sections/${sid}`)).status, 200);
  assert.equal((await Project.findById(p._id)).section, undefined);

  // Admins see every section once they passed two-step login.
  const [boss] = await signupAdmin('sec.boss@gmail.com');
  await other('POST', '/sections', { name: 'BSCS 4B' });
  assert.ok((await boss('GET', '/sections')).body.sections.some((s) => s.name === 'BSCS 4B' && s.instructorName));
});

const jpg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, 1, 2, 3]);
const rawPost = (c, method, path, body) => c(method, path, body, { 'Content-Type': 'image/jpeg' });

test('profile pictures: upload, show with the team, replace and remove', async () => {
  const [ana, anaInfo] = await signup('pic.ana@gmail.com', { name: 'Ana Pic' });
  const [ben] = await signup('pic.ben@gmail.com');
  assert.equal(anaInfo.body.user.avatar, '');
  assert.equal((await rawPost(ana, 'PUT', '/auth/me/avatar', Buffer.from('not a picture'))).status, 400);
  const up = await rawPost(ana, 'PUT', '/auth/me/avatar', jpg);
  assert.equal(up.status, 200);
  assert.match(up.body.user.avatar, /^\/api\/users\/[a-f0-9]{24}\/avatar\?v=\d+$/);
  const url = up.body.user.avatar.replace(/^\/api/, '');
  const pic = await ben('GET', url);
  assert.equal(pic.status, 200);
  assert.equal(pic.headers.get('content-type'), 'image/jpeg');
  assert.equal((await client()('GET', url)).status, 401, 'needs a login');
  const p = (await newProject(ana)).body.project;
  assert.equal(p.people[0].avatar, up.body.user.avatar);
  const gone = await ana('DELETE', '/auth/me/avatar');
  assert.equal(gone.body.user.avatar, '');
  assert.equal((await ben('GET', url)).status, 404);
});

test('team chat: members talk, pictures and tasks, unread counts, deleting, and outsiders are kept out', async () => {
  const [lead] = await signup('chat.lead@gmail.com', { name: 'Lea Lead' });
  const [mem] = await signup('chat.mem@gmail.com', { name: 'Max Mem' });
  const [out] = await signup('chat.out@gmail.com');
  const p = (await newProject(lead)).body.project;
  const joinCode = (await lead('POST', `/projects/${p._id}/code`, { on: true })).body.project.joinCode;
  assert.equal((await mem('POST', `/projects/join/${joinCode}`)).status, 200);
  const base = `/projects/${p._id}/chat`;

  assert.equal((await out('GET', base)).status, 404);
  assert.equal((await out('POST', base, { text: 'hi' })).status, 404);
  assert.equal((await lead('POST', base, { text: '   ' })).status, 400);
  const first = await lead('POST', base, { text: 'Hello team!' });
  assert.equal(first.status, 201);
  assert.deepEqual([first.body.message.by, first.body.message.mine, first.body.message.text], ['Lea Lead', true, 'Hello team!']);
  const withTask = await lead('POST', base, { text: 'Please check this one', task: String(p.tasks[0]._id) });
  assert.equal(withTask.body.message.task.title, p.tasks[0].title);
  const pic = await rawPost(lead, 'POST', `${base}/images`, jpg);
  assert.equal(pic.status, 201);
  assert.equal((await mem('GET', pic.body.message.image.replace(/^\/api/, ''))).status, 200);

  // The member sees 3 unread, in the project view too, until they open the chat.
  assert.equal((await mem('GET', `${base}/unread`)).body.unread, 3);
  assert.equal((await mem('GET', `/projects/${p._id}`)).body.project.chatUnread, 3);
  const all = await mem('GET', base);
  assert.deepEqual(all.body.messages.map((m) => m.mine), [false, false, false]);
  assert.equal((await mem('GET', `${base}/unread`)).body.unread, 0);
  const reply = await mem('POST', base, { text: 'On it.' });
  const newer = await lead('GET', `${base}?after=${pic.body.message.id}`);
  assert.deepEqual(newer.body.messages.map((m) => m.text), ['On it.']);

  // Deleting: own messages, or any message for the leader.
  assert.equal((await mem('DELETE', `${base}/${first.body.message.id}`)).status, 403);
  assert.equal((await mem('DELETE', `${base}/${reply.body.message.id}`)).status, 200);
  assert.equal((await lead('DELETE', `${base}/${pic.body.message.id}`)).status, 200);
  assert.equal((await mem('GET', pic.body.message.image.replace(/^\/api/, ''))).status, 404, 'the picture goes too');
  assert.deepEqual((await lead('GET', base)).body.messages.map((m) => m.text), ['Hello team!', 'Please check this one']);

  // Deleting the project removes its chat.
  await lead('DELETE', `/projects/${p._id}`);
  const { Message } = await import('../src/models/index.js');
  assert.equal(await Message.countDocuments({ project: p._id }), 0);
});

test('team chat: editing within 15 minutes, synced deletes, and sent/delivered/seen marks', async () => {
  const [lead] = await signup('mark.lead@gmail.com', { name: 'Lea Lead' });
  const [mem] = await signup('mark.mem@gmail.com', { name: 'Max Mem' });
  const p = (await newProject(lead)).body.project;
  const joinCode = (await lead('POST', `/projects/${p._id}/code`, { on: true })).body.project.joinCode;
  await mem('POST', `/projects/join/${joinCode}`);
  const base = `/projects/${p._id}/chat`;
  const { Message } = await import('../src/models/index.js');

  // The leader opens the chat first, so later checks have a starting point.
  const start = await lead('GET', base);
  const since = start.body.now;
  const sent = (await lead('POST', base, { text: 'Meeting at 3pm' })).body.message;
  const other = (await lead('POST', base, { text: 'Bring the draft' })).body.message;
  let r = (await lead('GET', base)).body.receipts;
  assert.deepEqual(r.map((x) => [x.name, x.delivered, x.seen]), [['Max Mem', null, null]], 'only sent so far');

  // The member's app checks from another page: delivered, not seen.
  await mem('GET', `${base}/unread`);
  r = (await lead('GET', base)).body.receipts[0];
  assert.equal(String(r.delivered), String(other.id));
  assert.equal(r.seen, null);
  // The member opens the chat: seen.
  await mem('GET', base);
  r = (await lead('GET', base)).body.receipts[0];
  assert.equal(String(r.seen), String(other.id));

  // Editing: only the writer, only text, only within 15 minutes.
  assert.equal((await mem('PATCH', `${base}/${sent.id}`, { text: 'hacked' })).status, 403);
  assert.equal((await lead('PATCH', `${base}/${sent.id}`, { text: '  ' })).status, 400);
  const edited = await lead('PATCH', `${base}/${sent.id}`, { text: 'Meeting at 4pm' });
  assert.equal(edited.status, 200);
  assert.equal(edited.body.message.text, 'Meeting at 4pm');
  assert.ok(edited.body.message.editedAt);
  await Message.collection.updateOne({ _id: new Message.base.Types.ObjectId(String(other.id)) }, { $set: { createdAt: new Date(Date.now() - 16 * 60_000) } });
  assert.match((await lead('PATCH', `${base}/${other.id}`, { text: 'late' })).body.error, /15 minutes/);

  // The member's open chat learns about the edit and a delete at the next check.
  await lead('DELETE', `${base}/${other.id}`);
  const check = await mem('GET', `${base}?after=${other.id}&since=${encodeURIComponent(since)}`);
  assert.deepEqual(check.body.changed.map((m) => m.text), ['Meeting at 4pm']);
  assert.deepEqual(check.body.deleted.map(String), [String(other.id)]);
  assert.equal((await lead('PATCH', `${base}/${other.id}`, { text: 'x' })).status, 404);
  assert.equal((await lead('DELETE', `${base}/${other.id}`)).status, 404);
  assert.deepEqual((await mem('GET', base)).body.messages.map((m) => m.text), ['Meeting at 4pm']);
  assert.equal((await mem('GET', `${base}/unread`)).body.unread, 0, 'deleted messages are not unread');
});

test('notifications: assigned tasks, due soon and late, comments on my tasks, and chat', async () => {
  const [lead] = await signup('bell.lead@gmail.com', { name: 'Lea Lead' });
  const [mem] = await signup('bell.mem@gmail.com', { name: 'Max Mem' });
  const [out] = await signup('bell.out@gmail.com');
  const p = (await newProject(lead)).body.project;
  const joinCode = (await lead('POST', `/projects/${p._id}/code`, { on: true })).body.project.joinCode;
  await mem('POST', `/projects/join/${joinCode}`);
  const memId = (await mem('GET', '/auth/me')).body.user.id;
  const day = (n) => new Date(Date.now() + n * 86_400_000).toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' });
  const [t1, t2, t3] = p.tasks;

  assert.deepEqual((await mem('GET', '/notifications')).body, { items: [], chats: [], news: [], unread: 0 });
  // Leader gives Max three tasks: one due in 10 days, one tomorrow, one already late.
  await lead('PATCH', `/projects/${p._id}/tasks/${t1._id}/assign`, { assignee: memId, dueDate: day(10) });
  await lead('PATCH', `/projects/${p._id}/tasks/${t2._id}/assign`, { assignee: memId, dueDate: day(1) });
  await lead('PATCH', `/projects/${p._id}/tasks/${t3._id}/assign`, { assignee: memId, dueDate: day(-1) });
  await lead('POST', `/projects/${p._id}/tasks/${t1._id}/comments`, { text: 'Please start with the outline.' });
  await lead('POST', `/projects/${p._id}/tasks/${t1._id}/comments`, { text: 'And add sources.' });
  await lead('POST', `/projects/${p._id}/chat`, { text: 'Hello Max' });

  let n = (await mem('GET', '/notifications')).body;
  const kinds = n.items.map((i) => `${i.kind}:${i.taskTitle}`).sort();
  assert.deepEqual(kinds, [`assigned:${t1.title}`, `assigned:${t2.title}`, `assigned:${t3.title}`, `comment:${t1.title}`, `due:${t2.title}`, `late:${t3.title}`].sort());
  const comment = n.items.find((i) => i.kind === 'comment');
  assert.deepEqual([comment.count, comment.by, comment.text], [2, 'Lea Lead', 'And add sources.']);
  assert.deepEqual(n.chats.map((c) => [c.count, c.from]), [[1, ['Lea Lead']]]);
  assert.equal(n.unread, 7);
  assert.equal((await lead('GET', '/notifications')).body.unread, 0, 'nothing for your own actions');
  assert.equal((await out('GET', '/notifications')).body.unread, 0);

  // Reading: one item, then all. Reminders are not made twice.
  await mem('POST', '/notifications/read', { ids: [comment.id] });
  assert.equal((await mem('GET', '/notifications')).body.unread, 6);
  await mem('POST', '/notifications/read', {});
  await mem('GET', `/projects/${p._id}/chat`);
  n = (await mem('GET', '/notifications')).body;
  assert.equal(n.unread, 0);
  assert.equal(n.items.filter((i) => i.kind === 'late').length, 1);

  // Finishing the late task removes its reminder; a new comment makes a new unread item.
  await Project.updateOne({ _id: p._id, 'tasks._id': t3._id }, { $set: { 'tasks.$.status': 'done' } });
  await lead('POST', `/projects/${p._id}/tasks/${t1._id}/comments`, { text: 'Looks good.' });
  n = (await mem('GET', '/notifications')).body;
  assert.equal(n.items.some((i) => i.kind === 'late'), false);
  assert.equal(n.unread, 1);
  // Leaving the project hides its notifications.
  await lead('DELETE', `/projects/${p._id}`);
  assert.deepEqual((await mem('GET', '/notifications')).body.items, []);
});

test('team tasks: the leader adds, edits and deletes tasks in a phase; they count toward progress', async () => {
  const [lead] = await signup('own.lead@gmail.com', { name: 'Lea Lead' });
  const [mem] = await signup('own.mem@gmail.com');
  const p = (await newProject(lead)).body.project;
  const joinCode = (await lead('POST', `/projects/${p._id}/code`, { on: true })).body.project.joinCode;
  await mem('POST', `/projects/join/${joinCode}`);
  const url = `/projects/${p._id}`;
  const phase = p.phases[0].key;
  const before = p.progress.phases[0].total;
  const builtIn = p.tasks[0];

  assert.equal((await mem('POST', `${url}/tasks`, { phaseKey: phase, title: 'Interview the clinic staff' })).status, 403, 'leader only');
  assert.equal((await lead('POST', `${url}/tasks`, { phaseKey: 'nope', title: 'Interview the clinic staff' })).status, 400);
  assert.equal((await lead('POST', `${url}/tasks`, { phaseKey: phase, title: 'x' })).status, 400);
  const added = await lead('POST', `${url}/tasks`, { phaseKey: phase, title: 'Interview the clinic staff', how: 'Ask 3 staff how booking works now.', proof: 'Your interview notes.' });
  assert.equal(added.status, 201);
  let proj = added.body.project;
  const task = proj.tasks.find((t) => t._id === added.body.taskId);
  assert.deepEqual([task.title, task.custom, task.phaseKey, task.status], ['Interview the clinic staff', true, phase, 'todo']);
  assert.equal(proj.progress.phases[0].total, before + 1);
  // It sits at the end of its phase, before the next phase's tasks.
  const i = proj.tasks.findIndex((t) => t._id === task._id);
  assert.equal(proj.tasks[i - 1].phaseKey, phase);
  assert.notEqual(proj.tasks[i + 1]?.phaseKey, phase);

  // A member can work on it like any task.
  await mem('PATCH', `${url}/tasks/${task._id}`, { note: 'Talked with three nurses about the paper log.', finish: true });
  await lead('POST', `${url}/tasks/${task._id}/comments`, { text: 'Nice work on this.' });

  // Edit and delete: leader only, added tasks only.
  assert.equal((await mem('PATCH', `${url}/tasks/${task._id}/details`, { title: 'Hacked' })).status, 403);
  assert.equal((await lead('PATCH', `${url}/tasks/${builtIn._id}/details`, { title: 'Renamed' })).status, 400);
  assert.equal((await lead('DELETE', `${url}/tasks/${builtIn._id}`)).status, 400);
  proj = (await lead('PATCH', `${url}/tasks/${task._id}/details`, { title: 'Interview 3 clinic staff', how: '', proof: '' })).body.project;
  assert.deepEqual(['title', 'how', 'proof'].map((k) => proj.tasks.find((t) => t._id === task._id)[k]), ['Interview 3 clinic staff', '', '']);
  proj = (await lead('DELETE', `${url}/tasks/${task._id}`)).body.project;
  assert.equal(proj.tasks.some((t) => t._id === task._id), false);
  assert.equal(proj.progress.phases[0].total, before);
  assert.equal(await Comment.countDocuments({ task: task._id }), 0);
});

test('tools: every project, old or new, sees the latest list for its type, each with a logo', async () => {
  const [c] = await signup('tools.logo@gmail.com');
  const p = (await newProject(c, { type: 'website' })).body.project;
  // An old project saved the tool list of its time.
  await Project.updateOne({ _id: p._id }, { $set: { tools: [{ part: 'Learn first', name: 'HTML, CSS and JavaScript', why: 'old', learnUrl: 'https://x.test' }] } });
  const tools = (await c('GET', `/projects/${p._id}`)).body.project.tools;
  assert.deepEqual(tools.filter((t) => t.part === 'Learn first').map((t) => t.name), ['HTML', 'CSS', 'JavaScript']);
  assert.ok(tools.every((t) => t.icon && t.learnUrl.startsWith('https://')));
  for (const type of ['webapp', 'mobile', 'desktop', 'prototype', 'other']) {
    const names = (await newProject(c, { type, installable: false })).body.project.tools.map((t) => t.name);
    assert.ok(names.length >= 7, type);
  }
});

test('session check: visitors get no error, logged-in people get their account', async () => {
  const guest = client();
  const r = await guest('GET', '/auth/session');
  assert.deepEqual([r.status, r.body], [200, { user: null }]);
  const [c] = await signup('session.check@gmail.com', { name: 'Sam Session' });
  const me = await c('GET', '/auth/session');
  assert.deepEqual([me.status, me.body.user.name], [200, 'Sam Session']);
  await c('POST', '/auth/logout');
  assert.deepEqual((await c('GET', '/auth/session')).body, { user: null });
});

test('timeline: tasks get an optional start date that must not be after the due date', async () => {
  const [lead] = await signup('time.lead@gmail.com', { name: 'Tia Lead' });
  const [mem] = await signup('time.mem@gmail.com');
  const p = (await newProject(lead)).body.project;
  const joinCode = (await lead('POST', `/projects/${p._id}/code`, { on: true })).body.project.joinCode;
  await mem('POST', `/projects/join/${joinCode}`);
  const memberId = (await mem('GET', '/auth/me')).body.user.id;
  const t = p.tasks[0];
  const url = `/projects/${p._id}/tasks/${t._id}/assign`;
  const leadId = (await lead('GET', '/auth/me')).body.user.id;

  const bad = await lead('PATCH', url, { assignee: memberId, startDate: '2030-03-10', dueDate: '2030-03-05' });
  assert.equal(bad.status, 400);
  assert.ok(bad.body.fields.startDate);
  const ok = await lead('PATCH', url, { assignee: memberId, startDate: '2030-03-01', dueDate: '2030-03-05' });
  let task = ok.body.project.tasks.find((x) => x._id === t._id);
  assert.deepEqual([task.startDate, task.dueDate], ['2030-03-01', '2030-03-05']);
  // Older screens send no start date: it is kept.
  task = (await lead('PATCH', url, { assignee: memberId, dueDate: '2030-03-08' })).body.project.tasks.find((x) => x._id === t._id);
  assert.deepEqual([task.startDate, task.dueDate], ['2030-03-01', '2030-03-08']);
  assert.equal((await mem('PATCH', url, { assignee: memberId, startDate: '', dueDate: '2030-03-09' })).status, 403, 'leader only');
  // The leader can schedule a task for themself, which a solo student needs for the timeline.
  task = (await lead('PATCH', url, { assignee: leadId, startDate: '', dueDate: '2030-03-09' })).body.project.tasks.find((x) => x._id === t._id);
  assert.deepEqual([task.assignee, task.startDate], [leadId, '']);
  task = (await lead('PATCH', url, { assignee: '', dueDate: '' })).body.project.tasks.find((x) => x._id === t._id);
  assert.deepEqual([task.assignee ?? '', task.startDate, task.dueDate], ['', '', '']);
});

test('contributions: tasks, share, on-time rate, phases and hours per person', async () => {
  const [lead] = await signup('contrib.lead@gmail.com', { name: 'Cora Lead' });
  const [mem] = await signup('contrib.mem@gmail.com', { name: 'Milo Member' });
  const p = (await newProject(lead)).body.project;
  const joinCode = (await lead('POST', `/projects/${p._id}/code`, { on: true })).body.project.joinCode;
  await mem('POST', `/projects/join/${joinCode}`);
  const memId = (await mem('GET', '/auth/me')).body.user.id;
  const url = `/projects/${p._id}`;
  const [a, b, c] = p.tasks;
  const note = 'Finished it and checked it with the team.';
  await lead('PATCH', `${url}/tasks/${a._id}/assign`, { assignee: memId, dueDate: '2099-01-01' });
  await lead('PATCH', `${url}/tasks/${c._id}/assign`, { assignee: memId, dueDate: '2020-01-01' }); // open and overdue
  await mem('PATCH', `${url}/tasks/${a._id}`, { note, finish: true });
  await lead('PATCH', `${url}/tasks/${b._id}`, { note, finish: true });
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' });
  await mem('POST', `${url}/logs`, { date: today, done: 'Interviewed two clinic staff.', hours: 3 });
  await lead('POST', `${url}/logs`, { date: '2020-02-02', done: 'Wrote the first draft.', hours: 2 });

  const all = await mem('GET', `${url}/contributions`);
  assert.equal(all.status, 200);
  const milo = all.body.people.find((x) => x.name === 'Milo Member');
  const cora = all.body.people.find((x) => x.name === 'Cora Lead');
  assert.deepEqual([milo.tasks, milo.share, milo.onTime, milo.dated, milo.hours, milo.byPhase[a.phaseKey]], [1, 50, 1, 2, 3, 1]);
  assert.deepEqual([cora.tasks, cora.share, cora.hours, cora.leader], [1, 50, 2, true]);
  assert.deepEqual(all.body.totals, { tasks: 2, hours: 5 });
  // The last 7 days leave out the old log and the task that was due in 2020.
  const week = (await mem('GET', `${url}/contributions?days=7`)).body;
  assert.deepEqual([week.totals.hours, week.people.find((x) => x.name === 'Milo Member').dated], [3, 1]);
  assert.equal((await mem('GET', `${url}/contributions?days=9`)).status, 400);
  const [stranger] = await signup('contrib.out@gmail.com');
  assert.equal((await stranger('GET', `${url}/contributions`)).status, 404);
  // The same numbers reach the report.
  const report = (await lead('GET', `${url}/report`)).body;
  const row = report.contributions.find((x) => x.name === 'Milo Member');
  assert.deepEqual([row.onTime, row.dated, row.byPhase[0].count], [1, 2, 1]);
  assert.equal((await lead('GET', `${url}/report.pdf`)).status, 200);
});

test('defense: schedule, proposals in a section, score sheets, hidden scores, revisions as tasks and reminders', async () => {
  const [lead] = await signup('def.lead@gmail.com', { name: 'Dina Lead' });
  const [mem] = await signup('def.mem@gmail.com', { name: 'Marco Mem' });
  const p = (await newProject(lead)).body.project;
  const joinCode = (await lead('POST', `/projects/${p._id}/code`, { on: true })).body.project.joinCode;
  await mem('POST', `/projects/join/${joinCode}`);
  const url = `/projects/${p._id}/defense`;
  const soon = new Date(Date.now() + 3 * 86_400_000).toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' });

  // A new project starts with the ready-made 100-point sheet and no schedule.
  let d = (await lead('GET', url)).body.defense;
  assert.deepEqual([d.date, d.max, d.rubric.length, d.role, d.inSection], ['', 100, 6, 'leader', false]);
  // Without a section the leader sets the schedule. Teammates cannot.
  assert.equal((await mem('PUT', `${url}/schedule`, { date: soon })).status, 403);
  assert.equal((await lead('PUT', `${url}/schedule`, { date: soon, time: '25:00' })).status, 400);
  assert.equal((await lead('PUT', `${url}/schedule`, { date: soon, panel: ['Dr. Reyes', 'dr. reyes'] })).status, 400);
  d = (await lead('PUT', `${url}/schedule`, { date: soon, time: '09:30', room: 'Room 301', panel: ['Dr. Reyes', 'Prof. Lim'] })).body.defense;
  assert.deepEqual([d.date, d.time, d.room, d.panel, d.setBy], [soon, '09:30', 'Room 301', ['Dr. Reyes', 'Prof. Lim'], 'leader']);
  assert.equal((await mem('GET', `/projects/${p._id}`)).body.project.defense.date, soon);

  // The sheet can change until scores are typed in.
  d = (await lead('PUT', `${url}/rubric`, { rubric: [{ title: 'Problem', points: 40 }, { title: 'System demo', points: 60 }] })).body.defense;
  assert.equal(d.max, 100);
  assert.equal((await lead('PUT', `${url}/sheets`, { panelist: 'Dr. Reyes', scores: [41, 50], verdict: 'passed' })).status, 400, 'over the points');
  assert.equal((await lead('PUT', `${url}/sheets`, { panelist: 'Someone Else', scores: [30, 50], verdict: 'passed' })).status, 400);
  assert.equal((await mem('PUT', `${url}/sheets`, { panelist: 'Dr. Reyes', scores: [30, 50], verdict: 'passed' })).status, 403);
  d = (await lead('PUT', `${url}/sheets`, { panelist: 'dr. reyes', scores: [30, 50], verdict: 'revisions', revisions: ['Add a booking cancel button.', 'Explain the sample size.'] })).body.defense;
  assert.deepEqual([d.entered, d.complete, d.sheets[0].panelist, d.sheets[0].total], [1, false, 'Dr. Reyes', 80]);
  assert.equal((await lead('PUT', `${url}/rubric`, { rubric: [{ title: 'All', points: 100 }] })).status, 409);
  // Teammates see nothing until every panelist has a sheet.
  let seen = (await mem('GET', url)).body.defense;
  assert.deepEqual([seen.sheets, seen.summary, seen.entered], [[], null, 1]);
  await lead('PUT', `${url}/sheets`, { panelist: 'Prof. Lim', scores: [36, 54], verdict: 'passed' });
  seen = (await mem('GET', url)).body.defense;
  assert.equal(seen.complete, true);
  // A tie goes to the stricter decision.
  assert.deepEqual([seen.summary.average, seen.summary.averagePoints, seen.summary.verdict, seen.summary.byPart, seen.summary.pending], [85, 85, 'revisions', [33, 52], 2]);
  // Typing a sheet again replaces it.
  d = (await lead('PUT', `${url}/sheets`, { panelist: 'Prof. Lim', scores: [36, 54], verdict: 'passed', revisions: ['Fix the typo on the login page.'] })).body.defense;
  assert.equal(d.sheets.length, 2);

  // Revisions become tasks once, in the phase the leader picks.
  const phaseKey = p.phases.at(-1).key;
  const added = await lead('POST', `${url}/revisions`, { phaseKey });
  assert.equal(added.body.added, 3);
  assert.equal((await lead('POST', `${url}/revisions`, { phaseKey })).status, 400, 'nothing new');
  const tasks = (await lead('GET', `/projects/${p._id}`)).body.project.tasks.filter((t) => t.custom);
  assert.deepEqual(tasks.map((t) => [t.title, t.phaseKey]).sort(), [['Add a booking cancel button.', phaseKey], ['Explain the sample size.', phaseKey], ['Fix the typo on the login page.', phaseKey]]);
  assert.match(tasks[0].how, /^Revision from /);

  // Reminder in the bell for the whole team, 7 days before.
  const bell = (await mem('GET', '/notifications')).body.items.filter((n) => n.kind === 'defense');
  assert.deepEqual(bell.map((n) => [n.text, n.by]), [[soon, '09:30 · Room 301']]);
  // The report and the adviser see the result.
  const report = (await lead('GET', `/projects/${p._id}/report`)).body;
  assert.equal(report.defense.summary.verdictLabel, 'Passed with revisions');
  assert.equal((await lead('GET', `/projects/${p._id}/report.pdf`)).status, 200);
  const sheetId = d.sheets[0].id;
  assert.equal((await lead('DELETE', `${url}/sheets/${sheetId}`)).status, 200);
  assert.equal((await mem('GET', url)).body.defense.complete, false);

  // In a class section the leader proposes and the instructor decides.
  const [teacher, tInfo] = await signup('def.teacher@gmail.com', { name: 'Tomas Teacher' });
  await User.updateOne({ _id: tInfo.body.user.id }, { role: 'instructor' });
  const section = (await teacher('POST', '/sections', { name: 'BSIT 4B' })).body.section;
  const q = (await newProject(lead, { title: 'Library kiosk' })).body.project;
  await lead('POST', `/projects/${q._id}/section`, { code: section.code });
  const qurl = `/projects/${q._id}/defense`;
  const turl = `/sections/${section.id}/projects/${q._id}/defense`;
  d = (await lead('PUT', `${qurl}/schedule`, { date: soon, room: 'AVR', panel: ['Dr. Cruz'] })).body.defense;
  assert.deepEqual([d.date, d.proposal.room, d.inSection], ['', 'AVR', true]);
  assert.equal((await lead('POST', `${qurl}/proposal/accept`)).status, 403);
  const teams = (await teacher('GET', `/sections/${section.id}`)).body.teams;
  assert.equal(teams[0].defense.proposal, true);
  d = (await teacher('POST', `${turl}/proposal/accept`)).body.defense;
  assert.deepEqual([d.date, d.room, d.setBy, d.proposal, d.role], [soon, 'AVR', 'instructor', null, 'instructor']);
  d = (await teacher('PUT', `${turl}/schedule`, { date: soon, time: '13:00', room: 'AVR', panel: ['Dr. Cruz', 'Engr. Tan'] })).body.defense;
  assert.equal(d.panel.length, 2);
  assert.equal((await teacher('PUT', `${turl}/sheets`, { panelist: 'Dr. Cruz', scores: [1, 1, 1, 1, 1, 1], verdict: 'passed' })).status, 403, 'the leader types in the scores');
  const [stranger] = await signup('def.out@gmail.com');
  assert.equal((await stranger('GET', qurl)).status, 404);
});

test('push: devices turn on and off, tasks, chat and reminders are sent, quiet hours wait, dropped devices are removed', async () => {
  const { PushSub } = await import('../src/models/index.js');
  const { sendReminders } = await import('../src/routes/notifications.js');
  const [lead, leadInfo] = await signup('push.lead@gmail.com', { name: 'Paz Lead' });
  const [mem, memInfo] = await signup('push.mem@gmail.com', { name: 'Pio Mem' });
  const p = (await newProject(lead, { title: 'Water refill tracker' })).body.project;
  const joinCode = (await lead('POST', `/projects/${p._id}/code`, { on: true })).body.project.joinCode;
  await mem('POST', `/projects/join/${joinCode}`);
  const memId = memInfo.body.user.id;
  const device = (name) => ({ endpoint: `https://push.example.com/${name}`, keys: { p256dh: 'B'.repeat(87), auth: 'a'.repeat(22) }, device: 'Chrome on Android' });
  const sentTo = (id) => pushLib.sent.filter((s) => s.user === String(id));
  const clear = () => { pushLib.sent.length = 0; };

  assert.deepEqual((await mem('GET', '/push')).body, { ready: true, key: '', devices: 0 });
  assert.equal((await mem('POST', '/push/subscribe', { ...device('x'), endpoint: 'http://push.example.com/x' })).status, 400);
  assert.equal((await mem('POST', '/push/subscribe', device('pio'))).status, 201);
  assert.equal((await mem('GET', '/push')).body.devices, 1);
  assert.equal((await client()('POST', '/push/subscribe', device('pio'))).status, 401);

  // A task given to me.
  clear();
  const task = p.tasks[0];
  const tomorrow = new Date(Date.now() + 86_400_000).toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' });
  await lead('PATCH', `/projects/${p._id}/tasks/${task._id}/assign`, { assignee: memId, dueDate: tomorrow });
  await new Promise((ok) => setTimeout(ok, 100));
  assert.deepEqual(sentTo(memId).map((s) => [s.title, s.url]), [['New task in Water refill tracker', `/app/p/${p._id}/roadmap?task=${task._id}`]]);
  assert.match(sentTo(memId)[0].body, /^Paz Lead gave you ".+", due /);

  // Chat goes to everyone else, with one tag per project so a newer message replaces the older one.
  clear();
  await lead('POST', `/projects/${p._id}/chat`, { text: 'Meeting at 3 PM in the library.' });
  await new Promise((ok) => setTimeout(ok, 100));
  assert.deepEqual(sentTo(memId).map((s) => [s.title, s.body, s.tag]), [['Paz Lead in Water refill tracker', 'Meeting at 3 PM in the library.', `chat-${p._id}`]]);
  assert.equal(sentTo(leadInfo.body.user.id).length, 0);

  // Quiet hours: nothing is sent, and reminders wait for the morning.
  pushLib.setClock(() => new Date('2026-06-15T15:30:00Z')); // 11:30 PM in Manila
  clear();
  await lead('POST', `/projects/${p._id}/chat`, { text: 'Good night!' });
  assert.equal((await mem('POST', '/push/test')).status, 409);
  assert.equal(await sendReminders(), 0);
  await new Promise((ok) => setTimeout(ok, 100));
  assert.equal(pushLib.sent.length, 0);
  pushLib.setClock(() => NOON);

  // The hourly check: the task due tomorrow and the defense in 3 days. Each is sent once.
  const soon = new Date(Date.now() + 3 * 86_400_000).toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' });
  await lead('PUT', `/projects/${p._id}/defense/schedule`, { date: soon, time: '10:00', room: 'Room 2', panel: ['Dr. Uy'] });
  clear();
  assert.equal(await sendReminders(), 2);
  assert.deepEqual(sentTo(memId).map((s) => s.title).sort(), ['A task is due soon', `Defense on ${new Date(`${soon}T00:00:00Z`).toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric' })}`]);
  assert.equal(await sendReminders(), 0, 'not twice');
  assert.equal((await mem('POST', '/push/test')).status, 200);

  // A device the browser dropped is removed. Turning off stops push.
  await mem('POST', '/push/subscribe', device('gone'));
  await mem('POST', '/push/test');
  assert.equal(await PushSub.countDocuments({ endpoint: /\/gone$/ }), 0);
  await mem('POST', '/push/unsubscribe', { endpoint: device('pio').endpoint });
  assert.equal((await mem('GET', '/push')).body.devices, 0);
  assert.equal((await mem('POST', '/push/test')).status, 400);
});

test('admin console: metrics, all projects with filters, a private summary, spreadsheets and announcements', async () => {
  const [admin] = await signupAdmin('console.admin@gmail.com', { name: 'Ada Admin' });
  const [stu, stuInfo] = await signup('console.stu@gmail.com', { name: '=cmd Student' });
  const [teacher] = await signup('console.teach@gmail.com', { name: 'Tess Teacher' });
  await User.updateOne({ email: 'console.teach@gmail.com' }, { role: 'instructor' });
  const p = (await newProject(stu, { title: 'Console clinic' })).body.project;
  const task = p.tasks[0];
  assert.equal((await stu('PATCH', `/projects/${p._id}/tasks/${task._id}/assign`, { assignee: stuInfo.body.user.id, dueDate: '2020-01-01' })).status, 200);

  // Students and instructors cannot open any of it.
  for (const path of ['/admin/metrics', '/admin/projects', '/admin/announcements', '/admin/export/users.csv']) {
    assert.equal((await stu('GET', path)).status, 403);
    assert.equal((await teacher('GET', path)).status, 403);
  }

  const m = (await admin('GET', '/admin/metrics')).body;
  assert.ok(m.people.students >= 1 && m.people.instructors >= 1 && m.people.admins >= 1);
  assert.ok(m.people.active7 >= 2, 'people who used the app this week count as active');
  assert.equal(m.growth.users.length, 12);
  assert.ok(m.growth.users.at(-1).count >= 3);
  assert.equal(m.bands.reduce((s, b) => s + b.count, 0), m.projects.total);
  assert.ok(m.behind.some((b) => String(b.id) === String(p._id) && b.late === 1));
  assert.equal(m.system.ai.length, 14);
  assert.deepEqual(Object.keys((await admin('GET', '/admin/badges')).body), ['reports', 'passwords']);

  const list = (await admin('GET', '/admin/projects?q=console')).body;
  assert.equal(list.total, 1);
  assert.equal(list.rows[0].leader, '=cmd Student');
  assert.equal((await admin('GET', '/admin/projects?q=console&late=1')).body.total, 1);
  assert.equal((await admin('GET', '/admin/projects?q=console&progress=done')).body.total, 0);
  assert.equal((await admin('GET', '/admin/projects?q=console&progress=low')).body.total, 1);
  assert.equal((await admin('GET', '/admin/projects?q=(')).status, 200, 'search text is never run as a pattern');

  const summary = (await admin('GET', `/admin/projects/${p._id}`)).body.project;
  assert.equal(summary.leader.name, '=cmd Student');
  assert.equal(summary.tasks.late, 1);
  assert.ok(summary.phases.length > 0);
  assert.ok(!JSON.stringify(summary).includes(task.title), 'task titles stay private to the team');
  assert.equal((await admin('GET', '/admin/projects/000000000000000000000000')).status, 404);

  const users = await admin('GET', '/admin/export/users.csv');
  assert.match(users.headers.get('content-type'), /text\/csv/);
  assert.match(users.headers.get('content-disposition'), /capstep-users-\d{4}-\d{2}-\d{2}\.csv/);
  const usersText = users.body.toString('utf8');
  assert.ok(usersText.includes("'=cmd Student"), 'a cell that looks like a formula is made plain text');
  assert.ok(!usersText.includes('passwordHash') && !usersText.includes('thesis2026a'));
  const projectsCsv = (await admin('GET', '/admin/export/projects.csv?q=console')).body.toString('utf8');
  assert.ok(projectsCsv.includes('Console clinic'));

  // Announcements: shown in the bell for the right people, read once, removed by an admin.
  assert.equal((await admin('POST', '/admin/announcements', { title: 'x', audience: 'all' })).status, 400);
  await stu('POST', '/push/subscribe', { endpoint: 'https://push.example.com/console-stu', keys: { p256dh: 'B'.repeat(87), auth: 'a'.repeat(22) }, device: 'Chrome on Windows' });
  pushLib.sent.length = 0;
  const forStudents = (await admin('POST', '/admin/announcements', { title: 'Pre-oral week starts Monday', body: 'Bring two printed copies.', audience: 'user', push: true })).body.announcement;
  assert.equal(forStudents.pushed, 1);
  assert.ok(pushLib.sent.some((s) => s.user === stuInfo.body.user.id && s.title === 'Pre-oral week starts Monday'));
  await admin('POST', '/admin/announcements', { title: 'Grading sheets are due Friday', audience: 'instructor' });
  const bell = (await stu('GET', '/notifications')).body;
  assert.deepEqual(bell.news.map((a) => a.title), ['Pre-oral week starts Monday']);
  assert.equal(bell.news[0].read, false);
  assert.equal((await teacher('GET', '/notifications')).body.news[0].title, 'Grading sheets are due Friday');
  const before = bell.unread;
  await stu('POST', '/notifications/read', { ids: [forStudents.id] });
  const after = (await stu('GET', '/notifications')).body;
  assert.equal(after.news[0].read, true);
  assert.equal(after.unread, before - 1);
  assert.equal((await admin('DELETE', `/admin/announcements/${forStudents.id}`)).status, 200);
  assert.equal((await stu('GET', '/notifications')).body.news.length, 0);
  const log = (await admin('GET', '/admin/activity')).body.entries.map((e) => e.action);
  for (const a of ['Posted an announcement', 'Removed an announcement', 'Downloaded the user list', 'Downloaded the project list']) assert.ok(log.includes(a), a);
});

test('search: tasks, chat and logs from my projects only; admins also find users and projects', async () => {
  const { snippet } = await import('../src/routes/search.js');
  const [lead] = await signup('find.lead@gmail.com', { name: 'Fe Lead' });
  const [other] = await signup('find.other@gmail.com', { name: 'Oro Other' });
  const p = (await newProject(lead, { title: 'Ferry ticket finder' })).body.project;
  const secret = (await newProject(other, { title: 'Ferry secret project' })).body.project;
  await lead('POST', `/projects/${p._id}/chat`, { text: 'The ferry schedule API is down again' });
  await other('POST', `/projects/${secret._id}/chat`, { text: 'Private ferry notes' });
  await lead('POST', `/projects/${p._id}/logs`, { date: '2026-06-10', done: 'Drew the ferry booking screens', hours: 2 });
  const task = p.tasks[0].title.split(' ')[0];

  assert.deepEqual((await lead('GET', '/search?q=f')).body.tasks, [], 'one letter finds nothing');
  const r = (await lead('GET', '/search?q=ferry')).body;
  assert.deepEqual(r.projects.map((x) => x.title), ['Ferry ticket finder']);
  assert.equal(r.messages.length, 1);
  assert.match(r.messages[0].text, /ferry schedule/);
  assert.equal(r.logs.length, 1);
  assert.equal(r.logs[0].by, 'Fe Lead');
  assert.deepEqual(r.users, [], 'students never get user results');
  assert.ok((await lead('GET', `/search?q=${encodeURIComponent(task)}`)).body.tasks.length > 0);
  assert.equal((await lead('GET', '/search?q=' + encodeURIComponent('(.*'))).status, 200, 'search text is never run as a pattern');
  assert.equal((await client()('GET', '/search?q=ferry')).status, 401);

  const [admin] = await signupAdmin('find.admin@gmail.com');
  const a = (await admin('GET', '/search?q=find.')).body;
  assert.ok(a.users.some((u) => u.email === 'find.other@gmail.com'));
  assert.ok((await admin('GET', '/search?q=ferry')).body.all.length >= 2);
  assert.equal((await admin('GET', '/search?q=ferry')).body.messages.length, 0, 'admins do not read team chats');

  assert.equal(snippet('a'.repeat(200) + ' ferry ' + 'b'.repeat(200), 'ferry').includes('ferry'), true);
});

test('tours: finished or skipped tours are saved on the account and can be taken again', async () => {
  const [c, r] = await signup('tour.stu@gmail.com');
  assert.deepEqual(r.body.user.tours, []);
  assert.deepEqual((await c('PUT', '/auth/me/tours', { id: 'welcome', done: true })).body.user.tours, ['welcome']);
  await c('PUT', '/auth/me/tours', { id: 'welcome', done: true });
  await c('PUT', '/auth/me/tours', { id: 'project', done: true });
  assert.deepEqual((await c('GET', '/auth/me')).body.user.tours, ['welcome', 'project'], 'each tour is saved once');
  assert.deepEqual((await c('PUT', '/auth/me/tours', { id: 'welcome', done: false })).body.user.tours, ['project']);
  assert.equal((await c('PUT', '/auth/me/tours', { id: 'secret', done: true })).status, 400);
  assert.equal((await client()('PUT', '/auth/me/tours', { id: 'welcome', done: true })).status, 401);
});

test('activity history: records task, team, log and defense changes, filters them, exports CSV, and undoes a finish', async () => {
  const [ana, anaInfo] = await signup('hist.ana@gmail.com', { name: 'Ana Reyes' });
  const [ben, benInfo] = await signup('hist.ben@gmail.com', { name: 'Ben Santos' });
  const [eve] = await signup('hist.eve@gmail.com', { name: 'Eve Outsider' });
  let p = (await newProject(ana)).body.project;
  const url = `/projects/${p._id}`;
  const code = (await ana('POST', `${url}/code`, { on: true })).body.project.joinCode;
  await ben('POST', `/projects/join/${code}`);
  const task = p.tasks[0];
  await ana('PATCH', `${url}/tasks/${task._id}/assign`, { assignee: benInfo.body.user.id, dueDate: '2027-03-01' });
  const done = await ben('PATCH', `${url}/tasks/${task._id}`, { finish: true, note: 'Wrote the problem statement with the clinic staff.' });
  assert.equal(done.status, 200);
  await ben('POST', `${url}/logs`, { date: '2027-01-05', done: 'Met the clinic staff', hours: 2 });
  await ana('PUT', `${url}/defense/schedule`, { date: '2027-03-10', time: '09:00', room: 'R1', panel: ['Dr. Cruz'] });

  let h = (await ben('GET', `${url}/activity`)).body;
  const lines = h.items.map((a) => `${a.who.name} ${a.text}`);
  assert.ok(lines.includes(`Ben Santos finished “${task.title}”`), lines.join('\n'));
  assert.ok(lines.includes(`Ana Reyes gave “${task.title}” to Ben Santos, due Mar 1, 2027`));
  assert.ok(lines.includes('Ben Santos joined the team'));
  assert.ok(lines.includes('Ben Santos wrote the daily log for Jan 5, 2027 (2 h)'));
  assert.ok(lines.some((l) => l.startsWith('Ana Reyes set the defense for Mar 10, 2027')));
  assert.ok(lines.includes('Ana Reyes created the project “Clinic booking”'));
  assert.deepEqual(h.people.map((x) => x.name), ['Ana Reyes', 'Ben Santos']);
  assert.equal(h.items[0].kind, 'defense', 'newest first');

  // Filters: kind and person.
  assert.ok((await ben('GET', `${url}/activity?kind=team`)).body.items.every((a) => a.kind === 'team'));
  assert.ok((await ben('GET', `${url}/activity?person=${anaInfo.body.user.id}`)).body.items.every((a) => a.who.name === 'Ana Reyes'));
  // Pages: before is the last id of the page.
  const first = (await ben('GET', `${url}/activity?limit=2`)).body;
  assert.equal(first.items.length, 2);
  assert.equal(first.more, true);
  const next = (await ben('GET', `${url}/activity?limit=2&before=${first.items[1].id}`)).body;
  assert.notEqual(next.items[0].id, first.items[0].id);

  // Only the person who finished the task can undo it, and only once.
  const finish = h.items.find((a) => a.action === 'task.done');
  assert.equal(finish.canUndo, true);
  assert.equal((await ana('GET', `${url}/activity`)).body.items.find((a) => a.id === finish.id).canUndo, false);
  assert.equal((await ana('POST', `${url}/activity/${finish.id}/undo`)).status, 403);
  const undone = await ben('POST', `${url}/activity/${finish.id}/undo`);
  assert.equal(undone.status, 200);
  assert.equal(undone.body.project.tasks.find((t) => t._id === task._id).status, 'todo');
  assert.equal((await ben('POST', `${url}/activity/${finish.id}/undo`)).status, 404);
  h = (await ben('GET', `${url}/activity`)).body;
  assert.equal(h.items[0].text, `undid finishing of “${task.title}”`);
  assert.match(h.items.find((a) => a.id === finish.id).text, /\(undone\)$/);

  // An old change cannot be undone.
  await ben('PATCH', `${url}/tasks/${task._id}`, { finish: true });
  const again = (await ben('GET', `${url}/activity`)).body.items[0];
  await Activity.collection.updateOne({ _id: new mongoose.Types.ObjectId(again.id) }, { $set: { createdAt: new Date(Date.now() - 11 * 60_000) } });
  assert.equal((await ben('POST', `${url}/activity/${again.id}/undo`)).status, 409);

  // CSV for a spreadsheet, and outsiders see nothing.
  const csv = await ana('GET', `${url}/activity/export.csv`);
  assert.equal(csv.status, 200);
  assert.match(csv.body.toString(), /Date and time \(Manila\),Person,Type,What happened/);
  assert.match(csv.body.toString(), /Ben Santos,Team,joined the team/);
  assert.equal((await eve('GET', `${url}/activity`)).status, 404);
  assert.equal((await eve('GET', `${url}/activity/export.csv`)).status, 404);

  // My activity, across my projects.
  const mine = (await ben('GET', '/activity')).body;
  assert.ok(mine.items.length >= 3 && mine.items.every((a) => a.who.name === 'Ben Santos'));
  assert.equal(mine.items[0].projectTitle, 'Clinic booking');
  assert.equal(mine.projects.length, 1);

  // The PDF report can include the history.
  const pdf = await ana('GET', `${url}/report.pdf?history=1`);
  assert.equal(pdf.status, 200);

  // Deleting the project deletes its history.
  await ana('DELETE', url);
  assert.equal(await Activity.countDocuments({ project: p._id }), 0);
});

test('activity history: the section instructor can read it, but not undo', async () => {
  const [teacher, tInfo] = await signup('hist.teacher@gmail.com', { name: 'Tess Teacher' });
  await User.updateOne({ _id: tInfo.body.user.id }, { role: 'instructor' });
  const [lead] = await signup('hist.lead@gmail.com', { name: 'Lea Lead' });
  const sec = (await teacher('POST', '/sections', { name: 'BSIT 4B' })).body.section;
  const p = (await newProject(lead)).body.project;
  await lead('POST', `/projects/${p._id}/section`, { code: sec.code });
  await lead('PATCH', `/projects/${p._id}/tasks/${p.tasks[0]._id}`, { finish: true, note: 'Wrote the problem statement with the clinic staff.' });
  const base = `/sections/${sec.id}/projects/${p._id}/activity`;
  const h = (await teacher('GET', base)).body;
  assert.ok(h.items.some((a) => a.text === 'joined the class section “BSIT 4B”'));
  assert.ok(h.items.every((a) => a.canUndo === false));
  assert.equal((await teacher('POST', `${base}/${h.items[0].id}/undo`)).status, 404);
  assert.equal((await teacher('GET', `${base}/export.csv`)).status, 200);
});

test('panel recommendations: any teammate uploads the hard copy and lists items, marks them done with a comment; the instructor confirms or sends back', async () => {
  const [teacher, tInfo] = await signup('rec.teacher@gmail.com', { name: 'Tess Teacher' });
  await User.updateOne({ _id: tInfo.body.user.id }, { role: 'instructor' });
  const [lead, lInfo] = await signup('rec.lead@gmail.com', { name: 'Lea Lead' });
  const [mem, mInfo] = await signup('rec.mem@gmail.com', { name: 'Mo Member' });
  const [out] = await signup('rec.out@gmail.com', { name: 'Oz Outside' });
  const sec = (await teacher('POST', '/sections', { name: 'BSIT 4C' })).body.section;
  const p = (await newProject(lead)).body.project;
  await lead('POST', `/projects/${p._id}/section`, { code: sec.code });
  const code = (await lead('POST', `/projects/${p._id}/code`, { on: true })).body.project.joinCode;
  assert.equal((await mem('POST', `/projects/join/${code}`)).status, 200);
  const url = `/projects/${p._id}/recommendations`;
  const jpg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16]);

  // Outsiders cannot see it; a member can upload the sheet photo and add items.
  assert.equal((await out('GET', url)).status, 404);
  assert.equal((await mem('POST', `${url}/sheets`, Buffer.from('<svg/>'), { 'Content-Type': 'image/jpeg' })).status, 400);
  let r = await mem('POST', `${url}/sheets?note=Page%201`, jpg, { 'Content-Type': 'image/jpeg' });
  assert.equal(r.status, 201);
  assert.equal(r.body.sheets[0].note, 'Page 1');
  assert.equal((await lead('GET', r.body.sheets[0].url.replace('/api', ''))).status, 200);
  assert.equal((await mem('POST', `${url}/items`, { text: 'Add', panelist: '' })).status, 400);
  assert.equal((await mem('POST', `${url}/items`, { text: 'Add a search bar to the patient list.', assignee: String(tInfo.body.user.id) })).status, 400); // not in the team
  r = await mem('POST', `${url}/items`, { text: 'Add a search bar to the patient list.', panelist: 'Dr. Reyes', assignee: String(lInfo.body.user.id) });
  assert.equal(r.status, 201);
  const item = r.body.items[0];
  assert.equal(item.assignee.name, 'Lea Lead');
  assert.equal(item.canEdit, true);
  // The leader got a notice.
  const bell = (await lead('GET', '/notifications')).body.items;
  assert.ok(bell.some((n) => n.kind === 'recommendation' && n.by === 'Mo Member'));

  // The leader can edit anyone's item; the instructor cannot change anything.
  assert.equal((await lead('PATCH', `${url}/items/${item.id}`, { text: 'Add a search bar and filters to the patient list.', panelist: 'Dr. Reyes', assignee: String(mInfo.body.user.id) })).status, 200);
  const staff = `/sections/${sec.id}/projects/${p._id}/recommendations`;
  assert.equal((await teacher('POST', `${staff}/items`, { text: 'Something new to add here.' })).status, 403);
  assert.equal((await teacher('POST', `${staff}/items/${item.id}/review`, { state: 'confirmed' })).status, 400); // not done yet

  // Done needs a comment; screenshots can be attached.
  assert.equal((await lead('POST', `${url}/items/${item.id}/done`, { comment: '' })).status, 400);
  r = await lead('POST', `${url}/items/${item.id}/done`, { comment: 'Added search and two filters on the Patients page.' });
  assert.equal(r.body.items[0].status, 'done');
  assert.equal(r.body.counts.done, 1);
  r = await lead('POST', `${url}/items/${item.id}/proof`, jpg, { 'Content-Type': 'image/jpeg' });
  assert.equal(r.body.items[0].proof.length, 1);

  // The instructor sends it back (a note is needed), the team fixes it, then the instructor confirms.
  assert.equal((await teacher('POST', `${staff}/items/${item.id}/review`, { state: 'returned' })).status, 400);
  r = await teacher('POST', `${staff}/items/${item.id}/review`, { state: 'returned', note: 'The filters do not work on phones.' });
  assert.equal(r.body.items[0].status, 'open');
  assert.equal(r.body.items[0].review.state, 'returned');
  await mem('POST', `${url}/items/${item.id}/done`, { comment: 'Fixed the filters on small screens.' });
  r = await teacher('POST', `${staff}/items/${item.id}/review`, { state: 'confirmed' });
  assert.equal(r.body.items[0].review.by, 'Tess Teacher');
  assert.equal(r.body.counts.confirmed, 1);

  // A member cannot delete someone else's item or photo; history and the PDF report have it.
  const second = (await lead('POST', `${url}/items`, { text: 'Explain the sample size in Chapter 3.' })).body.items[1];
  assert.equal((await mem('DELETE', `${url}/items/${second.id}`)).status, 403);
  const hist = (await lead('GET', `/projects/${p._id}/activity?kind=defense`)).body.items.map((a) => a.text);
  assert.ok(hist.some((t) => t.startsWith('confirmed the panel recommendation')));
  assert.ok(hist.some((t) => t.startsWith('sent back the panel recommendation')));
  const report = (await lead('GET', `/projects/${p._id}/report`)).body;
  assert.equal(report.recommendations.length, 2);
  assert.equal((await lead('GET', `/projects/${p._id}/report.pdf`)).status, 200);

  // Deleting the project removes them.
  await lead('DELETE', `/projects/${p._id}`);
  const { RecSheet, Recommendation } = await import('../src/models/index.js');
  assert.equal(await Recommendation.countDocuments({ project: p._id }), 0);
  assert.equal(await RecSheet.countDocuments({ project: p._id }), 0);
});

test('chapters: five standard chapters, team submits versions, instructor approves or asks for revisions, leader-only list changes, reminders and report', async () => {
  const [lead] = await signup('ch.lead@gmail.com', { name: 'Cy Lead' });
  const [mem] = await signup('ch.mem@gmail.com', { name: 'Mia Member' });
  const p = (await newProject(lead)).body.project;
  assert.equal(p.chapters.length, 5);
  const code = (await lead('POST', `/projects/${p._id}/code`, { on: true })).body.project.joinCode;
  await mem('POST', `/projects/join/${code}`);
  const url = `/projects/${p._id}/chapters`;
  let r = await mem('GET', url);
  assert.equal(r.body.chapters[0].title, 'Introduction');
  assert.equal(r.body.reviewer, 'leader'); // no section yet
  const ch1 = r.body.chapters[0].id;

  // Only the leader changes the list.
  assert.equal((await mem('POST', url, { title: 'Appendices' })).status, 403);
  r = await lead('POST', url, { title: 'Appendices' });
  assert.equal(r.status, 201);
  assert.equal(r.body.chapters.length, 6);
  r = await lead('POST', `${url}/${r.body.chapters[5].id}/move`, { dir: -1 });
  assert.equal(r.body.chapters[4].title, 'Appendices');
  assert.equal((await lead('PATCH', `${url}/${ch1}`, { due: '2020-01-01' })).status, 200); // late on purpose

  // A member submits with a real link only.
  assert.equal((await mem('POST', `${url}/${ch1}/submit`, { link: 'javascript:alert(1)' })).status, 400);
  r = await mem('POST', `${url}/${ch1}/submit`, { link: 'https://docs.google.com/document/d/abc', note: 'First draft' });
  assert.equal(r.body.chapters[0].status, 'review');
  assert.equal(r.body.chapters[0].versions[0].v, 1);
  assert.equal(r.body.chapters[0].versions[0].by, 'Mia Member');
  assert.equal((await mem('POST', `${url}/${ch1}/review`, { state: 'approved' })).status, 403);

  // The late chapter shows in the bell for the team.
  const bell = (await mem('GET', '/notifications')).body.items;
  assert.ok(bell.some((n) => n.kind === 'chapter' && n.by === 'late' && n.text.startsWith('Introduction|')));

  // Once in a section, the instructor reviews and the leader cannot.
  const [teacher, tInfo] = await signup('ch.teacher@gmail.com', { name: 'Tia Teacher' });
  await User.updateOne({ _id: tInfo.body.user.id }, { role: 'instructor' });
  const sec = (await teacher('POST', '/sections', { name: 'BSIT 4D' })).body.section;
  await lead('POST', `/projects/${p._id}/section`, { code: sec.code });
  assert.equal((await lead('POST', `${url}/${ch1}/review`, { state: 'approved' })).status, 403);
  const staff = `/sections/${sec.id}/projects/${p._id}/chapters`;
  assert.equal((await teacher('POST', staff, { title: 'Extra' })).status, 403);
  assert.equal((await teacher('POST', `${staff}/${ch1}/review`, { state: 'revise' })).status, 400); // needs a note
  r = await teacher('POST', `${staff}/${ch1}/review`, { state: 'revise', note: 'Add the scope and limitations.' });
  assert.equal(r.body.chapters[0].status, 'revise');
  assert.ok((await lead('GET', '/notifications')).body.items.some((n) => n.kind === 'chapter' && n.by === 'Tia Teacher'));
  await lead('POST', `${url}/${ch1}/submit`, { link: 'https://docs.google.com/document/d/abc2' });
  r = await teacher('POST', `${staff}/${ch1}/review`, { state: 'approved' });
  assert.equal(r.body.chapters[0].status, 'approved');
  assert.equal(r.body.chapters[0].versions.length, 2);
  assert.equal(r.body.counts.approved, 1);
  assert.equal((await mem('POST', `${url}/${ch1}/submit`, { link: 'https://x.org/doc' })).status, 409);
  // Approved: the late reminder goes away.
  assert.ok(!(await mem('GET', '/notifications')).body.items.some((n) => n.kind === 'chapter' && n.by === 'late'));

  // History and report.
  const hist = (await lead('GET', `/projects/${p._id}/activity?kind=chapters`)).body.items.map((a) => a.text);
  assert.ok(hist.includes('approved “Introduction”'));
  assert.ok(hist.some((t) => t.startsWith('submitted “Introduction” for review (version 2)')));
  const report = (await lead('GET', `/projects/${p._id}/report`)).body;
  assert.equal(report.chapters[0].status, 'Approved');
  assert.equal((await lead('GET', `/projects/${p._id}/report.pdf`)).status, 200);
});

test('chapters: a project made before chapters existed keeps the same chapter ids', async () => {
  const [lead] = await signup('ch.old@gmail.com', { name: 'Old Lead' });
  const p = (await newProject(lead)).body.project;
  await Project.collection.updateOne({ _id: new mongoose.Types.ObjectId(p._id) }, { $unset: { chapters: 1 } });
  const url = `/projects/${p._id}/chapters`;
  const first = (await lead('GET', url)).body.chapters;
  assert.equal(first.length, 5);
  const again = (await lead('GET', url)).body.chapters;
  assert.equal(again[0].id, first[0].id);
  assert.equal((await lead('PATCH', `${url}/${first[0].id}`, { due: '2030-01-10' })).status, 200);
});
