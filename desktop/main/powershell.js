import { execFile } from 'node:child_process';

export function powershell(script, env = {}) {
  return new Promise((resolve, reject) => {
    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-Command', `$ErrorActionPreference='Stop'; [Console]::OutputEncoding=[Text.Encoding]::UTF8; ${script}`],
      { env: { ...process.env, ...env }, windowsHide: true, timeout: 15_000 },
      (error, stdout) => (error ? reject(error) : resolve(stdout.trim() ? JSON.parse(stdout) : [])),
    );
  });
}
