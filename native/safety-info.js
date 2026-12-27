/*
 * safety-info.js — app-side display layer for the MEDICINE safety
 * fields (PLAN §6 step 2: A1 missed dose / A2 overdosage / A3 food &
 * alcohol / A10 seek-care signs). Injected into the guide pages by
 * tools/assemble.cjs; the live website never loads it.
 *
 * Reads safety-info.json (built by tools/app-extras.cjs from the
 * repo-owned bundle/safety-info-source.json, extracted from DailyMed
 * SPL labels). In the ingredient detail overlay it appends a safety
 * block with whichever fields the record actually has — records the
 * extraction pipeline could not resolve simply get no block.
 *
 * Excerpts are label-verbatim English; the block says so and names
 * the source label, so nothing reads as our own medical advice.
 * The record is resolved by exact-matching the detail title against
 * record names, the same contract data-foundation.js uses.
 */
(function () {
  'use strict';

  var LANGS = ['ja', 'en', 'ko', 'es', 'fr', 'zh', 'zht', 'pt', 'de', 'it'];
  var S = {
    title: { ja: '安全情報', en: 'Safety information', ko: '안전 정보', es: 'Información de seguridad', fr: 'Informations de sécurité', zh: '安全信息', zht: '安全資訊', pt: 'Informações de segurança', de: 'Sicherheitshinweise', it: 'Informazioni sulla sicurezza' },
    missedDose: { ja: '飲み忘れたとき', en: 'If you miss a dose', ko: '복용을 잊은 경우', es: 'Si olvida una dosis', fr: 'En cas d’oubli d’une dose', zh: '漏服时', zht: '漏服時', pt: 'Se esquecer uma dose', de: 'Bei vergessener Einnahme', it: 'Se dimentica una dose' },
    overdosage: { ja: '過量摂取のとき', en: 'In case of overdose', ko: '과량 복용 시', es: 'En caso de sobredosis', fr: 'En cas de surdosage', zh: '过量时', zht: '過量時', pt: 'Em caso de sobredose', de: 'Bei Überdosierung', it: 'In caso di sovradosaggio' },
    foodAlcohol: { ja: '食べ物・アルコール', en: 'Food & alcohol', ko: '음식·알코올', es: 'Comida y alcohol', fr: 'Alimentation et alcool', zh: '食物与酒精', zht: '食物與酒精', pt: 'Comida e álcool', de: 'Essen & Alkohol', it: 'Cibo e alcol' },
    seekCare: { ja: '受診の目安', en: 'When to seek care', ko: '진료가 필요한 경우', es: 'Cuándo buscar atención', fr: 'Quand consulter', zh: '何时就医', zht: '何時就醫', pt: 'Quando procurar atendimento', de: 'Wann ärztliche Hilfe nötig ist', it: 'Quando rivolgersi a un medico' },
    source: { ja: '出典', en: 'Source', ko: '출처', es: 'Fuente', fr: 'Source', zh: '来源', zht: '來源', pt: 'Fonte', de: 'Quelle', it: 'Fonte' },
    verbatim: { ja: '出典ラベルの原文（英語）', en: 'Verbatim from the source label', ko: '출처 라벨 원문(영어)', es: 'Texto literal de la etiqueta de origen (inglés)', fr: 'Texte verbatim de la notice source (anglais)', zh: '来源标签原文（英语）', zht: '來源標籤原文（英語）', pt: 'Texto literal do rótulo de origem (inglês)', de: 'Wortlaut des Quelllabels (Englisch)', it: 'Testo letterale dell’etichetta di origine (inglese)' },
    consult: { ja: '判断に迷う場合は、医師または薬剤師に相談してください。', en: 'If you are unsure, consult a doctor or pharmacist.', ko: '판단이 어려우면 의사나 약사에게 상담하세요.', es: 'Si tiene dudas, consulte a un médico o farmacéutico.', fr: 'En cas de doute, consultez un médecin ou un pharmacien.', zh: '如有疑问，请咨询医生或药剂师。', zht: '如有疑問，請諮詢醫師或藥師。', pt: 'Em caso de dúvida, consulte um médico ou farmacêutico.', de: 'Im Zweifel fragen Sie einen Arzt oder Apotheker.', it: 'In caso di dubbio, consulti un medico o un farmacista.' },
  };
  var FIELDS = ['missedDose', 'overdosage', 'foodAlcohol', 'seekCare'];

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
  function esc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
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

  function decorateDetail(data) {
    var body = document.getElementById('detailBody');
    if (!body || !data || !data.records) return;
    if (body.querySelector('.med-safety-block')) return;
    var head = body.querySelector('h2, h3, .d-title, .detail-title');
    var title = head ? head.textContent.trim() : '';
    var id = findRecord(title);
    if (!id || !data.records[id]) return;
    var rec = data.records[id];
    var rows = '';
    FIELDS.forEach(function (f) {
      if (rec.fields && rec.fields[f]) {
        rows += '<div style="margin-top:8px"><div style="font-weight:700;color:var(--ink,#123)">' +
          esc(t(f)) + '</div><div>' + esc(rec.fields[f]) + '</div></div>';
      }
    });
    if (!rows) return;
    var block = document.createElement('div');
    block.className = 'med-safety-block';
    block.style.cssText = 'margin:12px 0;padding:10px 12px;border:1px solid var(--line,#d8e2df);border-radius:8px;font-size:13px;line-height:1.65;color:var(--ink2,#456)';
    block.innerHTML =
      '<div style="font-weight:700;color:var(--ink,#123);font-size:13.5px">' + esc(t('title')) + '</div>' +
      rows +
      '<div style="margin-top:10px;font-size:12px;opacity:.85">' + esc(t('consult')) + '</div>' +
      '<div style="margin-top:4px;font-size:11.5px;opacity:.7">' + esc(t('source')) + ': ' +
      esc((rec.src && rec.src.source) || '') + ' — ' + esc((rec.src && rec.src.title) || '') +
      ((rec.src && rec.src.published) ? ' (' + esc(rec.src.published) + ')' : '') +
      ' · ' + esc(t('verbatim')) + '</div>';
    body.appendChild(block);
  }

  function init() {
    fetch('safety-info.json', { credentials: 'same-origin' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .catch(function () { return null; })
      .then(function (data) {
        if (!data) return;
        window.MedicineSafetyInfo = data;
        var body = document.getElementById('detailBody');
        if (body) {
          var mo = new MutationObserver(function () { decorateDetail(data); });
          mo.observe(body, { childList: true, subtree: true });
          decorateDetail(data);
        }
      });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
