#!/usr/bin/env node
/**
 * standalone-transform.cjs — make the bundled MEDICINE pages work as a
 * standalone app. Runs on the assembled www/ tree (app-side copies only;
 * the live website is never modified).
 *
 * What it does, per HTML page under medicine-guide/:
 *  1. Footer signature nav (.sf-links): the cross-room links
 *     (STUDIO portal ../, FILM, ANIME, SOUND, BRAIN, HANDS) are dead ends
 *     in a standalone app. The whole link row is replaced with a single
 *     link back to the guide home.
 *  2. The portal back button (#studio-back-btn, href="../") on the guide
 *     home is removed — the home page has nowhere to go back to.
 *  3. Google Fonts <link> tags are replaced with the bundled local
 *     fonts.css (fonts are OFL-licensed; see bundle/fonts/).
 *  4. Any remaining href="../" is rewritten to the guide home.
 *
 * After transforming, the tree is scanned: any surviving reference to
 * ../anime|brain|film|signs|sound or href="../" fails the build loudly.
 *
 * Usage: node tools/standalone-transform.cjs --www <www-dir>
 * Export: applyStandaloneTransform(wwwDir) -> report object.
 */
const fs = require('fs');
const path = require('path');

const ROOM_LINK_RE = /href="\.\.\/(anime|brain|film|signs|sound)\/"/g;

function walk(dir, out) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else if (e.isFile()) out.push(p);
  }
  return out;
}

function transformHtml(html, rel) {
  const changes = [];
  // 1. Footer nav: replace the whole sf-links nav content.
  html = html.replace(/<nav class="sf-links">[\s\S]*?<\/nav>/g, () => {
    changes.push('footer-nav');
    return '<nav class="sf-links"><a href="index.html">お薬ガイド</a></nav>';
  });
  // 2. Portal back button on the home page: drop the anchor element.
  html = html.replace(/<a id="studio-back-btn"[^>]*>[\s\S]*?<\/a>/g, () => {
    changes.push('back-btn-removed');
    return '';
  });
  // 3. Google Fonts -> local bundled fonts.
  html = html.replace(/<link[^>]*fonts\.googleapis\.com[^>]*>/g, () => {
    changes.push('fonts-local');
    return '<link rel="stylesheet" href="fonts/fonts.css">';
  });
  html = html.replace(/<link[^>]*fonts\.gstatic\.com[^>]*>\s*/g, '');
  // 4. Any other portal return.
  html = html.replace(/href="\.\.\/"/g, () => {
    changes.push('portal-href');
    return 'href="index.html"';
  });
  return { html, changes };
}

function applyStandaloneTransform(wwwDir) {
  const guideDir = path.join(wwwDir, 'medicine-guide');
  if (!fs.existsSync(guideDir)) throw new Error('medicine-guide not found in ' + wwwDir);
  const files = walk(guideDir, []).filter(f => /\.html?$/i.test(f));
  const report = { pages: [] };
  for (const file of files) {
    const before = fs.readFileSync(file, 'utf8');
    const { html, changes } = transformHtml(before, path.relative(wwwDir, file));
    if (changes.length) {
      fs.writeFileSync(file, html);
      report.pages.push({ file: path.relative(wwwDir, file), changes });
    }
  }
  // Verification scan over every text file in the guide tree.
  const offenders = [];
  for (const file of walk(guideDir, [])) {
    if (!/\.(html?|js|css)$/i.test(file)) continue;
    const text = fs.readFileSync(file, 'utf8');
    const hits = text.match(ROOM_LINK_RE) || [];
    const portal = (text.match(/href="\.\.\/"/g) || []).length;
    if (hits.length || portal) {
      offenders.push({ file: path.relative(wwwDir, file), roomLinks: hits.length, portalHrefs: portal });
    }
  }
  report.offenders = offenders;
  if (offenders.length) {
    throw new Error('standalone transform incomplete: ' + JSON.stringify(offenders));
  }
  return report;
}

if (require.main === module) {
  const i = process.argv.indexOf('--www');
  const wwwDir = i >= 0 ? path.resolve(process.argv[i + 1]) : null;
  if (!wwwDir) { console.error('usage: standalone-transform.cjs --www <www-dir>'); process.exit(2); }
  try {
    const r = applyStandaloneTransform(wwwDir);
    console.log(JSON.stringify(r, null, 2));
  } catch (e) {
    console.error('error: ' + e.message);
    process.exit(1);
  }
}

module.exports = { applyStandaloneTransform };
