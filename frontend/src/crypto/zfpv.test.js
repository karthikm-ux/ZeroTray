import { describe, expect, it } from 'vitest';
import { b64url, unb64url } from '../lib/b64.js';
import { docAAD, hkdfInfo } from './canonical.js';
import { EnvelopeError, packEnvelope, unpackEnvelope } from './envelope.js';
import vectors from './kat/vectors.json';
import {
  aesGcmSeal,
  customerWrap,
  decryptDocument,
  DecryptError,
  deriveKEK,
  encryptDocument,
  exportRawPublicKey,
  generateEphemeralECDH,
  importRawPublicKey,
  sha256Base64,
  vendorUnwrap,
  verifyDownload,
  wrapDEK,
} from './zfpv.js';

const v = vectors;
const ECDH = { name: 'ECDH', namedCurve: 'P-256' };
const importPriv = (jwk) => crypto.subtle.importKey('jwk', jwk, ECDH, false, ['deriveBits']);
const ctx = {
  sessionId: v.session_id,
  shopSessionId: v.shop_session_id,
  vendorAccountId: v.vendor_account_id,
  customerPub: unb64url(v.customer_pub),
  vendorPub: unb64url(v.vendor_pub),
};

describe('known-answer tests (vectors from Python cryptography)', () => {
  it('ECDH P-256 shared secret', async () => {
    const bits = await crypto.subtle.deriveBits({ name: 'ECDH', public: await importRawPublicKey(ctx.vendorPub) }, await importPriv(v.customer_jwk), 256);
    expect(b64url(bits)).toBe(v.expected_shared_secret);
  });

  it('canonical HKDF info and HKDF-SHA256 KEK', async () => {
    expect(b64url(hkdfInfo(ctx))).toBe(v.hkdf_info);
    const ikm = await crypto.subtle.importKey('raw', unb64url(v.expected_shared_secret), 'HKDF', false, ['deriveBits']);
    const kek = await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: unb64url(v.hkdf_salt), info: hkdfInfo(ctx) }, ikm, 256);
    expect(b64url(kek)).toBe(v.expected_kek);
  });

  it('DEK wrap under the derived KEK', async () => {
    const kek = await deriveKEK(await importPriv(v.customer_jwk), await importRawPublicKey(ctx.vendorPub), unb64url(v.hkdf_salt), ctx);
    const dek = await crypto.subtle.importKey('raw', unb64url(v.dek), 'AES-GCM', true, ['encrypt', 'decrypt']);
    expect(b64url(await wrapDEK(dek, kek, unb64url(v.wrap_iv), v.session_id, v.shop_session_id))).toBe(v.expected_wrapped_dek);
  });

  it('AES-256-GCM document encryption, and vendor-side unwrap + decrypt', async () => {
    const dek = await crypto.subtle.importKey('raw', unb64url(v.dek), 'AES-GCM', false, ['encrypt']);
    expect(b64url(await aesGcmSeal(dek, unb64url(v.doc_iv), docAAD(v.session_id), unb64url(v.envelope)))).toBe(v.expected_doc_ciphertext);
    const claim = { ...v, wrapped_dek: v.expected_wrapped_dek };
    const vendorDek = await vendorUnwrap({ privateKey: await importPriv(v.vendor_jwk), vendorPub: ctx.vendorPub, claim });
    const blob = new Uint8Array([...unb64url(v.doc_iv), ...unb64url(v.expected_doc_ciphertext)]);
    expect(b64url(await decryptDocument(blob, vendorDek, v.session_id))).toBe(v.envelope);
    await expect(decryptDocument(blob, vendorDek, v.shop_session_id)).rejects.toBeInstanceOf(DecryptError);
  });
});

const META = { pages: 1, page_range: '1', copies: 1, duplex: false, color_mode: 'bw', privacy_mode: 'full_blind', watermark: 'FOR SIM KYC ONLY', regions: { 1: [[0.1, 0.1, 0.2, 0.05]] } };
const PDF = new TextEncoder().encode('%PDF-1.7 test body');
const SID = '11111111-2222-4333-8444-555555555555';
const SSID = '66666666-7777-4888-9999-aaaaaaaaaaaa';

async function handoff() {
  const vendor = await generateEphemeralECDH();
  const vendorPub = await exportRawPublicKey(vendor.publicKey);
  const { dek, blob } = await encryptDocument(packEnvelope(META, PDF), SID);
  const wrapped = await customerWrap({ dek, vendorPub, sessionId: SID, shopSessionId: SSID, vendorAccountId: 'shop-a' });
  const claim = { ...wrapped, session_id: SID, shop_session_id: SSID, vendor_account_id: 'shop-a' };
  return { vendor, vendorPub, blob, claim };
}

const flip = (b64, i = 0) => {
  const b = unb64url(b64);
  b[i] ^= 1;
  return b64url(b);
};

describe('negative suite', () => {
  it('1. valid round trip', async () => {
    const { vendor, vendorPub, blob, claim } = await handoff();
    await verifyDownload(blob, await sha256Base64(blob));
    const dek = await vendorUnwrap({ privateKey: vendor.privateKey, vendorPub, claim });
    expect(dek.extractable).toBe(false);
    const { meta, pdf } = unpackEnvelope(await decryptDocument(blob, dek, SID));
    expect(meta).toEqual(META);
    expect(new TextDecoder().decode(pdf)).toBe('%PDF-1.7 test body');
  });

  it('2. wrong session_id in AAD fails', async () => {
    const { vendor, vendorPub, blob, claim } = await handoff();
    const dek = await vendorUnwrap({ privateKey: vendor.privateKey, vendorPub, claim });
    await expect(decryptDocument(blob, dek, SSID)).rejects.toBeInstanceOf(DecryptError);
    await expect(vendorUnwrap({ privateKey: vendor.privateKey, vendorPub, claim: { ...claim, session_id: SSID } })).rejects.toBeInstanceOf(DecryptError);
  });

  it('3. wrong vendor key fails', async () => {
    const { vendorPub, claim } = await handoff();
    const impostor = await generateEphemeralECDH();
    await expect(vendorUnwrap({ privateKey: impostor.privateKey, vendorPub, claim })).rejects.toBeInstanceOf(DecryptError);
    const impostorPub = await exportRawPublicKey(impostor.publicKey);
    await expect(vendorUnwrap({ privateKey: impostor.privateKey, vendorPub: impostorPub, claim })).rejects.toBeInstanceOf(DecryptError);
  });

  it('4. flipped ciphertext bit fails', async () => {
    const { vendor, vendorPub, blob, claim } = await handoff();
    const dek = await vendorUnwrap({ privateKey: vendor.privateKey, vendorPub, claim });
    blob[20] ^= 1;
    await expect(decryptDocument(blob, dek, SID)).rejects.toBeInstanceOf(DecryptError);
  });

  it('5. modified GCM tag fails', async () => {
    const { vendor, vendorPub, blob, claim } = await handoff();
    const dek = await vendorUnwrap({ privateKey: vendor.privateKey, vendorPub, claim });
    blob[blob.length - 1] ^= 1;
    await expect(decryptDocument(blob, dek, SID)).rejects.toBeInstanceOf(DecryptError);
    await expect(vendorUnwrap({ privateKey: vendor.privateKey, vendorPub, claim: { ...claim, wrapped_dek: flip(claim.wrapped_dek, 47) } })).rejects.toBeInstanceOf(DecryptError);
  });

  it('6. modified wrap_iv fails', async () => {
    const { vendor, vendorPub, claim } = await handoff();
    await expect(vendorUnwrap({ privateKey: vendor.privateKey, vendorPub, claim: { ...claim, wrap_iv: flip(claim.wrap_iv) } })).rejects.toBeInstanceOf(DecryptError);
  });

  it('7. wrong hkdf_salt fails', async () => {
    const { vendor, vendorPub, claim } = await handoff();
    await expect(vendorUnwrap({ privateKey: vendor.privateKey, vendorPub, claim: { ...claim, hkdf_salt: flip(claim.hkdf_salt) } })).rejects.toBeInstanceOf(DecryptError);
  });

  it('8. malformed envelope, >4KB metadata and non-PDF payload are rejected and zeroed', async () => {
    const good = packEnvelope(META, PDF);
    const cases = [
      Object.assign(good.slice(), { 0: 0 }),
      Object.assign(good.slice(), { 4: 2 }),
      (() => {
        const b = good.slice();
        new DataView(b.buffer).setUint32(5, 5000);
        return b;
      })(),
      (() => {
        const b = good.slice();
        b[good.length - PDF.length] = 0x41;
        return b;
      })(),
      (() => {
        const b = good.slice();
        b[9] = 0x5b;
        return b;
      })(),
    ];
    for (const c of cases) {
      expect(() => unpackEnvelope(c)).toThrow(EnvelopeError);
      expect(c.every((x) => x === 0)).toBe(true);
    }
    const huge = { ...META, regions: Object.fromEntries(Array.from({ length: 50 }, (_, i) => [i + 1, Array(6).fill([0.123456, 0.123456, 0.123456, 0.123456])])) };
    expect(() => packEnvelope(huge, PDF)).toThrow(EnvelopeError);
    expect(() => packEnvelope({ ...META, extra: 1 }, PDF)).toThrow(EnvelopeError);
    expect(() => packEnvelope({ ...META, watermark: '' }, PDF)).toThrow(EnvelopeError);
    expect(unpackEnvelope(packEnvelope({ ...META, watermark: null }, PDF)).meta.watermark).toBeNull();
    expect(() => packEnvelope(META, new TextEncoder().encode('<html>'))).toThrow(EnvelopeError);
  });

  it('download-side SHA-256 mismatch aborts before decryption and zeroes the buffer', async () => {
    const { blob } = await handoff();
    const expected = await sha256Base64(blob);
    blob[30] ^= 1;
    await expect(verifyDownload(blob, expected)).rejects.toBeInstanceOf(DecryptError);
    expect(blob.every((x) => x === 0)).toBe(true);
  });
});
