import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { settingsFile } from './settings.js';

test('a build with live addresses starts on them, and a saved change wins', () => {
  const file = join(mkdtempSync(join(tmpdir(), 'zerotray-settings-')), 'settings.json');
  const live = { relay: 'https://api.example', web: 'https://web.example' };
  expect(settingsFile(file).get().relay).toBe('http://localhost:8787');
  const settings = settingsFile(file, live);
  expect(settings.get()).toEqual({ ...live, printer: '' });
  settings.set({ web: 'https://other.example/' });
  expect(settingsFile(file, live).get()).toEqual({ relay: live.relay, web: 'https://other.example', printer: '' });
});

test('the season and light/dark are kept once chosen, and odd values are ignored', () => {
  const file = join(mkdtempSync(join(tmpdir(), 'zerotray-settings-')), 'settings.json');
  const settings = settingsFile(file);
  expect(settings.get().season).toBeUndefined();
  settings.set({ season: 'diwali', mode: 'light' });
  settings.set({ season: '../evil', mode: 'sepia' });
  expect(settingsFile(file).get()).toMatchObject({ season: 'diwali', mode: 'light' });
});
