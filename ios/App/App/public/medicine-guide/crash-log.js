/*
 * crash-log.js — minimal, anonymous, on-device crash/error log for
 * the MEDICINE (お薬ガイド) app (pre-launch item 2, approved
 * 2026-12-27). Injected into the guide pages by
 * tools/inject-prelaunch.cjs (and, once wired, tools/assemble.cjs);
 * the live website never loads it.
 *
 * Why this shape: every hosted crash service that receives reports
 * automatically (Sentry, Crashlytics, …) requires an account to be
 * registered first, which was out of scope for this lane. So the
 * collection is deliberately the smallest thing that still works:
 *
 *  - CAPTURE (on-device only): uncaught JS errors and unhandled
 *    promise rejections are recorded in a local ring buffer
 *    (localStorage, max 20 entries). Recording can be turned off
 *    (opt-out) in the "Diagnostics" block this module renders next
 *    to the home data section.
 *  - NOTHING is transmitted automatically. A report leaves the
 *    device only when the user taps "Send by email" and confirms in
 *    their own mail app; the destination is Muse's public mailbox
 *    (ronly8221@muse.ai).
 *  - WHAT an entry contains — and nothing else:
 *      timestamp, kind (error / rejection), error message
 *      (truncated, URLs and query strings stripped), a reduced
 *      stack summary (script file names + line/column only),
 *      page file name (no query string), app version/build when
 *      the native bridge provides it, the active data version,
 *      and the browser/OS user-agent string (truncated).
 *    Never stored: typed input, search terms as data fields,
 *    viewed-record history, full URLs, localStorage contents,
 *    names, addresses, or any account identifier (the app has no
 *    accounts).
 *  - Native (Swift-level) crashes are NOT visible to JavaScript;
 *    capturing those needs a native integration (MetricKit or a
 *    hosted service) and is recorded as a future candidate in
 *    RECORD.md, not claimed here.
 */
(function () {
  'use strict';

  var REPORT_TO = 'ronly8221@muse.ai';
  var LOG_KEY = 'med-crash-log-v1';
  var OPTOUT_KEY = 'med-crash-optout';
  var MAX_ENTRIES = 20;
  var MAX_SEND_CHARS = 5200;
  var LANGS = ['ja', 'en', 'ko', 'es', 'fr', 'zh', 'zht', 'pt', 'de', 'it'];
  var S = {
    title: { ja: '診断情報（クラッシュ記録）', en: 'Diagnostics (crash log)', ko: '진단 정보(충돌 기록)', es: 'Diagnóstico (registro de fallos)', fr: 'Diagnostics (journal des plantages)', zh: '诊断信息（崩溃记录）', zht: '診斷資訊（當機記錄）', pt: 'Diagnóstico (registro de falhas)', de: 'Diagnose (Absturzprotokoll)', it: 'Diagnostica (registro arresti)' },
    desc: { ja: 'アプリのエラーはこの端末の中にだけ記録され、自動では送信されません。送る場合は下のボタンから、あなたのメールアプリで内容を確認して送信できます。', en: 'App errors are recorded only on this device and are never sent automatically. To share them, use the button below — you review and send the content from your own mail app.', ko: '앱 오류는 이 기기에만 기록되며 자동으로 전송되지 않습니다. 보내려면 아래 버튼으로 자신의 메일 앱에서 내용을 확인하고 전송하세요.', es: 'Los errores de la app se registran solo en este dispositivo y nunca se envían automáticamente. Para compartirlos, use el botón siguiente: usted revisa y envía el contenido desde su propia app de correo.', fr: "Les erreurs de l'app sont enregistrées uniquement sur cet appareil et ne sont jamais envoyées automatiquement. Pour les partager, utilisez le bouton ci-dessous : vous vérifiez et envoyez le contenu depuis votre propre application de messagerie.", zh: '应用错误仅记录在此设备上，绝不会自动发送。如需分享，请使用下方按钮——您将在自己的邮件应用中确认并发送内容。', zht: '應用錯誤僅記錄在此裝置上，絕不會自動傳送。如需分享，請使用下方按鈕——您將在自己的郵件應用中確認並傳送內容。', pt: 'Os erros do app são registrados apenas neste dispositivo e nunca são enviados automaticamente. Para compartilhá-los, use o botão abaixo — você revisa e envia o conteúdo do seu próprio app de e-mail.', de: 'App-Fehler werden nur auf diesem Gerät aufgezeichnet und nie automatisch gesendet. Zum Teilen nutzen Sie die Schaltfläche unten — Sie prüfen und senden den Inhalt in Ihrer eigenen Mail-App.', it: 'Gli errori dell’app vengono registrati solo su questo dispositivo e non vengono mai inviati automaticamente. Per condividerli, usa il pulsante qui sotto: controlli e invii il contenuto dalla tua app di posta.' },
    count: { ja: '記録', en: 'entries', ko: '건 기록', es: 'registros', fr: 'entrées', zh: '条记录', zht: '條記錄', pt: 'registros', de: 'Einträge', it: 'voci' },
    empty: { ja: '記録はありません', en: 'No entries', ko: '기록 없음', es: 'Sin registros', fr: 'Aucune entrée', zh: '无记录', zht: '無記錄', pt: 'Sem registros', de: 'Keine Einträge', it: 'Nessuna voce' },
    send: { ja: 'メールで送信', en: 'Send by email', ko: '메일로 보내기', es: 'Enviar por correo', fr: 'Envoyer par e-mail', zh: '通过邮件发送', zht: '透過郵件傳送', pt: 'Enviar por e-mail', de: 'Per E-Mail senden', it: 'Invia via e-mail' },
    clear: { ja: '消去', en: 'Clear', ko: '지우기', es: 'Borrar', fr: 'Effacer', zh: '清除', zht: '清除', pt: 'Apagar', de: 'Löschen', it: 'Cancella' },
    cleared: { ja: '消去しました', en: 'Cleared', ko: '지웠습니다', es: 'Borrado', fr: 'Effacé', zh: '已清除', zht: '已清除', pt: 'Apagado', de: 'Gelöscht', it: 'Cancellato' },
    optout: { ja: 'クラッシュ情報の記録を止める', en: 'Stop recording crash information', ko: '충돌 정보 기록 중지', es: 'Detener el registro de fallos', fr: "Arrêter l'enregistrement des plantages", zh: '停止记录崩溃信息', zht: '停止記錄當機資訊', pt: 'Parar de registrar falhas', de: 'Absturzinformationen nicht mehr aufzeichnen', it: 'Interrompi la registrazione degli arresti anomali' },
    subject: { ja: 'お薬ガイド 診断情報', en: 'Medicine Guide — diagnostics', ko: '의약품 가이드 진단 정보', es: 'Guía de medicamentos — diagnóstico', fr: 'Guide des médicaments — diagnostics', zh: '药品指南 — 诊断信息', zht: '藥品指南 — 診斷資訊', pt: 'Guia de medicamentos — diagnóstico', de: 'Medikamenten-Guide — Diagnose', it: 'Guida ai farmaci — diagnostica' }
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
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  /* ---- scrubbing: the privacy core of this module ---- */
  function stripUrls(text) {
    return String(text == null ? '' : text)
      .replace(/https?:\/\/[^\s'")]+/g, '<url>')
      .replace(/capacitor:\/\/[^\s'")]+/g, '<url>')
      .replace(/\?[^\s'")]*/g, '');
  }
  function scrubMessage(msg) {
    return stripUrls(msg).slice(0, 300);
  }
  // Reduce a stack to "file.js:line:col" frames only — no raw source
  // text, no full paths, no query strings.
  function scrubStack(stack) {
    if (!stack) return '';
    var lines = String(stack).split('\n').slice(0, 12);
    var out = [];
    for (var i = 0; i < lines.length && out.length < 5; i++) {
      var m = lines[i].match(/([A-Za-z0-9._-]+\.js):(\d+):(\d+)/);
      if (m) out.push(m[1] + ':' + m[2] + ':' + m[3]);
    }
    return out.join(' <- ');
  }
  function pageName() {
    try {
      var p = window.location.pathname || '';
      return p.split('/').pop() || 'index.html';
    } catch (e) { return ''; }
  }

  /* ---- storage ---- */
  function optedOut() {
    try { return window.localStorage.getItem(OPTOUT_KEY) === '1'; } catch (e) { return false; }
  }
  function setOptout(off) {
    try {
      if (off) window.localStorage.setItem(OPTOUT_KEY, '1');
      else window.localStorage.removeItem(OPTOUT_KEY);
    } catch (e) {}
  }
  function readLog() {
    try {
      var raw = window.localStorage.getItem(LOG_KEY);
      var arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr : [];
    } catch (e) { return []; }
  }
  function writeLog(arr) {
    try { window.localStorage.setItem(LOG_KEY, JSON.stringify(arr.slice(-MAX_ENTRIES))); } catch (e) {}
  }
  function clearLog() { writeLog([]); }

  var appVersionCache = '';
  function capture(kind, message, stack) {
    if (optedOut()) return;
    try {
      var dv = '';
      try {
        var df = window.MedicineDataFoundation;
        if (df && df.version && df.version.dataVersion) dv = String(df.version.dataVersion);
      } catch (e) {}
      var entry = {
        t: new Date().toISOString(),
        k: kind,
        m: scrubMessage(message),
        s: scrubStack(stack),
        p: pageName(),
        av: appVersionCache,
        dv: dv,
        ua: String(navigator.userAgent || '').slice(0, 160)
      };
      var arr = readLog();
      // Collapse exact repeats (same message+page within the log) to
      // keep the buffer useful instead of flooding it.
      var last = arr[arr.length - 1];
      if (last && last.m === entry.m && last.p === entry.p && last.k === entry.k) {
        last.t = entry.t;
        last.n = (last.n || 1) + 1;
      } else {
        arr.push(entry);
      }
      writeLog(arr);
      refreshCount();
    } catch (e) { /* the logger must never break the app */ }
  }

  function installCapture() {
    window.addEventListener('error', function (ev) {
      try {
        var err = ev && ev.error;
        capture('error',
          (err && err.message) || (ev && ev.message) || 'unknown error',
          err && err.stack);
      } catch (e) {}
    });
    window.addEventListener('unhandledrejection', function (ev) {
      try {
        var r = ev && ev.reason;
        capture('rejection',
          (r && r.message) || String(r || 'unhandled rejection'),
          r && r.stack);
      } catch (e) {}
    });
    try {
      var cap = window.Capacitor;
      var app = cap && cap.Plugins && cap.Plugins.App;
      if (app && typeof app.getInfo === 'function') {
        app.getInfo().then(function (info) {
          if (info) appVersionCache = String(info.version || '') + (info.build ? ' (' + info.build + ')' : '');
        }).catch(function () {});
      }
    } catch (e) {}
  }

  /* ---- diagnostics UI (home, next to the data section) ---- */
  var countEl = null;
  function refreshCount() {
    if (!countEl) return;
    var n = readLog().length;
    countEl.textContent = n ? (n + ' ' + t('count')) : t('empty');
  }
  function renderDiagnostics() {
    var about = document.getElementById('med-data-about');
    if (!about || document.getElementById('med-crash-diagnostics')) return;
    var sec = document.createElement('section');
    sec.id = 'med-crash-diagnostics';
    sec.style.cssText = 'max-width:1180px;margin:0 auto;padding:4px 16px 4px;color:var(--ink2,#456);font-size:13px;line-height:1.7';
    sec.innerHTML =
      '<div style="font-weight:700;color:var(--ink,#123)">' + esc(t('title')) + '</div>' +
      '<div>' + esc(t('desc')) + '</div>' +
      '<div class="med-crash-count" style="margin-top:4px"></div>' +
      '<div style="display:flex;gap:10px;margin-top:8px;flex-wrap:wrap">' +
        '<button type="button" class="med-crash-send" style="padding:8px 16px;border-radius:999px;border:1px solid var(--line,#d8e2df);background:var(--surface,#fff);color:var(--ink,#123);font:inherit;font-weight:700;cursor:pointer">' + esc(t('send')) + '</button>' +
        '<button type="button" class="med-crash-clear" style="padding:8px 16px;border-radius:999px;border:1px solid var(--line,#d8e2df);background:transparent;color:var(--ink2,#456);font:inherit;cursor:pointer">' + esc(t('clear')) + '</button>' +
      '</div>' +
      '<label style="display:flex;gap:8px;align-items:center;margin-top:10px;cursor:pointer">' +
        '<input type="checkbox" class="med-crash-optout" ' + (optedOut() ? 'checked' : '') + '> ' + esc(t('optout')) +
      '</label>';
    about.parentNode.insertBefore(sec, about.nextSibling);
    countEl = sec.querySelector('.med-crash-count');
    refreshCount();
    sec.querySelector('.med-crash-clear').addEventListener('click', function () {
      clearLog();
      refreshCount();
      if (countEl) countEl.textContent = t('cleared');
    });
    sec.querySelector('.med-crash-optout').addEventListener('change', function (ev) {
      setOptout(!!ev.target.checked);
    });
    sec.querySelector('.med-crash-send').addEventListener('click', function () {
      var arr = readLog();
      var body = JSON.stringify(arr, null, 1);
      if (body.length > MAX_SEND_CHARS) body = body.slice(0, MAX_SEND_CHARS) + '\n…(truncated)';
      var href = 'mailto:' + REPORT_TO +
        '?subject=' + encodeURIComponent(t('subject')) +
        '&body=' + encodeURIComponent(body);
      window.location.href = href;
    });
  }

  function init() {
    installCapture();
    renderDiagnostics();
    // The about section is rendered asynchronously by
    // data-foundation.js; watch for it for a short while.
    var tries = 0;
    var iv = setInterval(function () {
      renderDiagnostics();
      if (document.getElementById('med-crash-diagnostics') || ++tries > 40) clearInterval(iv);
    }, 500);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

  // Exposed for the node-side smoke test only; harmless in production.
  window.MedicineCrashLog = {
    entries: readLog,
    clear: clearLog,
    optedOut: optedOut,
    setOptout: setOptout,
    _scrubMessage: scrubMessage,
    _scrubStack: scrubStack
  };
})();
