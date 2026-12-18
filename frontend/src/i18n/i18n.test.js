import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import en from './en.js';
import hi from './hi.js';
import ta from './ta.js';

const placeholders = (text) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

function sourceFiles(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === 'i18n' ? [] : sourceFiles(path);
    return /\.(jsx?|mjs)$/.test(name) && !name.includes('.test.') ? [path] : [];
  });
}

test.each([
  ['Hindi', hi],
  ['Tamil', ta],
])('%s has every English phrase, with the same placeholders', (_, dict) => {
  expect(Object.keys(dict).sort()).toEqual(Object.keys(en).sort());
  for (const [key, text] of Object.entries(en)) {
    expect(placeholders(dict[key]), key).toEqual(placeholders(text));
    expect(dict[key].trim(), key).not.toBe('');
  }
});

test('every phrase the code asks for exists', () => {
  const src = join(import.meta.dirname, '..');
  const used = new Set();
  for (const file of sourceFiles(src)) {
    for (const m of readFileSync(file, 'utf8').matchAll(/\b(?:t|tr)\(\s*'([\w.]+)'/g)) used.add(m[1]);
    for (const m of readFileSync(file, 'utf8').matchAll(/<T k="([\w.]+)"/g)) used.add(m[1]);
  }
  expect(used.size).toBeGreaterThan(100);
  expect([...used].filter((key) => !(key in en))).toEqual([]);
});
