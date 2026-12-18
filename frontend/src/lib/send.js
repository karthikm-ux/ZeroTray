import { customerWrap, encryptDocument, sha256Base64, zero } from '../crypto/zfpv.js';
import { tr } from '../i18n/index.jsx';
import { customerApi, uploadBlob, withRetry } from './api.js';
import { b64url } from './b64.js';

const KNOWN = ['qr_expired', 'unknown_qr', 'unknown_code', 'queue_full'];

export function explain(e) {
  if (e instanceof TypeError) return tr('err.network');
  return KNOWN.includes(e.message) ? tr(`err.${e.message}`) : e.message;
}

export const loadSession = (sid) => JSON.parse(sessionStorage.getItem(`zerotray.s.${sid}`));
export const forgetSession = (sid) => sessionStorage.removeItem(`zerotray.s.${sid}`);
const saveSession = (sid, data) => sessionStorage.setItem(`zerotray.s.${sid}`, JSON.stringify(data));

export async function connect(qr) {
  const s = await customerApi.createSession({ shop_session_id: qr.shop_session_id });
  const sameKey = s.vendor_pub === b64url(qr.vendorPubRaw) && s.vendor_account_id === qr.vendor_account_id && s.pairing_tag === qr.pairing_tag;
  if (!sameKey) throw new Error(tr('err.keyMismatch'));
  saveSession(s.session_id, { token: s.customer_token, counter_tag: s.counter_tag, pairing_tag: qr.pairing_tag, shop_name: qr.shop_name });
  return s;
}

export async function sendEnvelope({ envelope, meta, qr, session, onStep }) {
  let blob;
  try {
    onStep(tr('step.encrypting'));
    const sealed = await encryptDocument(envelope, session.session_id);
    blob = sealed.blob;
    zero(envelope);
    const ciphertext_sha256 = await sha256Base64(blob);
    const { pages, copies, duplex, color_mode, privacy_mode } = meta;
    onStep(tr('step.sending'));
    const { upload } = await customerApi.uploadUrl(session.session_id, session.customer_token, {
      ciphertext_sha256,
      size: blob.length,
      pages,
      copies,
      duplex,
      color_mode,
      privacy_mode,
    });
    await uploadBlob(upload, blob);
    onStep(tr('step.handing'));
    const wrapped = await customerWrap({
      dek: sealed.dek,
      vendorPub: qr.vendorPubRaw,
      sessionId: session.session_id,
      shopSessionId: qr.shop_session_id,
      vendorAccountId: qr.vendor_account_id,
    });
    const idem = crypto.randomUUID();
    await withRetry(() => customerApi.handoff(session.session_id, session.customer_token, idem, { ...wrapped, ciphertext_sha256 }));
  } finally {
    zero(envelope);
    zero(blob);
  }
}
