const MAGIC = [0x5a, 0x46, 0x50, 0x56];
const VERSION = 0x01;
const HEADER = 9;
export const MAX_METADATA = 4096;
const PDF_SIG = [0x25, 0x50, 0x44, 0x46, 0x2d];
const FIELDS = ['pages', 'page_range', 'copies', 'duplex', 'color_mode', 'privacy_mode', 'watermark', 'regions'];

export class EnvelopeError extends Error {}

function validateMeta(m) {
  const keys = Object.keys(m ?? {}).sort();
  const ok =
    keys.join() === [...FIELDS].sort().join() &&
    Number.isInteger(m.pages) && m.pages >= 1 && m.pages <= 50 &&
    typeof m.page_range === 'string' && /^\d{1,2}(-\d{1,2})?(,\d{1,2}(-\d{1,2})?)*$/.test(m.page_range) &&
    Number.isInteger(m.copies) && m.copies >= 1 && m.copies <= 20 &&
    typeof m.duplex === 'boolean' &&
    ['bw', 'color'].includes(m.color_mode) &&
    ['full_blind', 'safe_preview'].includes(m.privacy_mode) &&
    (m.watermark === null || (typeof m.watermark === 'string' && m.watermark.length >= 1 && m.watermark.length <= 48)) &&
    typeof m.regions === 'object' && m.regions !== null && !Array.isArray(m.regions) &&
    Object.entries(m.regions).every(
      ([p, boxes]) => /^\d{1,2}$/.test(p) && Array.isArray(boxes) && boxes.every((b) => Array.isArray(b) && b.length === 4 && b.every((v) => typeof v === 'number' && v >= 0 && v <= 1)),
    );
  if (!ok) throw new EnvelopeError('metadata failed whitelist validation');
  return m;
}

export function packEnvelope(meta, pdf) {
  validateMeta(meta);
  if (!PDF_SIG.every((b, i) => pdf[i] === b)) throw new EnvelopeError('not a PDF');
  const json = new TextEncoder().encode(JSON.stringify(Object.fromEntries(FIELDS.map((f) => [f, meta[f]]))));
  if (json.length > MAX_METADATA) throw new EnvelopeError('metadata over 4096 bytes (too many boxes)');
  const out = new Uint8Array(HEADER + json.length + pdf.length);
  out.set(MAGIC, 0);
  out[4] = VERSION;
  new DataView(out.buffer).setUint32(5, json.length);
  out.set(json, HEADER);
  out.set(pdf, HEADER + json.length);
  return out;
}

export function unpackEnvelope(plain) {
  try {
    if (plain.length < HEADER || !MAGIC.every((b, i) => plain[i] === b)) throw new EnvelopeError('bad magic');
    if (plain[4] !== VERSION) throw new EnvelopeError('unsupported version');
    const len = new DataView(plain.buffer, plain.byteOffset, plain.byteLength).getUint32(5);
    if (len > MAX_METADATA || HEADER + len > plain.length) throw new EnvelopeError('bad metadata length');
    let meta;
    try {
      meta = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(plain.subarray(HEADER, HEADER + len)));
    } catch {
      throw new EnvelopeError('metadata is not valid JSON');
    }
    validateMeta(meta);
    const pdf = plain.subarray(HEADER + len);
    if (pdf.length < PDF_SIG.length || !PDF_SIG.every((b, i) => pdf[i] === b)) throw new EnvelopeError('payload is not a PDF');
    return { meta, pdf };
  } catch (e) {
    plain.fill(0);
    throw e;
  }
}
