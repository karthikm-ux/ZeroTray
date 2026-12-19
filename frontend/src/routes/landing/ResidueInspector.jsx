// "Counter PC Residue Inspector": what one print leaves on a shared counter PC, the usual WhatsApp way versus
// ZeroTray. An illustration, labelled as one. The ZeroTray rows say only what the product really does: the shop app
// opens the file in memory, never saves it, and zero-fills and deletes the print spooler's files after printing.
import { useEffect, useRef, useState } from 'react';
import { useT } from '../../i18n/index.jsx';
import { useInView } from './prefs.js';

const ROWS = [
  { path: 'WhatsApp_Desktop\\Media\\Aadhaar_Copy.pdf', size: '412 KB' },
  { path: 'Downloads\\JEE_AdmitCard_Final.pdf', size: '1.3 MB' },
  { path: 'Windows\\System32\\spool\\PRINTERS\\00042.SPL', size: '2.8 MB' },
  { path: 'Recycle Bin\\Aadhaar_Copy (1).pdf', size: '412 KB' },
];
// It opens on WhatsApp, turns to ZeroTray after FIRST_MS, then keeps alternating. A click shows that side and the
// alternating resumes after IDLE_MS. A thin bar on the chosen tab shows when the next turn comes. With reduced
// motion the sides still alternate, just without the fades.
const FIRST_MS = 4500;
const DEMO_MS = 5400;
const IDLE_MS = 7500;

export default function ResidueInspector() {
  const t = useT();
  const ref = useRef(null);
  const inView = useInView(ref);
  const [safe, setSafe] = useState(false);
  // wait: how long this side stays before the next turn; turn counts every change so the timer bar restarts.
  const [{ wait, turn }, setClock] = useState({ wait: FIRST_MS, turn: 0 });

  useEffect(() => {
    if (!inView) return undefined;
    const timer = setTimeout(() => {
      setSafe((s) => !s);
      setClock((c) => ({ wait: DEMO_MS, turn: c.turn + 1 }));
    }, wait);
    return () => clearTimeout(timer);
  }, [inView, wait, turn]);

  const pick = (value) => {
    setSafe(value);
    setClock((c) => ({ wait: IDLE_MS, turn: c.turn + 1 }));
  };

  return (
    <figure ref={ref} className={`residue${safe ? ' is-clean' : ''}`} aria-labelledby="residue-cap">
      <div className="residue-bar">
        <span className="residue-dots" aria-hidden="true">
          <i />
          <i />
          <i />
        </span>
        <span className="residue-root">C:\Users\CounterPC\</span>
      </div>
      <div className="residue-toggle" role="radiogroup" aria-label={t('lp.res.title')}>
        {[false, true].map((value) => (
          <button key={String(value)} type="button" role="radio" aria-checked={safe === value} onClick={() => pick(value)}>
            {value ? t('lp.res.zt') : t('lp.res.wa')}
            {safe === value && (
              <i
                key={turn}
                className="residue-timer"
                style={{ animationDuration: `${wait}ms`, animationPlayState: inView ? 'running' : 'paused' }}
                aria-hidden="true"
              />
            )}
          </button>
        ))}
      </div>
      <ul className="residue-rows" aria-live="polite">
        {ROWS.map((row, i) => (
          <li key={row.path} style={{ '--i': i }}>
            <span className="residue-icon" aria-hidden="true" />
            <span className="residue-path">{row.path}</span>
            <span className="residue-size">{safe ? '0 B' : row.size}</span>
            <span className="residue-state">{t(`lp.res.${safe ? 'z' : 'w'}${i + 1}`)}</span>
          </li>
        ))}
      </ul>
      <p className="residue-sum">
        <span className="residue-light" aria-hidden="true" />
        {safe ? t('lp.res.leftZt') : t('lp.res.leftWa')}
      </p>
      <figcaption id="residue-cap" className="residue-note">
        {t('lp.res.note')}
      </figcaption>
    </figure>
  );
}
