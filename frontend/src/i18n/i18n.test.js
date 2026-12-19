import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import en from './en.js';
import { LANGUAGES } from './index.jsx';

// Every language file in this folder, by code.
const FILES = import.meta.glob(['./*.js', '!./en.js', '!./*.test.js'], { eager: true, import: 'default' });
const DICTS = Object.entries(FILES).map(([path, dict]) => [path.slice(2, -3), dict]);

const placeholders = (text) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

function sourceFiles(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === 'i18n' ? [] : sourceFiles(path);
    return /\.(jsx?|mjs)$/.test(name) && !name.includes('.test.') ? [path] : [];
  });
}

test('every language in the picker has a file, and every file is in the picker', () => {
  const codes = LANGUAGES.map((l) => l.code).filter((c) => c !== 'en');
  expect(DICTS.map(([code]) => code).sort()).toEqual([...codes].sort());
});

test.each(DICTS)('%s has every English phrase, with the same placeholders', (_, dict) => {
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
