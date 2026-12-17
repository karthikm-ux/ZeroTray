import QRCode from 'qrcode';
import { useCallback, useEffect, useRef, useState } from 'react';
import { exportRawPublicKey, generateEphemeralECDH } from '../crypto/zfpv.js';
import { API_BASE, vendorApi } from '../lib/api.js';
import { authToken, login, usingCognito } from '../lib/auth.js';
import { b64url } from '../lib/b64.js';
import { qrUrl } from '../lib/qr.js';
import VendorSession from './VendorSession.jsx';

const CONSUMED_KEY_LIFETIME_MS = 16 * 60 * 1000;
const POLL_MS = 2500;

function Login({ onDone }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  return (
    <form
      className="card vendor-setup"
      onSubmit={async (e) => {
        e.preventDefault();
        setError('');
        try {
          await login(username.trim(), password, API_BASE);
          onDone();
        } catch (err) {
          setError(err.message);
        }
      }}
    >
      <h2>ZeroTray print portal</h2>
      <p className="hint">{usingCognito ? 'Sign in with your shop account.' : 'Local dev login (stand-in for Cognito).'}</p>
      <label>
        Username
        <input required autoComplete="username" value={username} onChange={(e) => setUsername(e.target.value)} />
      </label>
      <label>
        Password
        <input required type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
      </label>
      <button className="primary" type="submit">
        Sign in
      </button>
      {error && <p className="error">{error}</p>}
    </form>
  );
}

function QrPanel({ qr, image, url }) {
  const [now, setNow] = useState(Date.now() / 1000);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now() / 1000), 1000);
    return () => clearInterval(t);
  }, []);
  if (!qr) return <section className="qr-panel">Preparing a fresh QR…</section>;
  return (
    <section className="qr-panel">
      <img src={image} data-qr-url={url} alt="Scan to send a document to this shop" />
      <div className="pairing-label">Customer’s phone must show</div>
      <div className="pairing-tag">{qr.pairing_tag}</div>
      <div className="shop-name">{qr.shop_name}</div>
      <div className="hint">New code in {Math.max(0, Math.round(qr.expires_at - now))}s · single use</div>
    </section>
  );
}

export default function VendorPortal() {
  const [signedIn, setSignedIn] = useState(!!authToken.get());
  const [qr, setQr] = useState(null);
  const [qrImage, setQrImage] = useState({ src: '', url: '' });
  const [jobs, setJobs] = useState([]);
  const [claim, setClaim] = useState(null);
  const [error, setError] = useState('');
  const keys = useRef(new Map());
  const rotating = useRef(false);
  const started = useRef(false);

  const rotate = useCallback(async (reset = false) => {
    if (rotating.current) return;
    rotating.current = true;
    try {
      const pair = await generateEphemeralECDH();
      const pub = await exportRawPublicKey(pair.publicKey);
      const next = await vendorApi.openQr(b64url(pub), reset);
      keys.current.set(next.shop_session_id, { privateKey: pair.privateKey, pub, expires: next.expires_at * 1000, consumedAt: null });
      setQr(next);
      const url = qrUrl(window.location.origin, next, pub);
      setQrImage({ src: await QRCode.toDataURL(url, { width: 520, margin: 1, errorCorrectionLevel: 'M' }), url });
    } catch (e) {
      if (e.status === 401) setSignedIn(false);
      setError(`Could not open a QR session: ${e.message}`);
    } finally {
      rotating.current = false;
    }
  }, []);

  const prune = useCallback((liveIds) => {
    const t = Date.now();
    for (const [id, k] of keys.current) {
      const keep = liveIds.has(id) || (k.consumedAt ? t - k.consumedAt < CONSUMED_KEY_LIFETIME_MS : t < k.expires + 5000);
      if (!keep) keys.current.delete(id);
    }
  }, []);

  useEffect(() => {
    if (!signedIn || started.current) return;
    started.current = true;
    rotate(true);
  }, [signedIn, rotate]);

  useEffect(() => {
    if (!signedIn || claim) return undefined;
    let stopped = false;
    let timer;
    const tick = async () => {
      try {
        const r = await vendorApi.jobs();
        setJobs(r.jobs);
        const current = r.qr && keys.current.get(r.qr.shop_session_id);
        if (current && r.qr.status === 'CONSUMED' && !current.consumedAt) current.consumedAt = Date.now();
        prune(new Set(r.jobs.map((j) => j.shop_session_id)));
        if (!r.qr || r.qr.status !== 'ACTIVE' || r.qr.expires_at * 1000 - Date.now() < 3000) await rotate(false);
      } catch (e) {
        if (e.status === 401) setSignedIn(false);
      }
      if (!stopped) timer = setTimeout(tick, POLL_MS);
    };
    tick();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [signedIn, claim, rotate, prune]);

  async function accept(job) {
    setError('');
    const key = keys.current.get(job.shop_session_id);
    if (!key) {
      await vendorApi.shred(job.session_id).catch(() => {});
      return setError(`#${job.counter_tag}: this screen no longer holds the key for that QR, so it was shredded. Ask the customer to scan again.`);
    }
    try {
      const c = await vendorApi.claim(job.session_id);
      setClaim({ ...c, key });
    } catch (e) {
      setError(e.message === 'bad_state' ? 'That job was already taken, cancelled or shredded.' : e.message);
    }
  }

  async function reject(job) {
    try {
      await vendorApi.reject(job.session_id);
      keys.current.delete(job.shop_session_id);
      setJobs((js) => js.filter((j) => j.session_id !== job.session_id));
    } catch (e) {
      setError(e.message);
    }
  }

  if (!signedIn) {
    return (
      <main className="vendor">
        <Login
          onDone={() => {
            started.current = false;
            setSignedIn(true);
          }}
        />
      </main>
    );
  }

  return (
    <main className="vendor" onContextMenu={(e) => e.preventDefault()}>
      <header className="vendor-bar">
        <strong>ZeroTray · {qr?.shop_name ?? '…'}</strong>
        <span className={qr ? 'online' : 'offline'}>{qr ? 'ONLINE — READY FOR JOBS' : 'CONNECTING'}</span>
        <button
          className="link"
          onClick={() => {
            authToken.clear();
            keys.current.clear();
            setSignedIn(false);
          }}
        >
          Sign out
        </button>
      </header>
      {error && <p className="error">{error}</p>}
      {claim ? (
        <VendorSession
          key={claim.session_id}
          claim={claim}
          onClosed={() => {
            keys.current.delete(claim.shop_session_id);
            setClaim(null);
          }}
        />
      ) : (
        <div className="vendor-home">
          <QrPanel qr={qr} image={qrImage.src} url={qrImage.url} />
          <section className="queue">
            {jobs.length === 0 && <p className="empty">No jobs yet. Customers scan the QR to send one.</p>}
            {jobs.map((j) => (
              <article key={j.session_id} className="job-card">
                <div className="counter-tag">#{j.counter_tag}</div>
                <div className="job-meta">
                  {j.pages} {j.pages === 1 ? 'Page' : 'Pages'} • A4 • {j.color_mode === 'bw' ? 'B&W' : 'COLOUR'} • {j.privacy_mode === 'full_blind' ? 'FULL BLIND' : 'SAFE PREVIEW'}
                  {j.copies > 1 && ` • ${j.copies} COPIES`}
                  {j.duplex && ' • DOUBLE-SIDED'}
                </div>
                <div className="job-actions">
                  <button className="primary" onClick={() => accept(j)}>
                    Accept
                  </button>
                  <button className="danger" onClick={() => reject(j)}>
                    Reject
                  </button>
                </div>
              </article>
            ))}
          </section>
        </div>
      )}
    </main>
  );
}
