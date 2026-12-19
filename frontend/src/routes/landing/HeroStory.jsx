// Hero: one ZeroTray job, start to finish, filmed on a dark desk. A camera pans and zooms across one "world"
// holding the shop's PC, the customer's phone and the shop's printer. Each screen mirrors the real app:
// the customer page (connect, choose, black out, send) and the shop app (queue, accept, safe preview, print, shred).
// One clock drives everything, so the step dots jump to any scene; it keeps playing under the pointer.
// Sounds are synthesized (sfx.js) and play only after the visitor turns them on.
import { motion } from 'motion/react';
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { useT } from '../../i18n/index.jsx';
import { useInView, useMedia, useReducedMotion } from './prefs.js';
import { armSound, enableSound, onSoundState, play, soundRunning } from './sfx.js';

// Scene lengths in ms, and the sounds each cues as [sound, ms into the scene].
const KEYS = Array.from({ length: 12 }, (_, i) => ['key', 2160 + i * 75]);
const SCENES = [
  {
    ms: 2900,
    sounds: [
      ['cam', 150],
      ['chirp', 1300],
      ['pop', 1650],
      ['cam', 2050],
    ],
  },
  {
    ms: 2800,
    sounds: [
      ['cam', 0],
      ['sheet', 150],
      ['tap', 850],
      ['scan', 1250],
      ['found', 2100],
    ],
  },
  { ms: 3100, sounds: [['tap', 200], ['thud', 1500], ['thud', 1650], ['thud', 1800], ['sheet', 2000], ...KEYS] },
  {
    ms: 2300,
    sounds: [
      ['cam', 0],
      ['tap', 250],
      ['encrypt', 400],
      ['zap', 1200],
      ['pop', 1350],
    ],
  },
  {
    ms: 4800,
    sounds: [
      ['cam', 0],
      ['ding', 200],
      ['click', 1250],
      ['load', 1450],
      ['reveal', 2700],
      ['click', 3350],
      ['pop', 3500],
      ['click', 4150],
    ],
  },
  {
    ms: 4300,
    sounds: [
      ['cam', 0],
      ['motor', 300],
      ['whoosh', 450],
      ['reveal', 2650],
    ],
  },
  {
    ms: 2600,
    sounds: [
      ['cam', 0],
      ['shred', 200],
      ['tick', 1200],
      ['tick', 1450],
      ['tick', 1700],
    ],
  },
  {
    ms: 3600,
    sounds: [
      ['cam', 0],
      ['notify', 350],
      ['tick', 900],
      ['tick', 1150],
      ['safe', 1700],
    ],
  },
];
const LOOP_STARTS = SCENES.map((_, i) => SCENES.slice(0, i).reduce((n, s) => n + s.ms, 0));

// Camera shots: [centre x, centre y, width shown] in world em, for wide stages and for phones, plus a tilt.
// tilt is [rotateX, rotateY] in degrees: a negative X looks down onto tops, a negative Y shows right sides.
const SHOTS = [
  { wide: [95, 48, 190], narrow: [84, 50, 160], tilt: [-7, -9] },
  { wide: [184, 50, 136], narrow: [165, 53, 56], tilt: [-3, 10] },
  { wide: [182, 50, 124], narrow: [165, 53, 52], tilt: [-3, 7] },
  { wide: [110, 48, 200], narrow: [92, 50, 182], tilt: [-8, 4] },
  { wide: [62, 40, 148], narrow: [62, 42, 116], tilt: [-3, -6] },
  { wide: [294, 42, 178], narrow: [294, 44, 112], tilt: [-18, -12] },
  { wide: [62, 40, 148], narrow: [62, 42, 116], tilt: [-3, 5] },
  { wide: [184, 50, 132], narrow: [165, 53, 56], tilt: [-3, -9] },
];
// The stage is 160 em across; ar is its height over its width. The world is drawn k times larger than the
// stage em and only ever scaled down, so text stays sharp under the 3D tilt (the browser won't redraw a
// tilted layer at a bigger size, it would only enlarge the pixels).
const camera = ([cx, cy, w], ar, k) => {
  const s = 160 / w;
  return { x: `${(80 - cx * s) / k}em`, y: `${(80 * ar - cy * s) / k}em`, scale: s / k };
};

// The phone stands on the desk beside the PC (its bottom edge at y 84, just above the desk at 85). To scan, it
// lifts off and glides forward in front of the PC's QR, then goes back to its spot.
const REST = { x: '150em', y: '22em', z: '0em', rotateX: 0, rotateY: 0 };
const SCAN = { x: '19em', y: '8em', z: '18em', rotateX: 3, rotateY: -12 };
const phonePose = (scene, ms) => (scene === 0 && ms >= 150 && ms < 2050 ? SCAN : REST);
const EASE = [0.65, 0, 0.3, 1];

// The pointer and the finger: waypoints of { at ms, x, y, show, dur ms } and the moments they press.
const CURSOR = [
  { at: 0, x: 104, y: 60, show: false, dur: 0 },
  { at: 300, x: 88, y: 19, show: true, dur: 850 },
  { at: 1600, x: 70, y: 38, show: true, dur: 700 },
  { at: 2800, x: 16, y: 52.2, show: true, dur: 500 },
  { at: 3650, x: 66, y: 50.8, show: true, dur: 450 },
];
const CURSOR_PRESS = [1250, 3350, 4150];
const TOUCH = {
  1: [
    { at: 0, x: 22, y: 60, show: false, dur: 0 },
    { at: 450, x: 13.8, y: 40.3, show: true, dur: 400 },
    { at: 1100, x: 13.8, y: 40.3, show: false, dur: 200 },
  ],
  2: [
    { at: 0, x: 12, y: 60, show: false, dur: 0 },
    { at: 60, x: 8.7, y: 52.2, show: true, dur: 300 },
    { at: 400, x: 4.5, y: 22.5, show: true, dur: 250 },
    { at: 650, x: 10.5, y: 30, show: true, dur: 600 },
    { at: 1300, x: 10.5, y: 30, show: false, dur: 200 },
  ],
  3: [
    { at: 0, x: 18, y: 60, show: false, dur: 0 },
    { at: 50, x: 13.8, y: 55.2, show: true, dur: 250 },
    { at: 450, x: 13.8, y: 55.2, show: false, dur: 200 },
  ],
};
const TOUCH_PRESS = { 1: [850], 2: [200, 650], 3: [250] };

function waypoint(points, t) {
  let cur = points[0];
  for (const p of points) if (t >= p.at) cur = p;
  // A transform, not left/top, so the browser moves it without re-laying out the page.
  return {
    transform: `translate(${cur.x}em, ${cur.y}em)`,
    opacity: cur.show ? 1 : 0,
    transition: `transform ${cur.dur}ms cubic-bezier(.45,0,.2,1), opacity 200ms`,
  };
}
const pressing = (list = [], t) => list.some((at) => t >= at && t < at + 200);
const unit = (v) => (typeof v === 'number' ? `${v}px` : v);
// scale3d, not scale, so depth (translateZ) shrinks with the camera like everything else.
const worldTransform = ({ x = 0, y = 0, scale = 1 }) => `translate3d(${unit(x)}, ${unit(y)}, 0) scale3d(${scale}, ${scale}, ${scale})`;

// Soft out-of-focus lights far behind the desk; they shift against the camera tilt, which sells the depth.
const BOKEH = [
  [8, 18, 160, 0],
  [22, 62, 90, 1],
  [41, 12, 120, 2],
  [58, 40, 70, 0],
  [73, 16, 140, 1],
  [88, 55, 100, 2],
  [95, 22, 60, 0],
];

// A fixed, QR-looking pattern (21 × 21 modules with the three finder squares).
function qrPath(seed) {
  let s = seed;
  const rand = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const finder = (x, y) => (x < 7 && y < 7) || (x > 13 && y < 7) || (x < 7 && y > 13);
  let d = '';
  for (let y = 0; y < 21; y++) for (let x = 0; x < 21; x++) if (!finder(x, y) && rand() > 0.52) d += `M${x} ${y}h1v1h-1z`;
  for (const [fx, fy] of [
    [0, 0],
    [14, 0],
    [0, 14],
  ])
    d += `M${fx} ${fy}h7v7h-7zM${fx + 1} ${fy + 1}v5h5v-5zM${fx + 2} ${fy + 2}h3v3h-3z`;
  return d;
}
const Qr = ({ d, className }) => (
  <svg viewBox="-1 -1 23 23" className={className}>
    <path d={d} />
  </svg>
);

const HEX = Array.from({ length: 14 }, (_, r) =>
  Array.from({ length: 6 }, (_, c) => ((r * 7919 + c * 104729) % 65536).toString(16).padStart(4, '0')).join(' '),
).join('\n');

// The admit card, drawn the same way on the phone, the shop's screen and paper. Boxes: found (dashed
// suggestions), drawn (the box the customer drags), solid (blacked out).
const Doc = memo(function Doc({ found, drawn, solid, wm, shopWm, labels, scan, className = '' }) {
  const box = (kind) => <i className={`box${found ? ' on' : ''}${solid ? ' solid' : ''}`} data-kind={labels?.[kind]} />;
  return (
    <div className={`doc ${className}`}>
      <span className="d-head" />
      <span className="d-sub" />
      <span className="d-photo">
        <i className="d-face" />
        <i className={`box manual${drawn ? ' on' : ''}${solid ? ' solid' : ''}`} data-kind={labels?.manual} />
      </span>
      <span className="d-line" style={{ left: '9.5em', top: '7em', width: '10em' }} />
      <span className="d-line" style={{ left: '9.5em', top: '8.8em', width: '8em' }} />
      <span className="d-line" style={{ left: '9.5em', top: '10.6em', width: '6em' }} />
      <span className="d-label" style={{ top: '19.5em' }}>
        Roll no.
      </span>
      <span className="d-field" style={{ top: '15.6em' }}>
        <span className="txt">4821 7730 1956</span>
        {box('id')}
      </span>
      <span className="d-label" style={{ top: '25.1em' }}>
        Phone
      </span>
      <span className="d-field" style={{ top: '19.8em' }}>
        <span className="txt">98765 43210</span>
        {box('phone')}
      </span>
      <span className="d-line" style={{ left: '2em', top: '23.8em', width: '18.6em' }} />
      <span className="d-line" style={{ left: '2em', top: '25.4em', width: '15em' }} />
      <span className="d-line" style={{ left: '2em', top: '27em', width: '10em' }} />
      {shopWm && <span className="d-shopwm">{shopWm}</span>}
      {wm && <span className="d-wm">{wm}</span>}
      {scan && <span className="d-scan" />}
    </div>
  );
});

function SoundIcon({ on }) {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
      <path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor" />
      {on ? (
        <path d="M16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      ) : (
        <path d="M16 9l5 6M21 9l-5 6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      )}
    </svg>
  );
}

export default function HeroStory({ onCue }) {
  const t = useT();
  const ref = useRef(null);
  const inView = useInView(ref);
  const reduced = useReducedMotion();
  const narrow = useMedia('(max-width: 640px)');
  // Sound is on unless the visitor turned it off before (remembered on this device).
  const [sound, setSound] = useState(() => {
    try {
      return localStorage.getItem('zerotray.sound') !== 'off';
    } catch {
      return true;
    }
  });
  const [{ scene, t: ms }, setClock] = useState({ scene: 0, t: 0 });
  const clock = useRef({ scene: 0, elapsed: 0, shown: 0 });
  const soundRef = useRef(false);
  soundRef.current = sound;
  const qrA = useMemo(() => qrPath(7), []);
  const qrB = useMemo(() => qrPath(31), []);
  const playing = inView && !reduced;

  // One clock for the whole story, redrawing in 100 ms steps (the motion itself is CSS transitions, so this stays
  // smooth while halving React work); it stops while paused or off screen. Sounds use the exact time.
  useEffect(() => {
    if (!playing) return undefined;
    let raf;
    let last = performance.now();
    const tick = (now) => {
      const c = clock.current;
      const dt = Math.min(now - last, 100);
      last = now;
      const prev = c.elapsed;
      const next = prev + dt;
      if (soundRef.current) for (const [name, at] of SCENES[c.scene].sounds) if (prev < at && next >= at) play(name);
      let changed = false;
      if (next >= SCENES[c.scene].ms) {
        c.scene = (c.scene + 1) % SCENES.length;
        c.elapsed = 0;
        changed = true;
      } else c.elapsed = next;
      const shown = Math.floor(c.elapsed / 100) * 100;
      if (changed || shown !== c.shown) {
        c.shown = shown;
        setClock({ scene: c.scene, t: shown });
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing]);

  // With reduced motion, each scene is shown as its finished frame.
  useEffect(() => {
    if (reduced) setClock(({ scene: s }) => ({ scene: s, t: SCENES[s].ms }));
  }, [reduced]);

  const go = (i) => {
    clock.current = { scene: i, elapsed: 0, shown: 0 };
    setClock({ scene: i, t: reduced ? SCENES[i].ms : 0 });
  };

  useEffect(() => {
    onCue?.(scene === SCENES.length - 1);
  }, [scene, onCue]);

  // heard: audio is actually playing, not just switched on and waiting for the visitor's first tap.
  const [heard, setHeard] = useState(soundRunning);
  useEffect(() => onSoundState(setHeard), []);
  useEffect(() => {
    if (!sound) return undefined;
    enableSound(); // plays at once where the browser allows it
    return armSound(); // otherwise on the first tap, click or key press anywhere
  }, [sound]);

  const toggleSound = () => {
    // Shown as on but not heard yet (no interaction so far): this click starts it rather than turning it off.
    if (sound && !heard) {
      enableSound();
      return;
    }
    if (!sound && !enableSound()) return;
    const next = !sound;
    setSound(next);
    try {
      localStorage.setItem('zerotray.sound', next ? 'on' : 'off');
    } catch {
      /* private mode: the choice lasts for this visit only */
    }
  };

  // p(s, at): the story has reached scene s, at ms into it.
  const p = (s, at = 0) => scene > s || (scene === s && ms >= at);
  const loopMs = LOOP_STARTS[scene] + ms;
  const shop = t('lp.story.shop');
  const wm = t('lp.story.watermark');
  const shopWm = 'shop 4471 · #42 · 14:32';
  const labels = useMemo(() => ({ id: t('lp.story.kindId'), phone: t('region.kind.Phone'), manual: t('region.kind.Manual') }), [t]);
  const names = SCENES.map((_, i) => t(`lp.story.s${i}`));
  const pose = phonePose(scene, ms);
  const away = pose === SCAN;
  const shot = SHOTS[scene];
  const k = narrow ? 3.2 : 1.4;
  // An eased glide rather than a spring: no wobble when the camera settles.
  const spring = reduced ? { duration: 0 } : { duration: 1.2, ease: EASE };
  const glide = reduced ? { duration: 0 } : { duration: 0.95, ease: [0.55, 0, 0.25, 1] };
  const qrSeconds = loopMs < 2300 ? 12 : Math.max(1, 30 - Math.floor((loopMs - 2300) / 1000));
  const left = 179 - Math.floor(Math.max(0, loopMs - LOOP_STARTS[4] - 1400) / 1000);
  const printing = scene === 5 && ms >= 300 && ms < 2500;
  const sideLabel = !p(4, 1900)
    ? t('lp.story.fetching')
    : !p(4, 2600)
      ? t('lp.story.decrypting')
      : !p(4, 4300)
        ? t('lp.story.print')
        : t('lp.story.printing');

  return (
    <div className="story" ref={ref}>
      <div className="story-stage" data-scene={scene} data-paused={!playing || undefined}>
        <p className="sr-only">{t('lp.story.alt')}</p>
        <motion.div
          className="tilt-layer"
          aria-hidden="true"
          initial={false}
          animate={{ rotateX: reduced ? 0 : shot.tilt[0] * (narrow ? 0.6 : 1), rotateY: reduced ? 0 : shot.tilt[1] * (narrow ? 0.4 : 1) }}
          transition={spring}
          style={{ transformPerspective: 1500 }}
        >
          <div className="bokeh">
            {BOKEH.map(([x, y, size, hue], i) => (
              <i key={i} className={`b${hue}`} style={{ left: `${x}%`, top: `${y}%`, width: size, height: size, animationDelay: `${i * -1.7}s` }} />
            ))}
          </div>
          <motion.div
            className="world"
            initial={false}
            animate={camera(narrow ? shot.narrow : shot.wide, narrow ? 1.25 : 0.5, k)}
            transition={spring}
            transformTemplate={worldTransform}
            style={{ originX: 0, originY: 0, '--k': k }}
          >
            {/* The desk: a floor plane from 40 em behind the devices to 30 em in front, with their shadows on it. */}
            <div className="desk">
              <span className="shadow" style={{ left: '128em', top: '30em', width: '110em', height: '20em' }} />
              <span className={`shadow ph-shadow${away ? ' away' : ''}`} style={{ left: '264em', top: '36em', width: '40em', height: '10em' }} />
              <span className="shadow" style={{ left: '364em', top: '4em', width: '100em', height: '52em' }} />
            </div>

            {/* The shop's PC, running the ZeroTray shop app */}
            <div className="pc">
              <span className="pc-back" />
              <span className="pc-edge r" />
              <span className="pc-edge l" />
              <span className="pc-edge t" />
              <span className="pc-neck" />
              <span className="pc-foot-top" />
              <span className="pc-foot" />
              <div className="pc-screen">
                <div className="pc-ui">
                  <div className="ui-bar">
                    <span className="logo" />
                    <b>ZeroTray</b>
                    <span className="ui-shop">{shop}</span>
                    <span className="online">{t('lp.story.online')}</span>
                  </div>

                  <div className={`home${p(4, 1400) ? ' gone' : ''}`}>
                    <section className="qr-card">
                      <div className={`qr-flip${p(0, 2300) ? ' new' : ''}`}>
                        <Qr d={qrA} className="qr a" />
                        <Qr d={qrB} className="qr b" />
                        {scene === 0 && ms < 1300 && <span className="qr-laser" />}
                      </div>
                      <b className="qr-shop">{shop}</b>
                      <span className="qr-tag">{p(0, 2300) ? 'K7Q-58M' : 'K7Q-42X'}</span>
                      <span className="qr-hint">{t('lp.story.newCode', { s: qrSeconds })}</span>
                    </section>
                    <section className="queue">
                      <h4>{t('lp.story.queue')}</h4>
                      <p className={`empty${p(4, 150) ? ' gone' : ''}`}>{t('lp.story.noJobs')}</p>
                      <article className={`job${p(4, 150) ? ' on' : ''}`}>
                        <b className="tag">#42</b>
                        <span className="job-meta">{t('lp.story.jobMeta')}</span>
                        <span className={`btn accept${scene === 4 && pressing([1250], ms) ? ' down' : ''}`}>{t('lp.story.accept')}</span>
                        <span className="btn reject">{t('lp.story.reject')}</span>
                      </article>
                    </section>
                  </div>

                  <div className={`sess${p(4, 1400) ? ' on' : ''}`}>
                    <aside className="sess-side">
                      <b className="tag">#42</b>
                      <span className="countdown">
                        {Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')}
                      </span>
                      <ul className="badges">
                        <li>{t('lp.story.b1')}</li>
                        <li>A4 · B&amp;W</li>
                        <li className="strong">{t('lp.story.b2')}</li>
                        <li>{t('lp.story.safePreview')}</li>
                        <li>{wm}</li>
                      </ul>
                      <span className={`btn big${p(4, 2600) && !p(4, 4300) ? ' ready' : ''}${scene === 4 && pressing([3350], ms) ? ' down' : ''}`}>
                        {sideLabel}
                      </span>
                    </aside>
                    <div className="sess-screen">
                      <div className={`loading${p(4, 1450) && !p(4, 2500) ? ' on' : ''}`}>
                        <span className="bar">
                          <i />
                        </span>
                        <small>{!p(4, 1900) ? t('lp.story.fetching') : t('lp.story.decrypting')}</small>
                      </div>
                      {p(4, 2200) && !p(6, 200) && (
                        <div className={`screen-page${p(4, 2700) ? ' sharp' : ''}`}>
                          <Doc solid wm={wm} shopWm={shopWm} />
                        </div>
                      )}
                      {p(6, 200) && (
                        <div className="strips">
                          {Array.from({ length: 9 }, (_, i) => (
                            <span key={i} style={{ '--i': i, clipPath: `inset(0 ${100 - (i + 1) * (100 / 9)}% 0 ${i * (100 / 9)}%)` }}>
                              <Doc solid wm={wm} shopWm={shopWm} />
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className={`toast${p(4, 200) && !p(4, 2300) ? ' on' : ''}`}>
                    <span className="bell">
                      <svg viewBox="0 0 24 24">
                        <path d="M12 3a6 6 0 0 0-6 6v4l-2 3h16l-2-3V9a6 6 0 0 0-6-6zM10 18a2 2 0 0 0 4 0" />
                      </svg>
                    </span>
                    <span>
                      <b>{t('lp.story.toastTitle', { n: 42 })}</b>
                      <small>{t('lp.story.jobMeta')}</small>
                    </span>
                  </div>
                  {scene === 4 && ms >= 200 && ms < 1500 && <span className="ripple" />}

                  <div className={`modal${p(4, 3500) && !p(4, 4350) ? ' on' : ''}`}>
                    <b className="m-title">{t('lp.story.print')}</b>
                    <div className="locked">
                      <span>
                        <small>{t('lp.story.copiesLocked')}</small>
                        <b>1</b>
                      </span>
                      <span>
                        <small>{t('lp.story.pagesLocked')}</small>
                        <b>1</b>
                      </span>
                    </div>
                    <small className="m-label">{t('lp.story.printer')}</small>
                    <span className="opt sel">
                      <i />
                      {t('lp.story.laser')}
                      <em>{t('lp.story.ready')}</em>
                    </span>
                    <span className="opt off">
                      <i />
                      <s>Microsoft Print to PDF</s>
                      <em>{t('lp.story.blocked')}</em>
                    </span>
                    <span className="btn ghost m-cancel">{t('lp.story.cancel')}</span>
                    <span className={`btn m-print${scene === 4 && pressing([4150], ms) ? ' down' : ''}`}>{t('lp.story.print')}</span>
                  </div>

                  <div className={`wiped${p(6, 900) ? ' on' : ''}`}>
                    <b className="w-title">{t('lp.story.shredded')}</b>
                    <ul>
                      <li className={p(6, 1200) ? 'on' : ''}>{t('lp.story.w1')}</li>
                      <li className={p(6, 1450) ? 'on' : ''}>{t('lp.story.w2')}</li>
                      <li className={p(6, 1700) ? 'on' : ''}>{t('lp.story.w3')}</li>
                    </ul>
                  </div>

                  {scene === 4 && (
                    <span className={`cursor${pressing(CURSOR_PRESS, ms) ? ' down' : ''}`} style={waypoint(CURSOR, ms)}>
                      <svg viewBox="0 0 16 22">
                        <path d="M1 1v17l4.5-4 3 6.5 3-1.4-3-6.4H15z" />
                      </svg>
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* The customer's phone, on the ZeroTray web page */}
            <motion.div className="phone" initial={false} animate={pose} transition={glide} style={{ transformStyle: 'preserve-3d' }}>
              <span className="ph-back" />
              <span className="ph-edge r" />
              <span className="ph-edge l" />
              <div className="ph-front">
                <span className="notch" />
                <div className="ph-screen">
                  <div className={`cam${scene === 0 ? ' on' : ''}`}>
                    <div className={`cam-view${p(0, 1250) ? ' locked' : ''}`}>
                      <Qr d={qrA} className="cam-qr" />
                      {!p(0, 1250) && <span className="cam-laser" />}
                      <span className="br tl" />
                      <span className="br tr" />
                      <span className="br bl" />
                      <span className="br brr" />
                    </div>
                    <p className="cam-hint">{t('lp.story.pointAt')}</p>
                    <div className={`connected${scene === 0 && p(0, 1600) ? ' on' : ''}`}>
                      <span className="ok">✓</span>
                      {t('lp.story.connected', { shop, n: 42 })}
                    </div>
                  </div>

                  <div className={`app${scene >= 1 ? ' on' : ''}`}>
                    <div className="app-head">
                      <span className="logo" />
                      <b>ZeroTray</b>
                      <small>{shop}</small>
                    </div>
                    <ol className="steps">
                      <li className="done">{t('flow.connect')}</li>
                      <li className={scene >= 3 ? 'done' : 'cur'}>{t('flow.prepare')}</li>
                      <li className={scene >= 4 ? 'done' : scene === 3 ? 'cur' : ''}>{t('flow.send')}</li>
                    </ol>

                    <span className={`choose${p(1, 1150) ? ' gone' : ''}`}>{t('form.choose')}</span>
                    <div className={`files${p(1, 150) && !p(1, 1150) ? ' on' : ''}`}>
                      <small>{t('lp.story.recent')}</small>
                      {['Admit_Card.pdf', 'Aadhaar.pdf', 'Train_Ticket.pdf'].map((f, i) => (
                        <span key={f} className={`file${i === 0 && p(1, 900) ? ' picked' : ''}`}>
                          <i />
                          <b>{f}</b>
                          <small>{['1 page · 240 KB', '1 page · 310 KB', '2 pages · 180 KB'][i]}</small>
                        </span>
                      ))}
                    </div>

                    <div className={`ph-doc${p(1, 1150) && !p(3, 1300) ? ' on' : ''}`}>
                      <Doc
                        found={p(1, 2100)}
                        drawn={p(2, 650)}
                        solid={p(2, 1500)}
                        wm={p(2, 2550) ? wm : null}
                        labels={labels}
                        scan={scene === 1 && ms >= 1250 && ms < 2100}
                      />
                      <div className={`cipher${scene === 3 && ms >= 350 ? ' on' : ''}`}>
                        <pre>{HEX}</pre>
                        <span className="lock">
                          <svg viewBox="0 0 40 40">
                            <circle cx="20" cy="20" r="17" className="track" />
                            <circle cx="20" cy="20" r="17" className={`ring${scene === 3 && ms >= 450 ? ' full' : ''}`} />
                            <path d="M15 19v-3a5 5 0 0 1 10 0v3M13 19h14v10H13z" className="shackle" />
                          </svg>
                        </span>
                        <small>{t('lp.story.encrypting')}</small>
                      </div>
                    </div>
                    <p className={`ph-status${p(1, 1200) && scene < 3 ? ' on' : ''}${p(1, 2100) ? ' found' : ''}`}>
                      {!p(1, 2100) ? t('form.detecting') : t('lp.story.found', { n: 2 })}
                    </p>
                    <span className={`mark${p(1, 2200) && !p(2, 2000) ? ' on' : ''}${scene === 2 && pressing([200], ms) ? ' down' : ''}`}>
                      {t('region.mark')}
                    </span>

                    <div className={`settings${p(2, 2000) && !p(3, 350) ? ' on' : ''}`}>
                      <b>{t('settings.title')}</b>
                      <small>{t('settings.purpose')}</small>
                      <span className="field">
                        <span className={`typed${p(2, 2150) ? ' on' : ''}`} style={{ '--n': wm.length }}>
                          {wm}
                        </span>
                      </span>
                      <span className="row">
                        <small>{t('settings.copies')}</small>
                        <em>1</em>
                      </span>
                      <span className="row">
                        <small>{t('settings.shopShows')}</small>
                        <em>{t('lp.story.safePreview')}</em>
                      </span>
                      <span className={`send${scene === 3 && pressing([250], ms) ? ' down' : ''}`}>{t('scan.sendTo', { shop })}</span>
                    </div>

                    <div className={`sent${p(3, 1300) && !p(7, 0) ? ' on' : ''}`}>
                      <span className="ok">✓</span>
                      <small>{t('lp.story.sent')}</small>
                      <b>42</b>
                      <small>{t('lp.story.showNumber')}</small>
                    </div>

                    {/* The customer's page follows the job to the end, as the real tracker does. */}
                    <div className={`safe${scene === 7 ? ' on' : ''}`}>
                      <ol className="ph-track">
                        <li className="on">{t('track.sent')}</li>
                        <li className="on">{t('track.accepted')}</li>
                        <li className={p(7, 900) ? 'on' : ''}>{t('track.printed')}</li>
                        <li className={p(7, 1150) ? 'on' : ''}>{t('track.shredded')}</li>
                      </ol>
                      <div className={`shield${p(7, 1700) ? ' on' : ''}`}>
                        <svg viewBox="0 0 48 56">
                          <path className="sh-body" d="M24 2 44 9v17c0 13-8.5 23-20 28C12.5 49 4 39 4 26V9z" />
                          <path className="sh-check" d="M14 28l7 7 13-14" />
                        </svg>
                        <span className="rays" />
                      </div>
                      <b className={`safe-title${p(7, 1800) ? ' on' : ''}`}>{t('lp.story.safeTitle')}</b>
                      <small className={`safe-text${p(7, 2000) ? ' on' : ''}`}>{t('status.SHREDDED')}</small>
                    </div>
                    <div className={`notify${scene === 7 && ms >= 350 && ms < 2600 ? ' on' : ''}`}>
                      <span className="logo" />
                      <span>
                        <b>ZeroTray</b>
                        <small>{t('lp.story.notifyTitle', { n: 42 })}</small>
                      </span>
                    </div>
                  </div>

                  {TOUCH[scene] && <span className={`touch${pressing(TOUCH_PRESS[scene], ms) ? ' down' : ''}`} style={waypoint(TOUCH[scene], ms)} />}
                </div>
              </div>
            </motion.div>

            {/* The encrypted packet, flying from the phone to the PC */}
            {scene === 3 && ms >= 1150 && (
              <svg className="beam" viewBox="0 0 350 110" aria-hidden="true">
                <path d="M165 47 Q 124 8 82 36" />
              </svg>
            )}
            {scene === 3 && ms >= 1250 && (
              <span className="packet">
                <i />
                <i />
                <i />
              </span>
            )}

            {/* The shop's printer: a laser printer, 84 em wide, 34 em tall and 44 em deep. A charcoal output tray is
                recessed in the top, the control panel sits on a bevel, and the paper drawer is at the front. The page
                slides out onto the tray, then lifts and turns to face the camera. The
                blackout boxes only hide details on the shop's screen, so the printout shows the whole page, with the
                purpose watermark. */}
            <div className={`printer${printing ? ' on' : ''}`}>
              <div className="pr-face pr-top">
                <span className="pr-tray" />
                <span className="pr-slot">
                  <i className="roller" />
                  <i className="roller" />
                </span>
                <div className="pr-exit">
                  <div className={`pr-paper${p(5, 450) ? ' out' : ''}${scene === 5 && ms >= 2650 ? ' lifted' : ''}`}>
                    <Doc wm={wm} shopWm={shopWm} />
                  </div>
                </div>
              </div>
              <div className="pr-face pr-bevel">
                <span className="pr-lcd">
                  {printing ? t('lp.story.lcd') : t('lp.story.ready')}
                  <i />
                </span>
                <span className="pr-led" />
                <span className="pr-keys">
                  <i />
                  <i />
                </span>
              </div>
              <div className="pr-face pr-front">
                <span className="pr-strip" />
                <span className="pr-seam" />
                <span className="pr-drawer">
                  <i />
                </span>
                <span className="pr-plinth" />
              </div>
              <div className="pr-face pr-side">
                <span className="pr-grille" />
                <span className="pr-power" />
              </div>
              <div className={`pr-hero${scene === 5 && ms >= 2650 ? ' on' : ''}`}>
                <Doc wm={wm} shopWm={shopWm} />
              </div>
            </div>
          </motion.div>
        </motion.div>

        <div className={`callout${!narrow && scene === 1 && ms >= 2100 ? ' on' : ''}`}>{t('lp.story.callout1')}</div>
        <div className={`callout${!narrow && scene === 2 && ms >= 1500 ? ' on' : ''}`}>{t('lp.story.callout2')}</div>
        <div className={`callout${!narrow && scene === 5 && ms >= 3200 ? ' on' : ''}`}>{t('lp.story.callout4')}</div>
        <div className={`callout${!narrow && scene === 7 && ms >= 1900 ? ' on' : ''}`}>{t('lp.story.callout3')}</div>

        {!reduced && <span className="sweep" key={`sweep-${scene}`} />}
        <div className="chapter" key={`chapter-${scene}`}>
          <b>{String(scene + 1).padStart(2, '0')}</b>
          {names[scene]}
        </div>

        <button type="button" className={`sound${sound && heard ? ' on' : ''}`} aria-pressed={sound && heard} onClick={toggleSound}>
          <SoundIcon on={sound && heard} />
          {!sound ? t('lp.story.soundOff') : heard ? t('lp.story.soundOn') : t('lp.story.soundTap')}
        </button>
      </div>

      <div className="story-bar">
        <p className="story-caption" aria-live="polite">
          <b>
            {scene + 1}. {names[scene]}
          </b>{' '}
          <span>{t(`lp.story.d${scene}`)}</span>
        </p>
        <ol className="dots" aria-label={t('lp.story.label')}>
          {names.map((name, i) => (
            <li key={i}>
              <button type="button" aria-label={name} aria-current={i === scene ? 'step' : undefined} onClick={() => go(i)}>
                <span>{i === scene && <i style={{ width: `${Math.min(100, (ms / SCENES[i].ms) * 100)}%` }} />}</span>
              </button>
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}
