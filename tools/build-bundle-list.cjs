#!/usr/bin/env node
/**
 * build-bundle-list.cjs — regenerate bundle/bundle-files.json from a
 * checkout (or snapshot tree) of the STUDIO website repository.
 *
 * The MEDICINE bundle is deliberately closed: every file under
 * medicine-guide/ plus the shared helpers the room actually loads
 * (shared/app-install.js, shared/fullscreen-guard.js,
 * shared/poster-viewer.js). App-side additions that live outside the
 * room (studio-dual core, shared/landing.js, fonts) are NOT part of
 * this list — they are owned by bundle/additions.json.
 *
 * The site commit the list was generated from is pinned in
 * bundle/bundle-meta.json; assemble.cjs and CI verify against it.
 *
 * Usage:
 *   node tools/build-bundle-list.cjs --site <path-to-site-tree>
 *                                    [--site-sha <full-commit-sha>]
 */
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const root = path.join(__dirname, '..');

function arg(name, fallback) {
  const i = process.argv.indexOf('--' + name);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

const siteDir = arg('site', null);
let siteSha = arg('site-sha', null);
if (!siteDir) {
  console.error('error: --site <path-to-site-tree> is required');
  process.exit(2);
}
const siteRoot = path.resolve(siteDir);

const SHARED = ['shared/app-install.js', 'shared/fullscreen-guard.js', 'shared/poster-viewer.js'];

function walk(dir, base, out) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, base, out);
    else if (e.isFile()) out.push(path.relative(base, p).split(path.sep).join('/'));
  }
  return out;
}

const files = walk(path.join(siteRoot, 'medicine-guide'), siteRoot, []);
for (const s of SHARED) {
  if (!fs.existsSync(path.join(siteRoot, s))) {
    console.error('error: shared file missing from site tree: ' + s);
    process.exit(1);
  }
  files.push(s);
}
files.sort();
const list = files.map(f => ({ path: f, bytes: fs.statSync(path.join(siteRoot, f)).size }));
const totalBytes = list.reduce((s, e) => s + e.bytes, 0);

if (!siteSha) {
  try {
    siteSha = execFileSync('git', ['-C', siteRoot, 'rev-parse', 'HEAD'], {
      encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  } catch { siteSha = null; }
}

fs.writeFileSync(path.join(root, 'bundle', 'bundle-files.json'), JSON.stringify(list, null, 1) + '\n');
const meta = {
  siteRepo: 'christopher-studio/christopher-studio.github.io',
  siteSha,
  generatedAt: new Date().toISOString(),
  fileCount: list.length,
  totalBytes,
};
fs.writeFileSync(path.join(root, 'bundle', 'bundle-meta.json'), JSON.stringify(meta, null, 1) + '\n');
console.log('wrote bundle list: ' + list.length + ' files, ' + totalBytes + ' bytes, siteSha ' + siteSha);
