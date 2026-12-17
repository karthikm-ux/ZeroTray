import { useState } from 'react';
import { customerApi } from '../lib/api.js';
import { normaliseCode, parseQrPayload } from '../lib/qr.js';
import { explain } from '../lib/send.js';

export default function ShopCodeForm({ onShop }) {
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    const code = normaliseCode(text);
    if (!code) return setError('The shop code has 6 letters and numbers, like 7UV-HYU.');
    setError('');
    setBusy(true);
    try {
      const qr = parseQrPayload(await customerApi.lookupCode(code));
      if (!qr) throw new Error('The shop sent an invalid code');
      onShop({ ...qr, typed: true });
    } catch (err) {
      setError(explain(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="code-form" onSubmit={submit}>
      <label>
        Shop code
        <input required autoCapitalize="characters" autoComplete="off" spellCheck="false" maxLength={9} placeholder="7UV-HYU" value={text} onChange={(e) => setText(e.target.value)} />
      </label>
      <button className="primary big" disabled={busy}>
        Connect to shop
      </button>
      {error && <p className="error">{error}</p>}
    </form>
  );
}
