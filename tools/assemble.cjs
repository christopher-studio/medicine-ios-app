#!/usr/bin/env node
/**
 * assemble.cjs — build the MEDICINE app's www/ web assets from a
 * checkout (or snapshot tree) of the STUDIO website repository
 * (christopher-studio/christopher-studio.github.io).
 *
 * The app repo does NOT contain the site snapshot. bundle/
 * bundle-files.json lists exactly which site files belong in the app,
 * and this script copies those files out of the site tree, verifying
 * every file's byte size against the list. Site drift fails loudly.
 *
 * After copying, the app-side layers are applied — the live website is
 * never modified:
 *   1. Bundle additions that the standalone app needs but the site
 *      serves from outside medicine-guide/: studio-dual.js/.css at
 *      the www root (the dual-language core the room adapter loads
 *      from "../"), shared/landing.js, the OFL fonts under
 *      medicine-guide/fonts/, and a root index.html that redirects
 *      to the guide home.
 *   2. The standalone transform (tools/standalone-transform.cjs):
 *      cross-room links removed, portal returns rewired to the guide
 *      home, Google Fonts replaced with the bundled fonts, and the
 *      STUDIO account snippet (Firebase sync) cut — the app collects
 *      no data; see the transform's header note 6. The "use as an
 *      app" home-screen guide (LayerAppInstall) is also cut — inside
 *      the native app it is meaningless; see header note 7. The
 *      web-premise audit cuts (2026-12-28) also land here: the
 *      PAGE-REPORT Google-Form snippet is cut (its hidden detail-id
 *      consumers rewired to a data-med-id stamp), the memo Print
 *      button is cut, the web icon-picker dead files are dropped,
 *      PWA link tags are cut, the emergency-card hint is reworded
 *      for the app in 10 languages, the emergency link loses its
 *      target="_blank", and pull-to-refresh is reworded from
 *      "update" to "reload" in 10 languages; see the transform's
 *      header notes 8–14.
 *   3. The native shell (native/native-shell.js) injected into every
 *      HTML page, and the data-foundation display module
 *      (native/data-foundation.js) into the guide pages.
 *   4. The data foundation build (tools/data-foundation.cjs):
 *      data-version.json + record-meta.json inside medicine-guide/.
 *   5. The OTA data-update module (tools/inject-data-update.cjs):
 *      native/data-update.js into medicine-guide/, loaded right
 *      after the native shell, plus the static data-tag rewrite.
 *   6. The pre-launch support modules (tools/inject-prelaunch.cjs):
 *      report-error.js / crash-log.js / appearance.js into
 *      medicine-guide/ (approved 2026-12-27, wired 2026-12-27).
 *   7. The alternate-icon picker + unlock points
 *      (tools/inject-app-icon.cjs): app-icon.js / icon-points.js
 *      into medicine-guide/ (approved 2026-12-27, wired 2026-12-27).
 *      All script injection (steps 3, 6, 7) judges presence on
 *      comment-stripped HTML with a real-tag match and inserts
 *      before the LAST </body>: snippet documentation comments
 *      carry tags and a literal "</body>" as prose.
 *
 * Additions live under bundle/additions/ in this repo and are copied
 * verbatim; their sizes are recorded in bundle/additions.json.
 *
 * Usage:
 *   node tools/assemble.cjs --site <path-to-site-tree> [--out <dir>]
 * Defaults: --out <repo-root>/www
 * Exit code 0 = every listed file copied and size-verified, all
 * app-side layers applied.
 */
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const { applyStandaloneTransform } = require('./standalone-transform.cjs');
const { buildDataFoundation } = require('./data-foundation.cjs');
const { buildAppExtras } = require('./app-extras.cjs');
const { injectNativeShell } = require('./inject-native-shell.cjs');
const { injectDataUpdate } = require('./inject-data-update.cjs');

const root = path.join(__dirname, '..');

function arg(name, fallback) {
  const i = process.argv.indexOf('--' + name);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

const siteDir = arg('site', null);
const outDir = path.resolve(arg('out', path.join(root, 'www')));
const listFile = path.join(root, 'bundle', 'bundle-files.json');

if (!siteDir) {
  console.error('error: --site <path-to-site-tree> is required');
  process.exit(2);
}
const siteRoot = path.resolve(siteDir);
if (!fs.existsSync(siteRoot) || !fs.statSync(siteRoot).isDirectory()) {
  console.error('error: site tree not found: ' + siteRoot);
  process.exit(2);
}

const list = JSON.parse(fs.readFileSync(listFile, 'utf8'));

// --- bundle pin check (same contract as the STUDIO pipeline) ----------------
const metaFile = path.join(root, 'bundle', 'bundle-meta.json');
let pinSha = null;
if (fs.existsSync(metaFile)) {
  const meta = JSON.parse(fs.readFileSync(metaFile, 'utf8'));
  if (meta && meta.siteSha) {
    pinSha = meta.siteSha;
    console.log('bundle pin:  ' + (meta.siteRepo || 'website repo') + ' @ ' + pinSha);
  }
}
if (pinSha) {
  let head = null;
  try {
    head = execFileSync('git', ['-C', siteRoot, 'rev-parse', 'HEAD'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  } catch { head = null; }
  if (head && head !== pinSha) {
    console.error('\nerror: site checkout is at ' + head + ' but the bundle list is pinned to ' + pinSha);
    process.exit(1);
  }
  if (!head) console.log('site tree is not a git worktree; per-file size verification still applies.');
}

// --- copy listed files with size verification --------------------------------
fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(outDir, { recursive: true });
let copied = 0;
let bytes = 0;
const failures = [];
for (const entry of list) {
  const src = path.join(siteRoot, entry.path);
  const dest = path.join(outDir, entry.path);
  if (!fs.existsSync(src)) { failures.push(entry.path + ' (missing)'); continue; }
  const size = fs.statSync(src).size;
  if (size !== entry.bytes) { failures.push(entry.path + ' (size ' + size + ' != listed ' + entry.bytes + ')'); continue; }
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.copyFileSync(src, dest);
  copied++;
  bytes += size;
}
if (failures.length) {
  console.error('\nerror: ' + failures.length + ' bundle files failed verification:');
  for (const f of failures.slice(0, 20)) console.error('  - ' + f);
  process.exit(1);
}
console.log('copied ' + copied + ' files, ' + bytes + ' bytes (all size-verified)');

// --- bundle additions ----------------------------------------------------------
const additionsFile = path.join(root, 'bundle', 'additions.json');
const additions = JSON.parse(fs.readFileSync(additionsFile, 'utf8'));
let addBytes = 0;
for (const a of additions) {
  const src = path.join(root, 'bundle', 'additions', a.from);
  const dest = path.join(outDir, a.to);
  if (!fs.existsSync(src)) { console.error('error: addition missing: ' + a.from); process.exit(1); }
  const size = fs.statSync(src).size;
  if (a.bytes !== undefined && size !== a.bytes) {
    console.error('error: addition size drift: ' + a.from + ' ' + size + ' != ' + a.bytes);
    process.exit(1);
  }
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.copyFileSync(src, dest);
  addBytes += size;
}
console.log('additions: ' + additions.length + ' entries, ' + addBytes + ' bytes');

// Root redirect: the app entry point forwards to the guide home.
fs.writeFileSync(path.join(outDir, 'index.html'),
  '<!doctype html><html lang="ja"><head><meta charset="utf-8">' +
  '<meta name="viewport" content="width=device-width, initial-scale=1">' +
  '<title>お薬ガイド</title>' +
  '<meta http-equiv="refresh" content="0; url=medicine-guide/index.html">' +
  '</head><body><p><a href="medicine-guide/index.html">お薬ガイド</a></p></body></html>\n');

// --- standalone transform -------------------------------------------------------
const transformReport = applyStandaloneTransform(outDir);
console.log('standalone transform: ' + transformReport.pages.length + ' pages changed');

// --- native shell + data-foundation display --------------------------------------
const shell = injectNativeShell(outDir, path.join(root, 'native', 'native-shell.js'));
console.log('native shell: ' + JSON.stringify(shell));

// OTA data-update module: must land right after the native shell in
// every guide page (it intercepts the data reads that follow), so it
// runs after injectNativeShell and before the app modules below.
const dataUpdate = injectDataUpdate(outDir);
console.log('data update: ' + JSON.stringify(dataUpdate));

const appModules = ['data-foundation.js', 'safety-info.js', 'disclaimer.js'];
for (const m of appModules) {
  fs.copyFileSync(path.join(root, 'native', m), path.join(outDir, 'medicine-guide', m));
}
let dfInjected = 0;
for (const entry of fs.readdirSync(path.join(outDir, 'medicine-guide'))) {
  if (!/\.html?$/i.test(entry)) continue;
  const p = path.join(outDir, 'medicine-guide', entry);
  let html = fs.readFileSync(p, 'utf8');
  let changed = false;
  for (const m of appModules) {
    // Presence must mean a REAL <script src="m"> tag, and the
    // insertion point is the LAST </body> in the file — the same
    // rule inject-app-icon.cjs and inject-prelaunch.cjs use.
    // Snippet documentation comments have carried module tags and
    // a literal "</body>" as prose; the old includes()/replace()
    // pair buried injected tags inside such a comment (found
    // 2026-12-27 by the icon-switch lane).
    const tagRe = new RegExp('<script[^>]*src="' + m.replace(/\./g, '\\.') + '"');
    const liveHtml = html.replace(/<!--[\s\S]*?-->/g, '');
    if (tagRe.test(liveHtml)) continue;
    const at = html.lastIndexOf('</body>');
    if (at >= 0) {
      html = html.slice(0, at) + '<script src="' + m + '"></script>\n' + html.slice(at);
      changed = true;
    }
  }
  if (changed) { fs.writeFileSync(p, html); dfInjected++; }
}
console.log('app modules (' + appModules.join(', ') + ') injected into ' + dfInjected + ' pages');

// --- pre-launch support modules (error report / crash log / appearance) --------
// Wiring requested by tools/inject-prelaunch.cjs (2026-12-27 lane);
// runs right after the app-modules block, as documented there.
const { injectPrelaunch } = require('./inject-prelaunch.cjs');
const prelaunch = injectPrelaunch(outDir);
console.log('prelaunch modules: ' + JSON.stringify(prelaunch));

// --- in-app alternate-icon picker + unlock points ------------------------------
// Wiring requested by tools/inject-app-icon.cjs (2026-12-27 lane);
// sits next to the injectPrelaunch wiring, as documented there.
const { injectAppIcon } = require('./inject-app-icon.cjs');
const appIcon = injectAppIcon(outDir);
console.log('app-icon module: ' + JSON.stringify(appIcon));

// --- data foundation build ---------------------------------------------------------
const df = buildDataFoundation(outDir);
console.log('data foundation: ' + JSON.stringify(df));

// --- app extras build (safety info + disclaimer, PLAN §6 step 2) -------------------
const extras = buildAppExtras(outDir);
console.log('app extras: ' + JSON.stringify(extras));

console.log('\nassemble complete: www/ ready at ' + outDir);
