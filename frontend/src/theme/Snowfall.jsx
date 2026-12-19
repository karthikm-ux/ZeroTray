// A light snowfall for the Winter season, on every page of the website and in the shop app. One canvas that never
// takes the pointer, so every click and selection goes through. Flakes near the pointer scatter away from it in every
// direction and pick up some of its motion, then drift back into the fall. Dark mode shows soft round flakes; light
// mode shows six-armed snowflakes that slowly turn as they fall. Off for other seasons and for reduced motion.
//
// layer="front": over the page but under the nav (the landing page), sparse so text stays readable.
// layer="back": behind the page's content, between its background and its cards (the customer pages and the shop
// app), so it never covers a document, a form or the QR code.
import { useEffect, useRef, useState } from 'react';
import './snow.css';
import { currentSeason, onThemeChange } from './theme.js';

const RADIUS = 130; // how far the pointer reaches
// Screen area (px²) per flake, and the most flakes, for each layer.
const DENSITY = { front: [20000, 95], back: [13000, 140] };

function makeFlake(w, h, anywhere) {
  const depth = Math.random(); // 0 far (small, slow, faint) to 1 near
  return {
    x: Math.random() * w,
    y: anywhere ? Math.random() * h : -10 - Math.random() * 40,
    r: 0.8 + depth * 2,
    fall: 0.25 + depth * 0.75,
    alpha: 0.35 + depth * 0.45,
    vx: 0,
    vy: 0,
    sway: 0.2 + Math.random() * 0.5,
    phase: Math.random() * Math.PI * 2,
    rot: Math.random() * Math.PI,
    spin: (Math.random() - 0.5) * 0.02,
  };
}

// A six-armed snowflake with a pair of side branches on each arm, drawn once into a small image and reused.
const SPRITE = 48;
function snowflake(rgb) {
  const c = document.createElement('canvas');
  c.width = c.height = SPRITE;
  const g = c.getContext('2d');
  const mid = SPRITE / 2;
  const arm = SPRITE * 0.44;
  g.strokeStyle = `rgb(${rgb})`;
  g.lineCap = 'round';
  g.lineWidth = SPRITE * 0.055;
  g.translate(mid, mid);
  for (let k = 0; k < 6; k++) {
    g.beginPath();
    g.moveTo(0, 0);
    g.lineTo(0, -arm);
    for (const [at, len] of [
      [0.45, 0.3],
      [0.72, 0.2],
    ]) {
      g.moveTo(0, -arm * at);
      g.lineTo(-arm * len, -arm * (at + len * 0.75));
      g.moveTo(0, -arm * at);
      g.lineTo(arm * len, -arm * (at + len * 0.75));
    }
    g.stroke();
    g.rotate(Math.PI / 3);
  }
  return c;
}

function useReducedMotion() {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const mq = matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setReduced(mq.matches);
    update();
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, []);
  return reduced;
}

export default function Snowfall({ layer = 'back' }) {
  const reduced = useReducedMotion();
  const [season, setSeason] = useState(null);
  const ref = useRef(null);

  useEffect(() => {
    setSeason(currentSeason());
    return onThemeChange(({ season: s }) => setSeason(s));
  }, []);

  const on = season === 'winter' && !reduced;

  // The back layer lifts the page's content above the snow while it shows.
  useEffect(() => {
    if (!on || layer !== 'back') return undefined;
    document.body.classList.add('snow-back');
    return () => document.body.classList.remove('snow-back');
  }, [on, layer]);

  useEffect(() => {
    if (!on) return undefined;
    const canvas = ref.current;
    const ctx = canvas.getContext('2d');
    let w = 0;
    let h = 0;
    let flakes = [];
    const pointer = { x: -9999, y: -9999, vx: 0, vy: 0, at: 0 };

    const resize = () => {
      const dpr = Math.min(2, devicePixelRatio || 1);
      w = innerWidth;
      h = innerHeight;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const [per, most] = DENSITY[layer] ?? DENSITY.back;
      const want = Math.min(most, Math.round((w * h) / per));
      while (flakes.length < want) flakes.push(makeFlake(w, h, true));
      flakes.length = want;
    };
    const move = (e) => {
      const now = performance.now();
      const dt = Math.max(16, now - pointer.at);
      if (pointer.at) {
        // Smoothed pointer speed, in px per frame.
        pointer.vx = pointer.vx * 0.6 + ((e.clientX - pointer.x) / dt) * 16 * 0.4;
        pointer.vy = pointer.vy * 0.6 + ((e.clientY - pointer.y) / dt) * 16 * 0.4;
      }
      pointer.x = e.clientX;
      pointer.y = e.clientY;
      pointer.at = now;
    };
    const leave = () => {
      pointer.x = pointer.y = -9999;
      pointer.at = 0;
    };

    // Flake colour from the mode: white on dark, a soft winter blue-grey on light.
    let tint = '255,255,255';
    let light = false;
    const sprite = snowflake('125,150,190');
    const readTint = () => {
      light = document.documentElement.dataset.mode === 'light';
      tint = light ? '125,150,190' : '255,255,255';
    };
    readTint();
    const stopTheme = onThemeChange(readTint);

    let raf = 0;
    let t = 0;
    const frame = () => {
      raf = requestAnimationFrame(frame);
      t += 0.016;
      pointer.vx *= 0.92;
      pointer.vy *= 0.92;
      ctx.clearRect(0, 0, w, h);
      for (const f of flakes) {
        const dx = f.x - pointer.x;
        const dy = f.y - pointer.y;
        const d = Math.hypot(dx, dy);
        if (d < RADIUS && d > 0.1) {
          const near = 1 - d / RADIUS;
          const push = near * near * 1.6;
          f.vx += (dx / d) * push + pointer.vx * near * 0.06;
          f.vy += (dy / d) * push + pointer.vy * near * 0.06;
        }
        f.vx *= 0.94;
        f.vy += (0 - f.vy) * 0.04;
        f.x += f.vx + Math.sin(t * f.sway + f.phase) * 0.35;
        f.y += f.fall + f.vy;
        if (f.y > h + 10 || f.x < -20 || f.x > w + 20) Object.assign(f, makeFlake(w, h, false));
        if (f.y < -60) f.y = -60;
        if (light) {
          // Snowflakes: 8–17 px across, turning slowly.
          f.rot += f.spin;
          const size = 4 + f.r * 4.6;
          ctx.save();
          ctx.translate(f.x, f.y);
          ctx.rotate(f.rot);
          ctx.globalAlpha = Math.min(1, f.alpha + 0.15);
          ctx.drawImage(sprite, -size / 2, -size / 2, size, size);
          ctx.restore();
        } else {
          ctx.beginPath();
          ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
          ctx.fillStyle = `rgba(${tint},${f.alpha})`;
          ctx.fill();
        }
      }
    };

    resize();
    addEventListener('resize', resize);
    addEventListener('pointermove', move, { passive: true });
    document.addEventListener('pointerleave', leave);
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      stopTheme();
      removeEventListener('resize', resize);
      removeEventListener('pointermove', move);
      document.removeEventListener('pointerleave', leave);
    };
  }, [on, layer]);

  return on ? <canvas ref={ref} className={`snow snow-${layer}`} aria-hidden="true" /> : null;
}
