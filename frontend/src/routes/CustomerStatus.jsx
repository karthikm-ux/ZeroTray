import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { customerApi } from '../lib/api.js';
import { forgetSession, loadSession } from '../lib/send.js';

const LABELS = {
  CREATED: 'Waiting for your upload…',
  HANDED_OFF: 'Waiting for the shop. Read out your number.',
  CLAIMED: 'Shop accepted. Their screen hides your document the way you chose…',
  FETCHED: 'Printing. The relay’s copy is already deleted.',
  SHREDDED: 'Shredded. The relay and the shop’s app have deleted it.',
  REJECTED: 'The shop declined this job. It has been deleted.',
  CANCELLED: 'Cancelled and deleted.',
  EXPIRED: 'Timed out and deleted.',
  FAILED_KEY_LOST: 'The shop’s screen restarted, so its key is gone and it can’t open your file. It has been deleted.',
};
const RETRYABLE = ['REJECTED', 'CANCELLED', 'EXPIRED', 'FAILED_KEY_LOST'];
const TERMINAL = ['SHREDDED', ...RETRYABLE];
const HOME_AFTER_MS = 2500;

export default function CustomerStatus() {
  const { sid } = useParams();
  const [local] = useState(() => loadSession(sid));
  const [status, setStatus] = useState(null);
  const [error, setError] = useState('');
  const [now, setNow] = useState(Date.now() / 1000);
  const [shredPressed, setShredPressed] = useState(false);
  const delay = useRef(2000);
  const navigate = useNavigate();

  useEffect(() => {
    if (!local) return undefined;
    let timer;
    let stopped = false;
    const tick = async () => {
      try {
        const s = await customerApi.status(sid, local.token);
        setStatus((prev) => {
          delay.current = prev?.status === s.status ? Math.min(delay.current * 1.5, 10_000) : 2000;
          return s;
        });
        setError('');
        if (TERMINAL.includes(s.status)) return;
      } catch (e) {
        setError(e.message);
        delay.current = Math.min(delay.current * 2, 15_000);
      }
      if (!stopped) timer = setTimeout(tick, delay.current);
    };
    tick();
    const clock = setInterval(() => setNow(Date.now() / 1000), 1000);
    return () => {
      stopped = true;
      clearTimeout(timer);
      clearInterval(clock);
    };
  }, [sid, local]);

  async function shredNow() {
    setShredPressed(true);
    try {
      setStatus(await customerApi.shred(sid, local.token).then((r) => ({ ...status, ...r })));
    } catch (e) {
      setError(`Shred failed: ${e.message}. Try again.`);
    }
  }

  const st = status?.status;
  const goingHome = Boolean(local) && (st === 'SHREDDED' || (shredPressed && TERMINAL.includes(st)));

  useEffect(() => {
    if (!goingHome) return undefined;
    forgetSession(sid);
    const t = setTimeout(() => navigate('/send', { replace: true }), HOME_AFTER_MS);
    return () => clearTimeout(t);
  }, [goingHome, sid, navigate]);

  if (!local) {
    return (
      <main className="customer">
        <section className="card">This print session isn’t on this phone. Scan the QR on the shop’s screen to start a new one.</section>
      </main>
    );
  }

  const left = status?.expires_at ? Math.max(0, Math.round(status.expires_at - now)) : null;
  return (
    <main className="customer status">
      <section className="card center">
        <p className="hint">{local.shop_name} · pairing {local.pairing_tag}</p>
        {!TERMINAL.includes(st) && <div className="counter-tag">#{local.counter_tag}</div>}
        <p className={`state state-${st}`}>{LABELS[st] ?? 'Checking…'}</p>
        {left !== null && !TERMINAL.includes(st) && (
          <p className="hint">
            Auto-delete in {Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')}
          </p>
        )}
        {!TERMINAL.includes(st) && (
          <button className="danger big" onClick={shredNow}>
            Shred Now
          </button>
        )}
        {goingHome && <p className="hint">Returning to the start…</p>}
        {RETRYABLE.includes(st) && !goingHome && <p className="hint">To try again, scan the new QR code on the shop’s screen.</p>}
        {error && <p className="error">{error}</p>}
      </section>
    </main>
  );
}
