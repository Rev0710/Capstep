// Stand-in for vite-plugin-pwa's "virtual:pwa-register" in tests. It remembers the options and the last update call.
export const calls = { options: null, updated: null };
export function registerSW(options) {
  calls.options = options;
  return (reload) => { calls.updated = reload; };
}
