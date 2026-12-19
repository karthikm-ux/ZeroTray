import QRCode from 'qrcode';
import { useCallback, useEffect, useRef, useState } from 'react';
import { exportRawPublicKey, generateEphemeralECDH, keyFingerprint } from '../../frontend/src/crypto/zfpv.js';
import { setRelay } from '../../frontend/src/lib/api.js';
import { b64url } from '../../frontend/src/lib/b64.js';
import { qrUrl } from '../../frontend/src/lib/qr.js';
import { authToken, confirmPasswordReset, login, NewPasswordNeeded, requestPasswordReset, SignedOut } from './lib/auth.js';
import { chime } from './lib/chime.js';
import { explain } from './lib/messages.js';
import { QrKeys } from './lib/qrKeys.js';
import { vendorApi } from './lib/vendorApi.js';
import VendorSession from './VendorSession.jsx';
import logo from './assets/logo.png';

// Checks for jobs every 2.5 s while customers are active, and every 10 s when the shop is quiet, which cuts the
// relay's requests about four-fold for a shop that keeps the app open all day.
const POLL_FAST_MS = 2500;
const POLL_IDLE_MS = 10_000;
const FAST_FOR_MS = 3 * 60 * 1000;
const PASSWORD_HINT = 'At least 12 characters, with a capital letter, a small letter, a number and a symbol.';
const cleanError = (err) => err.message.replace(/^Error invoking remote method '[^']+': Error: /, '');
const SPOOL_RESULTS = {
  clean: 'left nothing in the Windows print queue.',
  wiped: 'printed, and its leftover Windows print files were erased.',
  queue_clear: 'left the Windows print queue. Windows hides its print folder from this account, so the folder itself was not checked.',
  cancelled: 'was still stuck in the printer queue after 10 minutes, so it was cancelled.',
  failed: 'was sent, but its leftover Windows print files could not be checked or erased.',
  unsupported: 'was sent. Print queue cleanup works only on Windows.',
};

function ResetPassword({ initialEmail, onBack }) {
  const [email, setEmail] = useState(initialEmail);
  const [sent, setSent] = useState(false);
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [again, setAgain] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const run = async (e, action) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      await action();
    } catch (err) {
      setError(cleanError(err));
    } finally {
      setBusy(false);
    }
  };
  if (!sent) {
    return (
      <form className="card vendor-setup" onSubmit={(e) => run(e, async () => (await requestPasswordReset(email), setSent(true)))}>
        <h2>Reset your password</h2>
        <p className="hint">Enter the email address your shop signed up with. We’ll email you a 6-digit code.</p>
        <label>
          Email
          <input required type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        <button className="primary" type="submit" disabled={busy}>
          {busy ? 'Sending…' : 'Email me a code'}
        </button>
        <button type="button" className="link" onClick={() => onBack('')}>
          Back to sign in
        </button>
        {error && <p className="error">{error}</p>}
      </form>
    );
  }
  return (
    <form
      className="card vendor-setup"
      onSubmit={(e) =>
        run(e, async () => {
          if (password !== again) throw new Error('The two passwords don’t match.');
          await confirmPasswordReset(email, code, password);
          onBack('Password changed. Sign in with your new password.');
        })
      }
    >
      <h2>Reset your password</h2>
      <p className="hint">
        If {email} has a ZeroTray shop, a code is on its way from no-reply@verificationemail.com. Check spam if it doesn’t arrive in a few minutes.
      </p>
      <label>
        Code from the email
        <input required inputMode="numeric" autoComplete="one-time-code" pattern="\d{6}" maxLength={6} value={code} onChange={(e) => setCode(e.target.value)} />
      </label>
      <label>
        New password
        <input required type="password" autoComplete="new-password" minLength={12} value={password} onChange={(e) => setPassword(e.target.value)} />
        <span className="hint">{PASSWORD_HINT}</span>
      </label>
      <label>
        New password again
        <input required type="password" autoComplete="new-password" minLength={12} value={again} onChange={(e) => setAgain(e.target.value)} />
      </label>
      <button className="primary" type="submit" disabled={busy}>
        {busy ? 'Saving…' : 'Set new password'}
      </button>
      <button type="button" className="link" disabled={busy} onClick={(e) => run(e, () => requestPasswordReset(email))}>
        Send a new code
      </button>
      <button type="button" className="link" onClick={() => onBack('')}>
        Back to sign in
      </button>
      {error && <p className="error">{error}</p>}
    </form>
  );
}

function Login({ notice: initialNotice = '', settings, onSettings, onDone }) {
  const [resetting, setResetting] = useState(false);
  const [notice, setNotice] = useState(initialNotice);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [mustChange, setMustChange] = useState(false);
  const [relay, setRelayText] = useState(settings.relay);
  const [web, setWeb] = useState(settings.web);
  const [error, setError] = useState('');
  if (resetting) {
    return (
      <ResetPassword
        initialEmail={username.includes('@') ? username.trim() : ''}
        onBack={(message) => {
          setResetting(false);
          setNotice(message);
          setError('');
          setPassword('');
        }}
      />
    );
  }
  return (
    <form
      className="card vendor-setup"
      onSubmit={async (e) => {
        e.preventDefault();
        setError('');
        setNotice('');
        try {
          const saved = await window.zerotray.saveSettings({ relay, web });
          onSettings(saved);
          setRelay(saved.relay);
          await login(username.trim(), password, mustChange ? newPassword : undefined);
          onDone();
        } catch (err) {
          if (err instanceof NewPasswordNeeded) setMustChange(true);
          setError(cleanError(err));
        }
      }}
    >
      <h2 className="brand-title">
        <img src={logo} alt="" width="40" height="40" />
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
          <span className="hint">{PASSWORD_HINT}</span>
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
      <button type="button" className="link" onClick={() => setResetting(true)}>
        Forgot password?
      </button>
      {notice && (
        <p className="hint" role="status">
          {notice}
        </p>
      )}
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
  const [offline, setOffline] = useState('');
  // Why the shop was signed out without asking (sign-in ended or blocked), shown on the sign-in screen.
  const [signedOutBecause, setSignedOutBecause] = useState('');
  // The job being accepted or rejected right now, so a double click doesn't send the request twice.
  const [acting, setActing] = useState(null);
  const keys = useRef(new QrKeys());
  const seen = useRef(new Set());
  const activeUntil = useRef(0);
  const rotating = useRef(false);
  const started = useRef(false);

  const signOutBecause = useCallback((e) => {
    setSignedOutBecause(e instanceof SignedOut ? e.message : explain(e));
    setSignedIn(false);
  }, []);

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
      if (e.status === 401 || e.message === 'vendor_disabled') signOutBecause(e);
      setError(`Could not show a new QR code. ${explain(e)}`);
    } finally {
      rotating.current = false;
    }
  }, [settings.web, signOutBecause]);

  useEffect(() => {
    window.zerotray.updateReady().then(setUpdate);
    return window.zerotray.onUpdateReady(setUpdate);
  }, []);

  useEffect(() => {
    window.zerotray.setSignedIn(signedIn);
  }, [signedIn]);

  // Tells the app how many customers are waiting, so an update never restarts it while the queue has jobs.
  useEffect(() => {
    window.zerotray.setQueue(signedIn ? jobs.length : 0);
  }, [signedIn, jobs.length]);

  // Signing out wipes the QR keys, so the next sign-in must start a fresh QR instead of showing the old one.
  useEffect(() => {
    if (signedIn) return;
    authToken.clear();
    started.current = false;
    seen.current.clear();
    activeUntil.current = 0;
    setJobs([]);
    setQr(null);
    setOffline('');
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
      let refreshAt = Infinity;
      try {
        const r = await vendorApi.jobs();
        setJobs(r.jobs);
        setOffline('');
        keys.current.prune(new Set(r.jobs.map((j) => j.shop_session_id)));
        const fresh = r.jobs.filter((j) => !seen.current.has(j.session_id));
        fresh.forEach((j) => seen.current.add(j.session_id));
        if (fresh.length) {
          chime();
          fresh.forEach((j) => window.zerotray.alertNewJob({ counter_tag: j.counter_tag, pages: j.pages }));
        }
        const qrUsed = r.qr && r.qr.status !== 'ACTIVE';
        // A scanned QR means a customer is preparing a job: check often until things are quiet again.
        if (r.jobs.length || qrUsed) activeUntil.current = Date.now() + FAST_FOR_MS;
        if (!r.qr || qrUsed || r.qr.expires_at * 1000 - Date.now() < 3000) await rotate(false);
        else refreshAt = r.qr.expires_at * 1000 - 3000;
      } catch (e) {
        if (e.status === 401 || e.message === 'vendor_disabled') signOutBecause(e);
        setOffline(explain(e));
      }
      const pace = Date.now() < activeUntil.current ? POLL_FAST_MS : POLL_IDLE_MS;
      if (!stopped) timer = setTimeout(tick, Math.max(1000, Math.min(pace, refreshAt - Date.now())));
    };
    tick();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [signedIn, rotate, signOutBecause]);

  async function accept(job) {
    if (acting) return;
    setError('');
    const key = keys.current.get(job.shop_session_id);
    setActing(job.session_id);
    try {
      if (!key) {
        await vendorApi.shred(job.session_id).catch(() => {});
        return setError(`#${job.counter_tag}: this screen no longer holds the key for that QR, so it was shredded. Ask the customer to scan again.`);
      }
      const c = await vendorApi.claim(job.session_id);
      setClaim({ ...c, key });
    } catch (e) {
      setError(explain(e));
    } finally {
      setActing(null);
    }
  }

  async function reject(job) {
    if (acting) return;
    setActing(job.session_id);
    try {
      await vendorApi.reject(job.session_id);
      keys.current.delete(job.shop_session_id);
      setJobs((js) => js.filter((j) => j.session_id !== job.session_id));
    } catch (e) {
      setError(explain(e));
    } finally {
      setActing(null);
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
          notice={signedOutBecause}
          settings={settings}
          onSettings={setSettings}
          onDone={() => {
            setSignedOutBecause('');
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
        <strong className="brand-title">
          <img src={logo} alt="" width="26" height="26" />
          ZeroTray · {qr?.shop_name ?? '…'}
        </strong>
        <span className="app-version">v{settings.version}</span>
        <span className={qr && !offline ? 'online' : 'offline'}>{offline ? 'OFFLINE — RETRYING' : qr ? 'ONLINE — READY FOR JOBS' : 'CONNECTING'}</span>
        {update && !claim && jobs.length === 0 && (
          <button className="update" onClick={() => window.zerotray.installUpdate()}>
            Restart to update to {update}
          </button>
        )}
        {update && (claim || jobs.length > 0) && <span className="hint">Update {update} waits until no jobs are open or waiting.</span>}
        {update && !claim && jobs.length === 0 && <span className="hint">Installs by itself when you sign out or close ZeroTray.</span>}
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
      {offline && <p className="error">{offline}</p>}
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
                  <button className="primary" onClick={() => accept(j)} disabled={acting !== null}>
                    {acting === j.session_id ? 'Opening…' : 'Accept'}
                  </button>
                  <button className="danger" onClick={() => reject(j)} disabled={acting !== null}>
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
