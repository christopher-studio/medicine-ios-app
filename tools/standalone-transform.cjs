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
 *  5. Harm-reduction category gate (2026-12-27): the category's tab
 *     button and view section are stripped, and
 *     harmreduction-data.js is dropped from the tree, UNLESS
 *     bundle/features.json sets {"harmreduction": true} — a
 *     deliberate App Store submission-time decision (DECISIONS
 *     「ハームリダクション枠」). Including it also requires the
 *     data file to be listed in bundle/bundle-files.json.
 *  6. STUDIO account snippet cut (2026-12-28): the site page carries
 *     the STUDIO-ACCOUNT-SNIPPET (Firebase Realtime Database sync of
 *     the user's name + on-device state, keyed by a transfer code).
 *     The standalone app collects NO data (App Privacy: Data Not
 *     Collected), so the whole marked block is cut, together with
 *     its two references outside the block: the per-page
 *     window.__STUDIO_ACCT_CFG__ assignment script and the
 *     '#studio-acct-panel,' entries in the pull-to-refresh panel
 *     selector lists. Same cut as the HANDS standalone transform.
 *     After transforming, the whole www tree is scanned: any
 *     surviving firebase / STUDIO_ACCT / studio-acct / arcade-drive
 *     reference fails the build loudly. See
 *     ~/workspace/medicine-firebase-strip-2026-12-28/RECORD.md and
 *     the transmission inventory in medicine-app-store-submission-
 *     2026-12-27/PRIVACY-TRANSMISSION-INVENTORY-2026-12-28.md.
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

function harmredEnabled() {
  try {
    const p = path.join(__dirname, '..', 'bundle', 'features.json');
    return JSON.parse(fs.readFileSync(p, 'utf8')).harmreduction === true;
  } catch { return false; }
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
  // 5. Harm-reduction category gate (see header note 5).
  if (!harmredEnabled()) {
    html = html.replace(/<button[^>]*data-view="view-harmred"[^>]*>[^<]*<\/button>/g, () => {
      changes.push('harmred-tab-removed');
      return '';
    });
    html = html.replace(/<section class="view" id="view-harmred">[\s\S]*?<\/section>/g, () => {
      changes.push('harmred-section-removed');
      return '';
    });
  }
  // 6. STUDIO account snippet cut (see header note 6). Index-based
  // slicing, not a regex: the block carries documentation prose with
  // literal tags in it. A start marker without its end marker is
  // site drift — fail loudly instead of shipping a half-cut page.
  const ACCT_OPEN = '<!-- STUDIO-ACCOUNT-SNIPPET';
  const ACCT_CLOSE = '<!-- /STUDIO-ACCOUNT-SNIPPET';
  const aOpen = html.indexOf(ACCT_OPEN);
  if (aOpen >= 0) {
    const aClose = html.indexOf(ACCT_CLOSE, aOpen);
    if (aClose < 0) throw new Error('account snippet: closing marker missing in ' + rel);
    const aEnd = html.indexOf('-->', aClose);
    if (aEnd < 0) throw new Error('account snippet: closing comment unterminated in ' + rel);
    html = html.slice(0, aOpen) + html.slice(aEnd + 3);
    changes.push('account-snippet-removed');
  }
  // The snippet's per-page config assignment (a reference to the
  // removed block; inert alone, but part of the snippet wiring).
  html = html.replace(/<script>window\.__STUDIO_ACCT_CFG__=[\s\S]*?<\/script>\s*/g, () => {
    changes.push('account-cfg-removed');
    return '';
  });
  // The pull-to-refresh module lists the account panel among the
  // panels it must not hijack; the panel no longer exists, so drop
  // just that selector entry (the remaining selectors stay valid).
  html = html.replace(/#studio-acct-panel,/g, () => {
    changes.push('account-panel-ref-removed');
    return '';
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
  // Harm-reduction data file: dropped unless the category is enabled.
  if (!harmredEnabled()) {
    const hrPath = path.join(guideDir, 'harmreduction-data.js');
    if (fs.existsSync(hrPath)) { fs.unlinkSync(hrPath); report.harmredDataRemoved = true; }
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
  // Account/Firebase scan over EVERY text file in the www tree (not
  // just the guide pages): the snippet cut above is only complete if
  // no reference survives anywhere the app ships. See header note 6.
  const ACCT_PATTERNS = ['firebase', 'STUDIO-ACCOUNT-SNIPPET', '__STUDIO_ACCT', 'studio-acct', 'arcade-drive'];
  const acctOffenders = [];
  for (const file of walk(wwwDir, [])) {
    if (!/\.(html?|js|css|json)$/i.test(file)) continue;
    const text = fs.readFileSync(file, 'utf8');
    const hits = ACCT_PATTERNS.filter(p => text.toLowerCase().includes(p.toLowerCase()));
    if (hits.length) acctOffenders.push({ file: path.relative(wwwDir, file), patterns: hits });
  }
  report.acctOffenders = acctOffenders;
  if (acctOffenders.length) {
    throw new Error('account snippet remnants survive the transform: ' + JSON.stringify(acctOffenders));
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
