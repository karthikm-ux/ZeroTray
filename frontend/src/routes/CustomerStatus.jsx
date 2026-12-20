import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useT } from '../i18n/index.jsx';
import { customerApi } from '../lib/api.js';
import { explain, forgetSession, loadSession } from '../lib/send.js';
import ShredTrack, { onTrack } from './ShredTrack.jsx';
import './portal/portal.css';

const STATES = ['CREATED', 'HANDED_OFF', 'CLAIMED', 'FETCHED', 'SHREDDED', 'REJECTED', 'CANCELLED', 'EXPIRED', 'FAILED_KEY_LOST'];
const RETRYABLE = ['REJECTED', 'CANCELLED', 'EXPIRED', 'FAILED_KEY_LOST'];
const TERMINAL = ['SHREDDED', ...RETRYABLE];
const HOME_AFTER_MS = 2500;
// After the shop prints, keep checking this long: the shop app stops a print that sits in its Windows queue (paused,
// offline, redirected, not started within a minute) and reports why. Long enough for that minute and the report.
const WATCH_MS = 2 * 60_000;
const WATCH_EVERY_MS = 3000;
// The shop app's reasons (backend PRINT_ALERTS), grouped into what the customer is told.
const STOP_REASON = {
  printer_paused: 'paused',
  printer_offline: 'offline',
  printer_problem: 'offline',
  printer_removed: 'offline',
  keeps_copies: 'copy',
  redirected: 'copy',
  spools_to_disk: 'copy',
  not_started: 'notStarted',
  app_closed: 'closed',
};

export default function CustomerStatus() {
  const t = useT();
  const { sid } = useParams();
  const [local] = useState(() => loadSession(sid));
  const [status, setStatus] = useState(null);
  const [error, setError] = useState('');
  const [now, setNow] = useState(Date.now() / 1000);
  const [shredPressed, setShredPressed] = useState(false);
  const delay = useRef(2000);
  const shredByMe = useRef(false);
  // Seen the shop open the job (CLAIMED or FETCHED): only then can there be a print to watch. CLAIMED counts too,
  // since this page checks less often while waiting and may miss a short FETCHED.
  const sawPrinting = useRef(false);
  const watchUntil = useRef(0);
  const [watchOver, setWatchOver] = useState(false);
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
        if (s.status === 'CLAIMED' || s.status === 'FETCHED') sawPrinting.current = true;
        // Printed and shredded: watch a while longer in case the shop app stops the print and says why.
        if (s.status === 'SHREDDED' && !s.print_alert && !shredByMe.current && sawPrinting.current) {
          watchUntil.current ||= Date.now() + WATCH_MS;
          if (Date.now() < watchUntil.current) {
            delay.current = WATCH_EVERY_MS;
            if (!stopped) timer = setTimeout(tick, delay.current);
            return;
          }
          setWatchOver(true);
          return;
        }
        if (TERMINAL.includes(s.status)) return;
      } catch (e) {
        setError(explain(e));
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
    shredByMe.current = true;
    setShredPressed(true);
    try {
      setStatus(await customerApi.shred(sid, local.token).then((r) => ({ ...status, ...r })));
    } catch (e) {
      setError(t('status.shredFailed', { reason: explain(e) }));
    }
  }

  const st = status?.status;
  const stopped = status?.print_alert ? (STOP_REASON[status.print_alert] ?? 'offline') : null;
  const watching = st === 'SHREDDED' && !stopped && !shredPressed && !watchOver && sawPrinting.current;
  const goingHome = Boolean(local) && !stopped && ((st === 'SHREDDED' && !watching) || (shredPressed && TERMINAL.includes(st)));

  // A stopped print: buzz the phone once, so a customer who looked away notices.
  useEffect(() => {
    if (stopped) navigator.vibrate?.([200, 100, 200]);
  }, [stopped]);

  useEffect(() => {
    if (!goingHome) return undefined;
    forgetSession(sid);
    const timer = setTimeout(() => navigate('/', { replace: true }), HOME_AFTER_MS);
    return () => clearTimeout(timer);
  }, [goingHome, sid, navigate]);

  if (!local) {
    return (
      <main className="customer">
        <h1 className="sr-only">ZeroTray</h1>
        <section className="card">{t('status.notHere')}</section>
      </main>
    );
  }

  const left = status?.expires_at ? Math.max(0, Math.round(status.expires_at - now)) : null;
  return (
    <main className="customer status portal">
      <h1 className="sr-only">ZeroTray</h1>
      {/* A counter ticket: the shop at the top, the number to read out, then a tear line and the job's progress. */}
      <section className="card center ticket">
        <div className="ticket-head">
          <span className="ticket-shop">{local.shop_name}</span>
          <span className="ticket-label">{t('status.token')}</span>
        </div>
        {!TERMINAL.includes(st) && <div className="counter-tag">#{local.counter_tag}</div>}
        <p className="hint">{t('status.pairing', { shop: local.shop_name, tag: local.pairing_tag })}</p>
        <hr className="ticket-cut" aria-hidden="true" />
        {onTrack(st) && <ShredTrack state={st} />}
        <p className={`state state-${st}`}>{STATES.includes(st) ? t(`status.${st}`) : t('status.checking')}</p>
        {left !== null && !TERMINAL.includes(st) && (
          <p className="hint">{t('status.autoDelete', { time: `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}` })}</p>
        )}
        {!TERMINAL.includes(st) && (
          <button className="danger big" onClick={shredNow}>
            {t('status.shredNow')}
          </button>
        )}
        {watching && <p className="hint">{t('status.printWatch')}</p>}
        {stopped && (
          <p className="error" role="alert">
            {t('status.printStopped', { reason: t(`status.stop.${stopped}`) })}
          </p>
        )}
        {goingHome && <p className="hint">{t('status.returning')}</p>}
        {RETRYABLE.includes(st) && !goingHome && <p className="hint">{t('status.retry')}</p>}
        {error && <p className="error">{error}</p>}
      </section>
    </main>
  );
}
