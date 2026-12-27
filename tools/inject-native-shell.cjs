#!/usr/bin/env node
/**
 * inject-native-shell.cjs — install the app-side shell into a www/ tree.
 *
 * Copies native-shell.js into the root of the given www/ directory and
 * inserts `<script src="/native-shell.js"></script>` immediately after
 * the <head> tag of every HTML file, so the shell runs before any page
 * script (it must pre-empt the site's Service Worker registration and
 * be ready before the first media element can fail).
 *
 * The script tag is root-absolute on purpose: bundled pages live at
 * many depths (/anime/, /medicine-guide/, …) and the app origin serves
 * the www/ root, so "/native-shell.js" resolves everywhere.
 *
 * Idempotent: files that already reference native-shell.js are left
 * untouched, so re-running (e.g. assemble on every CI build) is safe.
 *
 * Usage (standalone):
 *   node tools/inject-native-shell.cjs --www <www-dir> --src <native-shell.js>
 *
 * Or require() it: const { injectNativeShell } = require('./inject-native-shell.cjs')
 * Exit codes: 0 = done (files without a <head> are reported, not fatal —
 * they are fragments the app never navigates to directly); 2 = bad args
 * or missing inputs.
 */
const fs = require('fs');
const path = require('path');

const TAG = '<script src="/native-shell.js"></script>';

function walkHtml(dir, out) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) walkHtml(p, out);
    else if (entry.isFile() && /\.html?$/i.test(entry.name)) out.push(p);
  }
  return out;
}

function injectNativeShell(wwwDir, shellSourcePath) {
  if (!fs.existsSync(wwwDir) || !fs.statSync(wwwDir).isDirectory()) {
    throw new Error('www dir not found: ' + wwwDir);
  }
  if (!fs.existsSync(shellSourcePath)) {
    throw new Error('native-shell source not found: ' + shellSourcePath);
  }
  fs.copyFileSync(shellSourcePath, path.join(wwwDir, 'native-shell.js'));

  const files = walkHtml(wwwDir, []);
  let injected = 0;
  let already = 0;
  const noHead = [];
  for (const file of files) {
    const html = fs.readFileSync(file, 'utf8');
    if (html.includes('native-shell.js')) {
      already++;
      continue;
    }
    const m = html.match(/<head[^>]*>/i);
    if (!m) {
      noHead.push(path.relative(wwwDir, file));
      continue;
    }
    const at = m.index + m[0].length;
    const next = html.slice(0, at) + '\n' + TAG + html.slice(at);
    fs.writeFileSync(file, next);
    injected++;
  }
  return { scanned: files.length, injected, already, noHead };
}

if (require.main === module) {
  const args = process.argv.slice(2);
  function arg(name) {
    const i = args.indexOf('--' + name);
    return i >= 0 && args[i + 1] ? args[i + 1] : null;
  }
  const wwwDir = arg('www');
  const src = arg('src');
  if (!wwwDir || !src) {
    console.error('usage: inject-native-shell.cjs --www <www-dir> --src <native-shell.js>');
    process.exit(2);
  }
  try {
    const r = injectNativeShell(path.resolve(wwwDir), path.resolve(src));
    console.log(JSON.stringify(r, null, 2));
    if (r.noHead.length) {
      console.error('warning: no <head> found in: ' + r.noHead.join(', '));
    }
  } catch (e) {
    console.error('error: ' + e.message);
    process.exit(2);
  }
}

module.exports = { injectNativeShell };
