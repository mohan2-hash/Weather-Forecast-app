'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const root = path.join(__dirname, '..');
const jsFiles = ['core.js', 'app.js', 'server.js', 'tests/atmosiq.test.js', 'scripts/lint.js', 'scripts/build.js'];

console.log('Running AtmosIQ syntax & security lint...');

for (const file of jsFiles) {
  execFileSync(process.execPath, ['--check', path.join(root, file)], { stdio: 'inherit' });
}

const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const appJs = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
const coreJs = fs.readFileSync(path.join(root, 'core.js'), 'utf8');

// Check for banned hardcoded keys or demo key placeholders
const combined = html + '\n' + appJs + '\n' + coreJs;
if (/appid=demo/i.test(combined)) {
  throw new Error('Found placeholder appid=demo in source code.');
}
if (/c36c94a3ad5311f7bfc00a4699d7c91f/i.test(combined)) {
  throw new Error('Found legacy hardcoded OpenWeatherMap API key in source code.');
}

// Verify all static getElementById('...') calls in app.js exist in index.html
const idMatches = [...appJs.matchAll(/getElementById\('([A-Za-z0-9_-]+)'\)/g)].map(m => m[1]);
const missingIds = [...new Set(idMatches)].filter(id => !html.includes(`id="${id}"`));
if (missingIds.length > 0) {
  throw new Error(`Missing DOM IDs in index.html referenced by app.js: ${missingIds.join(', ')}`);
}

// Verify relative links & images in README.md exist on disk
const readme = fs.readFileSync(path.join(root, 'README.md'), 'utf8');
const relLinks = [
  ...[...readme.matchAll(/\]\(([^)#\s]+)(?:#[^)]*)?\)/g)].map(m => m[1]),
  ...[...readme.matchAll(/src="([^"]+)"/g)].map(m => m[1])
].filter(l => !l.startsWith('http://') && !l.startsWith('https://') && !l.startsWith('#'));

const missingLinks = [...new Set(relLinks)].filter(l => !fs.existsSync(path.join(root, l)));
if (missingLinks.length > 0) {
  throw new Error(`Broken relative links in README.md: ${missingLinks.join(', ')}`);
}

console.log(`✔ Lint passed (${jsFiles.length} JS files syntax-checked, ${idMatches.length} DOM ID refs verified, ${relLinks.length} README relative links verified, 0 leaked keys).`);
