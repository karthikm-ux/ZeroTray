// "The leaks you never think about until they hit": eight real press reports, reprinted in an open newspaper of four
// pages, two reports to a page. Headlines are quoted exactly as published (so they stay in English); the summaries and the "ZeroTray
// fix" lines are ours, in the visitor's language, and each fix describes what the product really does. Every report
// links to its source.
//
// Exam leaks and the law come first, then travel and ID fraud. The icons above the paper jump to a report, and the
// page turns to it. On every screen the paper stays put while you scroll and turns a page every half screen or so,
// scaled down to fit the window; the buttons and icons also work. Two pages are open side by side on wide screens,
// one at a time on phones. With reduced motion the page changes without the turn.
import { useLenis } from 'lenis/react';
import { animate, motion, useMotionValue, useMotionValueEvent, useScroll, useTransform } from 'motion/react';
import { useLayoutEffect, useRef, useState } from 'react';
import { useT } from '../../i18n/index.jsx';
import { useMedia, useReducedMotion } from './prefs.js';
import './newspaper.css';

const CLIPPINGS = [
  {
    icon: 'peak',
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
    icon: 'idcard',
    cat: 'travel',
    source: 'LiveLaw',
    pub: 'LiveLaw',
    date: 'MAY 2022',
    tag: 'AADHAAR ADVISORY',
    headline: 'Don’t Share Photocopies Of Aadhaar; Unlicensed Entities Like Hotels Can’t Keep Aadhaar Cards : UIDAI',
    url: 'https://www.livelaw.in/amp/news-updates/dont-share-photocopies-of-aadhaar-unlicensed-entities-like-hotels-cant-keep-aadhaar-cards-uidai-200366',
  },
  {
    icon: 'receipt',
    cat: 'id',
    source: 'Outlook India',
    pub: 'Outlook',
    date: 'MAY 16, 2026',
    tag: 'ID THEFT & GST FRAUD',
    headline: 'Delhi EOW Busts ₹128 Crore Fake GST Invoicing Racket, Six Arrested',
    url: 'https://www.outlookindia.com/national/delhi-eow-busts-128-crore-fake-gst-invoicing-racket-six-arrested',
  },
  {
    icon: 'camera',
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
    icon: 'paper',
    cat: 'exam',
    source: 'The Statesman',
    pub: 'The Statesman',
    date: 'NOV 2026',
    tag: 'EXAM PAPER LEAK',
    headline: 'Delhi Court frames charges against 14 in NEET-UG 2026 paper leak case',
    url: 'https://www.thestatesman.com/india/delhi-court-frames-charges-against-14-in-neet-ug-2026-paper-leak-case-1503663902.html',
  },
  {
    icon: 'printer',
    cat: 'exam',
    source: 'The Free Press Journal',
    pub: 'Free Press Journal',
    date: 'FEB 2024',
    tag: 'PRINT-STAGE LEAK',
    headline: 'Uttar Pradesh: Officials Suspect Police Recruitment Exam Paper Leaked From Printing Press',
    url: 'https://www.freepressjournal.in/amp/india/uttar-pradesh-officials-suspect-police-recruitment-exam-paper-leaked-from-printing-press',
  },
  {
    icon: 'chart',
    cat: 'exam',
    source: 'ThePrint',
    pub: 'ThePrint',
    date: 'MAY 19, 2026',
    tag: 'EXAM FRAUD DATA',
    headline: 'Inside India’s broken exam system—148 frauds, crores lost, only 1 conviction',
    url: 'https://theprint.in/opinion/india-broken-exam-system-neet/2935117/',
  },
  {
    icon: 'scales',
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
// The reading order, as places in CLIPPINGS: exam leaks and the law first, then travel and ID fraud.
const ORDER = [4, 5, 6, 7, 0, 1, 2, 3];
const N = ORDER.length;
// Reports on each page: two on wide screens; one on phones, so a page fits the screen at a size you can read.
const perPageFor = (twoUp) => (twoUp ? 2 : 1);

// Line icons for the reports, drawn on a 24-unit grid.
const ICONS = {
  peak: 'M3 20 9.5 9l3.5 6 2.5-4L21 20Z M8 5.5h.01',
  idcard: 'M3 6h18v13H3Z M8.5 11.5a2 2 0 1 0 0-.01 M5.5 16.5c.8-1.6 5.2-1.6 6 0 M14 10.5h4.5 M14 14h4.5',
  receipt: 'M6 3h12v18l-2.4-1.6L13.2 21l-2.4-1.6L8.4 21 6 19.4Z M9 8h6 M9 11.5h6 M9 15h3.5',
  camera: 'M3 7h12.5v10H3Z M15.5 11 21 7.5v9L15.5 13',
  paper: 'M7 3h7l4 4v14H7Z M14 3v4h4 M10 12h5 M10 15.5h5',
  printer: 'M7 9V3.5h10V9 M5 9h14a2 2 0 0 1 2 2v5h-4 M7 16H3v-5a2 2 0 0 1 2-2 M7 13.5h10V21H7Z',
  chart: 'M4 20V11 M10 20V5 M16 20v-6.5 M2.5 20.5h19',
  scales: 'M12 3.5v17 M7.5 20.5h9 M5 7h14 M5 7l-2.8 6a2.8 2.8 0 0 0 5.6 0Z M19 7l-2.8 6a2.8 2.8 0 0 0 5.6 0Z',
};
function Icon({ name }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d={ICONS[name]} />
    </svg>
  );
}

// [[text]] in a summary is highlighted, like a marker on newsprint.
function Marked({ text }) {
  return text.split(/(\[\[.*?\]\])/).map((part, i) => (part.startsWith('[[') ? <mark key={i}>{part.slice(2, -2)}</mark> : part));
}

// One report, set like a newspaper story: the wire credit, the kicker, the headline, then the text in two ruled
// columns with the ZeroTray fix boxed inside them. pos: its place in ORDER.
function Story({ pos, t }) {
  const i = ORDER[pos];
  const c = CLIPPINGS[i];
  const n = i + 1;
  return (
    <section className="np-story" aria-label={t('lp.press.of', { n: pos + 1, total: N })}>
      <p className="np-credit">
        <strong>{c.pub}</strong>
        {c.via && ` · ${c.via}`} · {c.date}
      </p>
      <p className="np-kicker">{c.tag}</p>
      <h3 className="np-headline">{c.headline}</h3>
      <div className="np-cols">
        <p className="np-body">
          <Marked text={t(`lp.press.c${n}`)} />
        </p>
        <p className="np-fix">
          <strong>{t('lp.press.fix')}</strong> {t(`lp.press.f${n}`)}
        </p>
        <a className="np-link" href={c.url} target="_blank" rel="noopener noreferrer">
          {t('lp.press.read')} <span aria-hidden="true">↗</span>
          <span className="sr-only">
            {' '}
            ({c.source}, {t('lp.press.opens')})
          </span>
        </a>
      </div>
    </section>
  );
}

// The paper's own name. It is ours, not a real newspaper's: the masthead says the reports were collected by ZeroTray,
// and every report keeps its real source in its credit line.
const PAPER = 'The Public Record';

// One newspaper page. The front page (pg 0) carries the masthead; the others a folio line with the page number, the
// paper's name and the section. Then its reports (perPage of them), ruled off from each other.
function NewsPage({ pg, perPage, t }) {
  const first = pg * perPage;
  const section = t(first < N / 2 ? 'lp.press.board2' : 'lp.press.board1');
  return (
    <article className="np-page">
      {pg === 0 ? (
        <header className="np-masthead">
          <p className="np-ears">
            <span>{t('lp.press.edition')}</span>
            <span>{t('lp.press.price')}</span>
          </p>
          <p className="np-name">{PAPER}</p>
          <p className="np-motto">{t('lp.press.motto')}</p>
        </header>
      ) : (
        <p className="np-folio">
          <span>{pg + 1}</span>
          <span className="np-folio-name">{PAPER}</span>
          <span>{section}</span>
        </p>
      )}
      {pg === 0 && <p className="np-section">{section}</p>}
      {Array.from({ length: perPage }, (_, k) => (
        <Story key={first + k} pos={first + k} t={t} />
      ))}
    </article>
  );
}

const TOP = 84; // clear of the sticky nav
const TURN = { duration: 0.9, ease: [0.45, 0.05, 0.25, 1] };
const SCROLL_PER_VIEW = 62; // vh of scrolling for each turn while pinned

// head: the section's eyebrow, title and text.
export default function Newspaper({ head }) {
  const t = useT();
  const lenis = useLenis();
  const reduced = useReducedMotion();
  const twoUp = useMedia('(min-width: 900px)');
  const per = twoUp ? 2 : 1; // pages open at once
  const perPage = perPageFor(twoUp);
  const P = N / perPage; // pages
  // Each view is [left page, right page] as places in ORDER; one page at a time has no left page.
  const views = [];
  for (let p = 0; p < P; p += per) views.push(per === 2 ? [p, p + 1] : [null, p]);
  const V = views.length;

  const [view, setView] = useState(0);
  // flip: { from, to, forward } while a page is turning.
  const [flip, setFlip] = useState(null);
  // first: the first report showing, so switching layouts keeps your place.
  const at = useRef({ view: 0, target: 0, busy: false, first: 0, per, span: per * perPage });
  const rot = useMotionValue(0);
  const frontShade = useTransform(rot, [0, -90], [0, 0.32]);
  const backShade = useTransform(rot, [-90, -180], [0.32, 0]);
  const leafFade = useTransform(rot, [-100, -170], [1, 0]);

  const settle = (k) => {
    Object.assign(at.current, { view: k, busy: false, first: k * at.current.span });
    setView(k);
    setFlip(null);
  };
  // Turn from one view to another: the leaf on the right (the spine is its hinge) swings over to the left going
  // forward, or back over to the right going back. A newer target, chosen mid-turn, gets its own turn afterwards.
  const turn = (from, to) => {
    const forward = to > from;
    at.current.busy = true;
    rot.set(forward ? 0 : -180);
    setFlip({ from, to, forward });
    animate(rot, forward ? -180 : 0, TURN).then(() => {
      settle(to);
      const next = at.current.target;
      if (next !== to) turn(to, next);
    });
  };
  const go = (k) => {
    const to = Math.max(0, Math.min(V - 1, k));
    at.current.target = to;
    if (at.current.busy || to === at.current.view) return;
    if (reduced) settle(to);
    else turn(at.current.view, to);
  };

  // Switching between one and two pages keeps the first report that was showing.
  useLayoutEffect(() => {
    if (at.current.per === per) return;
    const span = per * perPage;
    const k = Math.floor(at.current.first / span);
    Object.assign(at.current, { per, span, view: k, target: k, busy: false });
    rot.stop();
    setView(k);
    setFlip(null);
  }, [per, perPage, rot]);

  // The paper is always pinned, scaled down where needed so the whole of it fits on screen.
  const stageRef = useRef(null);
  const bookRef = useRef(null);
  const trackRef = useRef(null);
  // pin: null (no pin) or { scale, height } of the stage while pinned.
  const [pin, setPin] = useState(null);
  useLayoutEffect(() => {
    const el = stageRef.current;
    // The paper keeps the height of the tallest spread seen at this width and in this language, so it does not
    // change size as the pages turn.
    const tallest = { key: '', height: 0 };
    const measure = () => {
      const book = bookRef.current;
      const key = `${innerWidth}|${document.documentElement.lang}`;
      if (tallest.key !== key) {
        Object.assign(tallest, { key, height: 0 });
        book.style.minHeight = '';
      }
      if (book.offsetHeight > tallest.height) {
        tallest.height = book.offsetHeight;
        book.style.minHeight = `${tallest.height}px`;
      }
      const height = el.offsetHeight;
      const scale = Math.min(1, (innerHeight - TOP - 12) / height);
      setPin((was) => (was && was.scale === scale && was.height === height ? was : { scale, height }));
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

  // While pinned, the scroll through the track picks the view.
  const { scrollYProgress } = useScroll({ target: trackRef, offset: [`start ${TOP}px`, 'end end'] });
  useMotionValueEvent(scrollYProgress, 'change', (v) => {
    if (pin) go(Math.floor(Math.min(0.999, Math.max(0, v)) * V));
  });

  // Show a view. While pinned, the page also jumps to that view's stretch of the track, so scrolling carries on from
  // there; the paper stays put on screen, and the page turn is the only movement.
  const show = (k) => {
    const to = Math.max(0, Math.min(V - 1, k));
    const track = trackRef.current;
    if (pin && track) {
      const r = track.getBoundingClientRect();
      const y = scrollY + r.top - TOP + (r.height - innerHeight + TOP) * ((to + 0.5) / V);
      if (lenis) lenis.scrollTo(y, { immediate: true, force: true });
      else scrollTo(0, y);
    }
    go(to);
  };

  const shown = flip ? flip.to : view;
  const page = (pg) => (pg == null ? null : <NewsPage pg={pg} perPage={perPage} t={t} />);
  let under = views[Math.min(view, V - 1)];
  let leaf = null;
  if (flip && views[flip.from] && views[flip.to]) {
    const [from, to] = [views[flip.from], views[flip.to]];
    under = flip.forward ? [from[0], to[1]] : [to[0], from[1]];
    leaf = flip.forward ? [from[1], to[0]] : [to[1], from[0]];
  }
  const [a, b] = views[Math.min(shown, V - 1)];

  const track = pin ? { height: `calc(${Math.round(pin.height * pin.scale)}px + ${(V - 1) * SCROLL_PER_VIEW}vh)` } : undefined;
  const stageStyle = pin
    ? { position: 'sticky', top: TOP, scale: pin.scale, transformOrigin: 'top center', marginBottom: -Math.round(pin.height * (1 - pin.scale)) }
    : undefined;

  return (
    <div className="np">
      {head}
      <div className={`np-track${pin ? ' pinned' : ''}`} ref={trackRef} style={track}>
        <div className="np-stage" ref={stageRef} style={stageStyle}>
          <nav className="np-index" aria-label={t('lp.press.jump')}>
            {ORDER.map((ci, pos) => {
              const pg = Math.floor(pos / perPage);
              const on = pg === a || pg === b;
              return (
                <button
                  key={pos}
                  type="button"
                  className={`np-chip${on ? ' on' : ''}`}
                  aria-current={on ? 'true' : undefined}
                  onClick={() => show(Math.floor(pg / per))}
                >
                  <Icon name={CLIPPINGS[ci].icon} />
                  <span>{t(`lp.press.s${ci + 1}`)}</span>
                </button>
              );
            })}
          </nav>

          <div className={`np-book ${per === 2 ? 'two' : 'one'}`} ref={bookRef}>
            {per === 2 && <div className="np-slot np-l">{page(under[0])}</div>}
            <div className="np-slot np-r">{page(under[1])}</div>
            {leaf && (
              <motion.div className="np-leaf" style={{ rotateY: rot, opacity: per === 2 ? 1 : leafFade }} aria-hidden="true" inert>
                <div className="np-face np-front">
                  {page(leaf[0])}
                  <motion.i className="np-shade" style={{ opacity: frontShade }} />
                </div>
                <div className="np-face np-back">
                  {leaf[1] == null ? <div className="np-page np-blank" /> : page(leaf[1])}
                  <motion.i className="np-shade" style={{ opacity: backShade }} />
                </div>
              </motion.div>
            )}
            {per === 2 && <i className="np-spine" aria-hidden="true" />}
          </div>

          <div className="np-controls">
            <button type="button" className="np-turn" disabled={shown === 0} onClick={() => show(shown - 1)}>
              <span aria-hidden="true">←</span> {t('lp.press.prev')}
            </button>
            <p className="np-count" aria-live="polite">
              {a == null ? t('lp.press.page', { n: b + 1, total: P }) : t('lp.press.pages', { a: a + 1, b: b + 1, total: P })}
              {pin && shown < V - 1 && (
                <span className="np-cue">
                  <span className="np-sep"> · </span>
                  {t('lp.press.scrollCue')}
                </span>
              )}
            </p>
            <button type="button" className="np-turn" disabled={shown === V - 1} onClick={() => show(shown + 1)}>
              {t('lp.press.next')} <span aria-hidden="true">→</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
