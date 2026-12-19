import { useEffect, useState } from 'react';
import { packEnvelope } from '../crypto/envelope.js';
import { zero } from '../crypto/zfpv.js';
import { detectRegions } from '../detect/textLayer.js';
import { pageCount, useT } from '../i18n/index.jsx';
import { explain } from '../lib/send.js';
import { sampleFile } from '../lib/sample.js';
import { filesToPdf } from '../lib/toPdf.js';
import { openPdf, parsePageRange } from '../pdf/render.js';
import PrintSettings, { DEFAULT_SETTINGS } from './PrintSettings.jsx';
import RegionEditor from './RegionEditor.jsx';

const MAX_BYTES = 10 * 1024 * 1024;
const MAX_PAGES = 50;
const round = (v) => Math.round(v * 1e4) / 1e4;

// onStage (optional) hears where the customer is, for the security rail: { doc, marks, locking }.
export default function DocumentForm({ submitLabel, onEnvelope, disabled, onStage }) {
  const t = useT();
  const [pdf, setPdf] = useState(null);
  const [regions, setRegions] = useState({});
  const [settings, setSettings] = useState(DEFAULT_SETTINGS);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [locking, setLocking] = useState(false);
  const marks = Object.values(regions).flat().length;

  useEffect(() => {
    onStage?.({ doc: Boolean(pdf), marks, locking });
  }, [pdf, marks, locking, onStage]);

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
    setBusy(t('form.preparing'));
    let bytes;
    try {
      bytes = await filesToPdf(files);
      if (bytes.length > MAX_BYTES) throw new Error(t('form.tooBig'));
      const opened = await openPdf(bytes);
      const pages = opened.doc.numPages;
      if (pages > MAX_PAGES) {
        await opened.close();
        throw new Error(t('form.tooManyPages', { pages, max: MAX_PAGES }));
      }
      setBusy(t('form.detecting'));
      const found = {};
      for (let p = 1; p <= pages; p++) found[p] = await detectRegions(opened.doc, p);
      setRegions(found);
      setSettings((s) => ({ ...s, page_range: `1-${pages}` }));
      setPdf({ ...opened, bytes });
    } catch (e) {
      zero(bytes);
      setError(t('form.cantUse', { reason: e.message }));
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
    if (!selected.length || !selected.every((p) => p >= 1 && p <= pages)) return setError(t('form.pageRange', { pages }));
    const { add_watermark, watermark, ...printOptions } = settings;
    const meta = {
      pages,
      ...printOptions,
      watermark: add_watermark ? watermark.trim().toUpperCase() : null,
      regions: Object.fromEntries(Object.entries(regions).map(([p, rs]) => [p, rs.map((r) => r.box.map(round))])),
    };
    setLocking(true);
    try {
      await onEnvelope(packEnvelope(meta, pdf.bytes), meta);
    } catch (err) {
      setError(explain(err));
    } finally {
      setLocking(false);
    }
  }

  const found = Object.values(regions).flat().length;
  return (
    <>
      {!pdf && (
        <section className="card">
          <label className="file-pick">
            <span className="file-pick-title">{t('form.choose')}</span>
            <span className="file-pick-hint">{t('form.joinHint')}</span>
            <input
              type="file"
              multiple
              accept="application/pdf,.pdf,image/*"
              onChange={(e) => loadFiles([...e.target.files])}
              disabled={!!busy}
            />
          </label>
          <button type="button" className="sample-try" disabled={!!busy} onClick={async () => loadFiles([await sampleFile()])}>
            {t('form.sample')}
          </button>
        </section>
      )}
      {pdf && (
        <form className="document-form" onSubmit={submit}>
          <section className="card doc-bar">
            <strong>{pageCount(pdf.doc.numPages)}</strong>
            <button type="button" className="secondary" onClick={changeDocument} disabled={!!busy}>
              {t('form.change')}
            </button>
          </section>
          <section className="card">
            <h2>{t('form.checkBoxes')}</h2>
            <p className="hint">{found ? t('form.found', { n: found }) : t('form.noneFound')}</p>
            <RegionEditor doc={pdf.doc} pages={Array.from({ length: pdf.doc.numPages }, (_, i) => i + 1)} regions={regions} onChange={setRegions} />
          </section>
          <PrintSettings settings={settings} onChange={setSettings} />
          <div className="send-bar">
            {error && <p className="error">{error}</p>}
            <button type="submit" className="primary big" disabled={disabled}>
              {submitLabel}
            </button>
          </div>
        </form>
      )}
      {busy && <p className="busy">{busy}</p>}
      {error && !pdf && <p className="error">{error}</p>}
    </>
  );
}
