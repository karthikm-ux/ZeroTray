import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { getPacked, openPacked, readPackedFile } from '../lib/packed.js';
import CustomerScan from './CustomerScan.jsx';

const forgetKey = () => window.history.replaceState(window.history.state, '', window.location.pathname);

export default function Pickup() {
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
      setError(e.message);
    }
  }

  if (job === undefined) return null;
  if (job) return <CustomerScan pickup={job} />;
  return (
    <main className="customer">
      <section className="card">
        <h2>Open your packed file</h2>
        <p className="hint">The document isn’t in this browser. Choose the .zerotray file you saved with this link.</p>
        <label className="file-pick">
          <span>Choose the .zerotray file</span>
          <input type="file" onChange={(e) => load(e.target.files[0])} />
        </label>
        <p className="hint">No file? The link alone can’t recover it. Pack the document again.</p>
        {error && <p className="error">{error}</p>}
      </section>
    </main>
  );
}
