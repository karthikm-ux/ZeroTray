import { useState } from 'react';
import { Link } from 'react-router-dom';
import { tr, useT } from '../i18n/index.jsx';
import { applyShop } from '../lib/api.js';
import BrandBar from './BrandBar.jsx';
import './portal/portal.css';

const FIELDS = [
  { name: 'shop_name', autoComplete: 'organization', minLength: 2, maxLength: 80 },
  { name: 'owner_name', autoComplete: 'name', minLength: 2, maxLength: 80 },
  { name: 'email', type: 'email', autoComplete: 'email', maxLength: 254 },
  { name: 'phone', type: 'tel', autoComplete: 'tel', minLength: 7, maxLength: 20 },
  { name: 'address', autoComplete: 'street-address', minLength: 2, maxLength: 200 },
];

function explain(e) {
  if (e instanceof TypeError) return tr('err.network');
  const field = FIELDS.find((f) => e.message === `invalid_${f.name}`);
  if (field) return tr('register.checkField', { field: tr(`register.${field.name}`).toLowerCase() });
  if (e.message === 'signup_limit') return tr('register.limit');
  if (e.status === 429) return tr('register.tooMany');
  return tr('register.failed');
}

export default function VendorRegister() {
  const t = useT();
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState('');

  async function submit(e) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      await applyShop(Object.fromEntries(new FormData(e.currentTarget)));
      setDone(true);
    } catch (err) {
      setError(explain(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="customer portal portal-register">
      <BrandBar />
      <header className="brand">
        <h1>{t('register.title')}</h1>
        <p>{t('register.tagline')}</p>
      </header>
      <ol className="reg-steps" aria-label={t('register.stepsLabel')}>
        {[1, 2, 3].map((i) => (
          <li key={i} data-step={done ? (i === 1 ? 'done' : i === 2 ? 'current' : 'todo') : i === 1 ? 'current' : 'todo'}>
            <span className="portal-step-n" aria-hidden="true">
              {String(i).padStart(2, '0')}
            </span>
            {t(`register.step${i}`)}
          </li>
        ))}
      </ol>
      <div className="portal-grid">
        <div className="portal-main">
          {done ? (
            <section className="card" role="status">
              <h2>{t('register.doneTitle')}</h2>
              <p>{t('register.doneText')}</p>
              <p className="hint">{t('register.doneHint')}</p>
              <Link to="/">{t('register.back')}</Link>
            </section>
          ) : (
            <form className="card" onSubmit={submit}>
              {FIELDS.map(({ name, ...input }) => (
                <label key={name}>
                  {t(`register.${name}`)}
                  <input required name={name} {...input} />
                </label>
              ))}
              <p className="hint">
                {t('register.privacy')} <Link to="/privacy">{t('legal.privacyLink')}</Link> · <Link to="/terms">{t('legal.termsLink')}</Link>
              </p>
              <button className="primary big" disabled={busy}>
                {busy ? t('register.creating') : t('register.create')}
              </button>
              {error && (
                <p className="error" role="alert">
                  {error}
                </p>
              )}
            </form>
          )}
        </div>
        {/* What the counter looks like with ZeroTray: the token queue, what changes for the shop, and what happens next. */}
        <aside className="reg-preview" aria-label={t('register.previewTitle')}>
          <p className="reg-preview-title">{t('register.previewTitle')}</p>
          <ul className="reg-queue" aria-hidden="true">
            <li className="done">
              <b>41</b>
              <span>{t('lp.t5.printed')}</span>
            </li>
            <li className="now">
              <b>42</b>
              <span>{t('lp.t5.locked')}</span>
            </li>
            <li>
              <b>43</b>
              <span>{t('lp.t5.waiting')}</span>
            </li>
          </ul>
          <ul className="reg-wins">
            {[1, 2, 3].map((i) => (
              <li key={i}>{t(`register.win${i}`)}</li>
            ))}
          </ul>
          <p className="hint">{t('register.next')}</p>
        </aside>
      </div>
    </main>
  );
}
