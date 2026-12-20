import { useCallback, useEffect, useState } from 'react';
import { PAPERS } from './pdf/printCanvas.js';

export default function PrintModal({ meta, lastPrinter, resumeText, onPrint, onClose }) {
  const [printers, setPrinters] = useState(null);
  const [printer, setPrinter] = useState('');
  const [color, setColor] = useState(meta.color_mode === 'color');
  const [duplex, setDuplex] = useState(meta.duplex);
  const [paper, setPaper] = useState('A4');
  const [error, setError] = useState('');

  const refresh = useCallback(async () => {
    setError('');
    setPrinters(null);
    try {
      const found = await window.zerotray.printers();
      setPrinters(found);
      const usable = found.filter((p) => !p.keepsCopies && p.direct);
      // Prefer the last printer used, then any printer Windows says is ready.
      const pick = usable.find((p) => p.name === lastPrinter && !p.problem) ?? usable.find((p) => !p.problem) ?? usable.find((p) => p.name === lastPrinter) ?? usable[0];
      setPrinter(pick?.name ?? '');
    } catch (e) {
      setPrinters([]);
      setError(`Could not check the printers: ${e.message}`);
    }
  }, [lastPrinter]);
  useEffect(() => {
    refresh();
  }, [refresh]);

  const chosen = printers?.find((p) => p.name === printer);

  return (
    <div className="modal-back">
      <form
        className="modal"
        onSubmit={(e) => {
          e.preventDefault();
          onPrint({ printer, color, duplex, paper });
        }}
      >
        <h2>Print</h2>
        <div className="locked">
          <div>
            <span>Copies · set by customer</span>
            <strong>{meta.copies}</strong>
          </div>
          <div>
            <span>Pages · set by customer</span>
            <strong>{meta.page_range}</strong>
          </div>
        </div>
        <label>
          Printer
          <select required value={printer} onChange={(e) => setPrinter(e.target.value)} disabled={!printers?.length}>
            {printers === null && <option value="">Looking for printers…</option>}
            {printers?.length > 0 && !printer && <option value="">No usable printer</option>}
            {printers?.length === 0 && <option value="">No printer found</option>}
            {printers?.map((p) => (
              <option key={p.name} value={p.name} disabled={p.keepsCopies || !p.direct}>
                {p.displayName}
                {p.keepsCopies && ' (keeps copies)'}
                {!p.keepsCopies && !p.direct && ' (saves jobs to disk)'}
                {!p.keepsCopies && p.direct && p.problem && ` (${p.problem.replace(/^(is|has|needs) /, '')})`}
              </option>
            ))}
          </select>
        </label>
        <p className="hint">PDF, OneNote, XPS and fax printers are hidden.</p>
        {chosen?.problem && (
          <p className="error">
            Windows says {chosen.displayName} {chosen.problem}. Fix it, then click Refresh. A printer that can’t print holds the document in its
            queue until it is cancelled.
          </p>
        )}
        {printers?.some((p) => !p.keepsCopies && !p.direct) && (
          <p className="error">
            A printer marked “saves jobs to disk” first writes each document to a file Windows keeps on this PC. To use it: in Windows Settings, open Printers & scanners, choose this printer, then Printer properties, Advanced, and select “Print directly to the printer”. Then click Refresh.
          </p>
        )}
        {printers?.some((p) => p.keepsCopies) && (
          <p className="error">
            A printer marked “keeps copies” saves every document. To use it, open its Printer properties in Windows, choose Advanced, turn off “Keep printed documents”, then click Refresh.
          </p>
        )}
        <div className="grid">
          <label>
            Colour
            <select value={color ? 'color' : 'bw'} onChange={(e) => setColor(e.target.value === 'color')}>
              <option value="bw">Black & white</option>
              <option value="color">Colour</option>
            </select>
          </label>
          <label>
            Paper
            <select value={paper} onChange={(e) => setPaper(e.target.value)}>
              {Object.keys(PAPERS).map((p) => (
                <option key={p}>{p}</option>
              ))}
            </select>
          </label>
        </div>
        <label className="check">
          <input type="checkbox" checked={duplex} onChange={(e) => setDuplex(e.target.checked)} /> Double-sided
        </label>
        {resumeText && <p className="error">{resumeText}</p>}
        {error && <p className="error">{error}</p>}
        <div className="modal-actions">
          <button type="button" className="secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="secondary" onClick={refresh}>
            Refresh
          </button>
          <button type="submit" className="primary" disabled={!printer || Boolean(chosen?.problem)}>
            Print now
          </button>
        </div>
      </form>
    </div>
  );
}
