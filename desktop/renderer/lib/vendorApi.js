import { call, id } from '../../../frontend/src/lib/api.js';
import { authToken } from './auth.js';

const vendorCall = (method, path, options) => call(method, path, { ...options, bearer: authToken.get() });

export const vendorApi = {
  openQr: (vendorPub, reset) => vendorCall('POST', '/vendor/sessions', { body: { vendor_pub: vendorPub, reset } }),
  jobs: () => vendorCall('GET', '/vendor/jobs'),
  status: (sid) => vendorCall('GET', `/vendor/sessions/${id(sid)}`),
  claim: (sid) => vendorCall('POST', `/vendor/sessions/${id(sid)}/claim`),
  confirmFetch: (sid) => vendorCall('POST', `/vendor/sessions/${id(sid)}/confirm-fetch`),
  extend: (sid) => vendorCall('POST', `/vendor/sessions/${id(sid)}/extend`),
  reject: (sid) => vendorCall('POST', `/vendor/sessions/${id(sid)}/reject`),
  shred: (sid, keepalive = false) => vendorCall('POST', `/vendor/sessions/${id(sid)}/shred`, { keepalive }),
};
