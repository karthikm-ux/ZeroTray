import QRCode from 'qrcode';
import { useCallback, useEffect, useRef, useState } from 'react';
import { exportRawPublicKey, generateEphemeralECDH, keyFingerprint } from '../../frontend/src/crypto/zfpv.js';
import { setRelay } from '../../frontend/src/lib/api.js';
import { b64url } from '../../frontend/src/lib/b64.js';
import { qrUrl } from '../../frontend/src/lib/qr.js';
import { authToken, login, NewPasswordNeeded } from './lib/auth.js';
import { QrKeys } from './lib/qrKeys.js';
import { vendorApi } from './lib/vendorApi.js';
import VendorSession from './VendorSession.jsx';

const POLL_MS = 2500;
const SPOOL_RESULTS = {
  clean: 'left nothing in the Windows print queue.',
  wiped: 'printed, and its leftover Windows print files were erased.',
  queue_clear: 'left the Windows print queue. Windows hides its print folder from this account, so the folder itself was not checked.',
  cancelled: 'was still stuck in the printer queue after 10 minutes, so it was cancelled.',
  failed: 'was sent, but its leftover Windows print files could not be checked or erased.',
  unsupported: 'was sent. Print queue cleanup works only on Windows.',
};

function Login({ settings, onSettings, onDone }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [mustChange, setMustChange] = useState(false);
  const [relay, setRelayText] = useState(settings.relay);
  const [web, setWeb] = useState(settings.web);
  const [error, setError] = useState('');
  return (
    <form
      className="card vendor-setup"
      onSubmit={async (e) => {
        e.preventDefault();
        setError('');
        try {
          const saved = await window.zerotray.saveSettings({ relay, web });
          onSettings(saved);
          setRelay(saved.relay);
          await login(username.trim(), password, mustChange ? newPassword : undefined);
          onDone();
        } catch (err) {
          if (err instanceof NewPasswordNeeded) setMustChange(true);
          setError(err.message.replace(/^Error invoking remote method '[^']+': Error: /, ''));
        }
      }}
    >
      <h2>
        ZeroTray print terminal <span className="app-version">v{settings.version}</span>
      </h2>
      <label>
        Username or email
        <input required autoComplete="username" value={username} onChange={(e) => setUsername(e.target.value)} />
      </label>
      <label>
        Password
        <input required type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
      </label>
      {mustChange && (
        <label>
          New password
          <input required type="password" autoComplete="new-password" minLength={12} value={newPassword} onChange={(e) => setNewPassword(e.target.value)} />
          <span className="hint">At least 12 characters, with a capital letter, a small letter, a number and a symbol.</span>
        </label>
      )}
      {settings.connectionEditable && (
        <details>
          <summary>Connection</summary>
          <label>
            Relay address
            <input required value={relay} onChange={(e) => setRelayText(e.target.value)} />
          </label>
          <label>
            Customer website
            <input required value={web} onChange={(e) => setWeb(e.target.value)} />
          </label>
        </details>
      )}
      <button className="primary" type="submit">
        Sign in
      </button>
      {error && <p className="error">{error}</p>}
    </form>
  );
}

function QrPanel({ qr, image, url, fingerprint }) {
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
      <div className="hint">This is also the shop code to type</div>
      <div className="shop-name">{qr.shop_name}</div>
      <div className="pairing-label">Key check, if typed</div>
      <div className="fingerprint">{fingerprint}</div>
      <div className="hint">New code in {Math.max(0, Math.round(qr.expires_at - now))}s · single use</div>
    </section>
  );
}

export default function VendorPortal({ initialSettings }) {
  const [settings, setSettings] = useState(initialSettings);
  const [signedIn, setSignedIn] = useState(false);
  const [update, setUpdate] = useState(null);
  const [notice, setNotice] = useState('');
  const [qr, setQr] = useState(null);
  const [qrImage, setQrImage] = useState({ src: '', url: '', fingerprint: '' });
  const [jobs, setJobs] = useState([]);
  const [claim, setClaim] = useState(null);
  const [error, setError] = useState('');
  const keys = useRef(new QrKeys());
  const rotating = useRef(false);
  const started = useRef(false);

  const rotate = useCallback(async (reset = false) => {
    if (rotating.current) return;
    rotating.current = true;
    try {
      const pair = await generateEphemeralECDH();
      const pub = await exportRawPublicKey(pair.publicKey);
      const next = await vendorApi.openQr(b64url(pub), reset);
      keys.current.add(next.shop_session_id, pair.privateKey, pub, next.expires_at);
      setQr(next);
      const url = qrUrl(settings.web, next, pub);
      setQrImage({ src: await QRCode.toDataURL(url, { width: 520, margin: 1, errorCorrectionLevel: 'M' }), url, fingerprint: await keyFingerprint(pub) });
      setError('');
    } catch (e) {
      if (e.status === 401) setSignedIn(false);
      setError(`Could not open a QR session: ${e.message}`);
    } finally {
      rotating.current = false;
    }
  }, [settings.web]);

  useEffect(() => {
    window.zerotray.updateReady().then(setUpdate);
    return window.zerotray.onUpdateReady(setUpdate);
  }, []);

  useEffect(() => {
    window.zerotray.setSignedIn(signedIn);
  }, [signedIn]);

  useEffect(() => {
    if (!signedIn || started.current) return;
    started.current = true;
    rotate(true);
  }, [signedIn, rotate]);

  useEffect(() => {
    if (!signedIn) return undefined;
    let stopped = false;
    let timer;
    const tick = async () => {
      try {
        const r = await vendorApi.jobs();
        setJobs(r.jobs);
        keys.current.prune(new Set(r.jobs.map((j) => j.shop_session_id)));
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
  }, [signedIn, rotate]);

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

  const closeJob = useCallback(() => {
    keys.current.delete(claim?.shop_session_id);
    setClaim(null);
  }, [claim]);

  const trackPrint = useCallback((counterTag, printer, title) => {
    window.zerotray.saveSettings({ printer }).then(setSettings);
    setNotice(`#${counterTag} was sent to the printer. Waiting for it to finish…`);
    window.zerotray.finishPrint(title).then((result) => setNotice(`#${counterTag} ${SPOOL_RESULTS[result]}`));
  }, []);

  if (!signedIn) {
    return (
      <main className="vendor">
        {update && <p className="update-note">Installing ZeroTray {update}. The app will reopen in a moment.</p>}
        <Login
          settings={settings}
          onSettings={setSettings}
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
        <span className="app-version">v{settings.version}</span>
        <span className={qr ? 'online' : 'offline'}>{qr ? 'ONLINE — READY FOR JOBS' : 'CONNECTING'}</span>
        {update && !claim && (
          <button className="update" onClick={() => window.zerotray.installUpdate()}>
            Restart to update to {update}
          </button>
        )}
        {update && !claim && <span className="hint">Installs by itself when you sign out or close ZeroTray.</span>}
        {!claim && (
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
        )}
      </header>
      {error && <p className="error">{error}</p>}
      {notice && (
        <p className="hint" role="status">
          {notice}
        </p>
      )}
      {claim ? (
        <VendorSession
          key={claim.session_id}
          claim={claim}
          lastPrinter={settings.printer}
          onClosed={closeJob}
          onPrinted={trackPrint}
        />
      ) : (
        <div className="vendor-home">
          <QrPanel qr={qr} image={qrImage.src} url={qrImage.url} fingerprint={qrImage.fingerprint} />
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
