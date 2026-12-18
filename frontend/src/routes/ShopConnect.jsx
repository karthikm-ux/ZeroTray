import { useEffect, useState } from 'react';
import { keyFingerprint } from '../crypto/zfpv.js';
import { useT } from '../i18n/index.jsx';
import { QR_GRACE } from '../lib/qr.js';
import { connect, explain } from '../lib/send.js';

export default function ShopConnect({ qr, onSession }) {
  const t = useT();
  const [now, setNow] = useState(Date.now() / 1000);
  const [fingerprint, setFingerprint] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    keyFingerprint(qr.vendorPubRaw).then(setFingerprint);
    const t = setInterval(() => setNow(Date.now() / 1000), 1000);
    return () => clearInterval(t);
  }, [qr]);
  const expired = now > qr.expiry + QR_GRACE;

  async function confirm() {
    setError('');
    setBusy(true);
    try {
      onSession(await connect(qr));
    } catch (e) {
      setError(explain(e));
      setBusy(false);
    }
  }

  return (
    <section className="card center">
      <p className="hint">{t('connect.checkFirst')}</p>
      <h2>{qr.shop_name}</h2>
      {qr.typed ? (
        <>
          <p className="hint">{t('connect.keyCheck')}</p>
          <div className="fingerprint">{fingerprint}</div>
        </>
      ) : (
        <div className="pairing-tag">{qr.pairing_tag}</div>
      )}
      <button className="primary big" onClick={confirm} disabled={busy || expired}>
        {t('connect.yes')}
      </button>
      <p className="hint">{expired ? t('connect.expired') : t('connect.different')}</p>
      {error && <p className="error">{error}</p>}
    </section>
  );
}
