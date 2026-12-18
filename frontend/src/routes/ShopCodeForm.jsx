import { useState } from 'react';
import { useT } from '../i18n/index.jsx';
import { customerApi } from '../lib/api.js';
import { normaliseCode, parseQrPayload } from '../lib/qr.js';
import { explain } from '../lib/send.js';

export default function ShopCodeForm({ onShop }) {
  const t = useT();
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    const code = normaliseCode(text);
    if (!code) return setError(t('code.format'));
    setError('');
    setBusy(true);
    try {
      const qr = parseQrPayload(await customerApi.lookupCode(code));
      if (!qr) throw new Error(t('code.invalid'));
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
        {t('code.label')}
        <input required autoCapitalize="characters" autoComplete="off" spellCheck="false" maxLength={9} placeholder="7UV-HYU" value={text} onChange={(e) => setText(e.target.value)} />
      </label>
      <button className="secondary big" disabled={busy}>
        {t('code.connect')}
      </button>
      {error && <p className="error">{error}</p>}
    </form>
  );
}
