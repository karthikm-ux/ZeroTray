// Plain-language text for the relay's error codes, so a shopkeeper never sees a raw code like vendor_disabled.
const CODES = {
  vendor_disabled: 'This shop account has been blocked. Contact the ZeroTray team.',
  vendor_not_onboarded: 'This login is not linked to a shop yet. Contact the ZeroTray team.',
  bad_state: 'That job was already taken, cancelled or shredded.',
  not_found: 'That job no longer exists. It may have timed out.',
  extension_already_used: 'This job has already been given extra time once.',
  blob_missing: 'The customer’s file is no longer on the server. Ask them to send it again.',
  checksum_mismatch: 'The downloaded file was damaged or changed, so it was refused. Ask the customer to send it again.',
  unauthenticated: 'Your sign-in has expired. Sign in again.',
  'Too Many Requests': 'ZeroTray is busy right now. Trying again in a moment.',
};

export function explain(e) {
  if (e instanceof TypeError) return 'No internet connection, or ZeroTray can’t be reached. Trying again…';
  if (CODES[e?.message]) return CODES[e.message];
  if (e?.status === 401) return 'Your sign-in has expired. Sign in again.';
  if (e?.status === 429) return CODES['Too Many Requests'];
  if (e?.status >= 500) {
    // The relay logs every failure under this reference, so the ZeroTray team can find exactly what went wrong.
    const ref = e.body?.request_id ? ` If it keeps happening, tell the ZeroTray team this reference: ${e.body.request_id}` : '';
    return `ZeroTray’s server had a problem. Trying again…${ref}`;
  }
  return e?.message || 'Something went wrong. Try again.';
}
