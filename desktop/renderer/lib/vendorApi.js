import { call, id } from '../../../frontend/src/lib/api.js';
import { authToken, SignedOut } from './auth.js';

// Sends the current sign-in, renewed in the background when due. If the relay still says 401 (for example the
// token was revoked early), renew once and retry; if that fails too, SignedOut (status 401) signs the shop out.
async function vendorCall(method, path, options) {
  try {
    return await call(method, path, { ...options, bearer: await authToken.fresh() });
  } catch (e) {
    if (e.status !== 401 || e instanceof SignedOut || !authToken.get()) throw e;
    return call(method, path, { ...options, bearer: await authToken.fresh(true) });
  }
}

export const vendorApi = {
  openQr: (vendorPub, reset) => vendorCall('POST', '/vendor/sessions', { body: { vendor_pub: vendorPub, reset } }),
  jobs: () => vendorCall('GET', '/vendor/jobs'),
  status: (sid) => vendorCall('GET', `/vendor/sessions/${id(sid)}`),
  claim: (sid) => vendorCall('POST', `/vendor/sessions/${id(sid)}/claim`),
  confirmFetch: (sid) => vendorCall('POST', `/vendor/sessions/${id(sid)}/confirm-fetch`),
  extend: (sid) => vendorCall('POST', `/vendor/sessions/${id(sid)}/extend`),
  reject: (sid) => vendorCall('POST', `/vendor/sessions/${id(sid)}/reject`),
  printAlert: (sid, reason) => vendorCall('POST', `/vendor/sessions/${id(sid)}/print-alert`, { body: { reason } }),
  shred: (sid, keepalive = false) => vendorCall('POST', `/vendor/sessions/${id(sid)}/shred`, { keepalive }),
};
