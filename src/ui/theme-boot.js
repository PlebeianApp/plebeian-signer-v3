// Applies the saved theme before first paint so there is no flash.
(() => {
  const p = localStorage.getItem('pleb-theme') || 'dusk';
  const t = p === 'system' ? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dusk' : 'daylight') : p;
  if (t === 'daylight') document.documentElement.classList.add('daylight');
  document.addEventListener('DOMContentLoaded', () => { const a = document.getElementById('app'); if (a) a.dataset.theme = t; });
})();
