/*
 * disclaimer.js — C3 first-launch disclaimer flow (PLAN §6).
 * Injected into the guide pages by tools/assemble.cjs; the live
 * website never loads it.
 *
 * On the guide home, the first launch shows a modal with the guide's
 * own caution texts (footT / foot1 / foot2, extracted at build time
 * into disclaimer.json by tools/app-extras.cjs — same wording as the
 * site's footer fold, no second copy). The acknowledgement is stored
 * on-device (localStorage 'med-disclaimer-ack'); bumping ACK_VERSION
 * re-shows it when the wording materially changes. Nothing is sent
 * anywhere.
 */
(function () {
  'use strict';

  var ACK_KEY = 'med-disclaimer-ack';
  var ACK_VERSION = 'v1';
  var LANGS = ['ja', 'en', 'ko', 'es', 'fr', 'zh', 'zht', 'pt', 'de', 'it'];
  var OK = { ja: '理解しました', en: 'I understand', ko: '이해했습니다', es: 'Entendido', fr: 'J’ai compris', zh: '我明白了', zht: '我明白了', pt: 'Entendi', de: 'Verstanden', it: 'Ho capito' };

  function lang() {
    try {
      var l = window.localStorage.getItem('studio-lang');
      if (l && LANGS.indexOf(l) >= 0) return l;
    } catch (e) {}
    return 'ja';
  }
  function esc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  function isHome() {
    var p = location.pathname;
    return /(^|\/)index\.html$/.test(p) || /medicine-guide\/?$/.test(p);
  }

  function show(disc) {
    var l = lang();
    var pick = function (o) { return (o && (o[l] || o.en || o.ja)) || ''; };
    var overlay = document.createElement('div');
    overlay.id = 'med-disclaimer-modal';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.style.cssText = 'position:fixed;inset:0;z-index:99990;background:rgba(10,25,22,.55);display:flex;align-items:center;justify-content:center;padding:20px';
    overlay.innerHTML =
      '<div style="background:var(--bg,#fff);color:var(--ink,#123);max-width:520px;width:100%;border-radius:14px;padding:22px 20px;box-shadow:0 18px 50px rgba(0,0,0,.3);font-size:14.5px;line-height:1.75">' +
      '<div style="font-weight:800;font-size:16px;margin-bottom:10px">' + esc(pick(disc.footT)) + '</div>' +
      '<p style="margin:0 0 10px">' + esc(pick(disc.foot1)) + '</p>' +
      '<p style="margin:0 0 18px">' + esc(pick(disc.foot2)) + '</p>' +
      '<button id="med-disclaimer-ok" type="button" style="display:block;width:100%;padding:12px;border:0;border-radius:10px;background:var(--accent,#0e7a6d);color:#fff;font-size:15px;font-weight:700;cursor:pointer">' +
      esc(OK[l] || OK.en) + '</button></div>';
    document.body.appendChild(overlay);
    var btn = document.getElementById('med-disclaimer-ok');
    if (btn) {
      btn.addEventListener('click', function () {
        try { window.localStorage.setItem(ACK_KEY, ACK_VERSION); } catch (e) {}
        overlay.remove();
      });
    }
  }

  function init() {
    if (!isHome()) return;
    try {
      if (window.localStorage.getItem(ACK_KEY) === ACK_VERSION) return;
    } catch (e) {}
    fetch('disclaimer.json', { credentials: 'same-origin' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .catch(function () { return null; })
      .then(function (disc) { if (disc && disc.foot1) show(disc); });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
