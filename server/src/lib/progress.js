// The percentage is plain math, never an AI guess.
// Each phase has a weight. Finished tasks earn an equal part of that weight.

// A phase opens when this share of the phase before it is finished.
export const UNLOCK_AT = 0.8;

const round1 = (n) => Math.round(n * 10) / 10;

export function getProgress(project) {
  let previousReady = true;
  const totalWeight = project.phases.reduce((sum, p) => sum + p.weight, 0) || 1;
  let points = 0;

  const phases = project.phases.map((phase) => {
    const tasks = project.tasks.filter((t) => t.phaseKey === phase.key);
    const done = tasks.filter((t) => t.status === 'done').length;
    const share = tasks.length ? done / tasks.length : 0;
    // Scale the weights so the total is always 100, even after an admin edits them.
    const weight = (phase.weight / totalWeight) * 100;
    points += share * weight;
    const unlocked = previousReady;
    previousReady = unlocked && share >= UNLOCK_AT;
    return {
      key: phase.key,
      title: phase.title,
      about: phase.about,
      weight: round1(weight),
      done,
      total: tasks.length,
      percent: Math.round(share * 100),
      points: round1(share * weight),
      perTask: tasks.length ? round1(weight / tasks.length) : 0,
      unlocked,
    };
  });

  const open = project.tasks.filter((t) => t.status !== 'done' && phases.find((p) => p.key === t.phaseKey)?.unlocked);
  const nextTask = open.find((t) => t.status === 'needs_fix') || open[0] || null;
  const current = phases.find((p) => p.unlocked && p.percent < 100) || phases.at(-1);

  return {
    // Round down, so nobody sees 100% before the last task is finished.
    percent: Math.floor(points + 1e-9),
    exact: round1(points),
    phases,
    currentPhase: current?.key,
    nextTaskId: nextTask ? String(nextTask._id) : null,
    doneTasks: project.tasks.filter((t) => t.status === 'done').length,
    totalTasks: project.tasks.length,
  };
}
