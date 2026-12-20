import { useCallback, useEffect, useRef, useState } from 'react';
import { EnvelopeError, unpackEnvelope } from '../../frontend/src/crypto/envelope.js';
import { DecryptError, decryptDocument, vendorUnwrap, verifyDownload, zero } from '../../frontend/src/crypto/zfpv.js';
import { downloadBlob } from '../../frontend/src/lib/api.js';
import { destroyCanvas, openPdf, parsePageRange, renderPageToCanvas } from '../../frontend/src/pdf/render.js';
import { vendorApi } from './lib/vendorApi.js';
import { drawBlackedOut } from './pdf/blackout.js';
import { printJob, printState } from './pdf/printCanvas.js';
import { stampWatermark, watermarkText } from './pdf/watermark.js';
import PrintModal from './PrintModal.jsx';
import { alertText } from './lib/printAlerts.js';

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

const newPrintTitle = () => `ZeroTray-${[...crypto.getRandomValues(new Uint8Array(4))].map((b) => b.toString(16).padStart(2, '0')).join('')}`;

// Where the open job is: downloaded (the relay deletes its copy as soon as the app confirms), decrypted in memory,
// sent to the printer, then cleared. A job closed without printing shows the printer step as skipped.
const STEPS = [
  ['fetch', 'Downloaded · cloud copy deleted'],
  ['decrypt', 'Decrypted in memory'],
  ['print', 'Sent to the printer'],
  ['clear', 'Buffers cleared · job shredded'],
];
function JobSteps({ phase, printed }) {
  const over = phase === 'shredded' || phase === 'shred-failed';
  const at = { fetching: 0, decrypting: 1, ready: 2, printing: 2 }[phase] ?? 4;
  const state = (i) => {
    if (i === 2 && over && !printed) return 'skipped';
    if (i === 3 && phase === 'shred-failed') return 'warn';
    if (i < at || over) return 'done';
    if (i === at) return phase === 'ready' ? 'todo' : 'active';
    return 'todo';
  };
  return (
    <ol className="job-steps" aria-label="Job progress">
      {STEPS.map(([key, text], i) => (
        <li key={key} data-state={state(i)}>
          {text}
        </li>
      ))}
    </ol>
  );
}

export default function VendorSession({ claim, lastPrinter, onClosed, onPrinted, onPrintStart }) {
  const [phase, setPhase] = useState('fetching');
  const [printed, setPrinted] = useState(false);
  const [message, setMessage] = useState('');
  const [meta, setMeta] = useState(null);
  const [pageIdx, setPageIdx] = useState(0);
  const [choosing, setChoosing] = useState(false);
  const [progress] = useState(() => ({ title: newPrintTitle(), sent: 0, total: 0 }));
  const [deadline, setDeadline] = useState(claim.deadline);
  const deadlineRef = useRef(claim.deadline);
  deadlineRef.current = deadline;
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
      setMessage(
        shredError ? `${reason}. Local buffers cleared, but the shred call failed (${shredError}); the 3-minute timer will still delete it.` : reason,
      );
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

  const preview = meta?.privacy_mode === 'safe_preview';

  useEffect(() => {
    if (!preview || (phase !== 'ready' && phase !== 'printing')) return undefined;
    let cancelled = false;
    const pageNum = meta.printPages[pageIdx];
    (async () => {
      try {
        const crisp = await renderPageToCanvas(pdfRef.current.doc, pageNum, SCREEN_WIDTH_PX);
        const screen = document.createElement('canvas');
        drawBlackedOut(screen, crisp, regionsRef.current[pageNum] || []);
        destroyCanvas(crisp);
        stampWatermark(screen, watermarkText([claim.vendor_account_id, `#${claim.counter_tag}`]));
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
  }, [preview, phase === 'ready' || phase === 'printing', pageIdx, meta]);

  useEffect(() => {
    const t = setInterval(() => {
      const s = secondsLeft(deadline);
      setLeft(s);
      if (s === 0 && !printState.active) wipe('Time up — Document Shredded, Buffers Cleared');
    }, 500);
    return () => clearInterval(t);
  }, [deadline, wipe]);

  useEffect(() => {
    const t = setInterval(async () => {
      // While pages are going to the printer, let them finish (as the countdown does): print() clears the job right
      // after. Stopping halfway would leave the customer with part of a document.
      if (printState.active) return;
      const s = await vendorApi.status(sid).catch(() => null);
      if (s && !printState.active && !['CLAIMED', 'FETCHED'].includes(s.status)) {
        wipe(
          s.status === 'SHREDDED' && secondsLeft(deadlineRef.current) > 0
            ? 'Customer shredded it — Document Shredded, Buffers Cleared'
            : 'Time up — Document Shredded, Buffers Cleared',
          {
            callShred: false,
          },
        );
      }
    }, 2500);
    const onHide = () => wipe('App closed', { keepalive: true });
    window.addEventListener('pagehide', onHide);
    const stopListening = window.zerotray.onClosing(async () => {
      await wipe('App closed');
      window.zerotray.closedClean();
    });
    return () => {
      clearInterval(t);
      stopListening();
      window.removeEventListener('pagehide', onHide);
    };
  }, [sid, wipe]);

  useEffect(() => {
    window.zerotray.setJobOpen(true);
    return () => {
      window.zerotray.setJobOpen(false);
    };
  }, []);

  // If this screen goes away without the job being closed (the shop was signed out or blocked mid-job), still clear
  // the document from memory and tell the relay to shred it. wipe() does nothing if the job was already closed.
  const wipeRef = useRef(wipe);
  wipeRef.current = wipe;
  useEffect(() => () => wipeRef.current('Signed out', { keepalive: true }), []);

  // The app stopped this print in the Windows queue (main/spooler.js): clear the document and shred the job now.
  useEffect(
    () => window.zerotray.onPrintAlert(({ title, reason }) => title === progress.title && wipe(`Print #${claim.counter_tag} ${alertText(reason)}`)),
    [progress, wipe, claim.counter_tag],
  );

  async function print(choice) {
    onPrintStart(progress.title, sid, claim.counter_tag);
    setChoosing(false);
    setMessage('');
    setPhase('printing');
    const purpose = meta.watermark === null ? null : watermarkText([meta.watermark, `#${claim.counter_tag}`, claim.vendor_account_id]);
    try {
      await printJob({ ...choice, doc: pdfRef.current.doc, pages: meta.printPages, copies: meta.copies, text: purpose, progress });
      onPrinted(claim.counter_tag, choice.printer, progress.title);
      setPrinted(true);
      await wipe('Sent to the printer');
    } catch (e) {
      if (closingRef.current) onPrinted(claim.counter_tag, choice.printer, progress.title);
      else {
        // Nothing more is being sent for this attempt, so let its queue watch finish.
        window.zerotray.finishPrint(progress.title).catch(() => {});
        setMessage(`Print problem: ${e.message}`);
        setPhase('ready');
      }
    } finally {
      setPaused(false);
    }
  }

  useEffect(() => {
    const onKey = (e) => {
      if ((e.ctrlKey || e.metaKey) && ['p', 's'].includes(e.key.toLowerCase())) e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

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
        <JobSteps phase={phase} printed={printed} />
        <h2>{phase === 'shredded' ? 'Document Shredded — Buffers Cleared' : 'Local buffers cleared'}</h2>
        <p>{message}</p>
        <p className="hint">Best-effort wipe of app buffers. The relay’s copy and the key are gone.</p>
      </section>
    );
  }

  const pages = meta?.printPages ?? [];
  return (
    <section className="session" onContextMenu={(e) => e.preventDefault()}>
      <JobSteps phase={phase} printed={printed} />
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
          </ul>
        )}
        <button className="primary big" onClick={() => setChoosing(true)} disabled={phase !== 'ready'}>
          {{ fetching: 'Fetching…', decrypting: 'Decrypting…', printing: 'Printing…', ready: 'Print' }[phase]}
        </button>
        <button className="secondary" onClick={extend} disabled={extensionUsed}>
          +2:00
        </button>
        <button className="danger" onClick={() => wipe('Done — Document Shredded, Buffers Cleared')}>
          Done & Clear
        </button>
        {message && <p className="error">{message}</p>}
      </aside>
      {preview && (phase === 'ready' || phase === 'printing') ? (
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
      ) : (
        <div className={`doc-card ${phase === 'ready' || phase === 'printing' ? 'ready' : ''}`} aria-label="Document details">
          <div className="doc-card-tag">#{claim.counter_tag}</div>
          <p className="doc-card-specs">
            {pages.length || claim.meta.pages} {(pages.length || claim.meta.pages) === 1 ? 'page' : 'pages'} · A4 ·{' '}
            {claim.meta.color_mode === 'bw' ? 'B&W' : 'Colour'}
          </p>
          <p className="doc-card-specs">
            {claim.meta.copies} {claim.meta.copies === 1 ? 'copy' : 'copies'}
            {claim.meta.duplex ? ' · double-sided' : ''}
          </p>
          <p className="doc-card-note">
            {
              {
                fetching: 'Fetching…',
                decrypting: 'Decrypting…',
                printing: 'Printing…',
                ready: 'Content hidden. Only the printer receives the pages.',
              }[phase]
            }
          </p>
        </div>
      )}
      {choosing && (
        <PrintModal
          meta={meta}
          lastPrinter={lastPrinter}
          resumeText={progress.sent > 0 ? `Part ${progress.sent} of ${progress.total} was already sent. Printing continues with the rest.` : ''}
          onPrint={print}
          onClose={() => setChoosing(false)}
        />
      )}
      {paused && (
        <div className="blackout" onClick={() => setPaused(false)}>
          <h2>Session Paused</h2>
          <p>Click to resume</p>
        </div>
      )}
    </section>
  );
}
