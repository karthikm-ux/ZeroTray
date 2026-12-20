import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { expect, it } from 'vitest';
import { PsSession } from './psSession.js';

// A pretend PowerShell loop: answers each request line through `answer(request)`; null means never answer.
function fakeLoop(answer) {
  const started = [];
  const start = () => {
    const child = new EventEmitter();
    child.stdout = new PassThrough();
    child.stdin = new PassThrough();
    child.exitCode = null;
    child.killed = false;
    child.kill = () => {
      child.killed = true;
      child.emit('exit');
    };
    let buffer = '';
    child.stdin.on('data', (chunk) => {
      buffer += chunk;
      for (let end; (end = buffer.indexOf('\n')) >= 0; buffer = buffer.slice(end + 1)) {
        const req = JSON.parse(buffer.slice(0, end));
        const reply = answer(req);
        if (reply) child.stdout.write(`${JSON.stringify({ id: req.id, ...reply })}\n`);
      }
    });
    started.push(child);
    return child;
  };
  return { start, started };
}

it('sends the values separately from the script and parses the JSON reply', async () => {
  const seen = [];
  const { start } = fakeLoop((req) => (seen.push(req), { ok: true, out: '{"n":1}\r\n' }));
  const s = new PsSession({ start });
  expect(await s.run('script', { ZEROTRAY_PRINTER: 'HP; Remove-Item C:\\' })).toEqual({ n: 1 });
  expect(seen[0].script).toBe('script');
  expect(seen[0].env).toEqual({ ZEROTRAY_PRINTER: 'HP; Remove-Item C:\\' });
});

it('passes PowerShell errors on and keeps the same loop', async () => {
  const { start, started } = fakeLoop((req) => (req.script === 'bad' ? { ok: false, error: 'boom' } : { ok: true, out: '' }));
  const s = new PsSession({ start });
  await expect(s.run('bad')).rejects.toThrow('boom');
  expect(await s.run('good')).toEqual([]);
  expect(started).toHaveLength(1);
});

it('restarts the loop when a request hangs', async () => {
  let hang = true;
  const { start, started } = fakeLoop(() => (hang ? null : { ok: true, out: '{"ok":1}' }));
  const s = new PsSession({ start, timeoutMs: 20 });
  await expect(s.run('slow')).rejects.toThrow('did not answer');
  hang = false;
  expect(await s.run('again')).toEqual({ ok: 1 });
  expect(started).toHaveLength(2);
});
