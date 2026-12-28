// Needs a test database. Set TEST_MONGODB_URI, or run MongoDB on your computer.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import mongoose from 'mongoose';
process.env.JWT_SECRET = 'test-secret-test-secret-test-secret-1234';
const { config } = await import('../src/config.js');
const { createApp } = await import('../src/app.js');
const { seedTemplates, removeLearnPhase, replaceAstro } = await import('../src/data/seed.js');
const { User, Project, Template } = await import('../src/models/index.js');
const { getProgress } = await import('../src/lib/progress.js');
const { readReview } = await import('../src/lib/ai.js');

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
  let last;
  for (let i = 0; i < 11; i++) last = await c('POST', '/auth/login', { email: 'login@gmail.com', password: 'nope12345' });
  assert.equal(last.status, 429);
});
test('requests from other websites are blocked', async () => {
  const res = await fetch(`${base}/auth/logout`, { method: 'POST' });
  assert.equal(res.status, 403);
});
test('the install answer changes the tools and the tasks', async () => {
  const [c] = await signup('install@gmail.com');
  const yes = (await newProject(c)).body.project;
  const no = (await newProject(c, { installable: false })).body.project;
  assert.ok(yes.tools.some((t) => t.name === 'Service worker'));
  assert.ok(!no.tools.some((t) => t.name === 'Service worker'));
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
  const [admin] = await signup('admin@gmail.com');
  await User.updateOne({ email: 'admin@gmail.com' }, { role: 'admin' });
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
  assert.deepEqual(report.contributions, [{ name: 'Ana Cruz', role: '', assigned: 0, late: 0, tasks: 0, entries: 0, hours: 0 }, { name: 'Ben Santos', role: '', assigned: 0, late: 0, tasks: 1, entries: 1, hours: 2 }]);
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
  const [admin] = await signup('resetadmin@gmail.com');
  await User.updateOne({ email: 'resetadmin@gmail.com' }, { role: 'admin' });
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
  const [admin] = await signup('resetadmin2@gmail.com');
  await User.updateOne({ email: 'resetadmin2@gmail.com' }, { role: 'admin' });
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
  const [boss] = await signup('issue.admin@gmail.com');
  await User.updateOne({ email: 'issue.admin@gmail.com' }, { role: 'admin' });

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
  assert.ok(desktop.includes('Inno Setup') && desktop.includes('WinForms or WPF (.NET)') && !desktop.includes('.NET'));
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
