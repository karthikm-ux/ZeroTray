import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { pageCount, useT } from '../i18n/index.jsx';
import { deletePacked, listPacked } from '../lib/packed.js';
import BrandBar from './BrandBar.jsx';
import './portal/portal.css';

export default function Home() {
  const t = useT();
  const [packed, setPacked] = useState([]);
  useEffect(() => {
    listPacked().then(setPacked, () => setPacked([]));
  }, []);
  return (
    <main className="customer portal portal-home">
      <BrandBar named={false} />
      <header className="brand">
        <h1>ZeroTray</h1>
        <p>{t('home.tagline')}</p>
      </header>
      <section className="card">
        <h2>{t('home.atShop.title')}</h2>
        <p className="hint">{t('home.atShop.hint')}</p>
        <Link className="button primary big" to="/s">
          {t('home.atShop.button')}
        </Link>
      </section>
      <section className="card">
        <h2>{t('home.pack.title')}</h2>
        <p className="hint">{t('home.pack.hint')}</p>
        <Link className="button secondary big" to="/early">
          {t('home.pack.button')}
        </Link>
      </section>
      {packed.length > 0 && (
        <section className="card">
          <h2>{t('home.packed.title')}</h2>
          {packed.map((job) => (
            <div key={job.id} className="packed-row">
              <span>
                {pageCount(job.pages)} · {new Date(job.created_at).toLocaleDateString()}
              </span>
              <button className="secondary" onClick={() => deletePacked(job.id).then(() => setPacked((js) => js.filter((j) => j.id !== job.id)))}>
                {t('common.delete')}
              </button>
            </div>
          ))}
        </section>
      )}
    </main>
  );
}
