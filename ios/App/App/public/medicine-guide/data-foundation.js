/*
 * data-foundation.js — app-side display layer for the MEDICINE data
 * foundation (PLAN §6 step 1: C1 sources + last-verified dates,
 * C4 verification levels, C2 data version). Injected into the guide
 * pages by tools/assemble.cjs; the live website never loads it.
 *
 * It reads two build-time files that sit next to the pages:
 *   data-version.json  (C2: version, per-dataset sha256, counts)
 *   record-meta.json   (C1/C4: per-record level + verified date)
 *
 * Two displays:
 *  1. A "data" section appended before the footer of the guide home:
 *     data version, build date, record counts by verification level,
 *     and the level legend.
 *  2. A meta line inside the ingredient/supplement detail overlay:
 *     verification level and last-verified date for the open record.
 *     The record is resolved by exact-matching the detail title
 *     against the record name fields (the same exact-match contract
 *     the dual-language core uses). Unresolvable details are left
 *     alone, silently.
 */
(function () {
  'use strict';

  var LANGS = ['ja', 'en', 'ko', 'es', 'fr', 'zh', 'zht', 'pt', 'de', 'it'];
  var S = {
    about: { ja: 'データについて', en: 'About this data', ko: '데이터 정보', es: 'Acerca de estos datos', fr: 'À propos des données', zh: '关于本数据', zht: '關於本數據', pt: 'Sobre estes dados', de: 'Über diese Daten', it: 'Informazioni sui dati' },
    version: { ja: 'データ版', en: 'Data version', ko: '데이터 버전', es: 'Versión de datos', fr: 'Version des données', zh: '数据版本', zht: '數據版本', pt: 'Versão dos dados', de: 'Datenversion', it: 'Versione dei dati' },
    built: { ja: '収録日', en: 'Compiled', ko: '수록일', es: 'Compilado', fr: 'Compilé le', zh: '收录日期', zht: '收錄日期', pt: 'Compilado em', de: 'Stand', it: 'Compilato il' },
    records: { ja: 'レコード', en: 'records', ko: '개 레코드', es: 'registros', fr: 'fiches', zh: '条记录', zht: '條記錄', pt: 'registros', de: 'Datensätze', it: 'schede' },
    verified: { ja: '個別検証済み', en: 'Individually verified', ko: '개별 검증 완료', es: 'Verificado individualmente', fr: 'Vérifié individuellement', zh: '已逐项核实', zht: '已逐項核實', pt: 'Verificado individualmente', de: 'Einzeln geprüft', it: 'Verificato singolarmente' },
    label: { ja: '公式ラベル準拠', en: 'Based on official labels', ko: '공식 라벨 근거', es: 'Basado en etiquetas oficiales', fr: 'Basé sur les notices officielles', zh: '依据官方标签', zht: '依據官方標籤', pt: 'Baseado em bulas oficiais', de: 'Nach offiziellen Fachinformationen', it: 'Basato su foglietti ufficiali' },
    unverified: { ja: '未検証', en: 'Not yet verified', ko: '미검증', es: 'Aún no verificado', fr: 'Non encore vérifié', zh: '尚未核实', zht: '尚未核實', pt: 'Ainda não verificado', de: 'Noch nicht geprüft', it: 'Non ancora verificato' },
    lastVerified: { ja: '最終確認日', en: 'Last verified', ko: '최종 확인일', es: 'Última verificación', fr: 'Dernière vérification', zh: '最后核实日期', zht: '最後核實日期', pt: 'Última verificação', de: 'Zuletzt geprüft', it: 'Ultima verifica' },
    level: { ja: '確認状況', en: 'Verification', ko: '확인 상태', es: 'Verificación', fr: 'Vérification', zh: '核实情况', zht: '核實情況', pt: 'Verificação', de: 'Prüfstatus', it: 'Verifica' },
  };

  function lang() {
    try {
      var l = window.localStorage.getItem('studio-lang');
      if (l && LANGS.indexOf(l) >= 0) return l;
    } catch (e) {}
    return 'ja';
  }
  function t(key) {
    var o = S[key];
    var l = lang();
    return o[l] || o.en || o.ja;
  }

  var base = 'medicine-guide/';
  // Pages inside medicine-guide/ resolve siblings directly; the root
  // redirect page never loads this module.
  function load(name) {
    return fetch(name, { credentials: 'same-origin' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .catch(function () { return null; });
  }

  function levelLabel(v) {
    return v === 'verified' ? t('verified') : v === 'label' ? t('label') : t('unverified');
  }

  function renderAbout(version, meta) {
    var foot = document.querySelector('.studio-foot');
    if (!foot || document.getElementById('med-data-about')) return;
    var by = (version && version.recordMeta && version.recordMeta.byLevel) || {};
    var total = (version && version.recordMeta && version.recordMeta.totalRecords) || 0;
    var sec = document.createElement('section');
    sec.id = 'med-data-about';
    sec.style.cssText = 'max-width:1180px;margin:26px auto 0;padding:18px 16px 4px;border-top:1px solid var(--line,#d8e2df);color:var(--ink2,#456);font-size:13px;line-height:1.7';
    var rows = '';
    ['verified', 'label', 'unverified'].forEach(function (k) {
      if (by[k]) rows += '<div>' + levelLabel(k) + '： ' + by[k] + '</div>';
    });
    sec.innerHTML =
      '<div style="font-weight:700;color:var(--ink,#123)">' + t('about') + '</div>' +
      '<div>' + t('version') + ' ' + (version ? version.dataVersion : '-') +
      ' ／ ' + t('built') + ' ' + (version ? String(version.generatedAt).slice(0, 10) : '-') +
      ' ／ ' + total + ' ' + t('records') + '</div>' + rows;
    foot.parentNode.insertBefore(sec, foot);
  }

  function findRecord(titleText) {
    if (!titleText) return null;
    var pools = [];
    try { if (Array.isArray(window.__ING__)) pools.push(window.__ING__); } catch (e) {}
    try { if (Array.isArray(window.__SUPP__)) pools.push(window.__SUPP__); } catch (e) {}
    for (var p = 0; p < pools.length; p++) {
      var arr = pools[p];
      for (var i = 0; i < arr.length; i++) {
        var r = arr[i];
        if (!r || !r.name) continue;
        if (typeof r.name === 'object') {
          for (var k in r.name) if (r.name[k] === titleText) return r.id;
        } else if (r.name === titleText) return r.id;
      }
    }
    return null;
  }

  function decorateDetail(meta) {
    var body = document.getElementById('detailBody');
    if (!body || !meta) return;
    if (body.querySelector('.med-meta-line')) return;
    var head = body.querySelector('h2, h3, .d-title, .detail-title');
    var title = head ? head.textContent.trim() : '';
    var id = findRecord(title);
    if (!id || !meta.records[id]) return;
    var m = meta.records[id];
    var line = document.createElement('div');
    line.className = 'med-meta-line';
    line.style.cssText = 'margin:10px 0;padding:8px 10px;border:1px solid var(--line,#d8e2df);border-radius:8px;font-size:12.5px;color:var(--ink2,#456)';
    line.textContent =
      t('level') + '： ' + levelLabel(m.v) +
      (m.d ? ' ／ ' + t('lastVerified') + '： ' + m.d : '');
    body.appendChild(line);
  }

  function init() {
    Promise.all([load('data-version.json'), load('record-meta.json'), load('pop-structured.json')]).then(function (res) {
      var version = res[0];
      var meta = res[1];
      window.MedicineDataFoundation = { version: version, meta: meta, popSeg: res[2] };
      renderAbout(version, meta);
      var body = document.getElementById('detailBody');
      if (body && meta) {
        var mo = new MutationObserver(function () { decorateDetail(meta); });
        mo.observe(body, { childList: true, subtree: true });
        decorateDetail(meta);
      }
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
