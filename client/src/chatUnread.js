import { useSyncExternalStore } from 'react';

// Unread chat messages per project, shared by the side panel, the phone menu and the chat page.
const counts = new Map();
const listeners = new Set();
export function setUnread(projectId, n) {
  if (counts.get(projectId) === n) return;
  counts.set(projectId, n);
  for (const l of listeners) l();
}
const subscribe = (l) => { listeners.add(l); return () => listeners.delete(l); };
export const useUnread = (projectId) => useSyncExternalStore(subscribe, () => counts.get(projectId) || 0);
