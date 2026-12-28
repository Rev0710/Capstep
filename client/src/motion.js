// All Capstep animations, made with anime.js. They stay small and quick, and they turn off
// for people whose device asks for less motion (Reduce motion on phones, Windows animation settings).
import { animate, stagger } from 'animejs';

export const calm = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

// Parts that fade and slide in when they first appear on the screen.
const ENTER = [
  '.page > *', '.entry main > *', '.preview-card', '.perks li', '.hero > *', '.landing section > *', '.anim-in',
  '.projects > li', '.tools > section', '.phases > li', '.stats > div', '.kpis li', '.report-card', '.phase-strip a', '.log-card', '.panel', '.activity li', '.people li', '.requests li', '.logs li',
].join(',');
const seen = new WeakSet();

function enter(nodes) {
  if (!nodes.length || calm()) return;
  animate(nodes, {
    // Every animation names its end value, so it always ends fully visible, even if it starts twice.
    opacity: { from: 0, to: 1 },
    y: { from: 14, to: 0 },
    duration: 520,
    delay: stagger(45, { start: 20 }),
    ease: 'outCubic',
    // Clear the inline styles at the end, so hover effects and sticky bars work as usual.
    onComplete: () => nodes.forEach((n) => { n.style.opacity = ''; n.style.transform = ''; }),
  });
}

// Watches the page and animates new parts once. React keeps parts that stay, so they never repeat.
export function startMotion(root = document.body) {
  const scan = (base) => {
    const fresh = [];
    const add = (el) => { if (!seen.has(el)) { seen.add(el); fresh.push(el); } };
    if (base.matches?.(ENTER)) add(base);
    base.querySelectorAll?.(ENTER).forEach(add);
    // Only the first 14 parts move, so long lists never feel slow.
    enter(fresh.slice(0, 14));
  };
  scan(root);
  const watcher = new MutationObserver((changes) => {
    for (const c of changes) c.addedNodes.forEach((n) => n.nodeType === 1 && scan(n));
  });
  watcher.observe(root, { childList: true, subtree: true });
  return () => watcher.disconnect();
}

// Counts a number up, such as the progress percentage.
export function countUp(from, to, onUpdate) {
  if (calm() || from === to) return onUpdate(to);
  const state = { v: from };
  const a = animate(state, { v: to, duration: 900, ease: 'outCubic', onUpdate: () => onUpdate(Math.round(state.v)) });
  return () => a.pause();
}

// A small bounce, such as the check mark when a task is finished.
export function pop(el) {
  if (!el || calm()) return;
  animate(el, { scale: { from: 0.4, to: 1 }, duration: 480, ease: 'outBack' });
}

// Pop-ups ease in instead of appearing at once.
export function rise(el) {
  if (!el || calm()) return;
  animate(el, {
    opacity: { from: 0, to: 1 }, y: { from: 18, to: 0 }, scale: { from: 0.97, to: 1 }, duration: 320, ease: 'outCubic',
    onComplete: () => { el.style.opacity = ''; el.style.transform = ''; },
  });
}
