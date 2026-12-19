// The hero's illustration: what one print leaves on a shop's PC, told as a short loop instead of a file list.
// First the usual way: the document goes over WhatsApp, and copies stay behind in the chat, Downloads, the print queue
// and the Recycle Bin. Then ZeroTray: a locked document arrives, prints, and the copy on screen falls apart, leaving
// those four places empty. The ZeroTray lines say only what the product really does: the shop app opens the file in
// memory, never saves it, and zero-fills and deletes the print spooler's files after printing.
//
// It plays while on screen and pauses when scrolled away. With reduced motion the two halves still alternate, just
// without the movement.
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useT } from '../../i18n/index.jsx';
import { useInView } from './prefs.js';
import './counter.css';

const PHASES = [
  { act: 'wa', step: 'send', ms: 1700 },
  { act: 'wa', step: 'copies', ms: 2000 },
  { act: 'wa', step: 'sum', ms: 2900 },
  { act: 'zt', step: 'send', ms: 1700 },
  { act: 'zt', step: 'shred', ms: 1900 },
  { act: 'zt', step: 'sum', ms: 3100 },
];

// Line icons on a 24-unit grid.
const PATHS = {
  chat: 'M4 5h16v11H9l-5 4Z',
  download: 'M12 4v10 M7.5 9.5 12 14l4.5-4.5 M5 19h14',
  queue: 'M7 9V4h10v5 M5 9h14a2 2 0 0 1 2 2v5h-4 M7 16H3v-5a2 2 0 0 1 2-2 M7 13.5h10V20H7Z',
  bin: 'M4 7h16 M9 7V4h6v3 M6 7l1 13h10l1-13',
  lock: 'M6 11h12v9H6Z M8.5 11V8a3.5 3.5 0 0 1 7 0v3',
  check: 'M5 12.5 10 17l9-10',
};
function Icon({ name }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  );
}
const PLACES = ['chat', 'download', 'queue', 'bin'];

// A sheet of paper with a few printed lines; `locked` adds the padlock.
function Doc({ locked = false }) {
  return (
    <span className={`cs-sheet${locked ? ' cs-sealed' : ''}`}>
      <i />
      <i />
      <i />
      {locked && (
        <b>
          <Icon name="lock" />
        </b>
      )}
    </span>
  );
}

// The bits a shredded copy breaks into: seeded, so every loop looks the same.
const BITS = Array.from({ length: 14 }, (_, k) => {
  const angle = (k / 14) * Math.PI * 2 + (k % 3) * 0.4;
  const dist = 34 + ((k * 37) % 30);
  return { x: Math.cos(angle) * dist, y: Math.sin(angle) * dist - 12, r: (k * 53) % 180 };
});

export default function CounterStory() {
  const t = useT();
  const ref = useRef(null);
  const stageRef = useRef(null);
  const phoneRef = useRef(null);
  const pcRef = useRef(null);
  const inView = useInView(ref);
  const [p, setP] = useState(0);
  const { act, step } = PHASES[p];
  const zt = act === 'zt';
  const arrived = step !== 'send';

  useEffect(() => {
    if (!inView) return undefined;
    const timer = setTimeout(() => setP((x) => (x + 1) % PHASES.length), PHASES[p].ms);
    return () => clearTimeout(timer);
  }, [inView, p]);

  // Where the document flies from and to: the middle of the phone's screen and of the PC's screen.
  const [route, setRoute] = useState(null);
  useLayoutEffect(() => {
    const measure = () => {
      const s = stageRef.current.getBoundingClientRect();
      const mid = (el) => {
        const r = el.getBoundingClientRect();
        return { x: r.left - s.left + r.width / 2, y: r.top - s.top + r.height / 2 };
      };
      setRoute({ from: mid(phoneRef.current), to: mid(pcRef.current) });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(stageRef.current);
    return () => ro.disconnect();
  }, []);

  // Each of the four places: empty, holding a copy (WhatsApp) or checked clear (ZeroTray).
  const placeState = !arrived ? 'idle' : zt ? 'clear' : 'copy';

  return (
    <MotionConfig reducedMotion="user">
      <figure ref={ref} className={`cs cs-${act}`} aria-labelledby="cs-cap">
        <div className="cs-head" aria-live="polite">
          <AnimatePresence mode="wait" initial={false}>
            <motion.p
              key={act}
              className="cs-mode"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.3 }}
            >
              <Icon name={zt ? 'lock' : 'chat'} />
              {zt ? t('lp.res.zt') : t('lp.res.wa')}
            </motion.p>
          </AnimatePresence>
        </div>

        <div className="cs-stage" ref={stageRef} aria-hidden="true">
          <svg className="cs-arc" preserveAspectRatio="none">
            {route && (
              <path
                className={step === 'send' ? 'go' : ''}
                d={`M${route.from.x} ${route.from.y} Q${(route.from.x + route.to.x) / 2} ${Math.min(route.from.y, route.to.y) - 90} ${route.to.x} ${route.to.y}`}
              />
            )}
          </svg>

          <div className="cs-phone">
            <span className="cs-phone-screen" ref={phoneRef}>
              <Doc locked={zt} />
            </span>
          </div>

          <div className="cs-pc">
            <span className="cs-pc-screen" ref={pcRef}>
              <AnimatePresence>
                {arrived && !(zt && step === 'sum') && (
                  <motion.span
                    key={act}
                    className="cs-pc-doc"
                    initial={{ opacity: 0, scale: 0.8 }}
                    animate={
                      zt && step === 'shred'
                        ? { opacity: [1, 1, 0], scale: [1, 1.04, 0.6], transition: { duration: 0.9, times: [0, 0.4, 1], delay: 0.35 } }
                        : { opacity: 1, scale: 1 }
                    }
                    exit={{ opacity: 0, transition: { duration: 0.25 } }}
                  >
                    <Doc locked={zt} />
                  </motion.span>
                )}
                {zt && step === 'sum' && (
                  <motion.span
                    key="clean"
                    className="cs-pc-clean"
                    initial={{ opacity: 0, scale: 0.6 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ type: 'spring', stiffness: 300, damping: 18 }}
                  >
                    <Icon name="check" />
                  </motion.span>
                )}
              </AnimatePresence>
              {zt && step === 'shred' && (
                <span className="cs-bits">
                  {BITS.map((b, k) => (
                    <motion.i
                      key={k}
                      initial={{ x: 0, y: 0, opacity: 0, rotate: 0 }}
                      animate={{ x: b.x, y: b.y, opacity: [0, 1, 0], rotate: b.r }}
                      transition={{ duration: 1, delay: 0.75 + (k % 4) * 0.03, ease: 'easeOut' }}
                    />
                  ))}
                </span>
              )}
            </span>
            <span className="cs-pc-stand" />
          </div>

          {step === 'send' && route && (
            <motion.span
              key={act}
              className="cs-fly"
              initial={{ x: route.from.x, y: route.from.y, opacity: 0, scale: 0.7 }}
              animate={{
                x: [route.from.x, (route.from.x + route.to.x) / 2, route.to.x],
                y: [route.from.y, Math.min(route.from.y, route.to.y) - 60, route.to.y],
                opacity: [0, 1, 1],
                scale: [0.7, 1.1, 1],
              }}
              transition={{ duration: 1.15, delay: 0.3, ease: 'easeInOut', times: [0, 0.5, 1] }}
            >
              <Doc locked={zt} />
            </motion.span>
          )}
        </div>

        <ul className="cs-places">
          {PLACES.map((icon, i) => (
            <li key={icon} className={`cs-place ${placeState}`} style={{ '--i': i }}>
              <span className="cs-place-icon">
                <Icon name={icon} />
                <b aria-hidden="true">{placeState === 'clear' ? <Icon name="check" /> : null}</b>
              </span>
              <span className="cs-place-name">{t(`lp.res.p${i + 1}`)}</span>
              <span className="cs-place-state">{placeState === 'idle' ? ' ' : t(`lp.res.${zt ? 'z' : 'w'}${i + 1}`)}</span>
            </li>
          ))}
        </ul>

        <p className={`cs-sum${step === 'sum' ? ' on' : ''}`}>
          <span className="cs-light" aria-hidden="true" />
          {zt ? t('lp.res.leftZt') : t('lp.res.leftWa')}
        </p>
        <figcaption id="cs-cap" className="cs-note">
          {t('lp.res.note')}
        </figcaption>
      </figure>
    </MotionConfig>
  );
}
