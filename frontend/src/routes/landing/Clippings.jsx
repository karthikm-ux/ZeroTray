// "Why leaving files at a print shop isn't a small risk": eight real press clippings, cut out of the paper.
// Headlines are quoted exactly as published (so they stay in English); the summaries and the "ZeroTray fix" lines
// are ours, in the visitor's language, and each fix describes what the product really does. Every clipping links to
// its source.
//
// On wide screens the clippings sit in a stack that stays pinned while the page scrolls: each scroll step peels the
// top clipping away to the left. Prev / Next and the topic pills scroll the page to the right step, so scrolling stays
// the one source of truth. On phones, and for visitors who ask for reduced motion, it is a swipeable row instead.
import { motion, useMotionValueEvent, useScroll, useTransform } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import { useT } from '../../i18n/index.jsx';

const CLIPPINGS = [
  {
    cat: 'travel',
    source: 'Deccan Chronicle (PTI)',
    pub: 'Deccan Chronicle',
    via: 'VIA PTI',
    date: 'DEC 17, 2026',
    tag: 'WINTER PILGRIMAGE',
    headline: 'Sabarimala Rush Nears One Lakh a Day; Spot Booking Capped at 19,000',
    url: 'https://www.deccanchronicle.com/southern-states/kerala/sabarimala-rush-nears-one-lakh-a-day-spot-booking-capped-at-19000-2014918',
  },
  {
    cat: 'travel',
    source: 'LiveLaw',
    pub: 'LiveLaw',
    date: 'MAY 2022',
    tag: 'AADHAAR ADVISORY',
    headline: 'Don’t Share Photocopies Of Aadhaar; Unlicensed Entities Like Hotels Can’t Keep Aadhaar Cards : UIDAI',
    url: 'https://www.livelaw.in/amp/news-updates/dont-share-photocopies-of-aadhaar-unlicensed-entities-like-hotels-cant-keep-aadhaar-cards-uidai-200366',
  },
  {
    cat: 'id',
    source: 'Outlook India',
    pub: 'Outlook',
    date: 'MAY 16, 2026',
    tag: 'ID THEFT & GST FRAUD',
    headline: 'Delhi EOW Busts ₹128 Crore Fake GST Invoicing Racket, Six Arrested',
    url: 'https://www.outlookindia.com/national/delhi-eow-busts-128-crore-fake-gst-invoicing-racket-six-arrested',
  },
  {
    cat: 'id',
    source: 'ThePrint (PTI)',
    pub: 'ThePrint',
    via: 'VIA PTI',
    date: 'DEC 18, 2026',
    tag: 'KYC & LOAN FRAUD',
    headline: 'Three arrested for using AI-generated videos, forged Aadhaar cards to secure digital loans',
    url: 'https://theprint.in/india/three-arrested-for-using-ai-generated-videos-forged-aadhaar-cards-to-secure-digital-loans/3130624/',
  },
  {
    cat: 'exam',
    source: 'The Statesman',
    pub: 'The Statesman',
    date: 'NOV 2026',
    tag: 'EXAM PAPER LEAK',
    headline: 'Delhi Court frames charges against 14 in NEET-UG 2026 paper leak case',
    url: 'https://www.thestatesman.com/india/delhi-court-frames-charges-against-14-in-neet-ug-2026-paper-leak-case-1503663902.html',
  },
  {
    cat: 'exam',
    source: 'The Free Press Journal',
    pub: 'Free Press Journal',
    date: 'FEB 2024',
    tag: 'PRINT-STAGE LEAK',
    headline: 'Uttar Pradesh: Officials Suspect Police Recruitment Exam Paper Leaked From Printing Press',
    url: 'https://www.freepressjournal.in/amp/india/uttar-pradesh-officials-suspect-police-recruitment-exam-paper-leaked-from-printing-press',
  },
  {
    cat: 'exam',
    source: 'ThePrint',
    pub: 'ThePrint',
    date: 'MAY 19, 2026',
    tag: 'EXAM FRAUD DATA',
    headline: 'Inside India’s broken exam system—148 frauds, crores lost, only 1 conviction',
    url: 'https://theprint.in/opinion/india-broken-exam-system-neet/2935117/',
  },
  {
    cat: 'law',
    source: 'Press Information Bureau',
    pub: 'PIB',
    via: 'GOVERNMENT OF INDIA',
    date: 'NOV 2025',
    tag: 'DPDP RULES 2025',
    headline: 'Digital Personal Data Protection Rules, 2025',
    url: 'https://www.pib.gov.in/PressReleasePage.aspx?PRID=2190655',
  },
];
const N = CLIPPINGS.length;
const CATS = ['travel', 'id', 'exam', 'law'];
const FIRST = Object.fromEntries(CATS.map((c) => [c, CLIPPINGS.findIndex((x) => x.cat === c)]));
const LAST = Object.fromEntries(CATS.map((c) => [c, CLIPPINGS.findLastIndex((x) => x.cat === c)]));
const TILT = [-1.4, 1.1, -0.8, 0.9];
const pad = (n) => String(n).padStart(2, '0');

// A clipping torn out of the paper by hand, in two passes (seeded, so the pre-rendered page and the live one match):
// 1. the silhouette: a corner or two ripped off, slanted sides, and the odd deep bite or step, so no two pieces share
//    a shape and none of them reads as a rectangle;
// 2. the rip: every stretch of that outline broken into small jagged steps.
// Two outlines come out of it: the edge of the white paper core, and the printed surface torn a little inside it, so a
// ragged white rim shows all round. Deep cuts stay within the clipping's padding, clear of the text.
function rand(seed) {
  let x = seed * 9301 + 49297;
  return () => {
    x = (x * 9301 + 49297) % 233280;
    return x / 233280;
  };
}
function tornShape(seed) {
  const r = rand(seed);
  const between = (lo, hi) => lo + r() * (hi - lo);
  // Inward depth (in % of that side's axis) along each side, as a few control points from start to end.
  const side = (max) => {
    const slant = between(-max, max) * 0.6;
    const pts = [];
    const n = 2 + Math.floor(r() * 2);
    for (let k = 1; k <= n; k++) {
      const at = (k - 0.5 + between(-0.3, 0.3)) / n;
      const base = Math.max(0, slant * (slant > 0 ? at : at - 1));
      const depth = Math.min(max, base + between(max * 0.1, max * 0.7));
      if (r() < 0.3) {
        // A step: the tear jumps in or out over a short distance.
        pts.push([at - 0.02, depth * 0.3], [at + 0.02, depth]);
      } else pts.push([at, depth]);
    }
    return pts;
  };
  const chop = () => (r() < 0.7 ? [between(5, 15), between(7, 18)] : [between(0, 2), between(0, 3)]);
  const [tl, tr, br, bl] = [chop(), chop(), chop(), chop()];
  // Corners [x, y] and side control points, clockwise from the top left.
  const outline = [
    [tl[0], 0],
    ...side(10).map(([t, d]) => [tl[0] + t * (100 - tl[0] - tr[0]), d]),
    [100 - tr[0], 0],
    [100, tr[1]],
    ...side(6).map(([t, d]) => [100 - d, tr[1] + t * (100 - tr[1] - br[1])]),
    [100, 100 - br[1]],
    [100 - br[0], 100],
    ...side(12).map(([t, d]) => [100 - br[0] - t * (100 - br[0] - bl[0]), 100 - d]),
    [bl[0], 100],
    [0, 100 - bl[1]],
    ...side(6).map(([t, d]) => [d, 100 - bl[1] - t * (100 - bl[1] - tl[1])]),
    [0, tl[1]],
  ];
  // The rip: split every stretch into short pieces and jitter them. The printed surface sits further in.
  const rim = [];
  const print = [];
  for (let k = 0; k < outline.length; k++) {
    const [x1, y1] = outline[k];
    const [x2, y2] = outline[(k + 1) % outline.length];
    const pieces = Math.max(2, Math.round(Math.hypot(x2 - x1, (y2 - y1) * 0.55) / 2.4));
    for (let j = 0; j < pieces; j++) {
      const f = j / pieces;
      const x = x1 + (x2 - x1) * f;
      const y = y1 + (y2 - y1) * f;
      // Push towards the middle of the clipping; y moves more because the clipping is wider than tall.
      const toward = (v, amount) => v + Math.sign(50 - v) * amount;
      const jx = between(0, 0.7);
      const jy = between(0, 1.4);
      rim.push([toward(x, jx), toward(y, jy)]);
      const deep = r() < 0.08 ? 2 : 1;
      print.push([toward(x, jx + between(0.6, 1.4) * deep), toward(y, jy + between(1.2, 2.8) * deep)]);
    }
  }
  const css = (pts) => `polygon(${pts.map(([x, y]) => `${x.toFixed(2)}% ${y.toFixed(2)}%`).join(', ')})`;
  return { rim: css(rim), print: css(print) };
}
const SHAPES = CLIPPINGS.map((_, i) => tornShape(i * 13 + 4));

// The neighbouring articles on the page, which the tear cuts through. Standard Latin placeholder text, set tiny and
// hidden from screen readers: it only gives the clipping the texture of a printed page, and says nothing.
const FILLER =
  'Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat. Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla pariatur. Excepteur sint occaecat cupidatat non proident, sunt in culpa qui officia deserunt mollit anim id est laborum. Sed ut perspiciatis unde omnis iste natus error sit voluptatem accusantium doloremque laudantium, totam rem aperiam, eaque ipsa quae ab illo inventore veritatis et quasi architecto beatae vitae dicta sunt explicabo. Nemo enim ipsam voluptatem quia voluptas sit aspernatur aut odit aut fugit, sed quia consequuntur magni dolores eos qui ratione voluptatem sequi nesciunt. Neque porro quisquam est, qui dolorem ipsum quia dolor sit amet, consectetur, adipisci velit, sed quia non numquam eius modi tempora incidunt ut labore et dolore magnam aliquam quaerat voluptatem.';
const RIMS = SHAPES.map((shape) => shape.rim);
const PRINTS = SHAPES.map((shape) => shape.print);

// [[text]] in a summary is highlighted, like a marker on newsprint.
function Marked({ text }) {
  return text
    .split(/(\[\[.*?\]\])/)
    .map((part, i) => (part.startsWith('[[') ? <mark key={i}>{part.slice(2, -2)}</mark> : part));
}

function Cutout({ c, i, t }) {
  const n = i + 1;
  return (
    <div className="clip">
      <span className="clip-shadow" style={{ clipPath: RIMS[i] }} aria-hidden="true" />
      <article
        className="cutout"
        style={{ clipPath: RIMS[i], '--print': PRINTS[i] }}
        aria-label={t('lp.press.of', { n, total: N })}
      >
        {/* Torn to the same shape as the printed surface, so no print lands on the white rim. */}
        <div className="cut-filler" aria-hidden="true">
          <p className="cut-filler-top">{FILLER}</p>
          <p className="cut-filler-bottom">{FILLER}</p>
        </div>
        <header className="cut-mast">
          <p className="cut-pub">{c.pub}</p>
          <p className="cut-stamp">
            {c.via && <span>{c.via} • </span>}
            {c.date} • CLIPPING {pad(n)} / {pad(N)}
          </p>
        </header>
        <p className="cut-tag">{c.tag}</p>
        <h3 className="cut-headline">{c.headline}</h3>
        <p className="cut-body">
          <Marked text={t(`lp.press.c${n}`)} />
        </p>
        <footer className="cut-foot">
          <p className="cut-fix">
            <strong>{t('lp.press.fix')}</strong> {t(`lp.press.f${n}`)}
          </p>
          <a className="cut-link" href={c.url} target="_blank" rel="noopener noreferrer">
            {t('lp.press.read')}{' '}
            <span className="cut-arrow" aria-hidden="true">
              ↗
            </span>
            <span className="sr-only">
              {' '}
              ({c.source}, {t('lp.press.opens')})
            </span>
          </a>
        </footer>
      </article>
      <span className={`tape tape-${i % 2 ? 'r' : 'l'}`} aria-hidden="true" />
    </div>
  );
}

// One clipping in the pinned stack. pos runs from 0 (first on top) to N - 1 (last on top).
function StackCard({ c, i, t, pos, active, near }) {
  const peel = useTransform(pos, (p) => Math.min(1, Math.max(0, p - i)));
  const depth = useTransform(pos, (p) => Math.min(3, Math.max(0, i - p)));
  const x = useTransform(peel, (v) => `${115 * v}%`);
  const rotate = useTransform([peel, depth], ([v, d]) => TILT[i % 4] * (0.35 + Math.min(d, 1) * 0.65) + 12 * v);
  const rotateY = useTransform(peel, (v) => -24 * v);
  const opacity = useTransform(peel, [0, 0.12, 0.45], [1, 1, 0]);
  const scale = useTransform(depth, (d) => 1 - d * 0.035);
  const y = useTransform(depth, (d) => d * 16);
  return (
    <motion.div
      className={`stack-card${near ? '' : ' far'}`}
      style={{ x, y, rotate, rotateY, scale, opacity, zIndex: N - i }}
      aria-hidden={!active}
      inert={!active}
    >
      <Cutout c={c} i={i} t={t} />
    </motion.div>
  );
}

// head: the section's eyebrow, title and text, set beside the stack on wide screens and above it on narrow ones.
export default function Clippings({ head }) {
  const t = useT();
  const pinRef = useRef(null);
  const trackRef = useRef(null);
  const [active, setActive] = useState(0);
  // Pre-rendered as the swipeable row; the pinned stack takes over on wide screens once the page is running.
  const [stacked, setStacked] = useState(false);

  useEffect(() => {
    const wide = matchMedia('(min-width: 900px)');
    const calm = matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setStacked(wide.matches && !calm.matches);
    update();
    wide.addEventListener('change', update);
    calm.addEventListener('change', update);
    return () => {
      wide.removeEventListener('change', update);
      calm.removeEventListener('change', update);
    };
  }, []);

  // The swipeable row: the clipping nearest the left edge is the current one.
  const onTrackScroll = () => {
    const el = trackRef.current;
    if (!el || stacked) return;
    const step = el.firstElementChild?.getBoundingClientRect().width ?? el.clientWidth;
    setActive(Math.min(N - 1, Math.max(0, Math.round(el.scrollLeft / (step + 20)))));
  };

  const go = (index) => {
    const target = Math.min(N - 1, Math.max(0, index));
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (stacked && pinRef.current) {
      const box = pinRef.current.getBoundingClientRect();
      const run = pinRef.current.offsetHeight - innerHeight;
      // Land just past the middle of the step, so the card has settled on top.
      scrollTo({
        top: scrollY + box.top + (run * target) / (N - 1) + 2,
        behavior: calm ? 'auto' : 'smooth',
      });
    } else {
      trackRef.current?.children[target]?.scrollIntoView({
        behavior: calm ? 'auto' : 'smooth',
        block: 'nearest',
        inline: 'start',
      });
    }
    setActive(target);
  };

  const controls = (
    <div className="press-controls">
      <div className="press-cats" role="group" aria-label={t('lp.press.jump')}>
        {CATS.map((cat) => {
          const on = active >= FIRST[cat] && active <= LAST[cat];
          const range = FIRST[cat] === LAST[cat] ? `${FIRST[cat] + 1}` : `${FIRST[cat] + 1}–${LAST[cat] + 1}`;
          return (
            <button
              key={cat}
              type="button"
              className={`press-cat${on ? ' on' : ''}`}
              aria-pressed={on}
              onClick={() => go(FIRST[cat])}
            >
              {t(`lp.press.cat.${cat}`)} <span className="press-range">({range})</span>
            </button>
          );
        })}
      </div>
      <div className="press-nav">
        <button type="button" className="press-step" onClick={() => go(active - 1)} disabled={active === 0}>
          <span aria-hidden="true">←</span> {t('lp.press.prev')}
        </button>
        <span className="press-count" aria-live="polite">
          <span className="sr-only">{t('lp.press.of', { n: active + 1, total: N })}</span>
          <span aria-hidden="true">
            {pad(active + 1)} / {pad(N)}
          </span>
        </span>
        <button type="button" className="press-step" onClick={() => go(active + 1)} disabled={active === N - 1}>
          {t('lp.press.next')} <span aria-hidden="true">→</span>
        </button>
      </div>
    </div>
  );

  if (!stacked) {
    return (
      <div className="press press-row">
        {head}
        {controls}
        <div className="press-track" ref={trackRef} onScroll={onTrackScroll}>
          {CLIPPINGS.map((c, i) => (
            <div key={c.url} className="press-slide" style={{ '--tilt': `${TILT[i % 4] * 0.5}deg` }}>
              <Cutout c={c} i={i} t={t} />
            </div>
          ))}
        </div>
      </div>
    );
  }

  return <PinnedStack pinRef={pinRef} head={head} controls={controls} active={active} setActive={setActive} t={t} />;
}

// The pinned stack. It reads the page's scroll through the tall .press-pin box.
function PinnedStack({ pinRef, head, controls, active, setActive, t }) {
  const { scrollYProgress } = useScroll({
    target: pinRef,
    offset: ['start start', 'end end'],
  });
  const pos = useTransform(scrollYProgress, (p) => p * (N - 1));
  useMotionValueEvent(pos, 'change', (p) => setActive(Math.min(N - 1, Math.max(0, Math.round(p)))));
  return (
    <div className="press press-pin" ref={pinRef} style={{ '--steps': N }}>
      <div className="press-sticky">
        <div className="press-rail">
          {head}
          <hr className="press-rule" />
          {controls}
        </div>
        <div className="press-deck">
          {CLIPPINGS.map((c, i) => (
            <StackCard
              key={c.url}
              c={c}
              i={i}
              t={t}
              pos={pos}
              active={i === active}
              near={i >= active - 1 && i <= active + 3}
            />
          ))}
        </div>
      </div>
    </div>
  );
}
