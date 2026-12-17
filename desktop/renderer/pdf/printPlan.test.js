import { expect, it } from 'vitest';
import { printPlan } from './printPlan.js';

const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);

it('sends only the chosen pages, and keeps copies in order for long documents', () => {
  expect(printPlan([2, 5], 3)).toEqual([{ pages: [2, 5], copies: 3 }]);
  const sheets = printPlan(range(3, 25), 2).flatMap((s) => Array(s.copies).fill(s.pages).flat());
  expect(sheets).toEqual([...range(3, 25), ...range(3, 25)]);
});
