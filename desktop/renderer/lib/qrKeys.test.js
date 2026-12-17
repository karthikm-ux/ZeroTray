import { expect, it } from 'vitest';
import { QrKeys } from './qrKeys.js';

it('keeps a rotated QR key for the whole time a customer may still send, then drops it', () => {
  const keys = new QrKeys();
  const expires = 1_000_000;
  keys.add('qr', 'private', 'pub', expires);
  const lastPossibleHandoff = (expires + 90 + 15 * 60) * 1000;
  keys.prune(new Set(), lastPossibleHandoff);
  expect(keys.get('qr').privateKey).toBe('private');
  keys.prune(new Set(['qr']), lastPossibleHandoff + 3_600_000);
  expect(keys.get('qr')).toBeDefined();
  keys.prune(new Set(), lastPossibleHandoff + 3_600_000);
  expect(keys.get('qr')).toBeUndefined();
});
