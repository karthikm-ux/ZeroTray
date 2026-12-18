import { PROTOCOL } from '../crypto/canonical.js';
import { b64url, unb64url } from './b64.js';

export const QR_GRACE = 90;

export function normaliseCode(text) {
  const code = text.toUpperCase().replace(/[^A-Z0-9]/g, '');
  return code.length === 6 ? `${code.slice(0, 3)}-${code.slice(3)}` : null;
}

export function qrUrl(origin, qr, vendorPub) {
  const payload = {
    protocol_version: PROTOCOL,
    shop_session_id: qr.shop_session_id,
    vendor_account_id: qr.vendor_account_id,
    vendor_pub: b64url(vendorPub),
    expiry: qr.expires_at,
    pairing_tag: qr.pairing_tag,
    shop_name: qr.shop_name,
  };
  return `${origin}/s#${b64url(new TextEncoder().encode(JSON.stringify(payload)))}`;
}

export function parseQrFragment(hash) {
  try {
    return parseQrPayload(JSON.parse(new TextDecoder().decode(unb64url(hash.replace(/^#/, '')))));
  } catch {
    return null;
  }
}

export function parseScannedQr(text) {
  try {
    return parseQrFragment(new URL(text).hash);
  } catch {
    return null;
  }
}

export function parseQrPayload(p) {
  try {
    const pub = unb64url(p.vendor_pub);
    const ok =
      p.protocol_version === PROTOCOL &&
      /^[0-9a-f-]{36}$/.test(p.shop_session_id) &&
      typeof p.vendor_account_id === 'string' &&
      pub.length === 65 &&
      pub[0] === 4 &&
      Number.isInteger(p.expiry) &&
      /^[A-Z0-9]{3}-[A-Z0-9]{3}$/.test(p.pairing_tag) &&
      typeof p.shop_name === 'string';
    return ok ? { ...p, vendorPubRaw: pub } : null;
  } catch {
    return null;
  }
}
