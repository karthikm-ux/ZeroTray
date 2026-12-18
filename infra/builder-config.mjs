import { readFileSync } from 'node:fs';

const [relay, web, updates] = process.argv.slice(2);
const { build } = JSON.parse(readFileSync(new URL('../desktop/package.json', import.meta.url), 'utf8'));
// nsis.artifactName must keep ${version}: the updater finds the installed version's .blockmap by swapping the version in
// the new installer's name, and without it every update is a full download.
if (!build.nsis.artifactName.includes('${version}')) throw new Error('desktop/package.json nsis.artifactName must contain ${version}');
console.log(JSON.stringify({ ...build, extraMetadata: { live: { relay, web } }, publish: { provider: 'generic', url: updates } }));
