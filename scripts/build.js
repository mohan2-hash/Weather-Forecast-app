'use strict';

const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const dist = path.join(root, 'dist');

fs.rmSync(dist, { recursive: true, force: true });
fs.mkdirSync(dist, { recursive: true });

const filesToCopy = ['index.html', 'index.css', 'core.js', 'app.js'];
for (const entry of fs.readdirSync(root)) {
  if (entry.endsWith('.png') || entry.endsWith('.jpg') || entry.endsWith('.svg')) {
    filesToCopy.push(entry);
  }
}

for (const file of filesToCopy) {
  const src = path.join(root, file);
  const dst = path.join(dist, file);
  if (fs.existsSync(src)) {
    fs.copyFileSync(src, dst);
  }
}

if (fs.existsSync(path.join(root, 'src'))) {
  fs.cpSync(path.join(root, 'src'), path.join(dist, 'src'), { recursive: true });
}

console.log(`✔ Production static bundle built in dist/ (${filesToCopy.length} root assets).`);
