import { readFileSync, writeFileSync } from 'node:fs';

const DEFAULTS = { relay: 'http://localhost:8787', web: 'http://localhost:5173', printer: '' };
// The window's storage is memory-only, so the season and light/dark the shop picked are kept here, once picked.
const SEASON = /^[a-z]{1,16}$/;
const MODES = ['light', 'dark'];

export function cleanAddress(text) {
  let url;
  try {
    url = new URL(String(text).trim());
  } catch {
    throw new Error(`“${text}” is not a web address`);
  }
  const local = ['localhost', '127.0.0.1'].includes(url.hostname);
  if (url.protocol !== 'https:' && !(local && url.protocol === 'http:'))
    throw new Error('Addresses must start with https:// (http:// works only for localhost)');
  return (url.origin + url.pathname).replace(/\/+$/, '');
}

export function settingsFile(path, live = {}) {
  const defaults = { ...DEFAULTS, ...live };
  let current;
  try {
    current = { ...defaults, ...JSON.parse(readFileSync(path, 'utf8')) };
  } catch (e) {
    if (e.code !== 'ENOENT' && !(e instanceof SyntaxError)) throw e;
    current = { ...defaults };
  }
  return {
    get: () => current,
    set(changes) {
      const next = { ...current };
      if ('relay' in changes) next.relay = cleanAddress(changes.relay);
      if ('web' in changes) next.web = cleanAddress(changes.web);
      if ('printer' in changes) next.printer = String(changes.printer);
      if (SEASON.test(changes.season)) next.season = changes.season;
      if (MODES.includes(changes.mode)) next.mode = changes.mode;
      writeFileSync(path, JSON.stringify(next, null, 2));
      current = next;
      return current;
    },
  };
}
