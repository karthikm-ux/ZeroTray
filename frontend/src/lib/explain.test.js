import { expect, test } from 'vitest';
import en from '../i18n/en.js';
import { ApiError } from './api.js';
import { explain } from './send.js';

test('server errors become plain sentences, never raw codes', () => {
  expect(explain(new TypeError('Failed to fetch'))).toBe(en['err.network']);
  expect(explain(new ApiError(410, { error: 'qr_expired' }))).toBe(en['err.qr_expired']);
  expect(explain(new ApiError(409, { error: 'bad_state' }))).toBe(en['err.expired']);
  expect(explain(new ApiError(401, { error: 'invalid_customer_token' }))).toBe(en['err.sessionGone']);
  expect(explain(new ApiError(403, { error: 'upload_rejected' }))).toBe(en['err.upload']);
  expect(explain(new ApiError(429, { message: 'Too Many Requests' }))).toBe(en['err.busy']);
  expect(explain(new ApiError(503, {}))).toBe(en['err.server']);
  expect(explain(new ApiError(400, { error: 'invalid_pages' }))).toBe(en['err.generic'].replace('{code}', 'invalid_pages'));
});

test('errors made on the phone are already translated and pass through', () => {
  expect(explain(new Error('Document is over 10 MB'))).toBe('Document is over 10 MB');
});
