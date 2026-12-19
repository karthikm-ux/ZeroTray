// "Test recovery": the same sample ID card twice. On the left the number is blurred, as phone photo editors do; on
// the right it is painted solid black, as ZeroTray's shop screen draws a blacked-out area. A recovery slider (the
// button animates it) undoes the blur step by step, and the readout fills in the digits it can now read. Under each
// card a pixel loupe draws the real pixels under the number: the blur leaves many grey shades to work back from, the
// black box leaves one, #000000. The recovery runs by itself on a loop while on screen; dragging the slider takes
// over for a few seconds. It is a simulation of a light blur, and the card is an obvious specimen, not any
// real ID design.
import { useEffect, useRef, useState } from 'react';
import { useT } from '../../i18n/index.jsx';
import { useInView, useReducedMotion } from './prefs.js';

const SECRET = '4821 7730 2196';
const DIGITS = SECRET.replace(/\D/g, '').length;
const W = 92; // loupe width in pixels of the source
const H = 16;
const CELL = 3; // drawn size of one source pixel
const PAPER = 244;
const MAX_BLUR = 4;

// The number drawn small, then box-blurred by hand (so it looks the same in every browser). Returns the grey levels.
function pixels(mode, strength) {
  if (mode === 'black') return new Uint8ClampedArray(W * H);
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d');
  ctx.fillStyle = `rgb(${PAPER},${PAPER},${PAPER})`;
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#111';
  ctx.font = 'bold 11px ui-monospace, Consolas, monospace';
  ctx.textBaseline = 'middle';
  ctx.fillText(SECRET, 2, H / 2 + 1);
  const rgba = ctx.getImageData(0, 0, W, H).data;
  let g = new Float32Array(W * H);
  for (let i = 0; i < g.length; i++) g[i] = rgba[i * 4];
  const r = Math.round(MAX_BLUR * (1 - strength));
  for (let pass = 0; pass < 2 && r > 0; pass++) {
    const h = new Float32Array(g.length);
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        let sum = 0;
        let n = 0;
        for (let k = -r; k <= r; k++) {
          const xx = x + k;
          if (xx >= 0 && xx < W) {
            sum += g[y * W + xx];
            n++;
          }
        }
        h[y * W + x] = sum / n;
      }
    const v = new Float32Array(g.length);
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        let sum = 0;
        let n = 0;
        for (let k = -r; k <= r; k++) {
          const yy = y + k;
          if (yy >= 0 && yy < H) {
            sum += h[yy * W + x];
            n++;
          }
        }
        v[y * W + x] = sum / n;
      }
    g = v;
  }
  return Uint8ClampedArray.from(g);
}

function Loupe({ mode, strength, t }) {
  const ref = useRef(null);
  const [shades, setShades] = useState(null);
  useEffect(() => {
    const grey = pixels(mode, strength);
    const ctx = ref.current.getContext('2d');
    ctx.fillStyle = '#0b0c0f';
    ctx.fillRect(0, 0, W * CELL, H * CELL);
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        const v = grey[y * W + x];
        ctx.fillStyle = `rgb(${v},${v},${v})`;
        ctx.fillRect(x * CELL, y * CELL, CELL - 0.5, CELL - 0.5);
      }
    setShades(new Set(grey).size);
  }, [mode, strength]);
  return (
    <div className={`rv-loupe ${mode}`}>
      <p className="rv-loupe-title">{t('lp.rv.pixels')}</p>
      <canvas ref={ref} width={W * CELL} height={H * CELL} aria-hidden="true" />
      <p className="rv-loupe-note">{shades === null ? '' : shades > 1 ? t('lp.rv.shades', { n: shades }) : t('lp.rv.oneShade')}</p>
    </div>
  );
}

function SampleId({ mode, strength, t }) {
  const blur = mode === 'blur' ? `blur(${(0.5 + 5.5 * (1 - strength)).toFixed(2)}px)` : undefined;
  return (
    <div className={`rv-card ${mode}`}>
      <div className="rv-band">
        <span>{t('lp.rv.sampleId')}</span>
        <span className="rv-specimen">{t('lp.rv.specimen')}</span>
      </div>
      <div className="rv-card-body">
        <span className="rv-photo" aria-hidden="true" />
        <div className="rv-fields">
          <p className="rv-name">A. SAMPLE</p>
          <p className="rv-meta">DOB 01-01-2000 · M</p>
          <p className="rv-number">
            <span className="rv-secret" style={{ filter: blur }}>
              {SECRET}
            </span>
          </p>
        </div>
        <span className="rv-qr" aria-hidden="true" />
      </div>
    </div>
  );
}

// What the recovery can read: the blurred number fills in left to right as the blur comes off; the black box gives
// nothing at any strength.
function readout(mode, strength) {
  if (mode === 'black') return { text: SECRET.replace(/\d/g, '█'), n: 0 };
  const n = Math.min(DIGITS, Math.floor((Math.max(0, strength - 0.12) / 0.8) * DIGITS + 0.0001));
  let seen = 0;
  return { text: SECRET.replace(/\d/g, (d) => (seen++ < n ? d : '•')), n };
}

export default function RecoveryTest() {
  const t = useT();
  const reduced = useReducedMotion();
  const ref = useRef(null);
  const inView = useInView(ref);
  const [strength, setStrength] = useState(0);
  const [running, setRunning] = useState(false);
  const heldUntil = useRef(0);

  // The loop: wait, recover (the scan line sweeps), hold on the result, clear, and again. Reduced motion jumps
  // between the two ends instead of animating.
  useEffect(() => {
    if (!inView) return undefined;
    const WAIT = 1200;
    const RISE = reduced ? 0 : 1800;
    const HOLD = 2800;
    const FALL = reduced ? 0 : 500;
    const CYCLE = WAIT + RISE + HOLD + FALL;
    const start = performance.now();
    let raf = 0;
    const tick = (now) => {
      raf = requestAnimationFrame(tick);
      if (now < heldUntil.current) return;
      const p = (now - start) % CYCLE;
      let s = 0;
      if (p < WAIT) s = 0;
      else if (p < WAIT + RISE) s = 1 - Math.pow(1 - (p - WAIT) / RISE, 3);
      else if (p < WAIT + RISE + HOLD) s = 1;
      else s = 1 - (p - WAIT - RISE - HOLD) / FALL;
      setRunning(p >= WAIT && p < WAIT + RISE);
      setStrength((old) => (Math.abs(old - s) > 0.004 ? s : old));
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [inView, reduced]);

  return (
    <div ref={ref} className={`rv${running ? ' scanning' : ''}`}>
      <div className="rv-head">
        <h3>{t('lp.rv.title')}</h3>
        <p>{t('lp.rv.text')}</p>
      </div>
      <div className="rv-pair">
        {['blur', 'black'].map((mode) => {
          const r = readout(mode, strength);
          return (
            <figure key={mode} className={`rv-side ${mode}`}>
              <div className="rv-stage">
                <SampleId mode={mode} strength={strength} t={t} />
                <span className="rv-scan" aria-hidden="true" />
              </div>
              <Loupe mode={mode} strength={strength} t={t} />
              <p className={`rv-read${r.n === DIGITS ? ' full' : ''}`} aria-live="polite">
                <span className="rv-read-label">{t('lp.rv.recovered')}</span>
                <code>{r.text}</code>
                <span className="rv-read-n">{t('lp.rv.digits', { n: r.n, total: DIGITS })}</span>
              </p>
              <figcaption>
                <strong>{mode === 'blur' ? t('lp.rv.blurTitle') : t('lp.rv.blackTitle')}</strong>{' '}
                {mode === 'blur'
                  ? strength > 0.5
                    ? t('lp.rv.blurAfter')
                    : t('lp.rv.blurBefore')
                  : strength > 0.5
                    ? t('lp.rv.blackAfter')
                    : t('lp.rv.blackBefore')}
              </figcaption>
            </figure>
          );
        })}
      </div>
      <div className="rv-actions">
        <label className="rv-slider">
          <span>{t('lp.rv.strength')}</span>
          <input
            type="range"
            min="0"
            max="100"
            value={Math.round(strength * 100)}
            onChange={(e) => {
              heldUntil.current = performance.now() + 5000;
              setRunning(false);
              setStrength(Number(e.target.value) / 100);
            }}
          />
          <output>{Math.round(strength * 100)}%</output>
        </label>
      </div>
      <p className="rv-note">
        {t('lp.rv.sim')} {t('lp.rv.note')}
      </p>
    </div>
  );
}
