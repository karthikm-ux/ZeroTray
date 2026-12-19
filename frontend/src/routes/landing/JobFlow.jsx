// How one print job moves: a box flowchart. An arrow travels along each connector, drawing it as it goes, and the
// box it reaches lights up while the caption and "What AWS holds" explain that step. It plays by itself while on
// screen and starts again from the first step after the last; clicking a box jumps there and carries on playing. Every fact here matches the code: AES-256-GCM
// on the phone, a 60 s upload link locked to checksum and size, a 15 min shred timer, a 30 s download link, the S3
// copy deleted when the shop confirms the download, a 3 min print window, spool files zero-filled, records kept 48 h.
import { motion } from 'motion/react';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useT } from '../../i18n/index.jsx';
import { useInView, useReducedMotion } from './prefs.js';

const STEPS = [
  ['file        on your phone', 'key         on your phone', 'aws holds   nothing yet'],
  ['status      CREATED', 'counter_tag 42', 'sha256      9a4f2c81…e07b', 'upload_url  POST · 60 s · sha256 + size'],
  ['s3 object   9a4f 2c81 77d0 b3e1 …', 'checksum    verified', 'status      HANDED_OFF', 'shred timer +15 min'],
  ['status      CLAIMED', 'claimed_by  shop (Cognito)', 'download    GET · 30 s', 'print timer 3 min'],
  ['ciphertext  → shop app', 'checksum    verified', 'status      FETCHED', 's3 object   deleted'],
  ['status      FETCHED', 'file        none on AWS', 'print timer running'],
  ['status      SHREDDED', 'file        none', 'spool       zero-filled, deleted', 'record      expires in 48 h'],
];
const N = STEPS.length;
const HOLD = 2600; // how long each box stays lit
const TRAVEL = 1100; // how long the arrow takes along a connector
const END = 4200; // pause on the last step before starting again
const EASE = [0.65, 0, 0.35, 1];

// The connector from box a to box b, in the container's pixels: straight across in a row, else up or down (with an
// elbow if the boxes are not stacked). Ends a little short of each box so the arrowhead sits clear of the border.
function connector(a, b) {
  const gap = 6;
  if (Math.abs(a.cy - b.cy) < 4) {
    const right = b.cx > a.cx;
    const x1 = right ? a.right + gap : a.left - gap;
    const x2 = right ? b.left - gap - 4 : b.right + gap + 4;
    return `M ${x1} ${a.cy} L ${x2} ${b.cy}`;
  }
  const down = b.cy > a.cy;
  const y1 = down ? a.bottom + gap : a.top - gap;
  const y2 = down ? b.top - gap - 4 : b.bottom + gap + 4;
  if (Math.abs(a.cx - b.cx) < 4) return `M ${a.cx} ${y1} L ${b.cx} ${y2}`;
  const mid = (y1 + y2) / 2;
  return `M ${a.cx} ${y1} L ${a.cx} ${mid} L ${b.cx} ${mid} L ${b.cx} ${y2}`;
}

export default function JobFlow() {
  const t = useT();
  const reduced = useReducedMotion();
  const wrapRef = useRef(null);
  const boxRefs = useRef([]);
  const inView = useInView(wrapRef);
  // step: the lit box; moving: the arrow is on its way from step to step + 1.
  const [{ step, moving }, setAt] = useState({ step: 0, moving: false });
  const [paths, setPaths] = useState({ edges: [], branch: '', w: 0, h: 0 });

  // Measure the boxes and draw the connectors between them; again whenever the layout changes.
  useLayoutEffect(() => {
    const wrap = wrapRef.current;
    const measure = () => {
      const base = wrap.getBoundingClientRect();
      const r = boxRefs.current.map((el) => {
        const b = el.getBoundingClientRect();
        const left = b.left - base.left;
        const top = b.top - base.top;
        return { left, top, right: left + b.width, bottom: top + b.height, cx: left + b.width / 2, cy: top + b.height / 2 };
      });
      setPaths({
        edges: r.slice(0, N - 1).map((a, i) => connector(a, r[i + 1])),
        branch: connector(r[N], r[N - 1]),
        w: base.width,
        h: base.height,
      });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(wrap);
    return () => ro.disconnect();
  }, []);

  // The timeline: hold on a box, send the arrow to the next one, and start over after the last.
  useEffect(() => {
    if (!inView) return undefined;
    const last = step === N - 1;
    const wait = moving ? (reduced ? 0 : TRAVEL) : last ? END : HOLD;
    const timer = setTimeout(() => {
      if (moving) setAt({ step: step + 1, moving: false });
      else if (last) setAt({ step: 0, moving: false });
      else setAt({ step, moving: true });
    }, wait);
    return () => clearTimeout(timer);
  }, [step, moving, inView, reduced]);

  const jump = useCallback((i) => setAt({ step: i, moving: false }), []);

  const box = (i) => (i < step || (i === step && moving) ? 'done' : i === step ? 'on' : '');
  const edgeDone = (i) => i < step;
  const travelling = moving && !reduced;

  return (
    <figure className="fl" aria-labelledby="fl-cap">
      <figcaption id="fl-cap" className="sr-only">
        {t('lp.rx.caption')}
      </figcaption>
      <div className="fl-top">
        <p className="fl-label">{t('lp.flow.label')}</p>
      </div>

      <div className="fl-chart" ref={wrapRef}>
        <svg className="fl-wires" width={paths.w} height={paths.h} aria-hidden="true">
          <defs>
            <marker id="fl-head" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
              <path d="M 0 0 L 10 5 L 0 10 z" className="fl-head" />
            </marker>
            <marker id="fl-head-done" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
              <path d="M 0 0 L 10 5 L 0 10 z" className="fl-head done" />
            </marker>
          </defs>
          {paths.edges.map((d, i) => (
            <g key={i}>
              <path d={d} className="fl-wire" markerEnd={edgeDone(i) ? undefined : 'url(#fl-head)'} />
              <motion.path
                d={d}
                className="fl-wire done"
                markerEnd={edgeDone(i) ? 'url(#fl-head-done)' : undefined}
                initial={false}
                animate={{
                  pathLength: edgeDone(i) || (travelling && i === step) ? 1 : 0,
                  opacity: edgeDone(i) || (travelling && i === step) ? 1 : 0,
                }}
                transition={travelling && i === step ? { duration: TRAVEL / 1000, ease: EASE } : { duration: 0.25 }}
              />
            </g>
          ))}
          {paths.branch && <path d={paths.branch} className={`fl-wire branch${step === N - 1 ? ' lit' : ''}`} markerEnd="url(#fl-head)" />}
        </svg>
        {travelling && paths.edges[step] && (
          <span
            key={step}
            className="fl-arrow"
            style={{ offsetPath: `path('${paths.edges[step]}')`, animationDuration: `${TRAVEL}ms` }}
            aria-hidden="true"
          />
        )}

        <ol className="fl-boxes">
          {STEPS.map((_, i) => (
            <li key={i} className={`fl-slot fl-b${i}`}>
              <button
                type="button"
                ref={(el) => (boxRefs.current[i] = el)}
                className={`fl-box ${box(i)}`}
                aria-current={i === step ? 'step' : undefined}
                onClick={() => jump(i)}
              >
                <span className="fl-n" aria-hidden="true">
                  {i + 1}
                </span>
                <span className="fl-who">{t(`lp.flow.w${i + 1}`)}</span>
                <span className="fl-title">{t(`lp.flow.t${i + 1}`)}</span>
                <span className="fl-line">{t(`lp.flow.l${i + 1}`)}</span>
              </button>
            </li>
          ))}
          <li className="fl-slot fl-bt">
            <div ref={(el) => (boxRefs.current[N] = el)} className={`fl-box timer${step === N - 1 ? ' lit' : ''}`}>
              <span className="fl-who">{t('lp.flow.tw')}</span>
              <span className="fl-title">{t('lp.flow.tt')}</span>
              <span className="fl-line">{t('lp.flow.tl')}</span>
            </div>
          </li>
        </ol>
      </div>

      <div className="fl-explain" aria-live="polite">
        <div className="fl-text">
          <p className="fl-count">{t('lp.flow.stepOf', { n: step + 1, total: N })}</p>
          <p className="fl-step-title">{t(`lp.flow.t${step + 1}`)}</p>
          <p className="fl-step-text">{t(`lp.flow.c${step + 1}`)}</p>
          <div className="fl-progress" aria-hidden="true">
            {STEPS.map((_, i) => (
              <i key={i} className={i <= step ? 'on' : ''} />
            ))}
          </div>
        </div>
        <div className="fl-xray">
          <p className="fl-xray-title">{t('lp.rx.sees')}</p>
          <pre>{STEPS[step].join('\n')}</pre>
          <p className="fl-xray-foot">{t('lp.rx.ciphertextOnly')}</p>
        </div>
      </div>
    </figure>
  );
}
