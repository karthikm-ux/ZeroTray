export function b64encode(buf) {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

export function b64decode(str) {
  const s = atob(str);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

export const b64url = (buf) => b64encode(buf).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');

export function unb64url(str) {
  const b = str.replaceAll('-', '+').replaceAll('_', '/');
  return b64decode(b + '='.repeat((4 - (b.length % 4)) % 4));
}
