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
// The opening (logo and name, public/intro.css) plays once per visit, on the landing page only, and never for
// visitors who ask for reduced motion. A tap, click, key or scroll cuts it short; it removes itself when done.
if (location.pathname === '/') {
  (function () {
    var html = document.documentElement;
    try {
      if (matchMedia('(prefers-reduced-motion: reduce)').matches || sessionStorage.getItem('zerotray.intro')) return;
      sessionStorage.setItem('zerotray.intro', '1');
    } catch (e) {
      return;
    }
    html.classList.add('intro');
    var events = ['pointerdown', 'keydown', 'wheel', 'touchstart'];
    function skip() {
      html.classList.add('intro-skip');
      events.forEach(function (name) {
        removeEventListener(name, skip, true);
      });
    }
    function end() {
      skip();
      html.classList.remove('intro', 'intro-skip');
      var el = document.getElementById('zt-intro');
      if (el) el.remove();
    }
    events.forEach(function (name) {
      addEventListener(name, skip, { capture: true, passive: true });
    });
    document.addEventListener('animationend', function (e) {
      if (/^zt-intro-(out|skip)$/.test(e.animationName) && e.target.id === 'zt-intro') end();
    });
    setTimeout(end, 4000);
  })();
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
