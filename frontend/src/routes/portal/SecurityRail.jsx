import { useState } from 'react';
import { useT } from '../../i18n/index.jsx';

// What is happening to the document on this device, updated as the customer goes. Each line says only what the app
// really does at that point. `mode` is 'send' (to a shop now) or 'pack' (kept on this device for later).
//   doc: a document is open · marks: blackout boxes · locking: being encrypted · done: sent or packed
export default function SecurityRail({ mode, doc, marks, locking, done }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const state = (reached, active = false) => (reached ? 'done' : active ? 'active' : 'todo');
  const rows = [
    ['memory', state(true)],
    ['opened', state(doc)],
    ['marks', state(doc)],
    ['locked', state(done, locking)],
    [mode === 'pack' ? 'kept' : 'noKeys', state(done)],
  ];
  const current = rows.filter(([, s]) => s === 'done').length;
  return (
    <aside className={`sec-rail${open ? ' open' : ''}`} aria-label={t('rail.title')}>
      <button type="button" className="sec-rail-toggle" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <span className="sec-rail-dot" aria-hidden="true" />
        {t('rail.title')}
        <span className="sec-rail-count">
          {current}/{rows.length}
        </span>
      </button>
      <ol className="sec-rail-rows" aria-live="polite">
        {rows.map(([key, s]) => (
          <li key={key} data-state={s}>
            <span className="sec-rail-mark" aria-hidden="true" />
            <span>
              <strong>{t(`rail.${key}`, { n: marks })}</strong>
              <small>{t(`rail.${key}Note`)}</small>
            </span>
          </li>
        ))}
      </ol>
    </aside>
  );
}
