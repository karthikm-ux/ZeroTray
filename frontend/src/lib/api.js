import { authToken } from './auth.js';

export const API_BASE = (import.meta.env.VITE_API_BASE_URL || 'http://localhost:8787').replace(/\/$/, '');

export class ApiError extends Error {
  constructor(status, body) {
    super(body?.error || body?.message || `HTTP ${status}`);
    this.status = status;
    this.body = body;
  }
}

async function call(method, path, { body, vendor = false, token, idem, keepalive = false } = {}) {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (vendor) headers.Authorization = `Bearer ${authToken.get() ?? ''}`;
  if (token) headers['X-Customer-Token'] = token;
  if (idem) headers['X-Idempotency-Key'] = idem;
  const res = await fetch(API_BASE + path, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: 'no-store',
    credentials: 'omit',
    keepalive,
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && vendor) authToken.clear();
  if (!res.ok) throw new ApiError(res.status, data);
  return data;
}

const id = encodeURIComponent;

export const vendorApi = {
  openQr: (vendorPub, reset) => call('POST', '/vendor/sessions', { body: { vendor_pub: vendorPub, reset }, vendor: true }),
  jobs: (cursor) => call('GET', `/vendor/jobs${cursor ? `?cursor=${id(cursor)}` : ''}`, { vendor: true }),
  status: (sid) => call('GET', `/vendor/sessions/${id(sid)}`, { vendor: true }),
  claim: (sid) => call('POST', `/vendor/sessions/${id(sid)}/claim`, { vendor: true }),
  confirmFetch: (sid) => call('POST', `/vendor/sessions/${id(sid)}/confirm-fetch`, { vendor: true }),
  extend: (sid) => call('POST', `/vendor/sessions/${id(sid)}/extend`, { vendor: true }),
  reject: (sid) => call('POST', `/vendor/sessions/${id(sid)}/reject`, { vendor: true }),
  shred: (sid, keepalive = false) => call('POST', `/vendor/sessions/${id(sid)}/shred`, { vendor: true, keepalive }),
};

export const customerApi = {
  createSession: (body) => call('POST', '/sessions', { body }),
  uploadUrl: (sid, token, body) => call('POST', `/sessions/${id(sid)}/upload-url`, { body, token }),
  handoff: (sid, token, idem, body) => call('POST', `/sessions/${id(sid)}/handoff`, { body, token, idem }),
  status: (sid, token) => call('GET', `/sessions/${id(sid)}/status`, { token }),
  shred: (sid, token) => call('POST', `/sessions/${id(sid)}/shred`, { token }),
};

export async function uploadBlob(upload, blob) {
  const form = new FormData();
  Object.entries(upload.fields).forEach(([k, v]) => form.append(k, v));
  form.append('file', new Blob([blob], { type: 'application/octet-stream' }));
  const res = await fetch(upload.url, { method: 'POST', body: form, cache: 'no-store', credentials: 'omit' });
  if (!res.ok) throw new Error(`Upload rejected by storage (HTTP ${res.status})`);
}

export async function downloadBlob(url) {
  const res = await fetch(url, { cache: 'no-store', credentials: 'omit' });
  if (!res.ok) throw new Error(`Ciphertext download failed (HTTP ${res.status})`);
  return new Uint8Array(await res.arrayBuffer());
}

export async function withRetry(fn, attempts = 3) {
  for (let i = 0; ; i++) {
    try {
      return await fn();
    } catch (e) {
      if (e instanceof ApiError || i >= attempts - 1) throw e;
      await new Promise((r) => setTimeout(r, 500 * 2 ** i));
    }
  }
}
