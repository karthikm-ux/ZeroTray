import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { useT } from '../i18n/index.jsx';
import { getPacked, openPacked, readPackedFile } from '../lib/packed.js';
import { explain } from '../lib/send.js';
import CustomerScan from './CustomerScan.jsx';

const forgetKey = () => window.history.replaceState(window.history.state, '', window.location.pathname);

export default function Pickup() {
  const t = useT();
  const { id } = useParams();
  const [secret] = useState(() => window.location.hash.slice(1));
  const [job, setJob] = useState(undefined);
  const [error, setError] = useState('');

  useEffect(() => {
    getPacked(id).then(
      (j) => {
        if (j) forgetKey();
        setJob(j ?? null);
      },
      () => setJob(null),
    );
  }, [id]);

  async function load(file) {
    if (!file) return;
    setError('');
    try {
      const restored = await readPackedFile(file, id, secret);
      (await openPacked(restored)).fill(0);
      forgetKey();
      setJob(restored);
    } catch (e) {
      setError(explain(e));
    }
  }

  if (job === undefined) return null;
  if (job) return <CustomerScan pickup={job} />;
  return (
    <main className="customer">
      <section className="card">
        <h1>{t('pickup.title')}</h1>
        <p className="hint">{t('pickup.notHere')}</p>
        <label className="file-pick">
          <span>{t('pickup.choose')}</span>
          <input type="file" onChange={(e) => load(e.target.files[0])} />
        </label>
        <p className="hint">{t('pickup.noFile')}</p>
        {error && <p className="error">{error}</p>}
      </section>
    </main>
  );
}
