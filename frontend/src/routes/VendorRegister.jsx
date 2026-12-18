import { useState } from 'react';
import { Link } from 'react-router-dom';
import { applyShop } from '../lib/api.js';

const FIELDS = [
  { name: 'shop_name', label: 'Shop name', autoComplete: 'organization', minLength: 2, maxLength: 80 },
  { name: 'owner_name', label: 'Owner name', autoComplete: 'name', minLength: 2, maxLength: 80 },
  { name: 'email', label: 'Email', type: 'email', autoComplete: 'email', maxLength: 254 },
  { name: 'phone', label: 'Phone', type: 'tel', autoComplete: 'tel', minLength: 7, maxLength: 20 },
  { name: 'address', label: 'City / address', autoComplete: 'street-address', minLength: 2, maxLength: 200 },
];

function explain(e) {
  const field = FIELDS.find((f) => e.message === `invalid_${f.name}`);
  if (field) return `Check the ${field.label.toLowerCase()} and try again.`;
  if (e.message === 'signup_limit') return 'We’ve reached today’s limit for new shops. Please try again tomorrow.';
  if (e.status === 429) return 'Too many requests right now. Wait a minute and try again.';
  return 'Your shop could not be registered. Check your connection and try again.';
}

export default function VendorRegister() {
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
    <main className="customer">
      <header className="brand">
        <h1>Register your print shop</h1>
        <p>Your shop is ready as soon as you open the login email we send you.</p>
      </header>
      {done ? (
        <section className="card" role="status">
          <h2>Check your email</h2>
          <p>We’ve emailed you a temporary password and the link to download the ZeroTray shop app. Sign in to the app with your email and that password, then choose your own.</p>
          <p className="hint">The email comes from no-reply@verificationemail.com. If it isn’t in your inbox within a few minutes, check spam. Already registered? Use your own password. A new temporary password is sent at most once a day.</p>
          <Link to="/">Back to ZeroTray</Link>
        </section>
      ) : (
        <form className="card" onSubmit={submit}>
          {FIELDS.map(({ name, label, ...input }) => (
            <label key={name}>
              {label}
              <input required name={name} {...input} />
            </label>
          ))}
          <p className="hint">We use these details only to set up your shop and contact you about it.</p>
          <button className="primary big" disabled={busy}>
            {busy ? 'Creating…' : 'Create shop account'}
          </button>
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
        </form>
      )}
    </main>
  );
}
