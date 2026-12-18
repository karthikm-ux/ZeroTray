import { useEffect, useState } from 'react';
import { packEnvelope } from '../crypto/envelope.js';
import { zero } from '../crypto/zfpv.js';
import { detectRegions } from '../detect/textLayer.js';
import { filesToPdf } from '../lib/toPdf.js';
import { openPdf, parsePageRange } from '../pdf/render.js';
import PrintSettings, { DEFAULT_SETTINGS } from './PrintSettings.jsx';
import RegionEditor from './RegionEditor.jsx';

const MAX_BYTES = 10 * 1024 * 1024;
const MAX_PAGES = 50;
const round = (v) => Math.round(v * 1e4) / 1e4;

export default function DocumentForm({ submitLabel, onEnvelope, disabled }) {
  const [pdf, setPdf] = useState(null);
  const [regions, setRegions] = useState({});
  const [settings, setSettings] = useState(DEFAULT_SETTINGS);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');

  useEffect(
    () => () => {
      zero(pdf?.bytes);
      pdf?.close();
    },
    [pdf],
  );

  async function loadFiles(files) {
    if (!files.length) return;
    setError('');
    setBusy('Preparing the document on this device…');
    let bytes;
    try {
      bytes = await filesToPdf(files);
      if (bytes.length > MAX_BYTES) throw new Error('the document is over 10 MB');
      const opened = await openPdf(bytes);
      const pages = opened.doc.numPages;
      if (pages > MAX_PAGES) {
        await opened.close();
        throw new Error(`the document has ${pages} pages; the limit is ${MAX_PAGES}`);
      }
      setBusy('Looking for Aadhaar, PAN, phone numbers… (on this device only)');
      const found = {};
      for (let p = 1; p <= pages; p++) found[p] = await detectRegions(opened.doc, p);
      setRegions(found);
      setSettings((s) => ({ ...s, page_range: `1-${pages}` }));
      setPdf({ ...opened, bytes });
    } catch (e) {
      zero(bytes);
      setError(`Could not use that file: ${e.message}`);
    } finally {
      setBusy('');
    }
  }

  function changeDocument() {
    setPdf(null);
    setRegions({});
    setSettings((s) => ({ ...s, page_range: DEFAULT_SETTINGS.page_range }));
    setError('');
  }

  async function submit(e) {
    e.preventDefault();
    setError('');
    const pages = pdf.doc.numPages;
    const selected = parsePageRange(settings.page_range);
    if (!selected.length || !selected.every((p) => p >= 1 && p <= pages)) return setError(`Pages must be within 1-${pages}.`);
    const { add_watermark, watermark, ...printOptions } = settings;
    const meta = {
      pages,
      ...printOptions,
      watermark: add_watermark ? watermark.trim().toUpperCase() : null,
      regions: Object.fromEntries(Object.entries(regions).map(([p, rs]) => [p, rs.map((r) => r.box.map(round))])),
    };
    try {
      await onEnvelope(packEnvelope(meta, pdf.bytes), meta);
    } catch (err) {
      setError(err.message);
    }
  }

  const found = Object.values(regions).flat().length;
  return (
    <>
      {!pdf && (
        <section className="card">
          <label className="file-pick">
            <span>Choose a PDF or photos</span>
            <input
              type="file"
              multiple
              accept="application/pdf,.pdf,image/*"
              onChange={(e) => loadFiles([...e.target.files])}
              disabled={!!busy}
            />
          </label>
          <p className="hint">Pick several files to join them into one document, in the order you select them.</p>
        </section>
      )}
      {pdf && (
        <form className="card" onSubmit={submit}>
          <div className="form-head">
            <h2>Check the boxes</h2>
            <button type="button" className="secondary" onClick={changeDocument} disabled={!!busy}>
              Change document
            </button>
          </div>
          <p className="hint">
            {found
              ? `${found} sensitive fields found. This is a suggestion, not a guarantee: remove wrong boxes with ×, and drag to box anything missed.`
              : 'No sensitive text found. Photos and scans can’t be checked, so drag to box anything private, or keep Full Blind on.'}
          </p>
          <RegionEditor doc={pdf.doc} pages={Array.from({ length: pdf.doc.numPages }, (_, i) => i + 1)} regions={regions} onChange={setRegions} />
          <PrintSettings settings={settings} onChange={setSettings} />
          <button type="submit" className="primary big" disabled={disabled}>
            {submitLabel}
          </button>
        </form>
      )}
      {busy && <p className="busy">{busy}</p>}
      {error && <p className="error">{error}</p>}
    </>
  );
}
