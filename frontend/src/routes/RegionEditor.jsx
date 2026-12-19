import { useEffect, useRef, useState } from 'react';
import { useT } from '../i18n/index.jsx';
import { destroyCanvas, renderPageToCanvas } from '../pdf/render.js';

// Aadhaar, PAN, Email and IFSC read the same in every language; the rest are translated.
const TRANSLATED_KINDS = ['Manual', 'Phone', 'Account'];

function PagePreview({ doc, pageNum, regions, onChange, marking }) {
  const t = useT();
  const kindName = (kind) => (TRANSLATED_KINDS.includes(kind) ? t(`region.kind.${kind}`) : kind);
  const holder = useRef(null);
  const [drag, setDrag] = useState(null);
  // The box whose × is showing. One at a time, so the buttons don't cover a busy page.
  const [picked, setPicked] = useState(null);

  useEffect(() => {
    let canvas;
    let cancelled = false;
    renderPageToCanvas(doc, pageNum, 720).then((c) => {
      if (cancelled) return destroyCanvas(c);
      canvas = c;
      canvas.className = 'page-canvas';
      holder.current?.prepend(canvas);
    });
    return () => {
      cancelled = true;
      destroyCanvas(canvas);
    };
  }, [doc, pageNum]);

  const point = (e) => {
    const r = holder.current.getBoundingClientRect();
    return [Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), Math.min(1, Math.max(0, (e.clientY - r.top) / r.height))];
  };
  const onDown = (e) => {
    if (e.target.closest('.region-remove')) return;
    const box = e.target.closest('.region');
    if (box) return setPicked(Number(box.dataset.index));
    setPicked(null);
    // A finger scrolls the page unless marking is on; a mouse or pen always draws.
    if (e.pointerType === 'touch' && !marking) return;
    holder.current.setPointerCapture(e.pointerId);
    const p = point(e);
    setDrag({ from: p, to: p });
  };
  const onMove = (e) => drag && setDrag({ ...drag, to: point(e) });
  const onUp = () => {
    if (!drag) return;
    const [x0, y0] = drag.from;
    const [x1, y1] = drag.to;
    setDrag(null);
    const box = [Math.min(x0, x1), Math.min(y0, y1), Math.abs(x1 - x0), Math.abs(y1 - y0)];
    if (box[2] > 0.01 && box[3] > 0.005) onChange([...regions, { kind: 'Manual', box }]);
  };

  const live = drag && [Math.min(drag.from[0], drag.to[0]), Math.min(drag.from[1], drag.to[1]), Math.abs(drag.to[0] - drag.from[0]), Math.abs(drag.to[1] - drag.from[1])];
  const style = ([x, y, w, h]) => ({ left: `${x * 100}%`, top: `${y * 100}%`, width: `${w * 100}%`, height: `${h * 100}%` });

  return (
    <figure className="page-preview">
      <div ref={holder} className="page-holder" onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp}>
        {regions.map((r, i) => (
          <div key={i} data-index={i} className={`region region-${r.kind === 'Manual' ? 'manual' : 'auto'}${picked === i ? ' picked' : ''}`} style={style(r.box)}>
            <span className="region-label">{kindName(r.kind)}</span>
            <button type="button" className="region-remove" aria-label={t('region.remove', { kind: kindName(r.kind) })} onClick={() => {
                setPicked(null);
                onChange(regions.filter((_, j) => j !== i));
              }}>
              ×
            </button>
          </div>
        ))}
        {live && <div className="region region-drawing" style={style(live)} />}
      </div>
      <figcaption>{t('region.page', { n: pageNum })}</figcaption>
    </figure>
  );
}

export default function RegionEditor({ doc, pages, regions, onChange }) {
  const t = useT();
  const [marking, setMarking] = useState(false);
  const [history, setHistory] = useState([]);
  const change = (next) => {
    setHistory((h) => [...h.slice(-19), regions]);
    onChange(next);
  };
  const undo = () => {
    onChange(history.at(-1));
    setHistory((h) => h.slice(0, -1));
  };
  return (
    <div className={`region-editor${marking ? ' marking' : ''}`}>
      <div className="region-tools">
        <button type="button" className={marking ? 'tool on' : 'tool'} aria-pressed={marking} onClick={() => setMarking((m) => !m)}>
          {t('region.mark')}
        </button>
        <button type="button" className="tool" onClick={undo} disabled={!history.length}>
          {t('region.undo')}
        </button>
      </div>
      {marking && (
        <p className="hint" role="status">
          {t('region.marking')}
        </p>
      )}
      {pages.map((p) => (
        <PagePreview key={p} doc={doc} pageNum={p} marking={marking} regions={regions[p] || []} onChange={(next) => change({ ...regions, [p]: next })} />
      ))}
    </div>
  );
}
