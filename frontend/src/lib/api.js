let relay = (import.meta.env.VITE_API_BASE_URL || 'http://localhost:8787').replace(/\/$/, '');

export const setRelay = (url) => {
  relay = url.replace(/\/$/, '');
};

export const relayUrl = (url) => (url.startsWith('/') ? relay + url : url);

export class ApiError extends Error {
  constructor(status, body) {
    super(body?.error || body?.message || `HTTP ${status}`);
    this.status = status;
    this.body = body;
  }
}

export async function call(method, path, { body, bearer, token, idem, keepalive = false } = {}) {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (bearer) headers.Authorization = `Bearer ${bearer}`;
  if (token) headers['X-Customer-Token'] = token;
  if (idem) headers['X-Idempotency-Key'] = idem;
  const res = await fetch(relayUrl(path), {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: 'no-store',
    credentials: 'omit',
    keepalive,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, data);
  return data;
}

export const id = encodeURIComponent;

export const customerApi = {
  lookupCode: (code) => call('GET', `/codes/${id(code)}`),
  createSession: (body) => call('POST', '/sessions', { body }),
  uploadUrl: (sid, token, body) => call('POST', `/sessions/${id(sid)}/upload-url`, { body, token }),
  handoff: (sid, token, idem, body) => call('POST', `/sessions/${id(sid)}/handoff`, { body, token, idem }),
  status: (sid, token) => call('GET', `/sessions/${id(sid)}/status`, { token }),
  shred: (sid, token) => call('POST', `/sessions/${id(sid)}/shred`, { token }),
};

export const applyShop = (application) => call('POST', '/vendor/apply', { body: application });

export async function uploadBlob(upload, blob) {
  const form = new FormData();
  Object.entries(upload.fields).forEach(([k, v]) => form.append(k, v));
  form.append('file', new Blob([blob], { type: 'application/octet-stream' }));
  const res = await fetch(relayUrl(upload.url), { method: 'POST', body: form, cache: 'no-store', credentials: 'omit' });
  if (!res.ok) throw new Error(`Upload rejected by storage (HTTP ${res.status})`);
}

export async function downloadBlob(url) {
  const res = await fetch(relayUrl(url), { cache: 'no-store', credentials: 'omit' });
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
