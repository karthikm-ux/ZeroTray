import { open, readdir, stat, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { powershell } from './powershell.js';

const SPOOL_DIR = join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'spool', 'PRINTERS');
const LIST_JOBS =
  'ConvertTo-Json -Compress -InputObject @(Get-PrintJob -PrinterName $env:ZEROTRAY_PRINTER | Where-Object DocumentName -eq $env:ZEROTRAY_TITLE | Select-Object Id, @{n="Status";e={"$($_.JobStatus)"}})';
const REMOVE_JOB = 'Remove-PrintJob -PrinterName $env:ZEROTRAY_PRINTER -ID ([int]$env:ZEROTRAY_JOB)';
const FINISHED = /Printed|Completed|Deleted/i;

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

export class SpoolWatch {
  constructor(title, { platform = process.platform, run = powershell, wipe = wipeSpoolFiles, pollMs = 1000, giveUpMs = 10 * 60_000 } = {}) {
    Object.assign(this, { title, platform, run, wipe, pollMs, giveUpMs });
    this.printers = new Set();
    this.jobIds = new Set();
    this.allSent = false;
  }

  sending(printer) {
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

  async poll() {
    for (;;) {
      const lastLook = this.allSent;
      let waiting = 0;
      for (const printer of this.printers) {
        for (const job of await this.run(LIST_JOBS, { ZEROTRAY_PRINTER: printer, ZEROTRAY_TITLE: this.title })) {
          this.jobIds.add(job.Id);
          const stuck = this.allSent && Date.now() > this.deadline;
          if (stuck || FINISHED.test(job.Status)) await this.remove(printer, job.Id);
          if (stuck) this.cancelled = true;
          else waiting++;
        }
      }
      if (lastLook && waiting === 0) break;
      await sleep(this.pollMs);
    }
    const files = await this.wipe(this.jobIds);
    return this.cancelled ? 'cancelled' : files;
  }
}
