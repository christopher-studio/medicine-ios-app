#!/usr/bin/env node
/**
 * app-extras.cjs — app-side build extras (PLAN §6 step 2), run by
 * assemble.cjs on the assembled www/ tree. Produces two files inside
 * medicine-guide/:
 *
 *  - safety-info.json (A1/A2/A3/A10)
 *      Copied from bundle/safety-info-source.json, the repo-owned
 *      editorial source produced by the DailyMed extraction pipeline
 *      (tools-fetch/safety-extract.py). Records carry label-verbatim
 *      English excerpts with per-record provenance. Ingredients the
 *      pipeline could not resolve have no entry — the file reflects
 *      real coverage, and the coverage counts are stamped here.
 *
 *  - disclaimer.json (C3)
 *      The site's own caution texts (footT / foot1 / foot2, all 10
 *      languages) extracted from core-data.js at build time, so the
 *      first-launch disclaimer modal (native/disclaimer.js) always
 *      shows exactly the wording the guide itself uses — no second
 *      copy to drift.
 *
 * Usage: node tools/app-extras.cjs --www <www-dir>
 * Export: buildAppExtras(wwwDir) -> report object.
 */
const fs = require('fs');
const path = require('path');

function extractI18nObject(jsText, key) {
  const at = jsText.indexOf(key + ':{');
  if (at < 0) return null;
  let i = jsText.indexOf('{', at);
  let depth = 0, start = i;
  for (; i < jsText.length; i++) {
    const ch = jsText[i];
    if (ch === '{') depth++;
    else if (ch === '}') { depth--; if (depth === 0) break; }
    else if (ch === '"') { // skip string contents
      i++;
      while (i < jsText.length && jsText[i] !== '"') { if (jsText[i] === '\\') i++; i++; }
    }
  }
  const raw = jsText.slice(start, i + 1);
  return JSON.parse(raw.replace(/(\w+):/g, '"$1":'));
}

function buildAppExtras(wwwDir) {
  const guideDir = path.join(wwwDir, 'medicine-guide');
  const repoRoot = path.join(__dirname, '..');
  const report = {};

  // --- safety info (A1/A2/A3/A10) -----------------------------------------
  const srcPath = path.join(repoRoot, 'bundle', 'safety-info-source.json');
  if (fs.existsSync(srcPath)) {
    const src = JSON.parse(fs.readFileSync(srcPath, 'utf8'));
    const fieldCounts = { missedDose: 0, overdosage: 0, foodAlcohol: 0, seekCare: 0 };
    for (const rec of Object.values(src.records || {})) {
      for (const k of Object.keys(fieldCounts)) if (rec.fields && rec.fields[k]) fieldCounts[k]++;
    }
    const out = {
      generatedAt: new Date().toISOString().slice(0, 10),
      source: src.source,
      extractedAt: src.generatedAt,
      coverage: { records: Object.keys(src.records || {}).length, fields: fieldCounts },
      records: src.records || {},
    };
    fs.writeFileSync(path.join(guideDir, 'safety-info.json'), JSON.stringify(out));
    report.safetyInfo = out.coverage;
  } else {
    report.safetyInfo = { records: 0, note: 'bundle/safety-info-source.json not present yet' };
  }

  // --- disclaimer (C3) ------------------------------------------------------
  const coreData = fs.readFileSync(path.join(guideDir, 'core-data.js'), 'utf8');
  const disclaimer = {};
  for (const key of ['footT', 'foot1', 'foot2']) {
    const obj = extractI18nObject(coreData, key);
    if (obj) disclaimer[key] = obj;
  }
  if (disclaimer.foot1 && disclaimer.foot2) {
    fs.writeFileSync(path.join(guideDir, 'disclaimer.json'), JSON.stringify(disclaimer));
    report.disclaimer = { keys: Object.keys(disclaimer), langs: Object.keys(disclaimer.foot1).length };
  } else {
    report.disclaimer = { error: 'foot1/foot2 not found in core-data.js' };
  }
  return report;
}

if (require.main === module) {
  const i = process.argv.indexOf('--www');
  const wwwDir = i >= 0 ? path.resolve(process.argv[i + 1]) : null;
  if (!wwwDir) { console.error('usage: app-extras.cjs --www <www-dir>'); process.exit(2); }
  try {
    console.log(JSON.stringify(buildAppExtras(wwwDir), null, 2));
  } catch (e) {
    console.error('error: ' + e.message);
    process.exit(1);
  }
}

module.exports = { buildAppExtras };
