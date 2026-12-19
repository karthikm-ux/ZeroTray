// "The leaks you never think about until they hit": eight real press clippings, cut out of the paper and pinned to
// a notice board four at a time. Headlines are quoted exactly as published (so they stay in English); the summaries
// and the "ZeroTray fix" lines are ours, in the visitor's language, and each fix describes what the product really
// does. Every clipping links to its source.
//
// The exam board (clippings 5–8: exam leaks and the law) is pinned first, then travel and ID fraud (1–4). On a laptop
// or desktop the board stays on screen while you scroll and, half-way, the four papers fly off diagonally and the next
// four land; scrolling back brings the first board back. Phones, short windows and reduced motion skip the pin and
// use the pills and the button under the board.
import { AnimatePresence, motion, useMotionValueEvent, useScroll } from 'motion/react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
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
  return text.split(/(\[\[.*?\]\])/).map((part, i) => (part.startsWith('[[') ? <mark key={i}>{part.slice(2, -2)}</mark> : part));
}

// i: the clipping's place in CLIPPINGS (its text keys and torn shape); shown: its number on the board.
function Cutout({ c, i, shown, t }) {
  const n = i + 1;
  return (
    <div className="clip">
      <span className="clip-shadow" style={{ clipPath: RIMS[i] }} aria-hidden="true" />
      <article className="cutout" style={{ clipPath: RIMS[i], '--print': PRINTS[i] }} aria-label={t('lp.press.of', { n: shown, total: N })}>
        {/* Torn to the same shape as the printed surface, so no print lands on the white rim. */}
        <div className="cut-filler" aria-hidden="true">
          <p className="cut-filler-top">{FILLER}</p>
          <p className="cut-filler-bottom">{FILLER}</p>
        </div>
        <header className="cut-mast">
          <p className="cut-pub">{c.pub}</p>
          <p className="cut-stamp">
            {c.via && <span>{c.via} • </span>}
            {c.date} • CLIPPING {pad(shown)} / {pad(N)}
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

// The exam board first. Each entry: the clippings' places in CLIPPINGS, and the label for the pills.
const BOARDS = [
  { from: 4, label: 'lp.press.board2' },
  { from: 0, label: 'lp.press.board1' },
];
const PIN_TILT = ['-0.8deg', '0.6deg', '-0.5deg', '0.9deg'];
// Where each slot's paper flies: top-left, top-right, bottom-left, bottom-right. The outgoing paper leaves along its
// diagonal to that corner, then the incoming one flies in from the same corner, so nothing crosses the middle.
const DIAG = [
  [-1, -1],
  [1, -1],
  [-1, 1],
  [1, 1],
];
const off = (k, turn) => ({ x: `${DIAG[k][0] * 75}%`, y: `${DIAG[k][1] * 65}%`, rotate: DIAG[k][0] * turn, opacity: 0 });
const paper = {
  enter: (k) => off(k, -12),
  rest: (k) => ({ x: 0, y: 0, rotate: 0, opacity: 1, transition: { type: 'spring', stiffness: 160, damping: 21, delay: 0.38 + k * 0.07 } }),
  leave: (k) => ({ ...off(k, 14), transition: { duration: 0.38, ease: [0.55, 0, 0.75, 0.2], delay: k * 0.04 } }),
};
const TOP = 84; // clear of the sticky nav
const MIN_FIT = 0.78; // below this the papers get too small to read, so the board is not pinned

// head: the section's eyebrow, title and text.
export default function Clippings({ head }) {
  const t = useT();
  const boardRef = useRef(null);
  const trackRef = useRef(null);
  const [board, setBoard] = useState(0);
  // pin: null (no pin) or { scale, height } of the board while pinned.
  const [pin, setPin] = useState(null);
  const other = 1 - board;

  // Pin only where the whole board fits on screen (scaled down a little if needed) and motion is welcome.
  useLayoutEffect(() => {
    const el = boardRef.current;
    // The tallest board seen at this width, so the scale does not change between boards or mid-swap.
    const tallest = { width: 0, height: 0 };
    const measure = () => {
      const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (tallest.width !== innerWidth) Object.assign(tallest, { width: innerWidth, height: 0 });
      const height = (tallest.height = Math.max(tallest.height, el.offsetHeight));
      const scale = Math.min(1, (innerHeight - TOP - 16) / height);
      const next = !calm && innerWidth >= 900 && scale >= MIN_FIT ? { scale, height } : null;
      setPin((was) => (was && next && was.scale === next.scale && was.height === next.height ? was : next));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    addEventListener('resize', measure);
    return () => {
      ro.disconnect();
      removeEventListener('resize', measure);
    };
  }, []);

  // While pinned, the first half of the scroll shows the exam board and the second half the travel board.
  const { scrollYProgress } = useScroll({ target: trackRef, offset: ['start start', 'end end'] });
  const last = useRef(0);
  useMotionValueEvent(scrollYProgress, 'change', (v) => {
    if (!pin) return;
    const next = v < 0.5 ? 0 : 1;
    if (next !== last.current) {
      last.current = next;
      setBoard(next);
    }
  });
  useEffect(() => {
    last.current = board;
  }, [board]);

  const swapAndShow = () => {
    setBoard(other);
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    boardRef.current?.scrollIntoView({ behavior: calm ? 'auto' : 'smooth', block: 'start' });
  };

  // The track is the board's height plus one screen of scrolling; the board sticks at the top through it.
  const track = pin ? { height: `calc(${Math.round(pin.height * pin.scale)}px + 110vh)` } : undefined;
  const boardStyle = pin
    ? { position: 'sticky', top: TOP, scale: pin.scale, transformOrigin: 'top center', marginBottom: -Math.round(pin.height * (1 - pin.scale)) }
    : undefined;

  return (
    <div className="press">
      <div className="press-top">
        {head}
        <div className="board-tabs" role="tablist" aria-label={t('lp.press.boards')}>
          {BOARDS.map((b, k) => (
            <button
              key={k}
              type="button"
              role="tab"
              id={`board-tab-${k}`}
              aria-selected={board === k}
              aria-controls="board-panel"
              className={`board-tab${board === k ? ' on' : ''}`}
              onClick={() => setBoard(k)}
            >
              {t(b.label)} <span className="press-range">({k ? '5–8' : '1–4'})</span>
            </button>
          ))}
        </div>
      </div>
      <div className={`board-track${pin ? ' pinned' : ''}`} ref={trackRef} style={track}>
        <div className="board" ref={boardRef} id="board-panel" role="tabpanel" aria-labelledby={`board-tab-${board}`} style={boardStyle}>
          <div className="board-grid">
            <AnimatePresence initial={false}>
              {CLIPPINGS.slice(BOARDS[board].from, BOARDS[board].from + 4).map((c, k) => (
                <motion.div
                  key={c.url}
                  custom={k}
                  variants={paper}
                  initial="enter"
                  animate="rest"
                  exit="leave"
                  className="board-slot"
                  style={{ '--pin-tilt': PIN_TILT[k], gridArea: `s${k}` }}
                >
                  <Cutout c={c} i={BOARDS[board].from + k} shown={board * 4 + k + 1} t={t} />
                </motion.div>
              ))}
            </AnimatePresence>
          </div>
          {pin && (
            <p className="board-cue" aria-hidden="true">
              <i className={board === 0 ? 'on' : ''} />
              <i className={board === 1 ? 'on' : ''} />
              {board === 0 ? t('lp.press.scrollCue') : t(BOARDS[1].label)}
            </p>
          )}
        </div>
      </div>
      {!pin && (
        <button type="button" className="board-next" onClick={swapAndShow}>
          {board === 0 ? (
            <>
              {t(BOARDS[1].label)} <span aria-hidden="true">→</span>
            </>
          ) : (
            <>
              <span aria-hidden="true">←</span> {t(BOARDS[0].label)}
            </>
          )}
        </button>
      )}
    </div>
  );
}
