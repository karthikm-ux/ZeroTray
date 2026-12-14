import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright-core';

const [, , appUrl, username, password, outDir, pdfPath, dataDir] = process.argv;
const log = (...a) => console.log('✓', ...a);
const blobDir = join(dataDir, 'blobs/sessions');
const blobs = () => (existsSync(blobDir) ? readdirSync(blobDir).filter((f) => f.endsWith('.bin')) : []);
const browser = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true });
const errors = [];
const watch = (page, who) => {
  page.on('pageerror', (e) => errors.push(`${who}: ${e.message}`));
  page.on('console', (m) => m.type() === 'error' && !m.text().includes('Failed to load resource') && errors.push(`${who} console: ${m.text()}`));
  return page;
};

const vendorCtx = await browser.newContext({ viewport: { width: 1400, height: 1000 } });
let vendor = watch(await vendorCtx.newPage(), 'vendor');
await vendor.goto(`${appUrl}/print`);
await vendor.fill('input[autocomplete=username]', username);
await vendor.fill('input[type=password]', password);
await vendor.click('text=Sign in');
await vendor.waitForSelector('.qr-panel img[data-qr-url^="http"]');
const qrUrl = await vendor.getAttribute('.qr-panel img', 'data-qr-url');
const vendorTag = (await vendor.textContent('.qr-panel .pairing-tag')).trim();
await vendor.screenshot({ path: join(outDir, '1-vendor-qr.png') });
log('vendor signed in; dynamic QR shown with pairing tag', vendorTag);

async function customerSend(url) {
  const ctx = await browser.newContext({ viewport: { width: 400, height: 860 }, isMobile: true, hasTouch: true });
  const page = watch(await ctx.newPage(), 'customer');
  await page.goto(url);
  const tag = (await page.textContent('.pairing-tag')).trim();
  await page.click('text=Yes, it matches');
  await page.setInputFiles('input[type=file]', pdfPath);
  await page.waitForSelector('.region-auto');
  return { page, tag };
}

const { page: customer, tag: customerTag } = await customerSend(qrUrl);
if (customerTag !== vendorTag) throw new Error(`pairing tag mismatch ${customerTag} vs ${vendorTag}`);
log('customer scanned, pairing tag matches the vendor screen');
const kinds = await customer.$$eval('.region-auto .region-label', (els) => els.map((e) => e.textContent));
log('auto-detected regions on phone:', kinds.join(', '));
await customer.selectOption('select >> nth=1', 'safe_preview');
await customer.screenshot({ path: join(outDir, '2-customer-regions.png'), fullPage: true });
await customer.click('text=/Encrypt & Send/');
await customer.waitForURL(/\/c\//);
await customer.waitForSelector('text=/Waiting for the shop/');
const counterTag = (await customer.textContent('.counter-tag')).trim();
log('encrypted, uploaded with SHA-256 checksum, key handed off; counter', counterTag);

const [blobFile] = blobs();
const stored = readFileSync(join(blobDir, blobFile));
if (stored.includes('2345 6789 0123') || stored.includes('%PDF') || stored.includes('ZFPV')) throw new Error('server blob contains plaintext');
log(`server holds ${stored.length} bytes of opaque ciphertext`);

const reuse = await browser.newContext().then((c) => c.newPage());
await reuse.goto(qrUrl);
await reuse.click('text=Yes, it matches');
await reuse.waitForSelector('text=/expired or was already used/');
log('re-scanning the consumed QR is refused (single-use)');

await vendor.waitForSelector(`.job-card:has-text("${counterTag}") >> text=Accept`, { timeout: 15000 });
const rotatedTag = (await vendor.textContent('.qr-panel .pairing-tag')).trim();
if (rotatedTag === vendorTag) throw new Error('QR did not rotate after being consumed');
log('vendor QR rotated to', rotatedTag);
await vendor.click(`.job-card:has-text("${counterTag}") >> text=Accept`);
await vendor.waitForSelector('button.primary.big:not([disabled])', { timeout: 15000 });
await vendor.waitForSelector('.screen-page');
if (blobs().length) throw new Error('S3 object not deleted after confirm-fetch');
log('vendor verified SHA-256, confirm-fetch deleted the cloud object, decrypted in RAM');
await vendor.screenshot({ path: join(outDir, '3-vendor-safe-preview.png') });

async function capturePrint() {
  await vendor.evaluate(() => {
    window.__printed = null;
    window.print = () => {
      window.__printed = [...document.querySelectorAll('#print-root canvas')].map((c) => {
        const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
        let red = 0;
        for (let i = 0; i < d.length; i += 4) if (d[i] - d[i + 1] > 40) red++;
        return { png: c.toDataURL('image/png'), red };
      });
      window.dispatchEvent(new Event('afterprint'));
    };
  });
  await vendor.click('button.primary.big');
  await vendor.waitForFunction(() => window.__printed && document.querySelectorAll('#print-root canvas').length === 0);
  return vendor.evaluate(() => window.__printed);
}
const printed = await capturePrint();
writeFileSync(join(outDir, '4-printed-page.png'), Buffer.from(printed[0].png.split(',')[1], 'base64'));
if (printed[0].red < 1000) throw new Error(`watermark missing from B&W print (${printed[0].red} red pixels)`);
log(`watermarked print canvas (${printed[0].red} red watermark pixels) mounted only for the print call, then destroyed`);
await customer.waitForSelector('text=/Printing/', { timeout: 10000 });

await customer.click('text=Shred Now');
await customer.waitForSelector('text=/^Shredded/');
await vendor.waitForSelector('text=/Document Shredded — Buffers Cleared/', { timeout: 10000 });
log('customer Shred Now wiped the vendor screen');

await vendor.waitForSelector('.qr-panel img[data-qr-url^="http"]', { timeout: 10000 });
const url2 = await vendor.getAttribute('.qr-panel img', 'data-qr-url');
const { page: customer2 } = await customerSend(url2);
await customer2.uncheck('text=Watermark printed pages');
if (await customer2.isVisible('text=/Purpose \\(printed/')) throw new Error('purpose field still shown with watermark off');
await customer2.click('text=/Encrypt & Send/');
await customer2.waitForURL(/\/c\//);
const tag2 = (await customer2.textContent('.counter-tag')).trim();
await vendor.waitForSelector(`.job-card:has-text("${tag2}") >> text=Accept`, { timeout: 15000 });
await vendor.click(`.job-card:has-text("${tag2}") >> text=Accept`);
await vendor.waitForSelector('button.primary.big:not([disabled])', { timeout: 15000 });
await vendor.waitForSelector('.badges >> text=NO WATERMARK');
const plain = await capturePrint();
writeFileSync(join(outDir, '5-printed-no-watermark.png'), Buffer.from(plain[0].png.split(',')[1], 'base64'));
if (plain[0].red !== 0) throw new Error(`watermark off but print has ${plain[0].red} red pixels`);
log('watermark off: shop sees NO WATERMARK and the printed page has no stamp');
const cdp = await vendorCtx.newCDPSession(vendor);
const settle = (p) => Promise.race([p.catch(() => {}), new Promise((r) => setTimeout(r, 1500))]);
await settle(cdp.send('Page.crash'));
await settle(vendor.close());
vendor = watch(await vendorCtx.newPage(), 'vendor');
await vendor.goto(`${appUrl}/print`);
await vendor.fill('input[autocomplete=username]', username);
await vendor.fill('input[type=password]', password);
await vendor.click('text=Sign in');
await vendor.waitForSelector('.qr-panel img[data-qr-url^="http"]');
await customer2.waitForSelector('text=/screen restarted/', { timeout: 15000 });
log('vendor tab crashed mid-job → RAM key gone → re-login marks FAILED_KEY_LOST, customer told to rescan');

const state = JSON.parse(readFileSync(join(dataDir, 'state.json')));
const leftover = Object.values(state.print_sessions).filter((s) => s.wrapped_dek || s.gsi1pk);
if (blobs().length || leftover.length) throw new Error('ciphertext or wrapped keys survived');
log('no ciphertext on disk, no wrapped DEKs or queue entries left in the session table');

if (errors.length) throw new Error(`page errors:\n${errors.join('\n')}`);
await browser.close();
console.log('UI E2E PASS');
