import { expect, it } from 'vitest';
import { findPII } from './regexPII.js';

it('finds the common Indian identifiers and ignores ordinary numbers', () => {
  const text = 'Aadhaar 2345 6789 0123, PAN ABCDE1234F, mob +91 98765 43210, a@b.in, IFSC SBIN0001234, A/c 123456789012345, year 2026';
  const kinds = new Set(findPII(text).map((h) => h.kind));
  expect([...kinds].sort()).toEqual(['Aadhaar', 'Account', 'Email', 'IFSC', 'PAN', 'Phone']);
  expect(findPII('Invoice 2026, page 12 of 25').length).toBe(0);
});
