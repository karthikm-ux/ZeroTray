import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { deletePacked, listPacked } from '../lib/packed.js';

export default function Home() {
  const [packed, setPacked] = useState([]);
  useEffect(() => {
    listPacked().then(setPacked, () => setPacked([]));
  }, []);
  return (
    <main className="customer">
      <header className="brand">
        <h1>ZeroTray</h1>
        <p>Print sensitive documents at a shop without leaving the file behind.</p>
      </header>
      <section className="card">
        <h2>I’m at the shop</h2>
        <p className="hint">Scan the QR on the shop’s screen with your phone’s camera, or type its code.</p>
        <Link className="button primary big" to="/s">
          Enter shop code
        </Link>
      </section>
      <section className="card">
        <h2>Pack before I travel</h2>
        <p className="hint">Prepare and encrypt documents at home. They stay on this device until you reach a shop.</p>
        <Link className="button secondary big" to="/early">
          Pack a document
        </Link>
      </section>
      {packed.length > 0 && (
        <section className="card">
          <h2>Packed on this device</h2>
          {packed.map((job) => (
            <div key={job.id} className="packed-row">
              <span>
                {job.pages} {job.pages === 1 ? 'page' : 'pages'} · {new Date(job.created_at).toLocaleDateString()}
              </span>
              <button className="secondary" onClick={() => deletePacked(job.id).then(() => setPacked((js) => js.filter((j) => j.id !== job.id)))}>
                Delete
              </button>
            </div>
          ))}
        </section>
      )}
    </main>
  );
}
