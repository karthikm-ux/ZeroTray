import { mkdtemp, readdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { SpoolWatch, wipeSpoolFiles } from './spooler.js';

function fakeWindows(looks) {
  const removed = [];
  const run = async (script, env) => {
    if (script.startsWith('Remove-PrintJob')) removed.push(Number(env.ZEROTRAY_JOB));
    else return (looks.length > 1 ? looks.shift() : looks[0]).filter((j) => !removed.includes(j.Id));
    return [];
  };
  return { run, removed };
}

it('wipes only the spool files of our own job', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'spool-'));
  for (const name of ['00012.SPL', 'FP00012.SHD', '00013.SPL', '00120.SPL']) await writeFile(join(dir, name), 'secret');
  expect(await wipeSpoolFiles(new Set([12]), dir)).toBe('wiped');
  expect((await readdir(dir)).sort()).toEqual(['00013.SPL', '00120.SPL']);
  expect(await wipeSpoolFiles(new Set([12]), dir)).toBe('clean');
});

it('waits for the printer to finish before touching files, and removes retained jobs', async () => {
  const { run, removed } = fakeWindows([[{ Id: 7, Status: 'Spooling' }], [{ Id: 7, Status: 'Printing' }], [{ Id: 7, Status: 'Printed, Retained' }], []]);
  const wiped = [];
  const watch = new SpoolWatch('ZeroTray-00000000', { platform: 'win32', run, pollMs: 1, wipe: async (ids) => (wiped.push([...ids], [...removed]), 'clean') });
  watch.sending('HP');
  expect(await watch.finish()).toBe('clean');
  expect(wiped).toEqual([[7], [7]]);
});

it('cancels a job that is still stuck at the deadline', async () => {
  const { run, removed } = fakeWindows([[{ Id: 9, Status: 'Error, Offline' }]]);
  const watch = new SpoolWatch('ZeroTray-00000000', { platform: 'win32', run, pollMs: 1, giveUpMs: 5, wipe: async () => 'clean' });
  watch.sending('HP');
  expect(await watch.finish()).toBe('cancelled');
  expect(removed).toEqual([9]);
});
