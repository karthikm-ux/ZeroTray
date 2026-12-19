// Self-hosted, so the site's content security policy (fonts only from this site) still holds.
// The width-axis build: headings and the counter number use narrower widths of the same family.
import '@fontsource-variable/bricolage-grotesque/wdth.css';

// Season (data-theme) and light/dark (data-mode), for the website and the shop app alike. Each is a block in
// themes.css. public/boot.js applies the saved choice before the page is drawn, so there is no flash; this module
// keeps it in step afterwards. Defaults: winter, dark.
//
// The season is chosen here, not by visitors: SEASON is the one in use across the website and the shop app (change it
// by hand when the season turns, and the same line in public/boot.js). Visitors choose only light or dark.
export const SEASONS = ['winter', 'diwali', 'onam', 'monsoon', 'holi'];
export const SEASON = 'winter';
export const MODES = ['light', 'dark'];
// The dot colours in the switcher: each season's accent.
export const SWATCHES = { winter: '#38bdf8', diwali: '#f59e0b', onam: '#eab308', monsoon: '#2dd4bf', holi: '#f43f5e' };
const CANVAS = {
  light: { winter: '#f7f9fc', diwali: '#faf6f0', onam: '#faf9f5', monsoon: '#f4f8f8', holi: '#faf5f7' },
  dark: { winter: '#0b0d12', diwali: '#100e0c', onam: '#0b0f0d', monsoon: '#0b1012', holi: '#0e0b0d' },
};
const KEYS = { season: 'zerotray.season', mode: 'zerotray.mode' };
const LEGACY_KEY = 'zerotray.theme'; // light or dark, from before seasons
const EVENT = 'zerotray-theme';

const hasDocument = typeof document !== 'undefined';
const reducedMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

function read(key, allowed) {
  try {
    const value = localStorage.getItem(key);
    return allowed.includes(value) ? value : null;
  } catch {
    return null;
  }
}

function write(key, value) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Not remembered; the switch still happens.
  }
}

// Carry over a light/dark choice saved before seasons existed.
function migrate() {
  try {
    const old = localStorage.getItem(LEGACY_KEY);
    if (MODES.includes(old) && !localStorage.getItem(KEYS.mode)) localStorage.setItem(KEYS.mode, old);
    if (old !== null) localStorage.removeItem(LEGACY_KEY);
  } catch {
    // Nothing to carry over.
  }
}

export const currentSeason = () => SEASON;
export const currentMode = () => read(KEYS.mode, MODES) ?? 'dark';

function apply(season, mode) {
  const root = document.documentElement;
  root.dataset.theme = season;
  root.dataset.mode = mode;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', CANVAS[mode][season]);
  window.dispatchEvent(new CustomEvent(EVENT, { detail: { season, mode } }));
}

if (hasDocument) {
  migrate();
  apply(currentSeason(), currentMode());
  // Another tab or window changed it.
  window.addEventListener('storage', (e) => {
    if (e.key === KEYS.season || e.key === KEYS.mode) apply(currentSeason(), currentMode());
  });
}

// Calls back with { season, mode } whenever either changes. Returns the unsubscribe function.
export function onThemeChange(callback) {
  if (!hasDocument) return () => {};
  const handler = (e) => callback(e.detail);
  window.addEventListener(EVENT, handler);
  return () => window.removeEventListener(EVENT, handler);
}

// With `origin` (the button pressed), the change wipes in as a circle growing from that button, using the View
// Transitions API; browsers without it, and visitors who ask for reduced motion, get an instant switch.
function change(season, mode, origin) {
  const root = document.documentElement;
  if (root.dataset.theme === season && root.dataset.mode === mode) return;
  if (!origin || !document.startViewTransition || reducedMotion()) return apply(season, mode);
  const r = origin.getBoundingClientRect();
  const x = r.left + r.width / 2;
  const y = r.top + r.height / 2;
  const radius = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
  const transition = document.startViewTransition(() => apply(season, mode));
  transition.ready
    .then(() =>
      root.animate(
        { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`] },
        { duration: 650, easing: 'cubic-bezier(0.65, 0, 0.35, 1)', pseudoElement: '::view-transition-new(root)' },
      ),
    )
    .catch(() => {});
}

// Kept for a future season picker: with SEASON fixed in code, a visitor's choice is not used.
export function setSeason(season, origin) {
  if (!hasDocument || season !== SEASON) return;
  change(season, currentMode(), origin);
}

export function setMode(mode, origin) {
  if (!hasDocument || !MODES.includes(mode)) return;
  write(KEYS.mode, mode);
  change(currentSeason(), mode, origin);
}
