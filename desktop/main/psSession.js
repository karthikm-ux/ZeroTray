import { spawn } from 'node:child_process';

// One PowerShell kept running, so each print-queue check takes milliseconds instead of the ~0.7 s it takes Windows to
// start PowerShell. Same contract as powershell(): run(script, env) resolves with the parsed JSON the script prints.
// Scripts are this app's own constants; values only ever arrive in environment variables, never inside the script.
// Each request runs inside its own script block, so a `return` in a script cannot end the loop.
const LOOP = [
  "$ErrorActionPreference = 'Stop'",
  '[Console]::OutputEncoding = [Text.Encoding]::UTF8',
  '[Console]::InputEncoding = [Text.Encoding]::UTF8',
  'while ($null -ne ($line = [Console]::In.ReadLine())) {',
  '  try {',
  '    $req = $line | ConvertFrom-Json',
  '    foreach ($v in $req.env.PSObject.Properties) { Set-Item -Path "env:$($v.Name)" -Value $v.Value }',
  '    $out = & ([scriptblock]::Create($req.script)) | Out-String',
  '    [Console]::Out.WriteLine((ConvertTo-Json -Compress -InputObject @{ id = $req.id; ok = $true; out = $out }))',
  '  } catch {',
  '    [Console]::Out.WriteLine((ConvertTo-Json -Compress -InputObject @{ id = $req.id; ok = $false; error = "$_" }))',
  '  }',
  '  [Console]::Out.Flush()',
  '}',
].join('\n');

// The loop goes in as -EncodedCommand (UTF-16LE, base64): standard input is left free for the requests.
const startLoop = () =>
  spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(LOOP, 'utf16le').toString('base64')], { windowsHide: true });

export class PsSession {
  constructor({ start = startLoop, timeoutMs = 10_000 } = {}) {
    Object.assign(this, { start, timeoutMs });
    this.child = null;
    this.nextId = 1;
    this.waiting = new Map();
    this.chain = Promise.resolve();
  }

  // Starts the loop, or after it died starts a fresh one. Pending requests of a dead loop fail.
  ensure() {
    if (this.child && this.child.exitCode === null && !this.child.killed) return this.child;
    const child = this.start();
    this.child = child;
    let buffer = '';
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (chunk) => {
      buffer += chunk;
      let end;
      while ((end = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, end).trim();
        buffer = buffer.slice(end + 1);
        if (!line) continue;
        let reply;
        try {
          reply = JSON.parse(line);
        } catch {
          continue;
        }
        const pending = this.waiting.get(reply.id);
        if (!pending) continue;
        this.waiting.delete(reply.id);
        if (!reply.ok) pending.reject(new Error(reply.error || 'PowerShell failed'));
        else {
          const out = String(reply.out ?? '').trim();
          try {
            pending.resolve(out ? JSON.parse(out) : []);
          } catch (e) {
            pending.reject(e);
          }
        }
      }
    });
    const fail = () => {
      for (const p of this.waiting.values()) p.reject(new Error('PowerShell stopped'));
      this.waiting.clear();
      if (this.child === child) this.child = null;
    };
    child.on('exit', fail);
    child.on('error', fail);
    return child;
  }

  // One request at a time, in order. A request that hangs restarts the loop.
  run(script, env = {}) {
    const result = this.chain.then(
      () =>
        new Promise((resolve, reject) => {
          const child = this.ensure();
          const id = this.nextId++;
          const timer = setTimeout(() => {
            this.waiting.delete(id);
            child.kill();
            reject(new Error('PowerShell did not answer'));
          }, this.timeoutMs);
          this.waiting.set(id, {
            resolve: (v) => (clearTimeout(timer), resolve(v)),
            reject: (e) => (clearTimeout(timer), reject(e)),
          });
          child.stdin.write(`${JSON.stringify({ id, script, env })}\r\n`);
        }),
    );
    this.chain = result.catch(() => {});
    return result;
  }

  close() {
    this.child?.kill();
    this.child = null;
  }
}

let shared;
// The app's one session, started on first use.
export const sessionRun = (script, env) => (shared ??= new PsSession()).run(script, env);
export const closeSession = () => shared?.close();
