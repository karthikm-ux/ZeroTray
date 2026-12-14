import { useCallback, useEffect, useRef, useState } from 'react';
import { EnvelopeError, unpackEnvelope } from '../crypto/envelope.js';
import { DecryptError, decryptDocument, vendorUnwrap, verifyDownload, zero } from '../crypto/zfpv.js';
import { downloadBlob, vendorApi } from '../lib/api.js';
import { drawBlurred } from '../pdf/blur.js';
import { PRINT_BATCH, printJob, printState } from '../pdf/printCanvas.js';
import { destroyCanvas, openPdf, parsePageRange, renderPageToCanvas } from '../pdf/render.js';

const SCREEN_WIDTH_PX = 900;
const OP_FIELDS = ['pages', 'copies', 'duplex', 'color_mode', 'privacy_mode'];

function useBlackout() {
  const [paused, setPaused] = useState(false);
  useEffect(() => {
    const hide = () => !printState.active && setPaused(true);
    const onVisibility = () => document.visibilityState === 'hidden' && hide();
    window.addEventListener('blur', hide);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('blur', hide);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);
  return [paused, setPaused];
}

const secondsLeft = (deadline) => Math.max(0, Math.round(deadline - Date.now() / 1000));

export default function VendorSession({ claim, onClosed }) {
  const [phase, setPhase] = useState('fetching');
  const [message, setMessage] = useState('');
  const [meta, setMeta] = useState(null);
  const [pageIdx, setPageIdx] = useState(0);
  const [batch, setBatch] = useState(0);
  const [printed, setPrinted] = useState(0);
  const [deadline, setDeadline] = useState(claim.deadline);
  const [extensionUsed, setExtensionUsed] = useState(claim.extension_used);
  const [left, setLeft] = useState(secondsLeft(claim.deadline));
  const [paused, setPaused] = useBlackout();
  const pdfRef = useRef(null);
  const regionsRef = useRef({});
  const screenRef = useRef(null);
  const canvasRef = useRef(null);
  const closingRef = useRef(false);
  const sid = claim.session_id;

  const wipe = useCallback(
    async (reason, { callShred = true, keepalive = false } = {}) => {
      if (closingRef.current) return;
      closingRef.current = true;
      destroyCanvas(canvasRef.current);
      canvasRef.current = null;
      regionsRef.current = {};
      const doc = pdfRef.current;
      pdfRef.current = null;
      await doc?.close().catch(() => {});
      let shredError = '';
      if (callShred) await vendorApi.shred(sid, keepalive).catch((e) => (shredError = e.message));
      setPhase(shredError ? 'shred-failed' : 'shredded');
      setMessage(shredError ? `${reason}. Local buffers cleared, but the shred call failed (${shredError}); the 3-minute timer will still delete it.` : reason);
      setTimeout(onClosed, 3000);
    },
    [sid, onClosed],
  );

  useEffect(() => {
    let cancelled = false;
    (async () => {
      let blob;
      let plain;
      try {
        blob = await downloadBlob(claim.download_url);
        await verifyDownload(blob, claim.expected_sha256);
        await vendorApi.confirmFetch(sid);
        setPhase('decrypting');
        const dek = await vendorUnwrap({ privateKey: claim.key.privateKey, vendorPub: claim.key.pub, claim });
        plain = await decryptDocument(blob, dek, sid);
        zero(blob);
        const env = unpackEnvelope(plain);
        if (OP_FIELDS.some((f) => env.meta[f] !== claim.meta[f])) throw new EnvelopeError('queue metadata does not match the encrypted metadata');
        const opened = await openPdf(env.pdf);
        zero(plain);
        if (cancelled || closingRef.current) return opened.close();
        pdfRef.current = opened;
        regionsRef.current = env.meta.regions;
        setMeta({ ...env.meta, regions: undefined, printPages: parsePageRange(env.meta.page_range).filter((p) => p <= opened.doc.numPages) });
        setPhase('ready');
      } catch (e) {
        zero(blob);
        zero(plain);
        if (cancelled) return;
        if (e instanceof DecryptError || e instanceof EnvelopeError) wipe(`REFUSED — ${e.message}. Nothing was rendered`);
        else wipe(`Could not open job: ${e.message}`);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (phase !== 'ready' && phase !== 'printing') return undefined;
    let cancelled = false;
    const pageNum = meta.printPages[pageIdx];
    (async () => {
      try {
        const crisp = await renderPageToCanvas(pdfRef.current.doc, pageNum, SCREEN_WIDTH_PX);
        const screen = document.createElement('canvas');
        drawBlurred(screen, crisp, meta.privacy_mode, regionsRef.current[pageNum] || []);
        destroyCanvas(crisp);
        if (cancelled || closingRef.current) return destroyCanvas(screen);
        destroyCanvas(canvasRef.current);
        screen.className = 'screen-page';
        canvasRef.current = screen;
        screenRef.current?.replaceChildren(screen);
      } catch (e) {
        if (!cancelled) wipe(`Render aborted: ${e.message}`);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [phase === 'ready' || phase === 'printing', pageIdx, meta]);

  useEffect(() => {
    const t = setInterval(() => {
      const s = secondsLeft(deadline);
      setLeft(s);
      if (s === 0) wipe('Time up — Document Shredded, Buffers Cleared');
    }, 500);
    return () => clearInterval(t);
  }, [deadline, wipe]);

  useEffect(() => {
    const t = setInterval(async () => {
      const s = await vendorApi.status(sid).catch(() => null);
      if (s && !['CLAIMED', 'FETCHED'].includes(s.status)) wipe('Customer shredded it — Document Shredded, Buffers Cleared', { callShred: false });
    }, 2500);
    const onHide = () => wipe('Tab closed', { keepalive: true });
    window.addEventListener('pagehide', onHide);
    return () => {
      clearInterval(t);
      window.removeEventListener('pagehide', onHide);
    };
  }, [sid, wipe]);

  const batches = meta ? Math.ceil(meta.printPages.length / PRINT_BATCH) : 0;
  const doPrint = useCallback(async () => {
    if (!pdfRef.current || phase !== 'ready') return;
    setPhase('printing');
    try {
      const pages = meta.printPages.slice(batch * PRINT_BATCH, (batch + 1) * PRINT_BATCH);
      await printJob({ doc: pdfRef.current.doc, pages, meta, counterTag: claim.counter_tag, shopId: claim.vendor_account_id });
      setPrinted((n) => n + 1);
      setBatch((b) => (b + 1) % batches);
    } catch (e) {
      setMessage(`Print problem: ${e.message}`);
    } finally {
      setPaused(false);
      if (!closingRef.current) setPhase('ready');
    }
  }, [phase, meta, batch, batches, claim]);

  useEffect(() => {
    const onKey = (e) => {
      if ((e.ctrlKey || e.metaKey) && ['p', 's'].includes(e.key.toLowerCase())) {
        e.preventDefault();
        if (e.key.toLowerCase() === 'p') doPrint();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [doPrint]);

  async function extend() {
    try {
      const r = await vendorApi.extend(sid);
      setDeadline(r.deadline);
      setExtensionUsed(true);
    } catch (e) {
      setMessage(e.message === 'extension_already_used' ? 'Extension already used.' : e.message);
    }
  }

  const over = phase === 'shredded' || phase === 'shred-failed';
  if (over) {
    return (
      <section className={`shredded-banner ${phase}`}>
        <h2>{phase === 'shredded' ? 'Document Shredded — Buffers Cleared' : 'Local buffers cleared'}</h2>
        <p>{message}</p>
        <p className="hint">Best-effort wipe of app buffers. The guarantee is the deleted ciphertext plus the destroyed keys.</p>
      </section>
    );
  }

  const pages = meta?.printPages ?? [];
  const batchPages = pages.slice(batch * PRINT_BATCH, (batch + 1) * PRINT_BATCH);
  return (
    <section className="session" onContextMenu={(e) => e.preventDefault()}>
      <aside className="session-meta">
        <div className="counter-tag">#{claim.counter_tag}</div>
        <div className={`countdown ${left < 30 ? 'urgent' : ''}`}>
          {Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')}
        </div>
        {meta && (
          <ul className="badges">
            <li>
              {pages.length} {pages.length === 1 ? 'page' : 'pages'} ({meta.page_range})
            </li>
            <li>A4 · {meta.color_mode === 'bw' ? 'B&W' : 'COLOUR'}</li>
            <li className="strong">
              {meta.copies} {meta.copies === 1 ? 'COPY' : 'COPIES'}
            </li>
            {meta.duplex && <li className="strong">DOUBLE-SIDED</li>}
            <li>{meta.privacy_mode === 'full_blind' ? 'FULL BLIND' : 'SAFE PREVIEW'}</li>
            <li>{meta.watermark === null ? 'NO WATERMARK' : `Purpose: ${meta.watermark}`}</li>
            <li>Print dialogs opened: {printed}</li>
          </ul>
        )}
        <button className="primary big" onClick={doPrint} disabled={phase !== 'ready'}>
          {phase === 'fetching' ? 'Fetching…' : phase === 'decrypting' ? 'Decrypting…' : phase === 'printing' ? 'Printing…' : batches > 1 ? `Print pages ${batchPages[0]}–${batchPages.at(-1)} (${batch + 1}/${batches})` : 'Print'}
        </button>
        <button className="secondary" onClick={extend} disabled={extensionUsed}>
          +2:00
        </button>
        <button className="danger" onClick={() => wipe('Done — Document Shredded, Buffers Cleared')}>
          Done & Clear
        </button>
        {message && <p className="error">{message}</p>}
      </aside>
      <div className="screen-area">
        {pages.length > 1 && (
          <div className="pager">
            <button className="secondary" disabled={pageIdx === 0} onClick={() => setPageIdx((i) => i - 1)}>
              ‹
            </button>
            <span>
              Page {pages[pageIdx]} ({pageIdx + 1}/{pages.length})
            </span>
            <button className="secondary" disabled={pageIdx === pages.length - 1} onClick={() => setPageIdx((i) => i + 1)}>
              ›
            </button>
          </div>
        )}
        <div className="screen-pages" ref={screenRef} />
      </div>
      {paused && (
        <div className="blackout" onClick={() => setPaused(false)}>
          <h2>Session Paused</h2>
          <p>Click to resume</p>
        </div>
      )}
    </section>
  );
}
