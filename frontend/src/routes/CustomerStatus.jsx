import { useEffect, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import { customerApi } from '../lib/api.js';

const LABELS = {
  CREATED: 'Waiting for your upload…',
  HANDED_OFF: 'Waiting for the shop. Read out your number.',
  CLAIMED: 'Shop accepted. Opening it (blurred on their screen)…',
  FETCHED: 'Printing. The cloud copy is already deleted.',
  SHREDDED: 'Shredded. Nothing left in the cloud or on the shop’s screen.',
  REJECTED: 'The shop declined this job. It has been deleted.',
  CANCELLED: 'Cancelled and deleted.',
  EXPIRED: 'Timed out and deleted.',
  FAILED_KEY_LOST: 'The shop’s screen restarted, so its key is gone and it can’t open your file. It has been deleted.',
};
const RETRYABLE = ['REJECTED', 'CANCELLED', 'EXPIRED', 'FAILED_KEY_LOST'];
const TERMINAL = ['SHREDDED', ...RETRYABLE];

function load(sid) {
  try {
    return JSON.parse(sessionStorage.getItem(`zerotray.s.${sid}`));
  } catch {
    return null;
  }
}

export default function CustomerStatus() {
  const { sid } = useParams();
  const [local] = useState(() => load(sid));
  const [status, setStatus] = useState(null);
  const [error, setError] = useState('');
  const [now, setNow] = useState(Date.now() / 1000);
  const delay = useRef(2000);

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
    try {
      setStatus(await customerApi.shred(sid, local.token).then((r) => ({ ...status, ...r })));
    } catch (e) {
      setError(`Shred failed: ${e.message}. Try again.`);
    }
  }

  if (!local) {
    return (
      <main className="customer">
        <section className="card">This print session isn’t on this phone. Scan the QR on the shop’s screen to start a new one.</section>
      </main>
    );
  }

  const st = status?.status;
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
        {RETRYABLE.includes(st) && <p className="hint">To try again, scan the new QR code on the shop’s screen.</p>}
        {error && <p className="error">{error}</p>}
      </section>
    </main>
  );
}
