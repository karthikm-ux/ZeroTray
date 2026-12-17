export const PROTOCOL = 'ZFPV-1';
const PROTOCOL_BYTES = new TextEncoder().encode(PROTOCOL);
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export function uuidBytes(uuid) {
  if (!UUID_RE.test(uuid)) throw new Error(`not a canonical UUID: ${uuid}`);
  const hex = uuid.replaceAll('-', '');
  return Uint8Array.from({ length: 16 }, (_, i) => parseInt(hex.slice(i * 2, i * 2 + 2), 16));
}

export function lenPrefixed(str) {
  const bytes = new TextEncoder().encode(str);
  if (bytes.length > 0xffff) throw new Error('length-prefixed field too long');
  const out = new Uint8Array(2 + bytes.length);
  new DataView(out.buffer).setUint16(0, bytes.length);
  out.set(bytes, 2);
  return out;
}

export function concat(...parts) {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

function rawPoint(pub) {
  if (pub.length !== 65 || pub[0] !== 4) throw new Error('public key must be a 65-byte uncompressed P-256 point');
  return pub;
}

export const docAAD = (sessionId) => concat(PROTOCOL_BYTES, uuidBytes(sessionId));

export const wrapAAD = (sessionId, shopSessionId) => concat(PROTOCOL_BYTES, uuidBytes(sessionId), uuidBytes(shopSessionId));

export const hkdfInfo = ({ sessionId, shopSessionId, vendorAccountId, customerPub, vendorPub }) =>
  concat(PROTOCOL_BYTES, uuidBytes(sessionId), uuidBytes(shopSessionId), lenPrefixed(vendorAccountId), rawPoint(customerPub), rawPoint(vendorPub));
