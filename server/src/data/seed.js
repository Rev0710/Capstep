import { Template, Project } from '../models/index.js';
import { templates, reactTools, WEBSITE_SETUP } from './templates.js';

// Adds missing roadmaps only. It never overwrites what an admin has edited.
export async function seedTemplates({ reset = false } = {}) {
  await removeLearnPhase();
  await replaceAstro();
  if (reset) await Template.deleteMany({});
  const have = new Set((await Template.find().select('type')).map((t) => t.type));
  const missing = templates.filter((t) => !have.has(t.type));
  // New roadmaps already include every update.
  if (missing.length) await Template.insertMany(missing.map((t) => ({ ...t, upgrades: UPGRADES })));
  await addCapstoneTasks();
  return missing.length;
}

/* ---------- One-time updates for roadmaps saved in the database ---------- */
const CAPSTONE = 'capstone-tasks-2026-12';
const UPGRADES = [CAPSTONE];
const OLD_WEIGHTS = { plan: 15, design: 15, build: 40, secure: 10, test: 10, launch: 10 };

// Puts each item of `fresh` that `saved` does not have right after the item before it.
function mergeInOrder(saved, fresh, id) {
  const has = new Set(saved.map(id));
  fresh.forEach((item, i) => {
    if (has.has(id(item))) return;
    const before = fresh.slice(0, i).reverse().find((x) => saved.some((s) => id(s) === id(x)));
    const at = before ? saved.findIndex((s) => id(s) === id(before)) + 1 : 0;
    saved.splice(at, 0, item);
    has.add(id(item));
  });
}

// Web, mobile and desktop roadmaps get the tasks capstone panels usually ask for: related systems,
// use case diagram and DFD, an early test version, the admin side and reports, ISO/IEC 25010,
// and backups. It only adds. Anything an admin edited stays, and it runs once per roadmap,
// so a task an admin later removes does not come back. Projects already started keep their copy.
export async function addCapstoneTasks() {
  for (const saved of await Template.find({ type: { $in: ['webapp', 'mobile', 'desktop'] }, upgrades: { $ne: CAPSTONE } })) {
    const fresh = templates.find((t) => t.type === saved.type);
    const phases = saved.toObject().phases;
    for (const p of phases) {
      const f = fresh.phases.find((x) => x.key === p.key);
      if (f) mergeInOrder(p.tasks, f.tasks, (t) => t.key);
    }
    // New weights only if an admin never changed them.
    if (phases.every((p) => OLD_WEIGHTS[p.key] === p.weight) && phases.length === 6) {
      for (const p of phases) p.weight = fresh.phases.find((x) => x.key === p.key).weight;
    }
    const tools = saved.toObject().tools;
    const old = tools.findIndex((t) => t.name === '.NET');
    if (old >= 0) tools[old] = fresh.tools.find((t) => t.name.includes('(.NET)'));
    mergeInOrder(tools, fresh.tools, (t) => t.name);
    saved.phases = phases;
    saved.tools = tools;
    saved.upgrades.push(CAPSTONE);
    await saved.save();
  }
}

// Capstep used to start with a "Learn the fundamentals" phase. This takes it out of saved
// roadmaps and moves its points to Build. A project keeps the phase if the student already
// worked on it, so no proof is ever lost.
export async function removeLearnPhase() {
  const query = { 'phases.key': 'learn' };
  const drop = (doc) => {
    const learn = doc.phases.find((p) => p.key === 'learn');
    const build = doc.phases.find((p) => p.key === 'build');
    if (build) build.weight += learn.weight;
    // Roadmaps from that first version also did not list Vite next to React.
    const react = doc.tools.findIndex((t) => t.name === 'React');
    if (react >= 0 && !doc.tools.some((t) => t.name === 'Vite')) doc.tools.splice(react + 1, 0, reactTools[1]);
    doc.phases = doc.phases.filter((p) => p.key !== 'learn');
  };
  for (const template of await Template.find(query)) {
    drop(template);
    await template.save();
  }
  for (const project of await Project.find(query)) {
    const started = project.tasks.some((t) => t.phaseKey === 'learn' && (t.status !== 'todo' || t.note || t.links.length || t.images.length));
    if (started) continue;
    drop(project);
    project.tasks = project.tasks.filter((t) => t.phaseKey !== 'learn');
    await project.save();
  }
}

// The website roadmap used to suggest Astro. It now uses React with Vite.
export async function replaceAstro() {
  const oldSetup = 'Create the folder, start Git and make the first commit.';
  for (const Model of [Template, Project]) {
    for (const doc of await Model.find({ 'tools.name': 'Astro' })) {
      const names = doc.tools.map((t) => t.name);
      doc.tools.splice(names.indexOf('Astro'), 1, ...reactTools.filter((t) => !names.includes(t.name)));
      for (const task of doc.tasks || doc.phases.flatMap((p) => p.tasks)) if (task.how === oldSetup) task.how = WEBSITE_SETUP;
      await doc.save();
    }
  }
}
