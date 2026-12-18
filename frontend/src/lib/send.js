import { customerWrap, encryptDocument, sha256Base64, zero } from '../crypto/zfpv.js';
import { customerApi, uploadBlob, withRetry } from './api.js';
import { b64url } from './b64.js';

export const ERRORS = {
  qr_expired: 'That code has expired or was already used. Ask the shop to show a new one.',
  unknown_qr: 'That QR code is not recognised. Scan the code on the shop’s screen again.',
  unknown_code: 'No shop is showing that code right now. Check it against the shop’s screen.',
  queue_full: 'This shop has too many waiting jobs. Try again in a few minutes.',
};

export const explain = (e) => ERRORS[e.message] || e.message;

export const loadSession = (sid) => JSON.parse(sessionStorage.getItem(`zerotray.s.${sid}`));
export const forgetSession = (sid) => sessionStorage.removeItem(`zerotray.s.${sid}`);
const saveSession = (sid, data) => sessionStorage.setItem(`zerotray.s.${sid}`, JSON.stringify(data));

export async function connect(qr) {
  const s = await customerApi.createSession({ shop_session_id: qr.shop_session_id });
  const sameKey = s.vendor_pub === b64url(qr.vendorPubRaw) && s.vendor_account_id === qr.vendor_account_id && s.pairing_tag === qr.pairing_tag;
  if (!sameKey) throw new Error('KEY MISMATCH: the server returned a different shop key than the shop’s code. Stop and tell the shopkeeper.');
  saveSession(s.session_id, { token: s.customer_token, counter_tag: s.counter_tag, pairing_tag: qr.pairing_tag, shop_name: qr.shop_name });
  return s;
}

export async function sendEnvelope({ envelope, meta, qr, session, onStep }) {
  let blob;
  try {
    onStep('Encrypting on this device…');
    const sealed = await encryptDocument(envelope, session.session_id);
    blob = sealed.blob;
    zero(envelope);
    const ciphertext_sha256 = await sha256Base64(blob);
    const { pages, copies, duplex, color_mode, privacy_mode } = meta;
    onStep('Sending the encrypted file…');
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
    onStep('Handing the key to the shop’s screen…');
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
