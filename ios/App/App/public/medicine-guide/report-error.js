/*
 * report-error.js — app-side error-report path for the MEDICINE
 * (お薬ガイド) app (pre-launch item 1, approved 2026-12-27).
 * Injected into the guide pages by tools/inject-prelaunch.cjs (and,
 * once wired, by tools/assemble.cjs); the live website never loads it.
 *
 * Design constraints (from the approval):
 *  - No external form, no account, no personal data collection.
 *    The report is composed on-device and sent only when the user
 *    taps "send" in their own mail app (mailto:). Nothing leaves
 *    the device before that tap.
 *  - Destination is Muse's own public mailbox
 *    (ronly8221@muse.ai) — never the developer's private mail.
 *  - The record ID and the active data version are attached
 *    automatically so a report is actionable without the user
 *    having to describe where they were.
 *
 * Placements:
 *  1. A small "report an error" link at the end of the record detail
 *     overlay (#detailBody) — ingredients, supplements, and symptom
 *     details all render there. The record is resolved by
 *     exact-matching the detail title against record names, the same
 *     contract data-foundation.js / safety-info.js use; symptom
 *     entries are searched inside window.__GUIDE__. When no ID
 *     resolves, the report still carries the title and page name.
 *  2. A general report link inside the home "About this data"
 *     section (#med-data-about, rendered by data-foundation.js),
 *     and on other guide pages a link in the studio footer when one
 *     is present.
 */
(function () {
  'use strict';

  var REPORT_TO = 'ronly8221@muse.ai';
  var LANGS = ['ja', 'en', 'ko', 'es', 'fr', 'zh', 'zht', 'pt', 'de', 'it'];
  var S = {
    report: { ja: '誤りを報告する', en: 'Report an error', ko: '오류 신고', es: 'Informar de un error', fr: 'Signaler une erreur', zh: '报告错误', zht: '報告錯誤', pt: 'Informar um erro', de: 'Fehler melden', it: 'Segnala un errore' },
    panelTitle: { ja: '誤りの報告', en: 'Report an error', ko: '오류 신고', es: 'Informar de un error', fr: 'Signaler une erreur', zh: '报告错误', zht: '報告錯誤', pt: 'Informar um erro', de: 'Fehler melden', it: 'Segnala un errore' },
    target: { ja: '対象', en: 'Item', ko: '대상', es: 'Elemento', fr: 'Élément', zh: '对象', zht: '對象', pt: 'Item', de: 'Eintrag', it: 'Voce' },
    dataVersion: { ja: 'データ版', en: 'Data version', ko: '데이터 버전', es: 'Versión de datos', fr: 'Version des données', zh: '数据版本', zht: '數據版本', pt: 'Versão dos dados', de: 'Datenversion', it: 'Versione dei dati' },
    appVersion: { ja: 'アプリ版', en: 'App version', ko: '앱 버전', es: 'Versión de la app', fr: "Version de l'app", zh: '应用版本', zht: '應用版本', pt: 'Versão do app', de: 'App-Version', it: 'Versione app' },
    describe: { ja: 'どこがどう違うか、分かる範囲で書いてください（任意）。', en: 'Describe what looks wrong, as far as you can tell (optional).', ko: '어디가 어떻게 다른지 아는 범위에서 적어 주세요(선택).', es: 'Describa qué parece incorrecto, en la medida de lo posible (opcional).', fr: 'Décrivez ce qui semble incorrect, dans la mesure du possible (facultatif).', zh: '请写下哪里有误（可选）。', zht: '請寫下哪裡有誤（可選）。', pt: 'Descreva o que parece errado, se puder (opcional).', de: 'Beschreiben Sie kurz, was falsch erscheint (optional).', it: 'Descrivi cosa sembra sbagliato, per quanto possibile (facoltativo).' },
    send: { ja: 'メールで送る', en: 'Send by email', ko: '메일로 보내기', es: 'Enviar por correo', fr: 'Envoyer par e-mail', zh: '通过邮件发送', zht: '透過郵件傳送', pt: 'Enviar por e-mail', de: 'Per E-Mail senden', it: 'Invia via e-mail' },
    close: { ja: '閉じる', en: 'Close', ko: '닫기', es: 'Cerrar', fr: 'Fermer', zh: '关闭', zht: '關閉', pt: 'Fechar', de: 'Schließen', it: 'Chiudi' },
    note: { ja: '送信はあなたのメールアプリから行われます。この画面の内容以外は自動では送られません。', en: 'Sending happens in your own mail app. Nothing beyond what is shown here is sent automatically.', ko: '전송은 사용자의 메일 앱에서 이루어집니다. 여기에 표시된 내용 외에는 자동으로 전송되지 않습니다.', es: 'El envío se realiza desde su propia app de correo. No se envía nada más que lo que se muestra aquí.', fr: "L'envoi se fait depuis votre propre application de messagerie. Rien d'autre que ce qui est affiché ici n'est envoyé automatiquement.", zh: '发送将通过您自己的邮件应用完成。除此处显示的内容外，不会自动发送任何信息。', zht: '傳送將透過您自己的郵件應用完成。除此處顯示的內容外，不會自動傳送任何資訊。', pt: 'O envio acontece no seu próprio app de e-mail. Nada além do que é mostrado aqui é enviado automaticamente.', de: 'Der Versand erfolgt in Ihrer eigenen Mail-App. Es wird nichts außer dem hier Angezeigten automatisch gesendet.', it: 'L’invio avviene dalla tua app di posta. Niente oltre a quanto mostrato qui viene inviato automaticamente.' },
    subject: { ja: 'お薬ガイド 誤り報告', en: 'Medicine Guide — error report', ko: '의약품 가이드 오류 신고', es: 'Guía de medicamentos — informe de error', fr: 'Guide des médicaments — signalement d’erreur', zh: '药品指南 — 错误报告', zht: '藥品指南 — 錯誤報告', pt: 'Guia de medicamentos — relatório de erro', de: 'Medikamenten-Guide — Fehlermeldung', it: 'Guida ai farmaci — segnalazione errore' },
    general: { ja: '（特定のレコードではありません）', en: '(not a specific record)', ko: '(특정 레코드가 아님)', es: '(no es un registro específico)', fr: '(pas une fiche spécifique)', zh: '（非特定记录）', zht: '（非特定記錄）', pt: '(não é um registro específico)', de: '(kein bestimmter Eintrag)', it: '(non una scheda specifica)' }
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
    return (o && (o[l] || o.en || o.ja)) || key;
  }
  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function pageName() {
    try {
      var p = window.location.pathname || '';
      return p.split('/').pop() || 'index.html';
    } catch (e) { return ''; }
  }

  /* ---- record resolution (exact title match, same contract as the
   * other app modules; __GUIDE__ is scanned shallowly for symptom
   * entries that carry both an id and a name). ---- */
  function nameMatches(name, titleText) {
    if (!name || !titleText) return false;
    if (typeof name === 'object') {
      for (var k in name) if (name[k] === titleText) return true;
      return false;
    }
    return name === titleText;
  }
  function scanGuide(node, titleText, depth) {
    if (!node || depth > 4) return null;
    if (Array.isArray(node)) {
      for (var i = 0; i < node.length; i++) {
        var r = scanGuide(node[i], titleText, depth + 1);
        if (r) return r;
      }
      return null;
    }
    if (typeof node === 'object') {
      if (node.id && nameMatches(node.name, titleText)) return String(node.id);
      for (var key in node) {
        var v = node[key];
        if (v && typeof v === 'object') {
          var found = scanGuide(v, titleText, depth + 1);
          if (found) return found;
        }
      }
    }
    return null;
  }
  function findRecordId(titleText) {
    if (!titleText) return null;
    var pools = [];
    try { if (Array.isArray(window.__ING__)) pools.push(window.__ING__); } catch (e) {}
    try { if (Array.isArray(window.__SUPP__)) pools.push(window.__SUPP__); } catch (e) {}
    for (var p = 0; p < pools.length; p++) {
      var arr = pools[p];
      for (var i = 0; i < arr.length; i++) {
        var r = arr[i];
        if (r && r.id && nameMatches(r.name, titleText)) return String(r.id);
      }
    }
    try { if (window.__GUIDE__) return scanGuide(window.__GUIDE__, titleText, 0); } catch (e) {}
    return null;
  }

  function dataVersion() {
    try {
      var df = window.MedicineDataFoundation;
      if (df && df.version && df.version.dataVersion) return String(df.version.dataVersion);
    } catch (e) {}
    return '';
  }
  function appInfo(cb) {
    var done = false;
    function once(v) { if (!done) { done = true; cb(v); } }
    try {
      var cap = window.Capacitor;
      var app = cap && cap.Plugins && cap.Plugins.App;
      if (app && typeof app.getInfo === 'function') {
        app.getInfo().then(function (info) {
          once((info && info.version ? info.version : '') + (info && info.build ? ' (' + info.build + ')' : ''));
        }).catch(function () { once(''); });
        setTimeout(function () { once(''); }, 800);
        return;
      }
    } catch (e) {}
    once('');
  }

  /* ---- report panel ---- */
  var panel = null;
  function closePanel() {
    if (panel && panel.parentNode) panel.parentNode.removeChild(panel);
    panel = null;
  }
  function openPanel(ctx) {
    closePanel();
    appInfo(function (appVer) {
      var dv = dataVersion();
      var wrap = document.createElement('div');
      wrap.className = 'med-report-panel';
      wrap.style.cssText = 'position:fixed;inset:0;z-index:9999;background:rgba(6,20,18,.55);display:flex;align-items:flex-end;justify-content:center';
      var card = document.createElement('div');
      card.style.cssText = 'background:var(--surface,#fff);color:var(--ink,#123);width:100%;max-width:560px;max-height:86vh;overflow:auto;border-radius:16px 16px 0 0;padding:18px 16px calc(16px + env(safe-area-inset-bottom,0px));font-size:14px;line-height:1.6;box-shadow:0 -8px 30px rgba(0,0,0,.3)';
      var targetLine = ctx.title
        ? esc(ctx.title) + (ctx.id ? ' <span style="opacity:.65;font-size:12px">[' + esc(ctx.id) + ']</span>' : '')
        : esc(t('general'));
      card.innerHTML =
        '<div style="font-weight:800;font-size:15.5px;margin-bottom:8px">' + esc(t('panelTitle')) + '</div>' +
        '<div style="font-size:12.5px;color:var(--ink2,#456)">' +
          '<div>' + esc(t('target')) + '： ' + targetLine + '</div>' +
          (dv ? '<div>' + esc(t('dataVersion')) + '： ' + esc(dv) + '</div>' : '') +
          (appVer ? '<div>' + esc(t('appVersion')) + '： ' + esc(appVer) + '</div>' : '') +
          '<div>page: ' + esc(pageName()) + '</div>' +
        '</div>' +
        '<textarea class="med-report-text" rows="5" placeholder="' + esc(t('describe')) + '" ' +
          'style="width:100%;box-sizing:border-box;margin-top:12px;padding:10px;border:1px solid var(--line,#d8e2df);border-radius:10px;font:inherit;font-size:14px;background:var(--bg,#fff);color:var(--ink,#123)"></textarea>' +
        '<div style="display:flex;gap:10px;margin-top:12px">' +
          '<a class="med-report-send" href="#" style="flex:1;text-align:center;padding:11px;border-radius:999px;background:var(--accent,#0b7285);color:#fff;font-weight:700;text-decoration:none">' + esc(t('send')) + '</a>' +
          '<button type="button" class="med-report-close" style="padding:11px 18px;border-radius:999px;border:1px solid var(--line,#d8e2df);background:transparent;color:var(--ink,#123);font:inherit;font-weight:700">' + esc(t('close')) + '</button>' +
        '</div>' +
        '<div style="margin-top:10px;font-size:11.5px;color:var(--ink2,#456)">' + esc(t('note')) + '</div>';
      wrap.appendChild(card);
      wrap.addEventListener('click', function (ev) { if (ev.target === wrap) closePanel(); });
      card.querySelector('.med-report-close').addEventListener('click', closePanel);
      card.querySelector('.med-report-send').addEventListener('click', function (ev) {
        ev.preventDefault();
        var text = card.querySelector('.med-report-text').value || '';
        var body =
          'record: ' + (ctx.id || '-') + (ctx.title ? ' / ' + ctx.title : '') + '\n' +
          'dataVersion: ' + (dv || '-') + '\n' +
          'app: ' + (appVer || '-') + '\n' +
          'page: ' + pageName() + '\n' +
          '---\n' + text + '\n';
        var href = 'mailto:' + REPORT_TO +
          '?subject=' + encodeURIComponent(t('subject')) +
          '&body=' + encodeURIComponent(body);
        window.location.href = href;
        setTimeout(closePanel, 400);
      });
      document.body.appendChild(wrap);
      panel = wrap;
    });
  }

  function makeLink(ctx) {
    var a = document.createElement('a');
    a.href = '#';
    a.className = 'med-report-link';
    a.textContent = t('report');
    a.style.cssText = 'display:inline-block;margin-top:10px;font-size:12.5px;color:var(--accent,#0b7285);text-decoration:underline;cursor:pointer';
    a.addEventListener('click', function (ev) {
      ev.preventDefault();
      openPanel(ctx);
    });
    return a;
  }

  /* ---- placement 1: detail overlay ---- */
  function decorateDetail() {
    var body = document.getElementById('detailBody');
    if (!body) return;
    if (body.querySelector('.med-report-link')) return;
    if (!body.textContent || !body.textContent.trim()) return;
    var head = body.querySelector('h2, h3, .d-title, .detail-title');
    var title = head ? head.textContent.trim() : '';
    var id = findRecordId(title);
    var holder = document.createElement('div');
    holder.className = 'med-report-holder';
    holder.style.cssText = 'margin:12px 0 4px;padding-top:8px;border-top:1px dashed var(--line,#d8e2df)';
    holder.appendChild(makeLink({ title: title, id: id }));
    body.appendChild(holder);
  }

  /* ---- placement 2: home about section / footer ---- */
  function decorateChrome() {
    var about = document.getElementById('med-data-about');
    if (about && !about.querySelector('.med-report-link')) {
      var row = document.createElement('div');
      row.style.cssText = 'margin-top:6px';
      row.appendChild(makeLink({ title: '', id: null }));
      about.appendChild(row);
      return;
    }
    if (!about) {
      var foot = document.querySelector('.studio-foot');
      if (foot && !foot.querySelector('.med-report-link')) {
        foot.appendChild(makeLink({ title: '', id: null }));
      }
    }
  }

  function init() {
    var body = document.getElementById('detailBody');
    if (body) {
      var mo = new MutationObserver(function () { decorateDetail(); });
      mo.observe(body, { childList: true, subtree: true });
      decorateDetail();
    }
    decorateChrome();
    // The about section is rendered asynchronously by
    // data-foundation.js; watch for it for a short while.
    var tries = 0;
    var iv = setInterval(function () {
      decorateChrome();
      if (document.getElementById('med-data-about') || ++tries > 40) clearInterval(iv);
    }, 500);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

  // Exposed for the node-side smoke test only; harmless in production.
  window.MedicineReportError = { to: REPORT_TO, findRecordId: findRecordId, openPanel: openPanel };
})();
