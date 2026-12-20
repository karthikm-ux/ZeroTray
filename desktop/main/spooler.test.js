import { mkdtemp, readdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { SpoolWatch, sweepLeftovers, tamperReason, wipeSpoolFiles } from './spooler.js';

const HP = { name: 'HP', driver: 'HP LaserJet', port: 'USB001', keepsCopies: false, status: 'Normal' };

// A pretend Windows: each look returns the next state (the last one repeats). A state is { printer, jobs } or
// { missing: true }. Removing jobs, one by id or all of ours, takes them out of later looks.
function fakeWindows(states) {
  const removed = [];
  let all = false;
  const run = async (script, env) => {
    if (script.startsWith('Remove-PrintJob')) removed.push(Number(env.ZEROTRAY_JOB));
    else if (script.includes('| Remove-PrintJob')) all = true;
    else {
      const state = states.length > 1 ? states.shift() : states[0];
      if (state.missing) return state;
      return { printer: { ...HP, ...state.printer }, jobs: all ? [] : state.jobs.filter((j) => !removed.includes(j.Id)) };
    }
    return [];
  };
  return { run, removed, removedAll: () => all };
}

function watch(states, options = {}) {
  const win = fakeWindows(states);
  const alerts = [];
  const w = new SpoolWatch('ZeroTray-00000000', { platform: 'win32', run: win.run, pollMs: 1, wipe: async () => 'clean', onAlert: (r) => alerts.push(r), ...options });
  return { w, win, alerts };
}

it('wipes only the spool files of our own job', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'spool-'));
  for (const name of ['00012.SPL', 'FP00012.SHD', '00013.SPL', '00120.SPL']) await writeFile(join(dir, name), 'secret');
  expect(await wipeSpoolFiles(new Set([12]), dir)).toBe('wiped');
  expect((await readdir(dir)).sort()).toEqual(['00013.SPL', '00120.SPL']);
  expect(await wipeSpoolFiles(new Set([12]), dir)).toBe('clean');
});

it('lets a normal print finish, then removes the finished job before touching files', async () => {
  const { w, win, alerts } = watch([
    { jobs: [{ Id: 7, Status: 'Spooling' }] },
    { jobs: [{ Id: 7, Status: 'Printing', PagesPrinted: 1 }] },
    { jobs: [{ Id: 7, Status: 'Printed' }] },
    { jobs: [] },
  ]);
  w.sending('HP');
  expect(await w.finish()).toBe('clean');
  expect(win.removed).toEqual([7]);
  expect(alerts).toEqual([]);
});

it.each([
  ['the printer is paused', { printer: { status: 'Paused' }, jobs: [{ Id: 3, Status: 'Spooling' }] }, 'printer_paused'],
  ['the job is paused', { jobs: [{ Id: 3, Status: 'Paused' }] }, 'printer_paused'],
  ['the printer is offline', { printer: { status: 'Offline' }, jobs: [{ Id: 3, Status: 'Spooling' }] }, 'printer_offline'],
  ['the job says offline', { jobs: [{ Id: 3, Status: 'Error, Offline' }] }, 'printer_offline'],
  ['the printer is out of paper', { printer: { status: 'PaperOut' }, jobs: [{ Id: 3, Status: 'Spooling' }] }, 'printer_problem'],
  ['"Keep printed documents" was switched on', { printer: { keepsCopies: true }, jobs: [{ Id: 3, Status: 'Printing' }] }, 'keeps_copies'],
  ['the printer now prints to a file', { printer: { port: 'C:\\Users\\shop\\copy.prn' }, jobs: [{ Id: 3, Status: 'Spooling' }] }, 'redirected'],
  ['the printer was swapped for a PDF printer', { printer: { driver: 'Microsoft Print To PDF' }, jobs: [{ Id: 3, Status: 'Spooling' }] }, 'redirected'],
  ['the printer was removed', { missing: true }, 'printer_removed'],
])('stops at once when %s', async (_, state, reason) => {
  const { w, win, alerts } = watch([state, { jobs: [] }]);
  w.sending('HP');
  expect(await w.finish()).toBe('stopped');
  expect(alerts).toEqual([reason]);
  if (!state.missing) expect(win.removedAll()).toBe(true);
});

it('stops a job that has not started printing in time', async () => {
  const { w, alerts } = watch([{ jobs: [{ Id: 5, Status: 'Spooling' }] }], { startMs: 5 });
  w.sending('HP');
  expect(await w.finish()).toBe('stopped');
  expect(alerts).toEqual(['not_started']);
});

it('leaves a job alone once it is printing', async () => {
  const { w, alerts } = watch([{ jobs: [{ Id: 5, Status: 'Printing', PagesPrinted: 2 }] }, { jobs: [{ Id: 5, Status: 'Printed' }] }, { jobs: [] }], { startMs: 0 });
  w.sending('HP');
  expect(await w.finish()).toBe('clean');
  expect(alerts).toEqual([]);
});

it('refuses to send more pages once a print was stopped', async () => {
  const { w } = watch([{ printer: { status: 'Paused' }, jobs: [{ Id: 3, Status: 'Spooling' }] }, { jobs: [] }]);
  w.sending('HP');
  await w.finish();
  expect(() => w.sending('HP')).toThrow('stopped');
});

it('on closing, stops only a print that is still waiting', async () => {
  const waiting = watch([{ jobs: [{ Id: 4, Status: 'Spooling' }] }], { startMs: 60_000 });
  waiting.w.printers.add('HP');
  waiting.w.allSent = true;
  await waiting.w.cancel('app_closed');
  expect(waiting.alerts).toEqual(['app_closed']);
  expect(waiting.win.removedAll()).toBe(true);

  const done = watch([{ jobs: [] }]);
  done.w.printers.add('HP');
  done.w.allSent = true;
  await done.w.cancel('app_closed');
  expect(done.alerts).toEqual([]);
});

it('treats a printer that is just busy or low on toner as fine', () => {
  expect(tamperReason({ printer: { ...HP, status: 'Printing, TonerLow' } }, [{ Id: 1, Status: 'Printing' }])).toBe(null);
});

it('counts the leftover jobs it removed at startup', async () => {
  expect(await sweepLeftovers(async () => ({ removed: 2 }))).toBe(2);
  expect(await sweepLeftovers(async () => [])).toBe(0);
});

it('stops when "Print directly to the printer" is turned off during a print', async () => {
  const { w, alerts } = watch([{ printer: { direct: false }, jobs: [{ Id: 3, Status: 'Printing' }] }, { jobs: [] }]);
  w.sending('HP');
  expect(await w.finish()).toBe('stopped');
  expect(alerts).toEqual(['spools_to_disk']);
});
