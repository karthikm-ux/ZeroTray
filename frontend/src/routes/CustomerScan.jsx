import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { unpackEnvelope } from '../crypto/envelope.js';
import { pageCount, T, useT } from '../i18n/index.jsx';
import { deletePacked, listPacked, openPacked } from '../lib/packed.js';
import { parseQrFragment } from '../lib/qr.js';
import { explain, sendEnvelope } from '../lib/send.js';
import DocumentForm, { preloadDocumentForm } from './LazyDocumentForm.jsx';
import QrScanner from './QrScanner.jsx';
import ShopCodeForm from './ShopCodeForm.jsx';
import ShopConnect from './ShopConnect.jsx';
import BrandBar from './BrandBar.jsx';

const packedOn = (job) => new Date(job.created_at).toLocaleString(document.documentElement.lang || [], { dateStyle: 'medium', timeStyle: 'short' });

const FLOW = ['connect', 'prepare', 'send'];

// Where the customer is: connecting to the shop, preparing the document, or sending it. The status page takes over after.
function FlowSteps({ at }) {
  const t = useT();
  return (
    <ol className="flow" aria-label={t('flow.label')}>
      {FLOW.map((name, i) => (
        <li key={name} data-step={i < at ? 'done' : i === at ? 'current' : 'todo'} aria-current={i === at ? 'step' : undefined}>
          {t(`flow.${name}`)}
        </li>
      ))}
    </ol>
  );
}

export default function CustomerScan({ pickup = null }) {
  const t = useT();
  const navigate = useNavigate();
  const [qr, setQr] = useState(() => (pickup ? null : parseQrFragment(window.location.hash)));
  const [session, setSession] = useState(null);
  const [packed, setPacked] = useState(pickup ? [pickup] : []);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (pickup) return;
    preloadDocumentForm();
    history.replaceState(null, '', '/s');
    listPacked().then(setPacked, () => setPacked([]));
  }, [pickup]);

  async function send(envelope, meta) {
    setError('');
    try {
      await sendEnvelope({ envelope, meta, qr, session, onStep: setBusy });
    } catch (e) {
      throw new Error(t('scan.couldNotSend', { reason: explain(e) }));
    } finally {
      setBusy('');
    }
  }

  const finish = () => navigate(`/c/${session.session_id}`, { replace: true });

  async function release(job) {
    try {
      const envelope = await openPacked(job);
      const { meta } = unpackEnvelope(envelope);
      await send(envelope, meta);
      await deletePacked(job.id);
      finish();
    } catch (e) {
      setError(explain(e));
    }
  }

  return (
    <main className="customer">
      <BrandBar named={false} />
      <header className="brand">
        <h1>ZeroTray</h1>
        <p>{t('scan.tagline')}</p>
      </header>
      {!pickup && <FlowSteps at={!session ? 0 : busy ? 2 : 1} />}

      {!qr && (
        <section className="card">
          <h2>{t('scan.connect.title')}</h2>
          <p className="hint">{t('scan.connect.hint')}</p>
          <QrScanner onShop={setQr} />
          <ShopCodeForm onShop={setQr} />
        </section>
      )}
      {qr && !session && <ShopConnect qr={qr} onSession={setSession} />}
      {session && (
        <section className="card connected">
          <p>
            <T k="scan.connected" shop={<strong>{qr.shop_name}</strong>} tag={<strong>#{session.counter_tag}</strong>} />
          </p>
          {packed.map((job) => (
            <button key={job.id} className="primary big" disabled={!!busy} onClick={() => release(job)}>
              {t('scan.printPacked')}
              {job.pages ? ` · ${pageCount(job.pages)} · ${packedOn(job)}` : ''}
            </button>
          ))}
        </section>
      )}
      {session && !pickup && (
        <DocumentForm
          submitLabel={t('scan.sendTo', { shop: qr.shop_name })}
          disabled={!!busy}
          onEnvelope={async (envelope, meta) => {
            await send(envelope, meta);
            finish();
          }}
        />
      )}
      {busy && <p className="busy">{busy}</p>}
      {error && <p className="error">{error}</p>}
    </main>
  );
}
