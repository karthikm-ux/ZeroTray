import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { packEnvelope } from '../crypto/envelope.js';
import { customerWrap, encryptDocument, sha256Base64, zero } from '../crypto/zfpv.js';
import { detectRegions } from '../detect/textLayer.js';
import { customerApi, uploadBlob, withRetry } from '../lib/api.js';
import { b64url } from '../lib/b64.js';
import { parseQrFragment } from '../lib/qr.js';
import { openPdf, parsePageRange } from '../pdf/render.js';
import PrintSettings, { DEFAULT_SETTINGS } from './PrintSettings.jsx';
import RegionEditor from './RegionEditor.jsx';

const MAX_BYTES = 10 * 1024 * 1024;
const MAX_PAGES = 50;
const ERRORS = {
  qr_expired: 'That QR code has expired or was already used. Ask the shop to show a new one and scan again.',
  unknown_qr: 'That QR code is not recognised. Scan the code on the shop’s screen again.',
  queue_full: 'This shop has too many waiting jobs. Try again in a few minutes.',
};

export const saveSession = (sid, data) => sessionStorage.setItem(`kaagaz.s.${sid}`, JSON.stringify(data));

function Verify({ qr, onConfirm, busy }) {
  const secondsLeft = Math.max(0, qr.expiry - Math.floor(Date.now() / 1000));
  return (
    <section className="card center">
      <p className="hint">Check this matches the shop’s screen before sending anything</p>
      <h2>{qr.shop_name}</h2>
      <div className="pairing-tag">{qr.pairing_tag}</div>
      <p className="hint">QR valid for {secondsLeft}s more</p>
      <button className="primary big" onClick={onConfirm} disabled={busy || secondsLeft === 0}>
        Yes, it matches
      </button>
      <p className="hint">Different code or shop name? Don’t continue. Ask the shopkeeper to refresh their screen.</p>
    </section>
  );
}

export default function CustomerScan() {
  const navigate = useNavigate();
  const [qr] = useState(() => parseQrFragment(window.location.hash));
  const [session, setSession] = useState(null);
  const [pdf, setPdf] = useState(null);
  const [regions, setRegions] = useState({});
  const [settings, setSettings] = useState(DEFAULT_SETTINGS);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (qr) history.replaceState(null, '', '/s');
  }, [qr]);

  useEffect(
    () => () => {
      zero(pdf?.bytes);
      pdf?.close();
    },
    [pdf],
  );

  async function confirm() {
    setError('');
    setBusy('Connecting to the shop…');
    try {
      const s = await customerApi.createSession({ shop_session_id: qr.shop_session_id });
      const sameKey = s.vendor_pub === b64url(qr.vendorPubRaw) && s.vendor_account_id === qr.vendor_account_id && s.pairing_tag === qr.pairing_tag;
      if (!sameKey) throw new Error('KEY MISMATCH: the server returned a different shop key than the QR code. Stop and tell the shopkeeper.');
      setSession(s);
      saveSession(s.session_id, { token: s.customer_token, counter_tag: s.counter_tag, pairing_tag: qr.pairing_tag, shop_name: qr.shop_name });
    } catch (e) {
      setError(ERRORS[e.message] || e.message);
    } finally {
      setBusy('');
    }
  }

  async function loadFile(file) {
    setError('');
    if (!file) return;
    if (file.size > MAX_BYTES) return setError('That file is over 10 MB.');
    setBusy('Reading the document on this phone…');
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const opened = await openPdf(bytes);
      if (opened.doc.numPages > MAX_PAGES) {
        await opened.close();
        zero(bytes);
        return setError(`Max ${MAX_PAGES} pages per job.`);
      }
      setBusy('Looking for Aadhaar, PAN, phone numbers… (on this phone only)');
      const found = {};
      for (let p = 1; p <= opened.doc.numPages; p++) found[p] = await detectRegions(opened.doc, p);
      setRegions(found);
      setSettings((s) => ({ ...s, page_range: `1-${opened.doc.numPages}` }));
      setPdf({ ...opened, bytes });
    } catch (e) {
      setError(`Could not open that PDF: ${e.message}`);
    } finally {
      setBusy('');
    }
  }

  async function send(e) {
    e.preventDefault();
    setError('');
    const pages = pdf.doc.numPages;
    if (!parsePageRange(settings.page_range).every((p) => p >= 1 && p <= pages)) return setError(`Pages must be within 1-${pages}.`);
    let envelope;
    let blob;
    try {
      setBusy('Encrypting on this phone…');
      const { add_watermark, watermark, ...printOptions } = settings;
      const meta = {
        pages,
        ...printOptions,
        watermark: add_watermark ? watermark.trim().toUpperCase() : null,
        regions: Object.fromEntries(Object.entries(regions).map(([p, rs]) => [p, rs.map((r) => r.box.map((v) => Math.round(v * 1e4) / 1e4))])),
      };
      envelope = packEnvelope(meta, pdf.bytes);
      const sealed = await encryptDocument(envelope, session.session_id);
      blob = sealed.blob;
      zero(envelope);
      const sha = await sha256Base64(blob);
      const op = { pages, copies: meta.copies, duplex: meta.duplex, color_mode: meta.color_mode, privacy_mode: meta.privacy_mode };
      setBusy('Uploading ciphertext…');
      const { upload } = await customerApi.uploadUrl(session.session_id, session.customer_token, { ciphertext_sha256: sha, size: blob.length, ...op });
      await uploadBlob(upload, blob);
      setBusy('Handing the key to the shop’s screen…');
      const wrapped = await customerWrap({
        dek: sealed.dek,
        vendorPub: qr.vendorPubRaw,
        sessionId: session.session_id,
        shopSessionId: qr.shop_session_id,
        vendorAccountId: qr.vendor_account_id,
      });
      const idem = crypto.randomUUID();
      await withRetry(() => customerApi.handoff(session.session_id, session.customer_token, idem, { ...wrapped, ciphertext_sha256: sha }));
      zero(blob);
      navigate(`/c/${session.session_id}`, { replace: true });
    } catch (err) {
      zero(envelope);
      zero(blob);
      setError(`Could not send: ${ERRORS[err.message] || err.message}`);
    } finally {
      setBusy('');
    }
  }

  if (!qr) {
    return (
      <main className="customer">
        <section className="card">
          <h2>Scan the QR code on the shop’s screen</h2>
          <p className="hint">Use your phone’s camera app. The code changes every 2 minutes and works once.</p>
        </section>
      </main>
    );
  }

  return (
    <main className="customer">
      <header className="brand">
        <h1>Kaagaz</h1>
        <p>Encrypted on your phone. Deleted from the cloud the moment the shop opens it.</p>
      </header>

      {!session && <Verify qr={qr} onConfirm={confirm} busy={!!busy} />}

      {session && !pdf && (
        <section className="card">
          <p>
            Connected to <strong>{qr.shop_name}</strong> · your number is <strong>#{session.counter_tag}</strong>
          </p>
          <label className="file-pick">
            <span>Choose a PDF</span>
            <input type="file" accept="application/pdf,.pdf" onChange={(e) => loadFile(e.target.files[0])} disabled={!!busy} />
          </label>
        </section>
      )}

      {session && pdf && (
        <form className="card" onSubmit={send}>
          <h2>Check the boxes</h2>
          <p className="hint">
            {Object.values(regions).flat().length} sensitive fields found. This is a suggestion, not a guarantee: remove wrong boxes with ×, drag to box anything missed. Boxed areas
            stay blurred on the shop’s screen in Safe Preview.
          </p>
          <RegionEditor doc={pdf.doc} pages={Array.from({ length: pdf.doc.numPages }, (_, i) => i + 1)} regions={regions} onChange={setRegions} />
          <PrintSettings settings={settings} onChange={setSettings} />
          <button type="submit" className="primary big" disabled={!!busy}>
            Encrypt & Send to {qr.shop_name}
          </button>
        </form>
      )}

      {busy && <p className="busy">{busy}</p>}
      {error && <p className="error">{error}</p>}
    </main>
  );
}
