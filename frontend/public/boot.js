// Runs before the page is drawn (a classic script in <head>, allowed by the site's script-src 'self').
// index.html carries a pre-rendered copy of the landing page. On any other path, hide that copy until the app
// replaces it, so /send or /s never flashes the landing page. 'js' marks that the app is about to take over.
document.documentElement.classList.add('js');
if (location.pathname !== '/') document.documentElement.classList.add('not-home');
// The landing page always opens at the top: no jumping to a section from a #link left in the address, and no
// restoring where a reload left off.
if (location.pathname === '/') {
  try {
    history.scrollRestoration = 'manual';
    if (location.hash) history.replaceState(history.state, '', location.pathname + location.search);
  } catch (e) {}
}
// Season and light/dark (src/theme/theme.js): the season is fixed in code (winter for now, as SEASON in theme.js);
// light or dark is the visitor's saved choice, else dark. A light/dark choice
// saved before seasons existed (zerotray.theme) carries over.
(function () {
  var season = 'winter';
  var mode = 'dark';
  try {
    var old = localStorage.getItem('zerotray.theme');
    if ((old === 'light' || old === 'dark') && !localStorage.getItem('zerotray.mode')) localStorage.setItem('zerotray.mode', old);
    if (old !== null) localStorage.removeItem('zerotray.theme');
    var savedMode = localStorage.getItem('zerotray.mode');
    if (savedMode === 'light' || savedMode === 'dark') mode = savedMode;
  } catch (e) {}
  document.documentElement.dataset.theme = season;
  document.documentElement.dataset.mode = mode;
})();
