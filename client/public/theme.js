// Runs before the page draws, so dark mode never flashes white first.
(function () {
  try {
    var choice = localStorage.getItem('capstep-theme') || 'system';
    var dark = choice === 'dark' || (choice === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  } catch (e) { /* storage blocked: stay light */ }
})();
