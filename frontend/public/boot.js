// Runs before the page is drawn (a classic script in <head>, allowed by the site's script-src 'self').
// index.html carries a pre-rendered copy of the landing page. On any other path, hide that copy until the app
// replaces it, so /send or /s never flashes the landing page. 'js' marks that the app is about to take over.
document.documentElement.classList.add('js');
if (location.pathname !== '/') document.documentElement.classList.add('not-home');
// Light or dark (src/theme/theme.js): the visitor's saved choice, else their device's setting.
try {
  var theme = localStorage.getItem('zerotray.theme');
  if (theme !== 'light' && theme !== 'dark') theme = matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  document.documentElement.dataset.theme = theme;
} catch (e) {
  document.documentElement.dataset.theme = 'light';
}
