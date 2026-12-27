#!/usr/bin/env node
/**
 * data-foundation.cjs — PLAN §6 step 1 (data foundation), app-side.
 *
 * Runs on the assembled www/ tree and produces two files inside
 * medicine-guide/:
 *
 *  - data-version.json (C2: data version management)
 *      { dataVersion, generatedAt, siteRepo, siteSha, totals,
 *        datasets: [{file, bytes, sha256, records}] }
 *    dataVersion itself is owned by bundle/data-version.json in this
 *    repo and bumped by hand when the data changes meaningfully.
 *
 *  - record-meta.json (C1 + C4: per-record source/verification display)
 *      { levels: {verified|label|unverified: definitions},
 *        records: { <id>: { v: <level>, d: <last-verified date|null>,
 *                           src: <has official source: bool> } } }
 *    Coverage: core ingredients (__ING__, 104) and supplements
 *    (__SUPP__, 48) carry official-label sources (src) and were
 *    field-checked in the 2026-12-26 app-plan inventory, so they are
 *    level "label" with that date. Expansion records (__MED_LAZY__
 *    XING stubs, ~334) have no per-record source field in the shipped
 *    data, so they are honestly level "unverified" with no date until
 *    a verification pass gives them one — the field exists for every
 *    record; its value reflects reality instead of a fabricated date.
 *
 * The display side is native/data-foundation.js, injected into the
 * guide pages by assemble.cjs.
 *
 * Usage: node tools/data-foundation.cjs --www <www-dir>
 * Export: buildDataFoundation(wwwDir, opts) -> report object.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const VERIFIED_DATE = '2026-12-26'; // app-plan full-corpus field inventory

const LEVELS = {
  verified: '個別検証済み — 内容を一次情報（公式ラベル・当局資料）と照合済み',
  label: '公式ラベル準拠 — PMDA添付文書／FDA DailyMed／NHS等の公式ラベルを出典として作成',
  unverified: '未検証 — 個別の出典照合がまだ済んでいない',
};

function sha256(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}

function parseAssignedArray(file, varName) {
  const s = fs.readFileSync(file, 'utf8');
  const i = s.indexOf(varName);
  if (i < 0) return null;
  const j = s.indexOf('=', i) + 1;
  let raw = s.slice(j).trim();
  if (raw.endsWith(';')) raw = raw.slice(0, -1);
  return JSON.parse(raw);
}

function buildDataFoundation(wwwDir, opts = {}) {
  const guideDir = path.join(wwwDir, 'medicine-guide');
  const repoRoot = path.join(__dirname, '..');
  const versionFile = path.join(repoRoot, 'bundle', 'data-version.json');
  const dataVersion = fs.existsSync(versionFile)
    ? JSON.parse(fs.readFileSync(versionFile, 'utf8')).dataVersion
    : '1.0.0';
  const metaFile = path.join(repoRoot, 'bundle', 'bundle-meta.json');
  const meta = fs.existsSync(metaFile) ? JSON.parse(fs.readFileSync(metaFile, 'utf8')) : {};

  // --- record meta (C1/C4) -------------------------------------------------
  const records = {};
  const datasetReports = [];
  const addRecords = (list, level, date, dataset) => {
    let n = 0;
    for (const r of list) {
      if (!r || typeof r.id !== 'string') continue;
      records[r.id] = { v: level, d: date, src: !!r.src };
      n++;
    }
    datasetReports.push({ dataset, records: n, level });
  };

  const ing = parseAssignedArray(path.join(guideDir, 'ing.js'), '__ING__');
  if (ing) addRecords(ing, 'label', VERIFIED_DATE, 'core-ingredients');
  const supp = parseAssignedArray(path.join(guideDir, 'supp.js'), '__SUPP__');
  if (supp) addRecords(supp, 'label', VERIFIED_DATE, 'supplements');

  // Expansion stubs in core-lazy.js are a JS (non-JSON) object; extract
  // record ids textually: "id": "x_..." entries.
  let xCount = 0;
  const lazyPath = path.join(guideDir, 'core-lazy.js');
  if (fs.existsSync(lazyPath)) {
    const text = fs.readFileSync(lazyPath, 'utf8');
    const ids = new Set();
    for (const m of text.matchAll(/"id":\s*"([a-z0-9_]+)"/g)) ids.add(m[1]);
    for (const id of ids) {
      if (!records[id]) { records[id] = { v: 'unverified', d: null, src: false }; xCount++; }
    }
    datasetReports.push({ dataset: 'expansion-stubs', records: xCount, level: 'unverified' });
  }

  const recordMeta = { levels: LEVELS, records };
  fs.writeFileSync(path.join(guideDir, 'record-meta.json'), JSON.stringify(recordMeta));

  // --- A4: structure the core population prose --------------------------------
  // Core records carry population info as prose per language
  // ("妊娠：…授乳：…小児：…高齢者：…"). The expansion records already
  // use a structured pop {pregnancy, lactation, child, elderly}. This
  // pass splits the core prose into the same four groups per language
  // and writes pop-structured.json. Text that does not split cleanly
  // is kept under "rest" — nothing is dropped or reworded.
  const POP_LABELS = {
    ja: { pregnancy: '妊娠', lactation: '授乳', child: '小児', elderly: '高齢者' },
    en: { pregnancy: 'Pregnancy', lactation: 'Breastfeeding', child: 'Children', elderly: 'Older adults' },
    ko: { pregnancy: '임신', lactation: '수유', child: '소아', elderly: '고령자' },
    es: { pregnancy: 'Embarazo', lactation: 'Lactancia', child: 'Niños', elderly: 'Personas mayores' },
    fr: { pregnancy: 'Grossesse', lactation: 'Allaitement', child: 'Enfants', elderly: 'Personnes âgées' },
    zh: { pregnancy: '怀孕', lactation: '哺乳期', child: '儿童', elderly: '老年人' },
    zht: { pregnancy: '懷孕', lactation: '哺乳', child: '兒童', elderly: '長者' },
    pt: { pregnancy: 'Gravidez', lactation: 'Amamentação', child: 'Crianças', elderly: 'Idosos' },
    de: { pregnancy: 'Schwangerschaft', lactation: 'Stillzeit', child: 'Kinder', elderly: 'Ältere Menschen' },
    it: { pregnancy: 'Gravidanza', lactation: 'Allattamento', child: 'Bambini', elderly: 'Anziani' },
  };
  function splitPop(text, labels) {
    if (typeof text !== 'string' || !labels) return null;
    const marks = [];
    for (const [group, label] of Object.entries(labels)) {
      for (const sep of ['：', ':']) {
        let at = text.indexOf(label + sep);
        if (at >= 0) { marks.push({ group, at, bodyAt: at + label.length + 1 }); break; }
      }
    }
    if (!marks.length) return { rest: text };
    marks.sort((a, b) => a.at - b.at);
    const out = {};
    const head = text.slice(0, marks[0].at).trim();
    if (head) out.rest = head;
    marks.forEach((m, i) => {
      const end = i + 1 < marks.length ? marks[i + 1].at : text.length;
      out[m.group] = text.slice(m.bodyAt, end).trim();
    });
    return out;
  }
  const popStructured = {};
  let popFull = 0, popPartial = 0, popTotal = 0;
  const addPop = (list) => {
    for (const r of list || []) {
      if (!r || typeof r.id !== 'string' || !r.pop || typeof r.pop !== 'object') continue;
      const perLang = {};
      for (const [l, text] of Object.entries(r.pop)) {
        const seg = splitPop(text, POP_LABELS[l]);
        if (!seg) continue;
        perLang[l] = seg;
        popTotal++;
        if (seg.pregnancy && seg.lactation && seg.child && seg.elderly && !seg.rest) popFull++;
        else popPartial++;
      }
      if (Object.keys(perLang).length) popStructured[r.id] = perLang;
    }
  };
  addPop(ing);
  addPop(supp);
  fs.writeFileSync(path.join(guideDir, 'pop-structured.json'), JSON.stringify(popStructured));
  const popReport = { records: Object.keys(popStructured).length, langFields: popTotal, full: popFull, partial: popPartial };

  // --- data version (C2) ----------------------------------------------------
  const dataFiles = fs.readdirSync(guideDir)
    .filter(f => /\.(js|json)$/i.test(f) && !['data-version.json', 'record-meta.json', 'pop-structured.json'].includes(f))
    .sort();
  const datasets = dataFiles.map(f => {
    const p = path.join(guideDir, f);
    return { file: 'medicine-guide/' + f, bytes: fs.statSync(p).size, sha256: sha256(p) };
  });
  const dataVersionDoc = {
    dataVersion,
    generatedAt: new Date().toISOString(),
    siteRepo: meta.siteRepo || 'christopher-studio/christopher-studio.github.io',
    siteSha: meta.siteSha || null,
    siteSnapshot: meta.siteSnapshot || null,
    datasets,
    recordMeta: {
      totalRecords: Object.keys(records).length,
      byLevel: datasetReports.reduce((acc, d) => {
        acc[d.level] = (acc[d.level] || 0) + d.records;
        return acc;
      }, {}),
    },
    popStructured: popReport,
  };
  fs.writeFileSync(path.join(guideDir, 'data-version.json'), JSON.stringify(dataVersionDoc, null, 1));

  return { dataVersion, datasets: datasets.length, recordMeta: dataVersionDoc.recordMeta, popStructured: popReport, datasetReports };
}

if (require.main === module) {
  const i = process.argv.indexOf('--www');
  const wwwDir = i >= 0 ? path.resolve(process.argv[i + 1]) : null;
  if (!wwwDir) { console.error('usage: data-foundation.cjs --www <www-dir>'); process.exit(2); }
  try {
    console.log(JSON.stringify(buildDataFoundation(wwwDir), null, 2));
  } catch (e) {
    console.error('error: ' + e.message);
    process.exit(1);
  }
}

module.exports = { buildDataFoundation };
