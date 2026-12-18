import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { unpackEnvelope } from '../crypto/envelope.js';
import { deletePacked, listPacked, openPacked } from '../lib/packed.js';
import { parseQrFragment } from '../lib/qr.js';
import { explain, sendEnvelope } from '../lib/send.js';
import DocumentForm from './DocumentForm.jsx';
import QrScanner from './QrScanner.jsx';
import ShopCodeForm from './ShopCodeForm.jsx';
import ShopConnect from './ShopConnect.jsx';

const packedOn = (job) => new Date(job.created_at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });

export default function CustomerScan({ pickup = null }) {
  const navigate = useNavigate();
  const [qr, setQr] = useState(() => (pickup ? null : parseQrFragment(window.location.hash)));
  const [session, setSession] = useState(null);
  const [packed, setPacked] = useState(pickup ? [pickup] : []);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (pickup) return;
    history.replaceState(null, '', '/s');
    listPacked().then(setPacked, () => setPacked([]));
  }, [pickup]);

  async function send(envelope, meta) {
    setError('');
    try {
      await sendEnvelope({ envelope, meta, qr, session, onStep: setBusy });
    } catch (e) {
      throw new Error(`Could not send: ${explain(e)}`);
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
      setError(e.message);
    }
  }

  return (
    <main className="customer">
      <header className="brand">
        <h1>ZeroTray</h1>
        <p>Encrypted on your device. Only the shop’s print app can open it.</p>
      </header>

      {!qr && (
        <section className="card">
          <h2>Connect to the shop</h2>
          <p className="hint">Scan the QR on the shop’s screen, or type the code shown under it.</p>
          <QrScanner onShop={setQr} />
          <ShopCodeForm onShop={setQr} />
        </section>
      )}
      {qr && !session && <ShopConnect qr={qr} onSession={setSession} />}
      {session && (
        <section className="card">
          <p>
            Connected to <strong>{qr.shop_name}</strong> · your number is <strong>#{session.counter_tag}</strong>
          </p>
          {packed.map((job) => (
            <button key={job.id} className="primary big" disabled={!!busy} onClick={() => release(job)}>
              Print packed document{job.pages ? ` · ${job.pages} ${job.pages === 1 ? 'page' : 'pages'} · ${packedOn(job)}` : ''}
            </button>
          ))}
        </section>
      )}
      {session && !pickup && (
        <DocumentForm
          submitLabel={`Encrypt & Send to ${qr.shop_name}`}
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
