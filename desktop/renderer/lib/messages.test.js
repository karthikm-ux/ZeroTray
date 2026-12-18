import { expect, test } from 'vitest';
import { ApiError } from '../../../frontend/src/lib/api.js';
import { explain } from './messages.js';

test('relay error codes become plain words', () => {
  expect(explain(new ApiError(403, { error: 'vendor_disabled' }))).toContain('blocked');
  expect(explain(new ApiError(429, { message: 'Too Many Requests' }))).toContain('busy');
  expect(explain(new ApiError(502, {}))).toContain('server had a problem');
  expect(explain(new ApiError(500, { error: 'server_error', request_id: 'Abc123=' }))).toContain('reference: Abc123=');
  expect(explain(new TypeError('Failed to fetch'))).toContain('No internet connection');
  expect(explain(new ApiError(400, { error: 'something_new' }))).toBe('something_new');
});
