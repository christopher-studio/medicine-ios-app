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
 *  7. "Use as an app" guide cut (2026-12-28): the site pages carry
 *     the shared LayerAppInstall component (shared/app-install.js),
 *     which mounts a "ホーム画面に追加" pill after the header and
 *     opens a sheet explaining how to add the room to the home
 *     screen (Safari share-button steps, "この部屋のURLをコピー",
 *     etc.). Inside the native app that guidance is meaningless —
 *     the user is already in the app (confirmed on the owner's iPad
 *     with TestFlight build 1.0 (9): the pill and sheet rendered on
 *     top of the guide home; the owner asked for the feature to go).
 *     The component self-hides in PWA standalone display mode, but a
 *     Capacitor WKWebView is not display-mode: standalone, so it
 *     showed. The cut removes the <script src> include and the
 *     LayerAppInstall.mount() call from the guide pages and drops
 *     shared/app-install.js from the tree. The website keeps the
 *     component untouched — on the web it is a legitimate feature.
 *     After transforming, the whole www tree is scanned: any
 *     surviving LayerAppInstall / app-install / lai- reference fails
 *     the build loudly. (The generic phrase ホーム画面に追加 also
 *     appears in unrelated copy — the emergency page's hint and the
 *     web icon picker's notes — and is NOT part of this cut.)
 *  8. PAGE-REPORT cut (2026-12-28, web-premise audit #1): the site
 *     pages carry the shared PAGE-REPORT snippet — a footer button
 *     (#studio-rpt-foot) plus per-detail-card chips that open a
 *     Google Form. The app already has its own report flow
 *     (report-error.js: composed on-device, sent from the user's own
 *     mail app), and a Google-Forms detour contradicts the "Data Not
 *     Collected" stance, so the snippet (styles, wiring IIFEs, the
 *     footer mount, its spec comment) is cut from the guide home.
 *     Two hidden consumers of the chip are rewired, not broken:
 *     core-data.js called __rptMed() unguarded after rendering a
 *     detail, and elements-addon.js read the current detail's id off
 *     the chip's data-rpt attribute. The transform therefore replaces
 *     the __rptMed helper with a __medDetailId() stamp (a data-med-id
 *     attribute on #detailBody), rewrites the two core-data.js calls
 *     and famous-src.js's chip insertion (a hidden data-med-id
 *     marker) to match, and rewires elements-addon.js currentId() to
 *     read the stamp. The website keeps the snippet untouched.
 *  9. Memo print cut (audit #2): the consultation memo's Print
 *     button calls window.print(), which is not wired to any print
 *     UI inside Capacitor's WKWebView — a button that does nothing.
 *     Button, label assignment, click handler, print CSS and the
 *     memoPrint dictionary entry are cut; Share (navigator.share)
 *     stays and covers the use case.
 * 10. Web icon-picker dead files (audit #5): icon-picker.js and its
 *     manifest-b/c.webmanifest + icon-192/512-b/c PNGs ship in the
 *     bundle but are loaded by no app page — the native alternate-
 *     icon mechanism (app-icon.js) is the live one. The files are
 *     dropped from the tree. (apple-touch-icon*.png stay: app-icon.js
 *     uses them as picker previews.)
 * 11. PWA link tags (audit #6): <link rel="manifest">,
 *     rel="apple-touch-icon" and rel="icon" in the guide pages are
 *     never read by WKWebView (the Asset Catalog owns the app icon);
 *     the tags are cut. The PNG files themselves stay.
 * 12. Emergency-card hint wording (audit #3): ecHint told web users
 *     to "bookmark or add to home screen" so the card opens on a
 *     poor connection. In the app the card is bundled on-device, so
 *     both copies (guide home dictionary and emergency.html) are
 *     rewritten in all 10 languages to say exactly that.
 * 13. Emergency-card link target (audit #8): the guide home's
 *     emergency-card button linked to emergency.html with
 *     target="_blank" rel="noopener" — browser-tab semantics inside
 *     an app with no tabs. The attributes are dropped.
 * 14. Pull-to-refresh wording (audit #4, owner decision 2026-12-28):
 *     the PTR snippet stays — the gesture is familiar in apps — but
 *     its labels stop promising an "update": the app-side copy is
 *     rewritten in all 10 languages from refresh/update wording to
 *     reload wording (再読み込み / reload / recargar / …). The
 *     reload behaviour itself is unchanged. (Data updates are the
 *     OTA module's job; PTR only ever reloaded the page.)
 * After the transform, the whole www tree is scanned: any surviving
 * trace of the note 8/9/11/12/14 wiring fails the build loudly, and
 * positive checks confirm the replacements actually landed.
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
  // 7. "Use as an app" guide cut (see header note 7): the script
  // include and the mount call for the shared LayerAppInstall
  // component. The component file itself is dropped from the tree
  // in applyStandaloneTransform below.
  html = html.replace(/<script src="\.\.\/shared\/app-install\.js"><\/script>\s*/g, () => {
    changes.push('appinstall-script-removed');
    return '';
  });
  html = html.replace(/<script>LayerAppInstall\.mount\([\s\S]*?<\/script>\s*/g, () => {
    changes.push('appinstall-mount-removed');
    return '';
  });
  // 8. PAGE-REPORT cut (see header note 8): snippet styles, the
  // wiring IIFE (Google Form), its spec comment, and the footer
  // mount (styles + builder IIFE). The per-card chip helper is
  // replaced by the __medDetailId stamp shim below; the JS-side
  // consumers are rewired in applyStandaloneTransform.
  html = html.replace(/<style>\s*\.studio-rpt-btn\{[\s\S]*?<\/style>\s*/g, () => {
    changes.push('report-style-removed');
    return '';
  });
  html = html.replace(/<script>\s*\(function\(\)\{\s*var FORM='https:\/\/docs\.google\.com\/forms[\s\S]*?\}\)\(\);\s*<\/script>\s*/g, () => {
    changes.push('report-snippet-removed');
    return '';
  });
  html = html.replace(/<!-- PAGE-REPORT v3[\s\S]*?-->\s*/g, () => {
    changes.push('report-spec-comment-removed');
    return '';
  });
  html = html.replace(/<style>\s*#studio-rpt-foot\{[\s\S]*?<\/style>\s*/g, () => {
    changes.push('report-foot-style-removed');
    return '';
  });
  html = html.replace(/<script>\s*\(function\(\)\{\s*var SURFACE='MEDICINE', TITLE='MEDICINE';[\s\S]*?\}\)\(\);\s*<\/script>\s*/g, () => {
    changes.push('report-foot-removed');
    return '';
  });
  html = html.replace(/<script>\s*\/\* Medicine-guide report chips[\s\S]*?<\/script>\s*/g, () => {
    changes.push('report-chip-shimmed');
    return '<script>\n'
      + '/* App build: detail-id stamp for the elements add-on. The site\n'
      + '   version of this helper rendered a Report / Request chip into\n'
      + '   the detail body; the app build keeps only the "which detail\n'
      + '   is open" signal (standalone-transform note 8). */\n'
      + 'function __medDetailId(id){\n'
      + '  var db = document.getElementById(\'detailBody\'); if(!db) return;\n'
      + '  db.setAttribute(\'data-med-id\', String(id));\n'
      + '}\n'
      + '</script>\n';
  });
  // 9. Memo print cut (see header note 9): print CSS, the button,
  // its label assignment, its click handler, and the memoPrint
  // dictionary entry. Share stays.
  html = html.replace(/@media print\{[^\n]*pm45[^\n]*\n/g, () => {
    changes.push('memo-print-css-removed');
    return '';
  });
  html = html.replace(/<button type="button" class="cta" id="memoPrint45">[^<]*<\/button>\s*/g, () => {
    changes.push('memo-print-btn-removed');
    return '';
  });
  html = html.replace(/[ \t]*var bp = \$\("memoPrint45"\); if\(bp\) bp\.textContent = m45\("memoPrint"\);\n/g, () => {
    changes.push('memo-print-label-removed');
    return '';
  });
  html = html.replace(/[ \t]*var mp = \$\("memoPrint45"\); if\(mp\) mp\.addEventListener\("click", function\(\)\{ document\.body\.classList\.add\("pm45"\); window\.print\(\); setTimeout\(function\(\)\{ document\.body\.classList\.remove\("pm45"\); \}, 500\); \}\);\n/g, () => {
    changes.push('memo-print-handler-removed');
    return '';
  });
  html = html.replace(/"memoPrint":\{[^}]*\},/g, () => {
    changes.push('memo-print-dict-removed');
    return '';
  });
  // 11. PWA link tags (see header note 11).
  html = html.replace(/<link rel="(?:manifest|apple-touch-icon|icon)"[^>]*>\s*/g, () => {
    changes.push('pwa-link-removed');
    return '';
  });
  // 12. Emergency-card hint wording (see header note 12). Both
  // copies (guide home UI45 dictionary, emergency.html S dictionary)
  // carry the identical object; replace the whole value in all 10
  // languages.
  const ECHINT_APP = '"ecHint":{'
    + '"ja":"このカードはアプリの中に保存されているので、通信がなくてもいつでも開けます。",'
    + '"en":"This card is stored inside the app, so it opens anytime — even without a connection.",'
    + '"ko":"이 카드는 앱 안에 저장되어 있어, 인터넷 연결이 없어도 언제든지 열 수 있습니다.",'
    + '"es":"Esta tarjeta está guardada dentro de la aplicación, así que se abre en cualquier momento, incluso sin conexión.",'
    + '"fr":"Cette carte est enregistrée dans l\'application : elle s\'ouvre à tout moment, même sans connexion.",'
    + '"zh":"此卡片保存在应用内，因此即使没有网络连接，也能随时打开。",'
    + '"zht":"此卡片保存在應用程式內，因此即使沒有網路連線，也能隨時開啟。",'
    + '"pt":"Este cartão está salvo dentro do aplicativo, então abre a qualquer momento, mesmo sem conexão.",'
    + '"de":"Diese Karte ist in der App gespeichert und lässt sich daher jederzeit öffnen – auch ohne Verbindung.",'
    + '"it":"Questa scheda è salvata all\'interno dell\'app, quindi si apre in qualsiasi momento, anche senza connessione."'
    + '}';
  html = html.replace(/"ecHint":\{[^}]*\}/g, () => {
    changes.push('echint-app-wording');
    return ECHINT_APP;
  });
  // 13. Emergency-card link target (see header note 13).
  html = html.replace(/(href="emergency\.html\?cc=' \+ encodeURIComponent\(COUNTRY\) \+ '") target="_blank" rel="noopener"/g, (m, p1) => {
    changes.push('emergency-link-target-removed');
    return p1;
  });
  // 14. Pull-to-refresh wording (see header note 14): rewrite the
  // label pairs inside the PTR block only (from the indicator div to
  // the closing snippet marker). Behaviour is untouched.
  const PTR_PAIRS = [
    ["ja:['引っぱって更新','はなすと更新']", "ja:['引っぱって再読み込み','はなすと再読み込み']"],
    ["en:['Pull to refresh','Release to refresh']", "en:['Pull to reload','Release to reload']"],
    ["ko:['당겨서 새로고침','놓으면 새로고침']", "ko:['당겨서 다시 불러오기','놓으면 다시 불러오기']"],
    ["es:['Tira para actualizar','Suelta para actualizar']", "es:['Tira para recargar','Suelta para recargar']"],
    ["fr:['Tirez pour actualiser','Relâchez pour actualiser']", "fr:['Tirez pour recharger','Relâchez pour recharger']"],
    ["zh:['下拉刷新','松开刷新']", "zh:['下拉重新加载','松开重新加载']"],
    ["zht:['下拉刷新','放開刷新']", "zht:['下拉重新載入','放開重新載入']"],
    ["pt:['Puxe para atualizar','Solte para atualizar']", "pt:['Puxe para recarregar','Solte para recarregar']"],
    ["de:['Ziehen zum Aktualisieren','Loslassen zum Aktualisieren']", "de:['Ziehen zum Neuladen','Loslassen zum Neuladen']"],
    ["it:['Tira per aggiornare','Rilascia per aggiornare']", "it:['Tira per ricaricare','Rilascia per ricaricare']"],
  ];
  const ptrStart = html.indexOf('<div id="ptr-ind"');
  const ptrEnd = ptrStart >= 0 ? html.indexOf('<!-- /PTR-SNIPPET', ptrStart) : -1;
  if (ptrStart >= 0 && ptrEnd > ptrStart) {
    let seg = html.slice(ptrStart, ptrEnd);
    let n = 0;
    seg = seg.replace(/<div id="ptr-ind" aria-hidden="true">引っぱって更新<\/div>/, () => {
      n++;
      return '<div id="ptr-ind" aria-hidden="true">引っぱって再読み込み</div>';
    });
    for (const [from, to] of PTR_PAIRS) {
      if (seg.includes(from)) { seg = seg.split(from).join(to); n++; }
    }
    if (n) {
      html = html.slice(0, ptrStart) + seg + html.slice(ptrEnd);
      changes.push('ptr-reload-wording');
    }
  }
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
  // "Use as an app" guide component: dropped unconditionally (see
  // header note 7). It lives outside medicine-guide/ (www/shared/),
  // so it is handled here rather than in transformHtml.
  const aiPath = path.join(wwwDir, 'shared', 'app-install.js');
  if (fs.existsSync(aiPath)) { fs.unlinkSync(aiPath); report.appInstallRemoved = true; }
  // PAGE-REPORT rewiring in the guide's JS files (see header note 8):
  // the chip carried the current detail's id for elements-addon.js,
  // so the removal replaces the chip with an equivalent data-med-id
  // stamp in each renderer, and currentId() is rewired to read it.
  // Exact-match replacements: site drift fails loudly, never silently.
  const jsEdits = [];
  function editJs(rel, fn) {
    const p = path.join(wwwDir, rel);
    if (!fs.existsSync(p)) throw new Error('expected bundle file missing: ' + rel);
    const before = fs.readFileSync(p, 'utf8');
    const after = fn(before, rel);
    if (after !== before) { fs.writeFileSync(p, after); jsEdits.push(rel); }
  }
  editJs(path.join('medicine-guide', 'famous-src.js'), (src, rel) => {
    const from = "if(window.__STUDIO_REPORT_BTN__) h += '<div class=\"studio-rpt-wrap\">' + window.__STUDIO_REPORT_BTN__('MEDICINE', 'famous-' + e.id, L2(e.name)) + '</div>';";
    const to = "h += '<span hidden data-med-id=\"famous-' + e.id + '\"></span>';";
    if (!src.includes(from)) throw new Error('famous-src report chip line not found in ' + rel);
    return src.split(from).join(to);
  });
  editJs(path.join('medicine-guide', 'core-data.js'), (src, rel) => {
    let out = src;
    for (const [from, to] of [
      ['__rptMed(g.id, L(g.name));', '__medDetailId(g.id);'],
      ['__rptMed(x.id, xName(x));', '__medDetailId(x.id);'],
    ]) {
      if (!out.includes(from)) throw new Error('core-data report call not found in ' + rel + ': ' + from);
      out = out.split(from).join(to);
    }
    return out;
  });
  editJs(path.join('medicine-guide', 'elements-addon.js'), (src, rel) => {
    const re = /function currentId\(\) \{[\s\S]*?return null;\s*\}/;
    if (!re.test(src)) throw new Error('elements-addon currentId() not found in ' + rel);
    const replacement = 'function currentId() {\n'
      + '    /* App build: the report chip that used to carry the current\n'
      + '       detail id is cut (standalone-transform note 8). The id is\n'
      + '       stamped as data-med-id instead — on #detailBody itself for\n'
      + '       ingredient / formula details (__medDetailId), on a hidden\n'
      + '       marker inside it for famous details. */\n'
      + '    var db = document.getElementById(\'detailBody\');\n'
      + '    if (!db) return null;\n'
      + '    var raw = null;\n'
      + '    var marker = db.querySelector(\'[data-med-id]\');\n'
      + '    if (marker) raw = marker.getAttribute(\'data-med-id\');\n'
      + '    if (!raw) raw = db.getAttribute(\'data-med-id\');\n'
      + '    if (!raw) return null;\n'
      + '    return raw.indexOf(\'famous-\') === 0 ? raw.slice(7) : raw;\n'
      + '  }';
    let out = src.replace(re, () => replacement);
    // The file header still describes the site-side mechanism; keep
    // the app copy's documentation honest.
    const headerFrom = "reads the ingredient id from the host's own report button\n   (data-rpt \"MEDICINE | <id> | <title>\") — a unique ID anchor.";
    const headerTo = 'reads the ingredient id from the data-med-id stamp\n   the app build places on (or inside) #detailBody — a unique ID anchor.\n   (Site builds read it from the host\'s report button instead.)';
    if (!out.includes(headerFrom)) throw new Error('elements-addon header note not found in ' + rel);
    out = out.split(headerFrom).join(headerTo);
    return out;
  });
  report.jsEdits = jsEdits;
  // Web icon-picker dead files (see header note 10): dropped from
  // the tree on every build.
  const WEB_ICON_DEAD = ['icon-picker.js', 'manifest-b.webmanifest', 'manifest-c.webmanifest',
    'icon-192-b.png', 'icon-192-c.png', 'icon-512-b.png', 'icon-512-c.png'];
  report.webIconFilesRemoved = [];
  for (const name of WEB_ICON_DEAD) {
    const p = path.join(guideDir, name);
    if (fs.existsSync(p)) { fs.unlinkSync(p); report.webIconFilesRemoved.push(name); }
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
  // "Use as an app" guide scan over EVERY text file in the www tree
  // (see header note 7): the cut is only complete if neither the
  // component, its include/mount wiring, nor any of its lai-*
  // classes/ids survive anywhere the app ships. The patterns are
  // component-specific; the generic phrase ホーム画面に追加 appears
  // in unrelated copy and is deliberately NOT scanned for.
  const AI_PATTERNS = ['LayerAppInstall', 'app-install', 'lai-'];
  const aiOffenders = [];
  for (const file of walk(wwwDir, [])) {
    if (!/\.(html?|js|css|json)$/i.test(file)) continue;
    const text = fs.readFileSync(file, 'utf8');
    const hits = AI_PATTERNS.filter(p => text.includes(p));
    if (hits.length) aiOffenders.push({ file: path.relative(wwwDir, file), patterns: hits });
  }
  report.appInstallOffenders = aiOffenders;
  if (aiOffenders.length) {
    throw new Error('app-install guide remnants survive the transform: ' + JSON.stringify(aiOffenders));
  }
  // Web-premise audit scan (see header notes 8, 9, 10, 11, 12, 14):
  // none of the removed wiring may survive anywhere the app ships.
  // (Prose mentions in two site comments — the X-2 footer note's
  // "#studio-rpt-foot" — are inert documentation, not wiring, and
  // are deliberately not patterns here.)
  const WP_PATTERNS = ['__STUDIO_REPORT', '__rptMed', 'docs.google.com/forms',
    'studio-rpt-btn', 'studio-rpt-wrap', 'memoPrint', 'window.print', 'pm45',
    'manifest-b.webmanifest', 'manifest-c.webmanifest',
    'rel="manifest"', 'rel="apple-touch-icon"',
    'ブックマークやホーム画面に追加しておくと', 'Bookmark it or add it to your home screen',
    '引っぱって更新', 'はなすと更新', 'Pull to refresh', 'Release to refresh'];
  const wpOffenders = [];
  for (const file of walk(wwwDir, [])) {
    if (!/\.(html?|js|css|json)$/i.test(file)) continue;
    const text = fs.readFileSync(file, 'utf8');
    const hits = WP_PATTERNS.filter(p => text.includes(p));
    if (hits.length) wpOffenders.push({ file: path.relative(wwwDir, file), patterns: hits });
  }
  report.webPremiseOffenders = wpOffenders;
  if (wpOffenders.length) {
    throw new Error('web-premise remnants survive the transform: ' + JSON.stringify(wpOffenders));
  }
  // Positive checks: the replacements must actually have landed,
  // the dead files must be gone, and the features that stay (PTR
  // gesture, emergency card) must still be present.
  const homeHtml = fs.readFileSync(path.join(guideDir, 'index.html'), 'utf8');
  const emergHtml = fs.readFileSync(path.join(guideDir, 'emergency.html'), 'utf8');
  const wpChecks = {
    detailIdShimInHome: homeHtml.includes('function __medDetailId(id)'),
    detailIdCallInCoreData: fs.readFileSync(path.join(guideDir, 'core-data.js'), 'utf8').includes('__medDetailId('),
    detailIdMarkerInFamous: fs.readFileSync(path.join(guideDir, 'famous-src.js'), 'utf8').includes('data-med-id="famous-'),
    detailIdReadInElements: fs.readFileSync(path.join(guideDir, 'elements-addon.js'), 'utf8').includes("querySelector('[data-med-id]')"),
    ecHintAppInHome: homeHtml.includes('このカードはアプリの中に保存されているので'),
    ecHintAppInEmergency: emergHtml.includes('このカードはアプリの中に保存されているので'),
    emergencyLinkKept: homeHtml.includes('emergCardBtn'),
    emergencyTargetDropped: !/emergency\.html\?cc=' \+ encodeURIComponent\(COUNTRY\) \+ '" target=/.test(homeHtml),
    ptrKept: homeHtml.includes('id="ptr-ind"') && homeHtml.includes('function hardReload()'),
    ptrReloadWording: homeHtml.includes('引っぱって再読み込み') && homeHtml.includes("en:['Pull to reload','Release to reload']"),
    webIconDeadFilesGone: WEB_ICON_DEAD.every(name => !fs.existsSync(path.join(guideDir, name))),
  };
  report.webPremiseChecks = wpChecks;
  const wpFailed = Object.keys(wpChecks).filter(k => !wpChecks[k]);
  if (wpFailed.length) {
    throw new Error('web-premise positive checks failed: ' + wpFailed.join(', '));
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
