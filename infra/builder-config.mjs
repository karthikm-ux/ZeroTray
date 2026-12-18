import { readFileSync } from 'node:fs';

const [relay, web, updates] = process.argv.slice(2);
const { build } = JSON.parse(readFileSync(new URL('../desktop/package.json', import.meta.url), 'utf8'));
console.log(JSON.stringify({ ...build, extraMetadata: { live: { relay, web } }, publish: { provider: 'generic', url: updates } }));
