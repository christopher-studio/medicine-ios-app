/*
 * app-icon.js — in-app alternate-icon picker for the MEDICINE
 * (お薬ガイド) app (owner decision 2026-12-27: "できたアイコン全て
 * アプリ内で切り替えできるようにして" — every finished icon variant
 * switchable from inside the app).
 *
 * Injected into the guide pages by tools/inject-app-icon.cjs (and,
 * once wired, tools/assemble.cjs); the live website never loads it.
 *
 * What it does:
 *  - Native iOS app ONLY. Gated on the Capacitor bridge exactly like
 *    native-shell.js; in a plain browser it returns immediately and
 *    the Web icon-picker (icon-picker.js, home-screen route) remains
 *    the mechanism there. Android: alternate icons are an iOS
 *    feature, so it stays inert there too.
 *  - Mounts an "アプリアイコン" section on the guide home, right
 *    after the data section (#med-data-about), following the same
 *    mounting pattern as crash-log.js's diagnostics section.
 *  - Lists every registered variant with a preview (the bundled
 *    apple-touch-icon PNGs, which are the same artwork):
 *        primary    -> CFBundlePrimaryIcon  (gouache)  name: null
 *        metal      -> AppIconMetal         (メタル)
 *        watercolor -> AppIconWatercolor    (水彩)
 *        emblem     -> AppIconB             (エンブレム)
 *        poster     -> AppIconC             (ポスター)
 *    The primary is the gouache two-tone capsule (candidate A,
 *    owner decision 2026-12-27, DECISIONS.md item 11); metal and
 *    watercolor are the style-unification lane's masters. The B/C
 *    variants stay exactly as they are until the owner's
 *    integrate-or-keep decision lands — only their PNG files and
 *    these two entries would change, nothing structural.
 *  - The current selection is read from the OS itself
 *    (UIApplication.alternateIconName via the AppIcon plugin), never
 *    from a JS-side cache, so the highlight cannot drift from the
 *    real home-screen icon.
 *  - Tapping a variant calls AppIcon.setIcon immediately. On
 *    rejection the error is shown in the section, honestly — the
 *    highlight stays on the icon that is actually in use. iOS shows
 *    its own system confirmation alert after a change; that is
 *    expected system behaviour.
 *  - Unlock points (owner decision 2026-12-27, 「軽量ポイント制」):
 *    watercolor costs 50 pt, metal 200 pt; the gouache primary and
 *    the emblem/poster variants are free. Points are earned by
 *    ordinary use and kept on-device by native/icon-points.js
 *    (localStorage 'med-icon-points-v1' — this module only reads the
 *    total). Locked variants stay visible with an "あと X pt"
 *    label so they read as goals; tapping one explains the lock
 *    instead of calling setIcon. Only the icon artwork is locked —
 *    no content is ever gated by points. Points are not purchasable.
 *
 * The native side is ios/App/App/AppIconPlugin.swift, registered as
 * an instance by ios/App/App/ViewController.swift.
 */
(function () {
  'use strict';

  var cap = window.Capacitor;
  var isNative = !!(
    cap &&
    typeof cap.isNativePlatform === 'function' &&
    cap.isNativePlatform()
  );
  if (!isNative) return;
  if (typeof cap.getPlatform === 'function' && cap.getPlatform() !== 'ios') return;

  var AppIcon = null;
  try {
    AppIcon =
      (typeof cap.registerPlugin === 'function' && cap.registerPlugin('AppIcon')) ||
      (cap.Plugins && cap.Plugins.AppIcon) ||
      null;
  } catch (e) {}
  if (!AppIcon) return;

  var LANGS = ['ja', 'en', 'ko', 'es', 'fr', 'zh', 'zht', 'pt', 'de', 'it'];
  var S = {
    title: { ja: 'アプリアイコン', en: 'App icon', ko: '앱 아이콘', es: 'Icono de la app', fr: "Icône de l'app", zh: '应用图标', zht: '應用圖示', pt: 'Ícone do app', de: 'App-Symbol', it: "Icona dell'app" },
    gouache: { ja: 'ガッシュ', en: 'Gouache', ko: '구아슈', es: 'Gouache', fr: 'Gouache', zh: '水粉', zht: '水粉', pt: 'Guache', de: 'Gouache', it: 'Guazzo' },
    metal: { ja: 'メタル', en: 'Metal', ko: '메탈', es: 'Metal', fr: 'Métal', zh: '金属', zht: '金屬', pt: 'Metal', de: 'Metall', it: 'Metallo' },
    watercolor: { ja: '水彩', en: 'Watercolor', ko: '수채화', es: 'Acuarela', fr: 'Aquarelle', zh: '水彩', zht: '水彩', pt: 'Aquarela', de: 'Aquarell', it: 'Acquerello' },
    emblem: { ja: 'エンブレム', en: 'Emblem', ko: '엠블럼', es: 'Emblema', fr: 'Emblème', zh: '徽章', zht: '徽章', pt: 'Emblema', de: 'Emblem', it: 'Emblema' },
    poster: { ja: 'ポスター', en: 'Poster', ko: '포스터', es: 'Póster', fr: 'Affiche', zh: '海报', zht: '海報', pt: 'Pôster', de: 'Poster', it: 'Poster' },
    note: { ja: '選ぶとホーム画面のアイコンが切り替わります（システムの確認が表示されます）。', en: 'Pick one and the Home Screen icon switches right away (iOS shows its own confirmation).', ko: '고르면 홈 화면 아이콘이 바로 바뀝니다(iOS 확인 창이 표시됩니다).', es: 'Elige uno y el icono de la pantalla de inicio cambia al instante (iOS muestra su confirmación).', fr: 'Choisissez-en une : l’icône de l’écran d’accueil change aussitôt (iOS affiche sa propre confirmation).', zh: '选择后主屏幕图标会立即切换（iOS 会显示系统确认）。', zht: '選擇後主畫面圖示會立即切換（iOS 會顯示系統確認）。', pt: 'Escolha um e o ícone da tela inicial muda na hora (o iOS mostra a confirmação do sistema).', de: 'Auswahl antippen — das Symbol auf dem Startbildschirm wechselt sofort (iOS zeigt seine eigene Bestätigung).', it: 'Scegline una e l’icona della schermata Home cambia subito (iOS mostra la sua conferma).' },
    applied: { ja: 'アイコンを変更しました', en: 'Icon changed', ko: '아이콘을 변경했습니다', es: 'Icono cambiado', fr: 'Icône modifiée', zh: '图标已更改', zht: '圖示已變更', pt: 'Ícone alterado', de: 'Symbol geändert', it: 'Icona cambiata' },
    balance: { ja: 'ポイント: {total} pt', en: 'Points: {total} pt', ko: '포인트: {total}pt', es: 'Puntos: {total} pt', fr: 'Points : {total} pt', zh: '积分：{total} pt', zht: '積分：{total} pt', pt: 'Pontos: {total} pt', de: 'Punkte: {total} Pkt.', it: 'Punti: {total} pt' },
    toUnlock: { ja: 'あと {n} pt で解放', en: '{n} pt to unlock', ko: '해방까지 {n}pt', es: 'Faltan {n} pt para desbloquear', fr: 'Encore {n} pt pour débloquer', zh: '还差 {n} pt 解锁', zht: '還差 {n} pt 解鎖', pt: 'Faltam {n} pt para desbloquear', de: 'Noch {n} Pkt. bis zur Freischaltung', it: 'Mancano {n} pt per sbloccare' },
    lockedTap: { ja: 'このアイコンはあと {n} pt で解放されます。ポイントはアプリを使うと貯まります。', en: 'This icon unlocks with {n} more pt. Points build up as you use the app.', ko: '이 아이콘은 {n}pt가 더 모이면 해방됩니다. 포인트는 앱을 사용하면 쌓입니다.', es: 'Este icono se desbloquea con {n} pt más. Los puntos se acumulan al usar la app.', fr: 'Cette icône se débloque avec encore {n} pt. Les points s’accumulent en utilisant l’app.', zh: '再获得 {n} pt 即可解锁此图标。使用应用即可积累积分。', zht: '再獲得 {n} pt 即可解鎖此圖示。使用應用即可累積積分。', pt: 'Este ícone é desbloqueado com mais {n} pt. Os pontos acumulam ao usar o app.', de: 'Dieses Symbol wird mit {n} weiteren Pkt. freigeschaltet. Punkte sammeln sich beim Nutzen der App.', it: 'Questa icona si sblocca con altri {n} pt. I punti si accumulano usando l’app.' },
    failed: { ja: '変更できませんでした', en: 'Could not change the icon', ko: '변경할 수 없었습니다', es: 'No se pudo cambiar el icono', fr: 'Impossible de modifier l’icône', zh: '无法更改图标', zht: '無法變更圖示', pt: 'Não foi possível alterar o ícone', de: 'Das Symbol konnte nicht geändert werden', it: 'Impossibile cambiare l’icona' }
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

  /* name: the CFBundleAlternateIcons key, null for the primary icon.
     img: the bundled apple-touch-icon PNG showing the same artwork.
     cost: unlock points (owner decision 2026-12-27); the earning
     side lives in native/icon-points.js, which owns the storage. */
  var VARIANTS = [
    { key: 'gouache', name: null, img: 'apple-touch-icon.png', cost: 0 },
    { key: 'metal', name: 'AppIconMetal', img: 'apple-touch-icon-metal.png', cost: 200 },
    { key: 'watercolor', name: 'AppIconWatercolor', img: 'apple-touch-icon-watercolor.png', cost: 50 },
    { key: 'emblem', name: 'AppIconB', img: 'apple-touch-icon-b.png', cost: 0 },
    { key: 'poster', name: 'AppIconC', img: 'apple-touch-icon-c.png', cost: 0 }
  ];

  var POINTS_KEY = 'med-icon-points-v1'; // shared with icon-points.js
  function pointsTotal() {
    try {
      var s = JSON.parse(window.localStorage.getItem(POINTS_KEY) || 'null');
      if (s && typeof s.total === 'number' && s.total >= 0) return s.total;
    } catch (e) {}
    return 0;
  }
  function remaining(variant) {
    return Math.max(0, (variant.cost || 0) - pointsTotal());
  }

  var buttons = {}; // variant name ('' for primary) -> button element
  var lockEls = {}; // variant name ('' for primary) -> lock label element
  var lockImgs = {}; // variant name ('' for primary) -> preview img element
  var balanceEl = null;
  var statusEl = null;
  var busy = false;

  function refreshLocks() {
    if (balanceEl) balanceEl.textContent = t('balance').replace('{total}', String(pointsTotal()));
    VARIANTS.forEach(function (v) {
      var k = nameKey(v.name);
      var rem = remaining(v);
      var lbl = lockEls[k];
      if (lbl) {
        lbl.textContent = rem > 0 ? t('toUnlock').replace('{n}', String(rem)) : '';
        lbl.style.display = rem > 0 ? 'block' : 'none';
      }
      var img = lockImgs[k];
      if (img) {
        img.style.opacity = rem > 0 ? '0.45' : '1';
        img.style.filter = rem > 0 ? 'grayscale(0.5)' : 'none';
      }
      var btn = buttons[k];
      if (btn) btn.setAttribute('data-locked', rem > 0 ? 'true' : 'false');
    });
  }

  function nameKey(name) {
    return name == null ? '' : String(name);
  }

  function markCurrent(name) {
    var cur = nameKey(name);
    Object.keys(buttons).forEach(function (k) {
      var on = k === cur;
      buttons[k].setAttribute('aria-pressed', on ? 'true' : 'false');
      buttons[k].style.borderColor = on ? 'var(--accent,#3bb3c7)' : 'var(--line,#d8e2df)';
      buttons[k].style.boxShadow = on ? '0 0 0 1px var(--accent,#3bb3c7)' : 'none';
    });
  }

  function refreshCurrent() {
    if (typeof AppIcon.getCurrentIcon !== 'function') return;
    AppIcon.getCurrentIcon()
      .then(function (res) {
        markCurrent(res && res.name != null ? res.name : null);
      })
      .catch(function () {});
  }

  function choose(variant) {
    var rem = remaining(variant);
    if (rem > 0) {
      // Locked: explain, never call setIcon.
      if (statusEl) statusEl.textContent = t('lockedTap').replace('{n}', String(rem));
      return;
    }
    if (busy || typeof AppIcon.setIcon !== 'function') return;
    busy = true;
    if (statusEl) statusEl.textContent = '';
    AppIcon.setIcon({ name: variant.name })
      .then(function () {
        busy = false;
        markCurrent(variant.name);
        if (statusEl) statusEl.textContent = t('applied');
      })
      .catch(function (err) {
        busy = false;
        // Honest failure: keep the highlight on the icon that is
        // actually in use and show what the system said.
        refreshCurrent();
        if (statusEl) {
          var msg = err && err.message ? String(err.message) : '';
          statusEl.textContent = t('failed') + (msg ? ': ' + msg : '');
        }
      });
  }

  function renderPicker(allowFallback) {
    if (document.getElementById('med-app-icon')) return;
    var about = document.getElementById('med-data-about');
    var beforeFoot = false;
    if (!about) {
      // Fallback anchor: on pages where data-foundation.js never
      // renders #med-data-about (in the current bundle snapshot the
      // guide home's whole snippet block sits inside an HTML
      // comment, so it never loads), mount before the studio
      // footer instead of never appearing at all.
      if (!allowFallback) return;
      about = document.querySelector('.studio-foot');
      if (!about) return;
      beforeFoot = true;
    }
    var sec = document.createElement('section');
    sec.id = 'med-app-icon';
    sec.style.cssText = 'max-width:1180px;margin:0 auto;padding:4px 16px 4px;color:var(--ink2,#456);font-size:13px;line-height:1.7';
    var html =
      '<div style="font-weight:700;color:var(--ink,#123)">' + esc(t('title')) + '</div>' +
      '<div>' + esc(t('note')) + '</div>' +
      '<div class="med-icon-balance" style="margin-top:4px;font-weight:700;color:var(--ink,#123)"></div>' +
      '<div style="display:flex;gap:10px;margin-top:10px;flex-wrap:wrap">';
    VARIANTS.forEach(function (v) {
      html +=
        '<button type="button" class="med-icon-opt" data-icon-name="' + esc(nameKey(v.name)) + '" aria-pressed="false" ' +
        'style="background:var(--surface,#fff);border:1px solid var(--line,#d8e2df);border-radius:14px;padding:10px 8px 8px;cursor:pointer;color:var(--ink,#123);font:inherit;width:84px">' +
        '<img src="' + esc(v.img) + '" alt="" width="60" height="60" style="width:60px;height:60px;border-radius:13px;display:block;margin:0 auto 6px">' +
        '<span style="font-size:12px">' + esc(t(v.key)) + '</span>' +
        '<span class="med-icon-lock" style="display:none;font-size:10.5px;line-height:1.4;color:var(--ink2,#456);margin-top:2px"></span>' +
        '</button>';
    });
    html += '</div><div class="med-icon-status" style="margin-top:8px;min-height:1.2em;color:var(--accent,#3bb3c7)"></div>';
    sec.innerHTML = html;
    if (beforeFoot) about.parentNode.insertBefore(sec, about);
    else about.parentNode.insertBefore(sec, about.nextSibling);
    statusEl = sec.querySelector('.med-icon-status');
    balanceEl = sec.querySelector('.med-icon-balance');
    var opts = sec.querySelectorAll('.med-icon-opt');
    for (var i = 0; i < opts.length; i++) {
      (function (btn, variant) {
        buttons[nameKey(variant.name)] = btn;
        lockEls[nameKey(variant.name)] = btn.querySelector('.med-icon-lock');
        lockImgs[nameKey(variant.name)] = btn.querySelector('img');
        btn.addEventListener('click', function () {
          choose(variant);
        });
      })(opts[i], VARIANTS[i]);
    }
    refreshLocks();
    refreshCurrent();
  }

  function init() {
    renderPicker(false);
    // The about section is rendered asynchronously by
    // data-foundation.js; watch for it for a short while
    // (same pattern as crash-log.js). After ~3 s without it, fall
    // back to the footer anchor so the picker still appears.
    var tries = 0;
    var iv = setInterval(function () {
      renderPicker(++tries > 6);
      if (document.getElementById('med-app-icon') || tries > 40) clearInterval(iv);
    }, 500);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

  window.addEventListener('med-icon-points-changed', refreshLocks);

  // Exposed for the node-side smoke test only; harmless in production.
  window.MedicineAppIcon = {
    variants: VARIANTS,
    refresh: refreshCurrent,
    refreshLocks: refreshLocks,
    pointsTotal: pointsTotal
  };
})();
