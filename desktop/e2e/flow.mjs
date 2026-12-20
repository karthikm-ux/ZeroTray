import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { _electron, chromium } from 'playwright-core';

const DESKTOP = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const FRONTEND = resolve(DESKTOP, '../frontend');
const RELAY_DIR = resolve(DESKTOP, '../backend/src');
const { PDFDocument } = createRequire(join(FRONTEND, 'package.json'))('pdf-lib');
const RELAY = 'http://localhost:8799';
const WEB = 'http://localhost:4199';
const BROWSERS = {
  darwin: ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'],
  win32: ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'],
  linux: ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'],
};
const CHROME = process.env.CHROME || (BROWSERS[process.platform] ?? []).find(existsSync) || BROWSERS.darwin[0];
const PYTHON = process.env.PYTHON || (process.platform === 'win32' ? 'python' : 'python3');
const work = mkdtempSync(join(tmpdir(), 'zerotray-e2e-'));
const shots = join(work, 'shots');
const data = join(work, 'data');
mkdirSync(shots);
const log = (...a) => console.log('✓', ...a);
const check = (ok, message) => {
  if (!ok) throw new Error(message);
};

const children = [];
const start = (cmd, args, cwd) => children.push(spawn(cmd, args, { cwd, stdio: 'ignore' }));
const blobs = () => (existsSync(join(data, 'blobs/sessions')) ? readdirSync(join(data, 'blobs/sessions')).filter((f) => f.endsWith('.bin')) : []);
const { password } = JSON.parse(execFileSync(PYTHON, ['local_server.py', '--data', data, 'create-vendor', 'e2e-shop', 'E2E Shop', 'e2e'], { cwd: RELAY_DIR }));
execFileSync(process.execPath, ['node_modules/vite/bin/vite.js', 'build', '--outDir', join(work, 'web')], { cwd: FRONTEND, env: { ...process.env, VITE_API_BASE_URL: RELAY }, stdio: 'ignore' });
start(PYTHON, ['local_server.py', '--data', data, '--port', '8799', '--reconcile-every', '2'], RELAY_DIR);
start(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--outDir', join(work, 'web'), '--port', '4199', '--strictPort'], FRONTEND);

const reachable = async (url) => {
  for (let i = 0; i < 50; i++) {
    if (await fetch(url).then(() => true, () => false)) return;
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`${url} did not start`);
};

const errors = [];
const watch = (page, who) => {
  page.on('pageerror', (e) => errors.push(`${who}: ${e.message}`));
  page.on('console', (m) => m.type() === 'error' && !m.text().includes('Failed to load resource') && errors.push(`${who} console: ${m.text()}`));
  return page;
};

const cameraShowing = async (shop) => {
  const [W, H, SIDE] = [1280, 720, 560];
  const luma = await shop.evaluate(
    ([w, h, side]) => {
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#999';
      ctx.fillRect(0, 0, w, h);
      ctx.drawImage(document.querySelector('.qr-dock img'), (w - side) / 2, (h - side) / 2, side, side);
      const d = ctx.getImageData(0, 0, w, h).data;
      let out = '';
      for (let i = 0; i < d.length; i += 4) out += String.fromCharCode(16 + Math.round(d[i] * 0.86));
      return btoa(out);
    },
    [W, H, SIDE],
  );
  const path = join(work, 'camera.y4m');
  writeFileSync(path, Buffer.concat([Buffer.from(`YUV4MPEG2 W${W} H${H} F10:1 Ip A1:1 C420jpeg\nFRAME\n`), Buffer.from(luma, 'base64'), Buffer.alloc((W * H) / 2, 128)]));
  return chromium.launch({ executablePath: CHROME, headless: true, args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', `--use-file-for-fake-video-capture=${path}`] });
};

let browser;
let cameraBrowser;
let terminal;
let electronProcess;
try {
  await Promise.all([reachable(RELAY), reachable(WEB)]);
  browser = await chromium.launch({ executablePath: CHROME, headless: true });
  terminal = await _electron.launch({ args: [DESKTOP, `--user-data-dir=${join(work, 'electron')}`], env: { ...process.env, ZEROTRAY_FAKE_PRINTERS: '1' } });
  electronProcess = terminal.process();
  const shop = watch(await terminal.firstWindow(), 'shop');

  await terminal.evaluate(({ BrowserWindow }) => {
    const { webContents } = BrowserWindow.getAllWindows()[0];
    globalThis.prints = [];
    webContents.getPrintersAsync = async () => [
      { name: 'counter-hp', displayName: 'Counter HP', options: { 'device-uri': 'ipp://10.0.0.5/print' } },
      { name: 'CUPS-PDF', displayName: 'Print to PDF', options: { 'device-uri': 'cups-pdf:/' } },
      { name: 'renamed', displayName: 'Canon LBP', options: { 'device-uri': 'cups-pdf:/' } },
    ];
    webContents.print = async (options, done) => {
      const { red, dark } = await webContents.executeJavaScript(`(() => {
        const share = (test) => [...document.querySelectorAll('#print-root canvas')].map((c) => {
          const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
          let n = 0;
          for (let i = 0; i < d.length; i += 4) if (test(d[i], d[i + 1])) n++;
          return n;
        });
        return { red: share((r, g) => r - g > 40), dark: share((r, g) => r < 128 && g < 128) };
      })()`);
      const pdf = await webContents.printToPDF({ preferCSSPageSize: true, printBackground: true });
      globalThis.prints.push({ options, red, dark, pdf: pdf.toString('base64') });
      done(true, '');
    };
  });
  const prints = () => terminal.evaluate(() => globalThis.prints);
  const pagesOf = async (print) => {
    const doc = await getDocument({ data: new Uint8Array(Buffer.from(print.pdf, 'base64')) }).promise;
    const sizes = [];
    for (let i = 1; i <= doc.numPages; i++) sizes.push((await doc.getPage(i)).getViewport({ scale: 1 }));
    return sizes.map((v) => [Math.round(v.width), Math.round(v.height)]);
  };
  const signIn = async () => {
    await shop.fill('input[autocomplete=username]', 'e2e');
    await shop.fill('input[type=password]', password);
    await shop.click('summary');
    await shop.fill('label:has-text("Relay address") input', RELAY);
    await shop.fill('label:has-text("Customer website") input', WEB);
    await shop.click('button[type=submit]');
    await shop.waitForSelector('.qr-dock img[data-qr-url^="http"]');
  };
  const freshQr = async (previous) => {
    await shop.waitForFunction((old) => {
      const url = document.querySelector('.qr-dock img')?.dataset.qrUrl;
      return url && url !== old;
    }, previous);
    return {
      url: await shop.getAttribute('.qr-dock img', 'data-qr-url'),
      code: (await shop.textContent('.qr-dock .pairing-tag')).trim(),
      fingerprint: (await shop.textContent('.qr-dock .fingerprint')).trim(),
    };
  };
  const accept = async (tag) => {
    await shop.click(`.ticket:has-text("${tag}") >> text=Accept`, { timeout: 15000 });
    await shop.waitForSelector('.doc-card.ready', { timeout: 15000 });
  };
  const jobNumber = async (page) => {
    await page.waitForURL(/\/c\//);
    return (await page.textContent('.counter-tag')).trim();
  };
  const phone = (extra) => browser.newContext({ viewport: { width: 400, height: 860 }, isMobile: true, hasTouch: true, acceptDownloads: true, ...extra });

  check(await shop.evaluate(() => window.isSecureContext && typeof require === 'undefined'), 'shop page must be secure and have no Node access');
  await signIn();
  const first = await freshQr();
  await shop.screenshot({ path: join(shots, '1-shop.png') });
  log('shop app signed in; QR and shop code', first.code);

  const source = await PDFDocument.create();
  for (const [i, size] of [[595, 842], [842, 595], [595, 1100]].entries()) source.addPage(size).drawText(`Page ${i + 1}  Aadhaar 2345 6789 0123`, { x: 60, y: 400 });
  const pdfPath = join(work, 'three.pdf');
  writeFileSync(pdfPath, await source.save());

  const alice = watch(await (await phone()).newPage(), 'alice');
  await alice.goto(first.url);
  check((await alice.textContent('.pairing-tag')).trim() === first.code, 'pairing tag mismatch');
  await alice.click('text=Yes, it matches');
  await alice.setInputFiles('input[type=file]', pdfPath);
  await alice.waitForSelector('.region-auto');
  await alice.fill('input[pattern]', '2-3');
  await alice.fill('label:has-text("Copies") input', '2');
  await alice.click('text=/Encrypt & Send/');
  const aliceTag = await jobNumber(alice);
  const stored = readFileSync(join(data, 'blobs/sessions', blobs()[0]));
  check(!stored.includes('%PDF') && !stored.includes('ZFPV'), 'relay holds plaintext');
  log('at-shop job sent; the relay holds only ciphertext');

  const reuse = await (await phone()).newPage();
  await reuse.goto(first.url);
  await reuse.click('text=Yes, it matches');
  await reuse.waitForSelector('text=/expired or was already used/');
  log('a used QR is refused');

  await accept(aliceTag);
  check(blobs().length === 0, 'relay copy not deleted after download');
  await shop.screenshot({ path: join(shots, '2-job.png') });
  await shop.click('button.primary.big');
  await shop.waitForSelector('.modal select option:has-text("Counter HP")', { state: 'attached' });
  const offered = await shop.$$eval('.modal label:has-text("Printer") option', (o) => o.map((x) => x.textContent));
  check(offered.join() === 'Counter HP', `virtual printers offered: ${offered}`);
  check((await shop.textContent('.locked')).includes('2-3') && !(await shop.$('.locked input')), 'copies and pages must be locked');
  await shop.screenshot({ path: join(shots, '3-print.png') });
  const refused = await shop.evaluate(() =>
    window.zerotray.print({ title: 'ZeroTray-00000000', printer: 'renamed', copies: 1, color: false, duplex: false, paper: 'A4' }).then(
      () => 'printed',
      (e) => e.message,
    ),
  );
  check(refused.includes('not a real printer'), `renamed PDF printer accepted: ${refused}`);
  log('only the real printer is offered, and a renamed PDF printer is refused');
  await shop.click('text=Print now');
  await alice.waitForSelector('.state-SHREDDED', { timeout: 15000 });
  const [p1] = await prints();
  const sizes = await pagesOf(p1);
  writeFileSync(join(shots, '4-print.pdf'), Buffer.from(p1.pdf, 'base64'));
  check(JSON.stringify(sizes) === '[[595,842],[595,842]]', `printed pages ${JSON.stringify(sizes)}`);
  check(p1.options.silent && p1.options.copies === 2 && p1.options.deviceName === 'counter-hp' && !('pageRanges' in p1.options), 'wrong print options');
  check(p1.red.every((n) => n > 1000), `watermark missing: ${p1.red}`);
  check(await shop.evaluate(() => document.querySelectorAll('#print-root canvas').length === 0), 'print canvas left behind');
  log('silent print sent exactly pages 2-3 as full A4 sheets, 2 copies, watermarked; then shredded');

  const bobCtx = await phone();
  const bob = watch(await bobCtx.newPage(), 'bob');
  await bob.setContent('<body style="background:#246;color:#fff;font:60px sans-serif">PHOTO OF AN ID</body>');
  const photos = ['a', 'b'].map((n) => join(work, `${n}.png`));
  for (const p of photos) await bob.screenshot({ path: p });
  const pack = async (page, files) => {
    await page.goto(`${WEB}/early`);
    await page.setInputFiles('input[type=file]', files);
    await page.waitForSelector('text=Encrypt & pack');
    await page.uncheck('text=Watermark printed pages');
    await page.click('text=Encrypt & pack');
    await page.waitForSelector('text=Packed and ready');
    return page.inputValue('[aria-label="Pickup link"]');
  };
  await pack(bob, photos);
  await bob.screenshot({ path: join(shots, '5-packed.png'), fullPage: true });
  check(blobs().length === 0, 'early upload must not send anything');
  const second = await freshQr(first.url);
  await bob.goto(`${WEB}/s`);
  await bob.fill('input[placeholder="7UV-HYU"]', second.code.toLowerCase().replace('-', ' '));
  await bob.click('text=Connect to shop');
  await bob.waitForFunction((f) => document.querySelector('.fingerprint')?.textContent === f, second.fingerprint);
  await bob.click('text=Yes, it matches');
  await bob.click('text=/Print packed document · 2 pages/');
  const bobTag = await jobNumber(bob);
  await accept(bobTag);
  await shop.click('button.primary.big');
  await shop.waitForSelector('.modal select option:has-text("Counter HP")', { state: 'attached' });
  await shop.click('text=Print now');
  await bob.waitForSelector('.state-SHREDDED', { timeout: 15000 });
  const p2 = (await prints())[1];
  check((await pagesOf(p2)).length === 2 && p2.red.every((n) => n === 0), 'packed photos printed wrong');
  check(p2.dark.every((n) => n > 100000), `photos printed blank: ${p2.dark}`);
  // The packed copy must be gone from the phone's storage (IndexedDB, frontend/src/lib/packed.js) once printed.
  const packedLeft = await bob.evaluate(
    () =>
      new Promise((done, fail) => {
        const open = indexedDB.open('zerotray-packed', 1);
        open.onupgradeneeded = () => open.result.createObjectStore('jobs', { keyPath: 'id' });
        open.onerror = () => fail(open.error);
        open.onsuccess = () => {
          const count = open.result.transaction('jobs').objectStore('jobs').count();
          count.onsuccess = () => (open.result.close(), done(count.result));
        };
      }),
  );
  check(packedLeft === 0, `packed copy not deleted after use (${packedLeft} left)`);
  log('two photos packed early, released with the typed shop code, printed without a watermark, then deleted');

  const carol = watch(await (await phone()).newPage(), 'carol');
  const link = await pack(carol, photos[0]);
  const [download] = await Promise.all([carol.waitForEvent('download'), carol.click('text=2. Save encrypted file')]);
  const saved = join(work, 'saved.zerotray');
  await download.saveAs(saved);
  await carol.context().close();
  const otherPhone = watch(await (await phone()).newPage(), 'other phone');
  await otherPhone.goto(`${link.slice(0, -4)}AAAA`);
  await otherPhone.setInputFiles('input[type=file]', saved);
  await otherPhone.waitForSelector('text=/failed AES-GCM/');
  await otherPhone.goto('about:blank');
  await otherPhone.goto(link);
  await otherPhone.setInputFiles('input[type=file]', saved);
  await otherPhone.waitForSelector('input[placeholder="7UV-HYU"]');
  check(!otherPhone.url().includes('#'), 'pickup key left in the address bar');
  const fourth = await freshQr(second.url);
  await otherPhone.fill('input[placeholder="7UV-HYU"]', fourth.code);
  await otherPhone.click('text=Connect to shop');
  await otherPhone.click('text=Yes, it matches');
  await otherPhone.click('text=Print packed document');
  const carolTag = await jobNumber(otherPhone);
  log('private-tab recovery: link plus saved file works on another phone; a wrong key is refused');

  const fifth = await freshQr(fourth.url);
  cameraBrowser = await cameraShowing(shop);
  const dave = watch(await cameraBrowser.newPage({ viewport: { width: 400, height: 860 } }), 'dave');
  await dave.goto(WEB);
  await dave.screenshot({ path: join(shots, '6-landing-phone.png'), fullPage: true });
  await dave.click('text=Print securely now');
  await dave.click('text=Scan shop QR');
  await dave.waitForSelector('text=Yes, it matches', { timeout: 15000 });
  check((await dave.textContent('.pairing-tag')).trim() === fifth.code, 'scanned the wrong shop');
  check(!(await dave.$('video')), 'camera left running after the scan');
  log('landing page leads to the scanner, which reads the shop QR through the camera');

  await dave.goto(WEB);
  // On a phone the top bar's section links are hidden, so go to the shop section's own button.
  await dave.click('#for-print-shops >> text=Register your print shop');
  for (const [label, value] of [['Shop name', 'Anna Prints'], ['Owner name', 'Anna'], ['Email', 'anna@example.com'], ['Phone', 'call me now'], ['City / address', 'Pune']]) await dave.fill(`label:has-text("${label}") input`, value);
  await dave.click('button:has-text("Create shop account")');
  await dave.waitForSelector('text=Check the phone and try again.');
  await dave.fill('label:has-text("Phone") input', '+91 98765 43210');
  await dave.screenshot({ path: join(shots, '7-register.png'), fullPage: true });
  await dave.click('button:has-text("Create shop account")');
  await dave.waitForSelector('text=Check your email');
  const applications = Object.values(JSON.parse(readFileSync(join(data, 'state.json'), 'utf8')).applications).filter((a) => a.shop_name);
  check(applications.length === 1 && applications[0].shop_name === 'Anna Prints' && applications[0].status === 'ACTIVE', `signup not activated: ${JSON.stringify(applications)}`);
  log('a shop signs up by itself; a bad phone number is explained first');

  await accept(carolTag);
  await terminal.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].webContents.forcefullyCrashRenderer());
  // The screen reloads after the crash; until it has, asking it anything fails, so keep asking for up to 15 s.
  const reloaded = await terminal.evaluate(async ({ BrowserWindow }) => {
    const { webContents } = BrowserWindow.getAllWindows()[0];
    for (let tries = 0; tries < 150; tries++) {
      await new Promise((r) => setTimeout(r, 100));
      if (webContents.isLoading() || webContents.isCrashed()) continue;
      const signIn = await webContents.executeJavaScript('!!document.querySelector("input[type=password]")').catch(() => false);
      if (signIn) return true;
    }
    return false;
  });
  check(reloaded, 'app did not return to sign-in after a crash');
  log('a crashed screen restarts at sign-in with every key gone');

  check(errors.length === 0, errors.join('\n'));
  console.log(`E2E PASS  (${shots})`);
} catch (e) {
  console.error(`E2E FAIL: ${e.stack}\n${errors.join('\n')}\n${shots}`);
  process.exitCode = 1;
} finally {
  await Promise.race([terminal?.close().catch(() => {}), new Promise((r) => setTimeout(r, 6000))]);
  electronProcess?.kill('SIGKILL');
  await browser?.close();
  await cameraBrowser?.close();
  children.forEach((c) => c.kill());
}
