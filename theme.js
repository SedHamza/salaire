// Runs in <head>, before the first paint, so the page never flashes the wrong colours.
(function () {
  const KEY = 'salaire-theme', dark = matchMedia('(prefers-color-scheme: dark)');
  const api = window.Theme = {
    get choice() { const c = localStorage.getItem(KEY); return c === 'light' || c === 'dark' ? c : 'auto'; },
    get now() { return api.choice === 'auto' ? (dark.matches ? 'dark' : 'light') : api.choice; },
    set(c) { if (c === 'auto') localStorage.removeItem(KEY); else localStorage.setItem(KEY, c); api.apply(); },
    apply() {
      document.documentElement.dataset.theme = api.now;
      document.querySelector('meta[name=theme-color]').content = api.now === 'dark' ? '#0a0a0b' : '#f3f5fb';
    }
  };
  api.apply(); dark.addEventListener('change', api.apply);
})();
