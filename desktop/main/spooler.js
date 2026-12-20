import { open, readdir, stat, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { isVirtualPrinter } from './printers.js';
import { sessionRun } from './psSession.js';

const SPOOL_DIR = join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'spool', 'PRINTERS');
// One look at the printer and at our own jobs in its queue. Values arrive in environment variables, never in the script.
// The full look also reads "Print directly to the printer" (Win32_Printer.Direct), which costs ~100 ms more.
const look = (full) =>
  [
    '$p = Get-Printer -Name $env:ZEROTRAY_PRINTER -ErrorAction SilentlyContinue',
    'if (-not $p) { ConvertTo-Json -Compress -InputObject @{ missing = $true }; return }',
    '$jobs = @(Get-PrintJob -PrinterName $env:ZEROTRAY_PRINTER | Where-Object DocumentName -eq $env:ZEROTRAY_TITLE | Select-Object Id, PagesPrinted, @{n="Status";e={"$($_.JobStatus)"}})',
    '$printer = @{ name = $p.Name; driver = $p.DriverName; port = $p.PortName; keepsCopies = [bool]$p.KeepPrintedJobs; status = "$($p.PrinterStatus)" }',
    full ? '$printer.direct = [bool](Get-CimInstance Win32_Printer | Where-Object Name -eq $env:ZEROTRAY_PRINTER).Direct' : '',
    'ConvertTo-Json -Compress -Depth 3 -InputObject @{ printer = $printer; jobs = $jobs }',
  ]
    .filter(Boolean)
    .join('; ');
const LOOK = look(false);
const FULL_LOOK = look(true);
// Every this many looks, the full one.
const FULL_EVERY = 4;
const REMOVE_JOB = 'Remove-PrintJob -PrinterName $env:ZEROTRAY_PRINTER -ID ([int]$env:ZEROTRAY_JOB)';
const REMOVE_OURS = 'Get-PrintJob -PrinterName $env:ZEROTRAY_PRINTER | Where-Object DocumentName -eq $env:ZEROTRAY_TITLE | Remove-PrintJob';
// Jobs a crashed or closed app left behind: ZeroTray's own document names only, on every printer.
const SWEEP =
  '$n = 0; Get-Printer | ForEach-Object { Get-PrintJob -PrinterName $_.Name -ErrorAction SilentlyContinue | Where-Object DocumentName -match "^ZeroTray-[0-9a-f]{8}$" | ForEach-Object { Remove-PrintJob -InputObject $_; $n++ } }; ConvertTo-Json -Compress -InputObject @{ removed = $n }';

const FINISHED = /Printed|Completed|Deleted/i;
const STARTED = /Printing|Printed|Completed/i;
const flags = (status = '') => new Set(String(status).split(',').map((f) => f.trim()));

// Why a job that is still waiting in the queue must be stopped now, or null. Printer status flags come from
// Get-Printer (PrinterStatus), job flags from Get-PrintJob (JobStatus).
export function tamperReason(look, jobs) {
  if (look?.missing) return 'printer_removed';
  const printer = look?.printer ?? {};
  if (isVirtualPrinter({ name: printer.name, driver: printer.driver, port: printer.port })) return 'redirected';
  if (printer.keepsCopies || jobs.some((j) => flags(j.Status).has('Retained'))) return 'keeps_copies';
  // Direct printing was turned off: Windows would write the next pages to a file on disk first.
  if (printer.direct === false) return 'spools_to_disk';
  const p = flags(printer.status);
  const j = new Set(jobs.filter((job) => !FINISHED.test(job.Status)).flatMap((job) => [...flags(job.Status)]));
  if (p.has('Paused') || j.has('Paused')) return 'printer_paused';
  if (['Offline', 'NotAvailable', 'ServerUnknown'].some((f) => p.has(f)) || j.has('Offline')) return 'printer_offline';
  if (['Error', 'PaperOut', 'PaperJam', 'PaperProblem', 'NoToner', 'DoorOpen', 'UserIntervention', 'OutOfMemory'].some((f) => p.has(f))) return 'printer_problem';
  if (['Error', 'Blocked', 'PaperOut', 'UserIntervention'].some((f) => j.has(f))) return 'printer_problem';
  return null;
}

async function wipeFile(path) {
  const { size } = await stat(path);
  const file = await open(path, 'r+');
  try {
    const zeros = Buffer.alloc(64 * 1024);
    for (let at = 0; at < size; at += zeros.length) await file.write(zeros, 0, Math.min(zeros.length, size - at), at);
    await file.sync();
  } finally {
    await file.close();
  }
  await unlink(path);
}

export async function wipeSpoolFiles(jobIds, dir = SPOOL_DIR, retryMs = 500) {
  let names;
  try {
    names = await readdir(dir);
  } catch (e) {
    if (e.code === 'EPERM' || e.code === 'EACCES') return 'queue_clear';
    throw e;
  }
  const ours = names.filter((n) => {
    const match = /^(?:FP)?(\d+)\.(?:SPL|SHD)$/i.exec(n);
    return match && jobIds.has(Number(match[1]));
  });
  for (const name of ours) {
    for (let attempt = 1; ; attempt++) {
      try {
        await wipeFile(join(dir, name));
        break;
      } catch (e) {
        if (e.code === 'ENOENT') break;
        if (attempt === 6) return 'failed';
        await sleep(retryMs);
      }
    }
  }
  return ours.length ? 'wiped' : 'clean';
}

// Removes print jobs left by an earlier run that closed or crashed while they waited. Returns how many.
export async function sweepLeftovers(run = sessionRun) {
  const result = await run(SWEEP);
  return Number(result?.removed) || 0;
}

// Watches one print (all its copies and printers) from the first page sent until its jobs have left the Windows
// queue. While any job of ours still waits, anything that could let someone keep the document stops it at once:
// the printer or job is paused, offline or in error, the printer is redirected to a file or set to keep copies,
// the printer disappears, or the job has not started printing within startMs. onAlert(reason) is told once.
export class SpoolWatch {
  constructor(
    title,
    { platform = process.platform, run = sessionRun, wipe = wipeSpoolFiles, pollMs = 40, startMs = 60_000, giveUpMs = 10 * 60_000, onAlert = () => {} } = {},
  ) {
    Object.assign(this, { title, platform, run, wipe, pollMs, startMs, giveUpMs, onAlert });
    this.printers = new Set();
    this.jobIds = new Set();
    this.seenAt = new Map();
    this.started = new Set();
    this.allSent = false;
    this.alert = null;
    this.looks = 0;
  }

  sending(printer) {
    if (this.alert) throw new Error('This print was stopped');
    this.printers.add(printer);
    this.result ??= this.platform === 'win32' ? this.poll().catch(() => 'failed') : Promise.resolve('unsupported');
  }

  finish() {
    this.allSent = true;
    this.deadline = Date.now() + this.giveUpMs;
    return this.result ?? Promise.resolve('clean');
  }

  async remove(printer, id) {
    await this.run(REMOVE_JOB, { ZEROTRAY_PRINTER: printer, ZEROTRAY_JOB: String(id) }).catch(() => {});
  }

  async removeAll() {
    for (const printer of this.printers) await this.run(REMOVE_OURS, { ZEROTRAY_PRINTER: printer, ZEROTRAY_TITLE: this.title }).catch(() => {});
  }

  async look(printer) {
    const script = this.looks++ % FULL_EVERY === 0 ? FULL_LOOK : LOOK;
    const look = await this.run(script, { ZEROTRAY_PRINTER: printer, ZEROTRAY_TITLE: this.title });
    return { look, jobs: [].concat(look?.jobs ?? []) };
  }

  stop(reason) {
    if (this.alert) return;
    this.alert = reason;
    this.onAlert(reason);
  }

  // The app is closing: stop the print if any of it is still waiting or still being sent, and remove our jobs.
  async cancel(reason) {
    if (this.platform !== 'win32') return;
    let waiting = !this.allSent;
    for (const printer of this.printers) {
      const { jobs } = await this.look(printer).catch(() => ({ jobs: [] }));
      if (jobs.some((j) => !FINISHED.test(j.Status))) waiting = true;
    }
    if (waiting) this.stop(reason);
    await this.removeAll();
  }

  async poll() {
    for (;;) {
      const lastLook = this.allSent;
      let waiting = 0;
      for (const printer of this.printers) {
        const { look, jobs } = await this.look(printer);
        const now = Date.now();
        for (const job of jobs) {
          this.jobIds.add(job.Id);
          if (!this.seenAt.has(job.Id)) this.seenAt.set(job.Id, now);
          if (STARTED.test(job.Status) || job.PagesPrinted > 0) this.started.add(job.Id);
        }
        const open = jobs.filter((j) => !FINISHED.test(j.Status));
        // A printer that vanishes takes its queue with it, so its jobs are gone without printing: always say so.
        if (!this.alert && (open.length || !this.allSent || look?.missing)) {
          const late = open.some((j) => !this.started.has(j.Id) && now - this.seenAt.get(j.Id) > this.startMs);
          const reason = tamperReason(look, jobs) ?? (late ? 'not_started' : null);
          if (reason) this.stop(reason);
        }
        if (this.alert) {
          await this.removeAll();
          waiting += jobs.length;
          continue;
        }
        for (const job of jobs) {
          const stuck = this.allSent && now > this.deadline;
          if (stuck || FINISHED.test(job.Status)) await this.remove(printer, job.Id);
          if (stuck) this.cancelled = true;
          else waiting++;
        }
      }
      if ((lastLook || this.alert) && waiting === 0) break;
      await sleep(this.pollMs);
    }
    const files = await this.wipe(this.jobIds);
    if (this.alert) return 'stopped';
    return this.cancelled ? 'cancelled' : files;
  }
}
