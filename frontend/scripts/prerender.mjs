// Usage: node scripts/prerender.mjs <outDir>, after `vite build --outDir <outDir>`.
// Renders the landing page to HTML and puts it inside <div id="root"> of <outDir>/index.html, so search engines,
// link previews and visitors on slow connections see the page before any JavaScript runs.
// public/boot.js hides this copy on every other path, since Amplify serves the same index.html for all of them.
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'vite';

const outDir = resolve(process.argv[2] || 'dist');
const ssrDir = resolve('node_modules/.prerender');

await build({ logLevel: 'warn', build: { ssr: 'src/prerender.jsx', outDir: ssrDir, emptyOutDir: true } });
const { render } = await import(pathToFileURL(join(ssrDir, 'prerender.js')).href);
const page = render();

const file = join(outDir, 'index.html');
const html = readFileSync(file, 'utf8');
const empty = '<div id="root"></div>';
if (!html.includes(empty)) throw new Error(`${file} has no empty ${empty} to fill`);
writeFileSync(file, html.replace(empty, `<div id="root"><div data-prerendered>${page}</div></div>`));
rmSync(ssrDir, { recursive: true, force: true });
console.log(`Pre-rendered the landing page into ${file} (${(page.length / 1024).toFixed(1)} KB of HTML)`);
