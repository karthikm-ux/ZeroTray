import { b64encode, b64url, unb64url } from '../lib/b64.js';
import { docAAD, hkdfInfo, wrapAAD } from './canonical.js';

const ECDH = { name: 'ECDH', namedCurve: 'P-256' };
const IV_BYTES = 12;

export class DecryptError extends Error {}

export const zero = (buf) => buf?.fill(0);

export function generateEphemeralECDH() {
  return crypto.subtle.generateKey(ECDH, false, ['deriveBits']);
}

export async function exportRawPublicKey(publicKey) {
  return new Uint8Array(await crypto.subtle.exportKey('raw', publicKey));
}

export function importRawPublicKey(raw65) {
  return crypto.subtle.importKey('raw', raw65, ECDH, true, []);
}

export async function sha256Base64(data) {
  return b64encode(await crypto.subtle.digest('SHA-256', data));
}

export async function keyFingerprint(raw65) {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', raw65)).subarray(0, 8);
  return [...digest].map((b) => b.toString(16).padStart(2, '0')).join('').toUpperCase().replace(/(.{4})(?=.)/g, '$1 ');
}

export async function deriveKEK(privateKey, peerPublicKey, salt, ctx) {
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: peerPublicKey }, privateKey, 256));
  try {
    const ikm = await crypto.subtle.importKey('raw', shared, 'HKDF', false, ['deriveKey']);
    return await crypto.subtle.deriveKey(
      { name: 'HKDF', hash: 'SHA-256', salt, info: hkdfInfo(ctx) },
      ikm,
      { name: 'AES-GCM', length: 256 },
      false,
      ['wrapKey', 'unwrapKey'],
    );
  } finally {
    zero(shared);
  }
}

export async function aesGcmSeal(key, iv, aad, plaintext) {
  return new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: aad }, key, plaintext));
}

export async function encryptDocument(envelope, sessionId) {
  const dek = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']);
  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
  const ct = await aesGcmSeal(dek, iv, docAAD(sessionId), envelope);
  const blob = new Uint8Array(IV_BYTES + ct.length);
  blob.set(iv, 0);
  blob.set(ct, IV_BYTES);
  return { dek, blob };
}

export async function decryptDocument(blob, dek, sessionId) {
  try {
    return new Uint8Array(
      await crypto.subtle.decrypt({ name: 'AES-GCM', iv: blob.subarray(0, IV_BYTES), additionalData: docAAD(sessionId) }, dek, blob.subarray(IV_BYTES)),
    );
  } catch {
    throw new DecryptError('document failed AES-GCM authentication');
  }
}

export async function wrapDEK(dek, kek, wrapIv, sessionId, shopSessionId) {
  return new Uint8Array(await crypto.subtle.wrapKey('raw', dek, kek, { name: 'AES-GCM', iv: wrapIv, additionalData: wrapAAD(sessionId, shopSessionId) }));
}

export async function unwrapDEK(wrapped, kek, wrapIv, sessionId, shopSessionId) {
  try {
    return await crypto.subtle.unwrapKey(
      'raw',
      wrapped,
      kek,
      { name: 'AES-GCM', iv: wrapIv, additionalData: wrapAAD(sessionId, shopSessionId) },
      { name: 'AES-GCM', length: 256 },
      false,
      ['decrypt'],
    );
  } catch {
    throw new DecryptError('key unwrap failed: wrong shop key, salt, IV or session');
  }
}

export async function customerWrap({ dek, vendorPub, sessionId, shopSessionId, vendorAccountId }) {
  const vendorKey = await importRawPublicKey(vendorPub);
  let pair = await generateEphemeralECDH();
  const customerPub = await exportRawPublicKey(pair.publicKey);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const wrapIv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
  const kek = await deriveKEK(pair.privateKey, vendorKey, salt, { sessionId, shopSessionId, vendorAccountId, customerPub, vendorPub });
  pair = null;
  const wrapped = await wrapDEK(dek, kek, wrapIv, sessionId, shopSessionId);
  return { customer_pub: b64url(customerPub), hkdf_salt: b64url(salt), wrap_iv: b64url(wrapIv), wrapped_dek: b64url(wrapped) };
}

export async function vendorUnwrap({ privateKey, vendorPub, claim }) {
  const customerPub = unb64url(claim.customer_pub);
  const kek = await deriveKEK(privateKey, await importRawPublicKey(customerPub), unb64url(claim.hkdf_salt), {
    sessionId: claim.session_id,
    shopSessionId: claim.shop_session_id,
    vendorAccountId: claim.vendor_account_id,
    customerPub,
    vendorPub,
  });
  return unwrapDEK(unb64url(claim.wrapped_dek), kek, unb64url(claim.wrap_iv), claim.session_id, claim.shop_session_id);
}

export async function verifyDownload(blob, expectedSha256) {
  const actual = await sha256Base64(blob);
  if (actual !== expectedSha256) {
    zero(blob);
    throw new DecryptError('downloaded ciphertext SHA-256 does not match the uploaded checksum');
  }
}

