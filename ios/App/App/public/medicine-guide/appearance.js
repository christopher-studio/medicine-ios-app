/*
 * appearance.js — OS appearance following for the MEDICINE
 * (お薬ガイド) app (pre-launch item 4, approved 2026-12-27).
 * Injected into the guide pages by tools/inject-prelaunch.cjs (and,
 * once wired, tools/assemble.cjs); the live website never loads it.
 *
 * Audit behind this module (2026-12-27, on the assembled bundle):
 *  - Guide home (index.html) already follows the OS: a full dark
 *    variable palette sits under @media (prefers-color-scheme:
 *    dark), and text is sized almost entirely in rem.
 *  - The other guide pages (atlas / body3d / body3d-atlas /
 *    body3d-search / emergency) define the same light variables (or,
 *    for emergency.html, hard-coded light colours) with NO dark
 *    variant, and the shared stylesheets (adoption.css,
 *    elements-addon.css, map3d.css, studio-dual.css) have none.
 *  - Text size: pages set -webkit-text-size-adjust:100% and size
 *    text in rem, but nothing connects the root size to the user's
 *    iOS text-size (Dynamic Type) setting — WKWebView does not
 *    propagate it to web content by itself.
 *
 * What this module does — mechanisms only, no design change:
 *  1. Dark mode: on every guide page EXCEPT index.html (which has
 *     its own), inject a <style> whose rules live entirely inside
 *     @media (prefers-color-scheme: dark). It re-points the shared
 *     CSS variables at the EXACT dark palette the home page already
 *     uses, sets color-scheme: dark so form controls/scrollbars
 *     match, and — for emergency.html only, which has no variables —
 *     overrides its few hard-coded surfaces with the same palette.
 *     Light mode is byte-for-byte untouched.
 *  2. Text size (native app only): probe the system body size with
 *     a `font: -apple-system-body` element (the standard way web
 *     content in WKWebView can read the Dynamic Type category) and
 *     scale the root font-size by (probe / 17), clamped to
 *     0.85–1.5, so the rem-based text follows the device setting.
 *     Re-probed when the app returns to the foreground. In a plain
 *     browser the probe is meaningless, so this part is gated on
 *     the Capacitor native bridge, like native-shell.js.
 *
 * Device verification of both behaviours (real iOS dark mode and
 * Dynamic Type categories) belongs to the TestFlight phase; this
 * module is written to be inert wherever its assumptions do not
 * hold (unknown page, no native bridge, unsupported probe).
 */
(function () {
  'use strict';

  // The home page's own dark palette, copied verbatim from
  // index.html's @media (prefers-color-scheme: dark) :root block.
  var DARK_VARS =
    '--bg:#0c1413; --surface:#15211f; --surface2:#1d2c2a; --ink:#e6f0ee; --ink2:#9db8b2;' +
    '--line:#2b3f3b; --accent:#3bb3c7; --accent-ink:#06222a; --accent-soft:#14333a;' +
    '--ok:#5fce8f; --ok-bg:#123324; --warn:#f0b64a; --warn-bg:#3a2c0d;' +
    '--ng:#ff8a7a; --ng-bg:#3d1712; --info-bg:#16283f; --info:#8db4ec;' +
    '--chip:#1a2826; --pic:#a8dde8; --pic2:#4fc3d9; --sig:#ff8a5c;' +
    '--skin:#9c6b3f; --skin2:#7f5530; --hair:#8a6a52; --cloth:#12809a;' +
    '--cloth2:#0e6e80; --pants:#4a7189;';

  // emergency.html has no CSS variables; its surfaces are the handful
  // of rules in its own <style>. These overrides restate them with
  // the same dark palette. Emergency red stays red (darker ground,
  // same hue family as --ng-bg / --ng above).
  var EMERGENCY_CSS =
    'body{background:#0c1413;color:#e6f0ee}' +
    '.card{background:#15211f;border-color:#2b3f3b}' +
    '.emerg{background:#3d1712;border-color:#ff8a7a;color:#ffe9e4}' +
    '.row{border-bottom-color:#2b3f3b}' +
    '.src{color:#9db8b2}';

  function pageName() {
    try {
      var p = window.location.pathname || '';
      return p.split('/').pop() || 'index.html';
    } catch (e) { return 'index.html'; }
  }

  function injectDark() {
    var page = pageName();
    if (page === 'index.html') return; // home already follows the OS
    if (document.getElementById('med-appearance-dark')) return;
    var css = '@media (prefers-color-scheme: dark){' +
      ':root{' + DARK_VARS + ' color-scheme: dark;}' +
      (page === 'emergency.html' ? EMERGENCY_CSS : '') +
      '}';
    var style = document.createElement('style');
    style.id = 'med-appearance-dark';
    style.textContent = css;
    // Appended last in <head>, so at equal specificity these rules
    // win over the pages' own light definitions — but only while the
    // OS is actually in dark mode (media query).
    (document.head || document.documentElement).appendChild(style);
  }

  /* ---- text size (Dynamic Type) ---- */
  var BASE_PX = 17; // -apple-system-body default (Large category)
  function probeSystemBodyPx() {
    var el = document.createElement('div');
    el.style.cssText = 'font: -apple-system-body; position:absolute; left:-9999px; top:0; visibility:hidden; pointer-events:none;';
    document.documentElement.appendChild(el);
    var px = 0;
    try { px = parseFloat(window.getComputedStyle(el).fontSize) || 0; } catch (e) {}
    if (el.parentNode) el.parentNode.removeChild(el);
    return px;
  }
  var lastScale = 1;
  function applyTextScale() {
    var cap = window.Capacitor;
    var isNative = !!(
      cap &&
      typeof cap.isNativePlatform === 'function' &&
      cap.isNativePlatform()
    );
    if (!isNative) return lastScale;
    var px = probeSystemBodyPx();
    if (!px || px < 6 || px > 60) return lastScale; // probe unsupported
    var scale = px / BASE_PX;
    if (scale < 0.85) scale = 0.85;
    if (scale > 1.5) scale = 1.5;
    lastScale = scale;
    if (Math.abs(scale - 1) >= 0.03) {
      document.documentElement.style.fontSize = (16 * scale).toFixed(2) + 'px';
    } else {
      document.documentElement.style.fontSize = '';
    }
    return scale;
  }

  function init() {
    injectDark();
    applyTextScale();
    window.addEventListener('pageshow', applyTextScale);
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'visible') applyTextScale();
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

  // Exposed for the node-side smoke test only; harmless in production.
  window.MedicineAppearance = {
    darkVars: DARK_VARS,
    applyTextScale: applyTextScale,
    textScale: function () { return lastScale; }
  };
})();
