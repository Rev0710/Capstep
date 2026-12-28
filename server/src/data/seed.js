import { Template, Project } from '../models/index.js';
import { templates, reactTools, WEBSITE_SETUP } from './templates.js';

// Adds missing roadmaps only. It never overwrites what an admin has edited.
export async function seedTemplates({ reset = false } = {}) {
  await removeLearnPhase();
  await replaceAstro();
  if (reset) await Template.deleteMany({});
  const have = new Set((await Template.find().select('type')).map((t) => t.type));
  const missing = templates.filter((t) => !have.has(t.type));
  if (missing.length) await Template.insertMany(missing);
  return missing.length;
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
