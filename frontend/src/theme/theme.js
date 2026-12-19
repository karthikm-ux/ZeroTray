// Self-hosted, so the site's content security policy (fonts only from this site) still holds.
// The width-axis build: headings and the counter number use narrower widths of the same family.
import '@fontsource-variable/bricolage-grotesque/wdth.css';

// Light or dark, for the whole website. Each is a [data-theme='…'] block in themes.css. public/boot.js applies the
// same choice before the page is drawn, so there is no flash; this module keeps it in step afterwards.
export const THEMES = ['light', 'dark'];
const STORAGE_KEY = 'zerotray.theme';
const META_COLOURS = { light: '#f5f6f3', dark: '#0d0f26' };

const hasDocument = typeof document !== 'undefined';
const systemDark = () => typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: dark)').matches;
const reducedMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

function saved() {
  try {
    const value = localStorage.getItem(STORAGE_KEY);
    return THEMES.includes(value) ? value : null;
  } catch {
    return null;
  }
}

// The visitor's choice, or their device's setting when they haven't chosen.
export function currentTheme() {
  return saved() ?? (systemDark() ? 'dark' : 'light');
}

function apply(name) {
  document.documentElement.dataset.theme = name;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', META_COLOURS[name]);
}

if (hasDocument) {
  apply(currentTheme());
  // Follow the device's setting until the visitor picks one themselves.
  if (typeof matchMedia === 'function') {
    matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', () => {
      if (!saved()) apply(currentTheme());
    });
  }
}

// Switches the theme and remembers it. With `origin` (the button pressed), the new theme wipes in as a circle growing
// from that button, using the View Transitions API; browsers without it, and visitors who ask for reduced motion, get
// an instant switch.
export function setTheme(name, origin) {
  if (!hasDocument || !THEMES.includes(name)) return;
  try {
    localStorage.setItem(STORAGE_KEY, name);
  } catch {
    // Not remembered; the switch still happens.
  }
  if (document.documentElement.dataset.theme === name) return;
  if (!origin || !document.startViewTransition || reducedMotion()) return apply(name);
  const r = origin.getBoundingClientRect();
  const x = r.left + r.width / 2;
  const y = r.top + r.height / 2;
  const radius = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
  const transition = document.startViewTransition(() => apply(name));
  transition.ready
    .then(() =>
      document.documentElement.animate(
        { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`] },
        { duration: 650, easing: 'cubic-bezier(0.65, 0, 0.35, 1)', pseudoElement: '::view-transition-new(root)' },
      ),
    )
    .catch(() => {});
}
