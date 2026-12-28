/*
 * data-update.js — over-the-air DATA updates for the MEDICINE
 * (お薬ガイド) Capacitor app. App-side only: tools/inject-data-update.cjs
 * copies this file into the bundled www/medicine-guide/ and loads it
 * from the <head> of every guide page, right after native-shell.js
 * and before any page script. The live website never references it.
 *
 * Purpose (2026-12-27, owner-approved): adding or correcting guide
 * INFORMATION must not need an app rebuild or a review round. The
 * publisher side (tools/publish-data-update.cjs) drops a data
 * manifest + data files onto the existing GitHub Pages site under
 * medicine-data/; this module notices, downloads, verifies and
 * applies them. Code is never updated this way — only data files
 * (the JSON stores the app modules fetch, and the assignment-style
 * JS data stores the site code lazy-loads). Program files
 * (core-data.js and every renderer/UI script) stay bundled-only.
 *
 * Asset extension (2026-12-27, owner-approved): the same manifest
 * also carries the guide's ASSET files — content, never code or
 * design property. The authoritative set is defined in
 * tools/asset-manifest.cjs: the body-viewer data stores under
 * body3d-assets/ (minus the fullscreen-guard program), the atlas
 * data stores and slice/mask images under atlas-assets/ (minus the
 * spring/layer-stack programs), and the content photographs under
 * assets/ (minus the hero artwork). Assets are keyed by their
 * guide-relative path, downloaded only when their hash changed,
 * and stored next to the data files in the same version directory.
 * Binary assets (WebP) travel as bytes end to end — arrayBuffer
 * download, sha256 over the raw bytes, base64 Filesystem write —
 * never through the text path. Fonts, app icons and the hero image
 * are design property and stay bundled-only.
 *
 * How the update reaches the existing read paths (no second data
 * pipeline — the site code keeps reading exactly what it reads
 * today):
 *   1. fetch() — data-foundation.js / safety-info.js /
 *      disclaimer.js fetch sibling JSON (data-version.json,
 *      record-meta.json, pop-structured.json, safety-info.json,
 *      disclaimer.json). A thin wrapper serves the verified updated
 *      copy from the app data directory for those names when an
 *      update is active, and falls through to the bundled file on
 *      any error.
 *   2. Dynamic <script> loads — core-data.js ensureExtra() and the
 *      xtr/xstr loader in index.html create script elements and set
 *      .src to a relative data filename; the body viewer does the
 *      same with 'body3d-assets/…' paths. The src setter is patched
 *      so a known updated file (matched by guide-relative path)
 *      resolves to the downloaded copy (via
 *      Capacitor.convertFileSrc) instead of the bundled one.
 *   3. Static <script src> data tags (map3d-ids.js, gap-data.js,
 *      body3d-search-data.js, plus the asset stores
 *      atlas-assets/atlas-data.js, atlas-assets/atlas-extra-names.js
 *      and body3d-assets/body3d-panel-data.js) — the assemble-time
 *      injector rewrites those tags into
 *      MedicineDataUpdate.writeScript(path) calls, which
 *      document.write() the updated URL when an update is active
 *      and the bundled relative path otherwise.
 *   4. Images — content photographs and atlas slices/masks are
 *      referenced by guide-relative path ('assets/pic-….webp',
 *      'atlas-assets/slices/01.webp', …), assigned either through
 *      the img src property (atlas layer-stack, JS-driven loads) or
 *      through innerHTML markup (guide renderers). The src setter
 *      is patched like the script one, and a MutationObserver
 *      rewrites the src attribute of parser/innerHTML-created
 *      images whose path names an updated asset. An image the
 *      observer reaches too late simply shows the bundled copy —
 *      correct content, one view behind, never broken.
 *
 * Safety contract:
 *   - Every downloaded file is sha256-verified (and byte-count
 *     verified) against the signed-by-construction manifest before
 *     anything is applied. The state pointer flips only after ALL
 *     files of the new version verify — application is atomic.
 *   - Offline / fetch failure / hash mismatch: nothing changes, the
 *     bundled data keeps serving. The guide is fully offline-capable
 *     exactly as before.
 *   - At startup the active update is re-checked (manifest copy
 *     parses, version matches, every file present). If it is broken,
 *     the state rolls back to the previous version, or to the
 *     bundled data when there is none.
 *   - Storage stays bounded: at most two version directories are
 *     kept (active + previous). Promotion deletes the version that
 *     falls off, and a startup sweep removes any other orphaned
 *     version directory (e.g. one left by a crashed download), so
 *     replaced assets never accumulate on the device.
 *   - The manifest format IS the C2 data-version.json shape
 *     ({dataVersion, datasets: [{file, bytes, sha256}]}), so the
 *     version the data-foundation About section displays (it fetches
 *     data-version.json, which this module serves from the update)
 *     always reflects the data actually in use.
 *
 * Outside the native app (plain browser, or the Filesystem plugin
 * missing) the module is inert: no patches change behaviour and the
 * bundled files serve as usual.
 */
(function () {
  'use strict';

  var REMOTE_BASE = 'https://christopher-studio.github.io/medicine-data/';
  var MANIFEST_URL = REMOTE_BASE + 'data-version.json';
  var LS_KEY = 'med-data-update-v1';
  var STORE_DIR = 'medicine-data-updates';
  var CHECK_INTERVAL_MS = 12 * 60 * 60 * 1000; // 12h between manifest checks
  var AUTO_CHECK_DELAY_MS = 3000;

  // ---------------------------------------------------------------- utils
  function noop() {}
  function nowMs() { return Date.now(); }

  function compareVersions(a, b) {
    var pa = String(a || '0').split('.'), pb = String(b || '0').split('.');
    for (var i = 0; i < Math.max(pa.length, pb.length); i++) {
      var na = parseInt(pa[i], 10) || 0, nb = parseInt(pb[i], 10) || 0;
      if (na !== nb) return na < nb ? -1 : 1;
    }
    return 0;
  }

  function utf8Bytes(text) {
    if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(text);
    var s = unescape(encodeURIComponent(text)), out = new Uint8Array(s.length);
    for (var i = 0; i < s.length; i++) out[i] = s.charCodeAt(i) & 0xff;
    return out;
  }

  // ------------------------------------------------------- sha256 (fallback)
  // Pure-JS SHA-256 over a Uint8Array, used only when WebCrypto is
  // unavailable (non-secure contexts). Verified against Node's crypto
  // in tools/test-data-update.cjs.
  var SHA256_K = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
  ];
  function sha256BytesJs(bytes) {
    var H = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
    var len = bytes.length;
    var total = (((len + 9 + 63) >> 6) << 6);
    var buf = new Uint8Array(total);
    buf.set(bytes);
    buf[len] = 0x80;
    var dv = new DataView(buf.buffer);
    var bitLen = len * 8;
    dv.setUint32(total - 4, bitLen >>> 0);
    dv.setUint32(total - 8, Math.floor(bitLen / 4294967296));
    var w = new Int32Array(64);
    function rotr(x, n) { return (x >>> n) | (x << (32 - n)); }
    for (var off = 0; off < total; off += 64) {
      var t;
      for (t = 0; t < 16; t++) w[t] = dv.getInt32(off + t * 4);
      for (t = 16; t < 64; t++) {
        var s0 = rotr(w[t - 15], 7) ^ rotr(w[t - 15], 18) ^ (w[t - 15] >>> 3);
        var s1 = rotr(w[t - 2], 17) ^ rotr(w[t - 2], 19) ^ (w[t - 2] >>> 10);
        w[t] = (w[t - 16] + s0 + w[t - 7] + s1) | 0;
      }
      var a = H[0], b = H[1], c = H[2], d = H[3], e = H[4], f = H[5], g = H[6], h = H[7];
      for (t = 0; t < 64; t++) {
        var S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
        var ch = (e & f) ^ (~e & g);
        var t1 = (h + S1 + ch + SHA256_K[t] + w[t]) | 0;
        var S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
        var maj = (a & b) ^ (a & c) ^ (b & c);
        var t2 = (S0 + maj) | 0;
        h = g; g = f; f = e; e = (d + t1) | 0;
        d = c; c = b; b = a; a = (t1 + t2) | 0;
      }
      H[0] = (H[0] + a) | 0; H[1] = (H[1] + b) | 0; H[2] = (H[2] + c) | 0; H[3] = (H[3] + d) | 0;
      H[4] = (H[4] + e) | 0; H[5] = (H[5] + f) | 0; H[6] = (H[6] + g) | 0; H[7] = (H[7] + h) | 0;
    }
    var hex = '';
    for (var i = 0; i < 8; i++) {
      var s = (H[i] >>> 0).toString(16);
      while (s.length < 8) s = '0' + s;
      hex += s;
    }
    return hex;
  }

  function bufToHex(buf) {
    var u8 = new Uint8Array(buf), hex = '';
    for (var i = 0; i < u8.length; i++) {
      var s = u8[i].toString(16);
      if (s.length < 2) s = '0' + s;
      hex += s;
    }
    return hex;
  }

  // sha256 over raw bytes (data files go through here as UTF-8 text,
  // binary assets as their exact bytes — one verification path).
  function sha256OfBytes(u8) {
    var subtle = (typeof crypto !== 'undefined' && crypto.subtle && crypto.subtle.digest) ? crypto.subtle : null;
    if (subtle) {
      return subtle.digest('SHA-256', u8).then(bufToHex)
        .catch(function () { return sha256BytesJs(u8); });
    }
    return Promise.resolve(sha256BytesJs(u8));
  }

  function sha256Hex(text) {
    return sha256OfBytes(utf8Bytes(text));
  }

  // ------------------------------------------------------- binary coding
  // The Filesystem plugin's writeFile takes base64 for binary data;
  // downloads arrive as arrayBuffer. Conversions are chunked so a
  // multi-MB asset never blows the call stack via apply().
  function bytesToBase64(u8) {
    if (typeof btoa === 'undefined') throw new Error('base64 unavailable');
    var out = '', CHUNK = 0x8000;
    for (var i = 0; i < u8.length; i += CHUNK) {
      out += String.fromCharCode.apply(null, u8.subarray(i, Math.min(i + CHUNK, u8.length)));
    }
    return btoa(out);
  }
  function base64ToBytes(b64) {
    if (typeof atob === 'undefined') throw new Error('base64 unavailable');
    var bin = atob(b64), out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i) & 0xff;
    return out;
  }

  // Binary assets travel as bytes, never through the text path:
  // a WebP pushed through UTF-8 text handling would be corrupted.
  function isBinaryPath(p) {
    return /\.(webp|png|jpe?g|gif|avif)$/i.test(p);
  }

  // ---------------------------------------------------------------- state
  // { active: {version, appliedAt, files:{relpath:{path,url,sha256,
  //   bytes,binary}}}|null, previous: same|null, lastCheck: ms,
  //   lastError: string|null }
  var state = { active: null, previous: null, lastCheck: 0, lastError: null };
  function loadState() {
    try {
      var raw = window.localStorage.getItem(LS_KEY);
      if (!raw) return;
      var parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        state.active = parsed.active || null;
        state.previous = parsed.previous || null;
        state.lastCheck = parsed.lastCheck || 0;
        state.lastError = parsed.lastError || null;
      }
    } catch (e) { /* corrupt state -> bundled data, by design */ }
  }
  function saveState() {
    try { window.localStorage.setItem(LS_KEY, JSON.stringify(state)); } catch (e) {}
  }
  function activeFile(name) {
    return (state.active && state.active.files && state.active.files[name]) || null;
  }
  function activeVersion() { return state.active ? state.active.version : null; }

  // ------------------------------------------------------- native bridges
  var cap = window.Capacitor || null;
  var FS = (cap && cap.Plugins && cap.Plugins.Filesystem) || null;
  var hasFS = !!(FS && typeof FS.writeFile === 'function' && typeof FS.readFile === 'function');
  function convertFileSrc(path) {
    if (cap && typeof cap.convertFileSrc === 'function') {
      try { return cap.convertFileSrc(path); } catch (e) { return null; }
    }
    return null;
  }
  function fsStat(path) { return FS.stat({ path: path, directory: 'DATA' }); }
  function fsReadText(path) {
    return FS.readFile({ path: path, directory: 'DATA', encoding: 'utf8' })
      .then(function (r) { return typeof r.data === 'string' ? r.data : ''; });
  }
  function fsWriteText(path, text) {
    return FS.writeFile({ path: path, data: text, directory: 'DATA', encoding: 'utf8', recursive: true });
  }
  function fsWriteBinary(path, base64) {
    // No encoding field: the plugin treats the data as base64.
    return FS.writeFile({ path: path, data: base64, directory: 'DATA', recursive: true });
  }
  function fsReadBase64(path) {
    // No encoding field: the plugin returns the file as base64.
    return FS.readFile({ path: path, directory: 'DATA' })
      .then(function (r) { return typeof r.data === 'string' ? r.data : ''; });
  }
  function fsDeleteDir(path) {
    if (!FS.rmdir) return Promise.resolve();
    return FS.rmdir({ path: path, directory: 'DATA', recursive: true }).catch(noop);
  }
  function fsServingUrl(path) {
    if (!FS.getUri) return Promise.resolve(convertFileSrc(path));
    return FS.getUri({ path: path, directory: 'DATA' })
      .then(function (r) { return convertFileSrc(r.uri) || convertFileSrc(path); })
      .catch(function () { return convertFileSrc(path); });
  }

  // Capture the untouched fetch before wrapping; bundled reads and all
  // remote downloads go through it so the wrapper can never recurse.
  var nativeFetch = (typeof window.fetch === 'function') ? window.fetch.bind(window) : null;

  // -------------------------------------------- bundled manifest (C2 base)
  var bundledPromise = null;
  function bundledManifest() {
    if (!bundledPromise) {
      bundledPromise = (nativeFetch
        ? nativeFetch('data-version.json', { credentials: 'same-origin' })
            .then(function (r) { return r.ok ? r.json() : null; })
            .catch(function () { return null; })
        : Promise.resolve(null));
    }
    return bundledPromise;
  }
  function bundledVersion() {
    return bundledManifest().then(function (m) { return m ? m.dataVersion : null; });
  }
  function bundledHash(rel) {
    return bundledManifest().then(function (m) {
      if (!m || !Array.isArray(m.datasets)) return null;
      for (var i = 0; i < m.datasets.length; i++) {
        if (m.datasets[i].file === 'medicine-guide/' + rel) return m.datasets[i].sha256;
      }
      return null;
    });
  }

  // ------------------------------------------------------- path matching
  // Files are keyed by their guide-relative path ('ing.js',
  // 'body3d-assets/body3d-data-bone.js', 'assets/pic-acne.webp').
  // Only plain relative references are ever rewritten: absolute URLs
  // (including the capacitor:// serving URLs of already-updated
  // files), www-root-absolute paths ('/native-shell.js') and
  // parent-relative loads ('../shared/...') keep the bundled path.
  // The active-file map is the real gate; this only normalizes.
  function relPathFromUrl(u) {
    if (!u) return null;
    u = String(u);
    if (u.indexOf('://') >= 0) return null;
    var clean = u.split('#')[0].split('?')[0];
    try { clean = decodeURIComponent(clean); } catch (e) { /* keep raw */ }
    if (clean.charAt(0) === '/') return null;
    var parts = clean.split('/'), out = [];
    for (var i = 0; i < parts.length; i++) {
      var seg = parts[i];
      if (seg === '' || seg === '.') continue;
      if (seg === '..') return null;
      out.push(seg);
    }
    if (!out.length) return null;
    var base = out[out.length - 1];
    if (!base || base.indexOf('.') < 0) return null;
    return out.join('/');
  }

  // ------------------------------------------------------------- patches
  var jsonTextCache = {}; // relpath -> Promise<string>
  function serveUpdatedJson(rel, originalInput, originalInit) {
    var entry = activeFile(rel);
    if (!entry || !hasFS) return nativeFetch(originalInput, originalInit);
    if (!jsonTextCache[rel]) {
      jsonTextCache[rel] = fsReadText(entry.path).then(function (text) {
        return sha256Hex(text).then(function (hex) {
          if (entry.sha256 && hex !== entry.sha256) throw new Error('hash drift: ' + rel);
          return text;
        });
      });
      // A failed serve must not poison the cache for the session.
      jsonTextCache[rel].catch(function () { delete jsonTextCache[rel]; });
    }
    return jsonTextCache[rel].then(function (text) {
      return new Response(text, {
        status: 200,
        headers: { 'Content-Type': 'application/json; charset=utf-8' },
      });
    }).catch(function () { return nativeFetch(originalInput, originalInit); });
  }

  function installFetchPatch() {
    if (!nativeFetch || typeof window === 'undefined') return;
    window.fetch = function (input, init) {
      try {
        var url = (typeof input === 'string') ? input : (input && input.url) || '';
        var rel = relPathFromUrl(url);
        if (rel && /\.json$/i.test(rel) && activeFile(rel)) {
          return serveUpdatedJson(rel, input, init);
        }
      } catch (e) { /* fall through to the native fetch */ }
      return nativeFetch(input, init);
    };
  }

  function installScriptPatch() {
    var proto = window.HTMLScriptElement && window.HTMLScriptElement.prototype;
    if (!proto) return;
    var desc = Object.getOwnPropertyDescriptor(proto, 'src');
    if (!desc || typeof desc.set !== 'function' || typeof desc.get !== 'function') return;
    Object.defineProperty(proto, 'src', {
      configurable: true,
      enumerable: desc.enumerable,
      get: desc.get,
      set: function (value) {
        try {
          var rel = relPathFromUrl(value);
          var entry = rel ? activeFile(rel) : null;
          if (entry && /\.js$/i.test(rel) && entry.url) {
            desc.set.call(this, entry.url);
            return;
          }
        } catch (e) { /* fall through to the original value */ }
        desc.set.call(this, value);
      },
    });
  }

  // Images: two seams, because the guide references assets both ways.
  //  - JS-driven loads assign the src PROPERTY ('assets/zoom-….webp'
  //    built by renderers, atlas layer-stack probes) — the patched
  //    setter resolves an updated asset to its downloaded copy.
  //  - Parser/innerHTML-created <img src="…"> tags bypass the setter,
  //    so a MutationObserver rewrites the src ATTRIBUTE of any image
  //    whose relative path names an updated asset. The rewrite makes
  //    the attribute the serving URL; relPathFromUrl refuses absolute
  //    URLs, so the observer can never loop on its own rewrite.
  function installImagePatch() {
    var proto = window.HTMLImageElement && window.HTMLImageElement.prototype;
    if (proto) {
      var desc = Object.getOwnPropertyDescriptor(proto, 'src');
      if (desc && typeof desc.set === 'function' && typeof desc.get === 'function') {
        Object.defineProperty(proto, 'src', {
          configurable: true,
          enumerable: desc.enumerable,
          get: desc.get,
          set: function (value) {
            try {
              var rel = relPathFromUrl(value);
              var entry = rel ? activeFile(rel) : null;
              if (entry && entry.url && isBinaryPath(rel)) {
                desc.set.call(this, entry.url);
                return;
              }
            } catch (e) { /* fall through to the original value */ }
            desc.set.call(this, value);
          },
        });
      }
    }
    if (typeof MutationObserver === 'undefined' || typeof document === 'undefined' || !document) return;
    function rewriteImg(img) {
      try {
        if (!img || typeof img.getAttribute !== 'function') return;
        var attr = img.getAttribute('src');
        if (!attr) return;
        var rel = relPathFromUrl(attr);
        if (!rel) return;
        var entry = activeFile(rel);
        if (entry && entry.url && attr !== entry.url) img.setAttribute('src', entry.url);
      } catch (e) { /* a missed rewrite just shows the bundled image */ }
    }
    function scanNode(node) {
      if (!node || node.nodeType !== 1) return;
      if (node.tagName === 'IMG') rewriteImg(node);
      if (typeof node.querySelectorAll === 'function') {
        var imgs = node.querySelectorAll('img');
        for (var i = 0; i < imgs.length; i++) rewriteImg(imgs[i]);
      }
    }
    try {
      var observer = new MutationObserver(function (records) {
        for (var i = 0; i < records.length; i++) {
          var rec = records[i];
          if (rec.type === 'attributes') {
            if (rec.target && rec.target.tagName === 'IMG') rewriteImg(rec.target);
          } else if (rec.addedNodes) {
            for (var j = 0; j < rec.addedNodes.length; j++) scanNode(rec.addedNodes[j]);
          }
        }
      });
      observer.observe(document, {
        childList: true, subtree: true, attributes: true, attributeFilter: ['src'],
      });
    } catch (e) { /* observer unavailable: property seam still applies */ }
  }

  // Called by the assemble-time-rewritten static data tags during the
  // initial parse. document.write keeps them parser-blocking and in
  // order, exactly like the original <script src> tags. The argument
  // is the guide-relative path ('map3d-ids.js',
  // 'atlas-assets/atlas-data.js', …).
  function writeScript(rel) {
    var entry = activeFile(rel);
    var src = (entry && entry.url) ? entry.url : rel;
    document.write('<script src="' + src + '"><\/script>');
    return true;
  }

  // ------------------------------------------------- integrity & rollback
  function verifyActive() {
    var active = state.active;
    if (!active) return Promise.resolve(true);
    if (!hasFS) return Promise.resolve(true); // cannot verify; patches stay inert without URLs
    var dir = STORE_DIR + '/v' + active.version;
    return fsReadText(dir + '/data-version.json').then(function (text) {
      var manifest = JSON.parse(text);
      if (!manifest || manifest.dataVersion !== active.version) throw new Error('manifest version mismatch');
      var names = Object.keys(active.files || {});
      var chain = Promise.resolve();
      names.forEach(function (name) {
        chain = chain.then(function () { return fsStat(active.files[name].path); });
      });
      return chain.then(function () {
        // Refresh serving URLs (the app container path can change
        // across reinstalls; the stored URL is only a cache).
        var refresh = Promise.resolve();
        names.forEach(function (name) {
          refresh = refresh.then(function () {
            return fsServingUrl(active.files[name].path).then(function (url) {
              if (url) active.files[name].url = url;
            });
          });
        });
        return refresh.then(function () { saveState(); return true; });
      });
    }).catch(function () { return false; });
  }

  function rollback() {
    var dropped = state.active;
    state.active = state.previous || null;
    state.previous = null;
    jsonTextCache = {};
    saveState();
    if (dropped && hasFS) fsDeleteDir(STORE_DIR + '/v' + dropped.version);
    return state.active;
  }

  // Storage hygiene: only the active and previous version
  // directories may exist. Anything else under the store (a partial
  // directory left by a crashed download, a version that fell off
  // both slots) is deleted, so replaced assets — potentially
  // ~170 MB of body-viewer data per version — never accumulate.
  function sweepStore() {
    if (!hasFS || !FS.readdir) return Promise.resolve();
    var keep = {};
    if (state.active) keep['v' + state.active.version] = true;
    if (state.previous) keep['v' + state.previous.version] = true;
    return FS.readdir({ path: STORE_DIR, directory: 'DATA' }).then(function (r) {
      var entries = (r && r.files) || [];
      var chain = Promise.resolve();
      entries.forEach(function (f) {
        var name = (typeof f === 'string') ? f : (f && f.name);
        var type = (f && typeof f === 'object' && f.type) || 'directory';
        if (!name || type !== 'directory') return;
        if (name.charAt(0) !== 'v' || keep[name]) return;
        chain = chain.then(function () { return fsDeleteDir(STORE_DIR + '/' + name); });
      });
      return chain;
    }).catch(noop);
  }

  // ------------------------------------------------------------ updating
  var checkInFlight = null;
  function checkForUpdate(force) {
    if (checkInFlight) return checkInFlight;
    if (!hasFS || !nativeFetch) return Promise.resolve('unavailable');
    if (!force && state.lastCheck && (nowMs() - state.lastCheck) < CHECK_INTERVAL_MS) {
      return Promise.resolve('throttled');
    }
    checkInFlight = runCheck().then(function (result) {
      checkInFlight = null;
      return result;
    }, function () {
      checkInFlight = null;
      return 'failed';
    });
    return checkInFlight;
  }

  function runCheck() {
    state.lastCheck = nowMs();
    saveState();
    return nativeFetch(MANIFEST_URL, { cache: 'no-store' })
      .then(function (r) { return r.ok ? r.text() : Promise.reject(new Error('manifest http ' + r.status)); })
      .then(function (manifestText) {
        var manifest = JSON.parse(manifestText);
        if (!manifest || !manifest.dataVersion || !Array.isArray(manifest.datasets)) {
          throw new Error('manifest shape');
        }
        return bundledVersion().then(function (bVer) {
          var baseVersion = activeVersion() || bVer || '0.0.0';
          if (compareVersions(manifest.dataVersion, baseVersion) <= 0) {
            state.lastError = null;
            saveState();
            return 'current';
          }
          return downloadAndPromote(manifest, manifestText);
        });
      })
      .catch(function (err) {
        state.lastError = String(err && err.message || err);
        saveState();
        return 'failed';
      });
  }

  function downloadAndPromote(manifest, manifestText) {
    var version = manifest.dataVersion;
    var dir = STORE_DIR + '/v' + version;
    var wanted = [];
    manifest.datasets.forEach(function (d) {
      if (!d || typeof d.file !== 'string') return;
      if (d.file.indexOf('medicine-guide/') !== 0) return;
      var name = d.file.slice('medicine-guide/'.length);
      if (!name) return;
      var segs = name.split('/');
      for (var i = 0; i < segs.length; i++) {
        if (segs[i] === '' || segs[i] === '..' || segs[i] === '.') return;
      }
      wanted.push({
        name: name, sha256: d.sha256, bytes: d.bytes,
        url: REMOTE_BASE + d.file, binary: isBinaryPath(name),
      });
    });
    if (!wanted.length) return Promise.resolve('failed');

    // Fetch one wanted file, or carry it over from the active copy.
    // Returns {w, text} for text files, {w, buf} for fresh binary
    // downloads, {w, b64} for carried-over binary, or null when the
    // bundled copy already matches the manifest (nothing to store).
    function obtain(w) {
      var active = activeFile(w.name);
      if (active && active.sha256 === w.sha256) {
        // Unchanged files are carried over from the active copy
        // instead of being downloaded again, in their own encoding.
        if (w.binary) {
          return fsReadBase64(active.path).then(function (b64) { return { w: w, b64: b64 }; });
        }
        return fsReadText(active.path).then(function (text) { return { w: w, text: text }; });
      }
      return bundledHash(w.name).then(function (bHash) {
        if (bHash && bHash === w.sha256) return null; // bundled copy already current
        if (w.binary) {
          return nativeFetch(w.url, { cache: 'no-store' })
            .then(function (r) { return r.ok ? r.arrayBuffer() : Promise.reject(new Error('download http ' + r.status + ' ' + w.name)); })
            .then(function (buf) { return { w: w, buf: new Uint8Array(buf) }; });
        }
        return nativeFetch(w.url, { cache: 'no-store' })
          .then(function (r) { return r.ok ? r.text() : Promise.reject(new Error('download http ' + r.status + ' ' + w.name)); })
          .then(function (text) { return { w: w, text: text }; });
      });
    }

    // Verify one obtained file and write it into the new version
    // directory. Any mismatch throws, which aborts the promotion
    // before the state pointer moves (atomicity).
    function store(got) {
      if (!got) return null;
      var w = got.w;
      var path = dir + '/' + w.name;
      function finish() {
        return fsServingUrl(path).then(function (url) {
          files[w.name] = {
            path: path, url: url, sha256: w.sha256, bytes: w.bytes,
            binary: w.binary ? 1 : 0,
          };
        });
      }
      if (got.buf) { // fresh binary download: verify the raw bytes
        return sha256OfBytes(got.buf).then(function (hex) {
          if (hex !== w.sha256) throw new Error('hash mismatch: ' + w.name);
          if (typeof w.bytes === 'number' && got.buf.length !== w.bytes) {
            throw new Error('byte count mismatch: ' + w.name);
          }
          return fsWriteBinary(path, bytesToBase64(got.buf));
        }).then(finish);
      }
      if (typeof got.b64 === 'string') { // carried-over binary: re-verify
        var u8 = base64ToBytes(got.b64);
        return sha256OfBytes(u8).then(function (hex) {
          if (hex !== w.sha256) throw new Error('hash mismatch (carry-over): ' + w.name);
          if (typeof w.bytes === 'number' && u8.length !== w.bytes) {
            throw new Error('byte count mismatch (carry-over): ' + w.name);
          }
          return fsWriteBinary(path, got.b64);
        }).then(finish);
      }
      return sha256Hex(got.text).then(function (hex) {
        if (hex !== w.sha256) throw new Error('hash mismatch: ' + w.name);
        if (typeof w.bytes === 'number' && utf8Bytes(got.text).length !== w.bytes) {
          throw new Error('byte count mismatch: ' + w.name);
        }
        return fsWriteText(path, got.text);
      }).then(finish);
    }

    // Start from a clean version directory; the state pointer still
    // names the old version, so a half-written directory is inert.
    var files = {};
    return fsDeleteDir(dir).then(function () {
      var chain = Promise.resolve();
      wanted.forEach(function (w) {
        chain = chain.then(function () { return obtain(w); }).then(store);
      });
      return chain.then(function () {
        // The manifest itself rides along as the update's
        // data-version.json, so the C2 display (which fetches it)
        // reports the version actually in use.
        return fsWriteText(dir + '/data-version.json', manifestText).then(function () {
          return fsServingUrl(dir + '/data-version.json');
        }).then(function (url) {
          return sha256Hex(manifestText).then(function (hex) {
            files['data-version.json'] = {
              path: dir + '/data-version.json', url: url, sha256: hex,
              bytes: utf8Bytes(manifestText).length,
            };
            var dropped = state.previous;
            state.previous = state.active;
            state.active = { version: version, appliedAt: new Date().toISOString(), files: files };
            state.lastError = null;
            jsonTextCache = {};
            saveState();
            if (dropped && dropped.version !== version) fsDeleteDir(STORE_DIR + '/v' + dropped.version);
            return 'updated';
          });
        });
      });
    }).catch(function (err) {
      // Nothing was promoted: remove the partial directory and keep
      // serving whatever was active before.
      fsDeleteDir(dir);
      throw err;
    });
  }

  // ---------------------------------------------------------------- boot
  loadState();
  installFetchPatch();
  installScriptPatch();
  installImagePatch();

  var api = {
    version: function () { return activeVersion(); },
    bundledVersion: bundledVersion,
    state: function () { return JSON.parse(JSON.stringify(state)); },
    checkNow: function () { return checkForUpdate(true); },
    rollback: rollback,
    writeScript: writeScript,
    ready: null, // Promise<boolean>: startup integrity verdict
  };
  window.MedicineDataUpdate = api;

  api.ready = verifyActive().then(function (ok) {
    if (!ok) rollback();
    return sweepStore().then(function () { return !!state.active; });
  });

  function scheduleAutoCheck() {
    setTimeout(function () {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
      checkForUpdate(false);
    }, AUTO_CHECK_DELAY_MS);
  }
  if (document.readyState === 'complete') scheduleAutoCheck();
  else window.addEventListener('load', scheduleAutoCheck);
  if (typeof window.addEventListener === 'function') {
    window.addEventListener('online', function () { checkForUpdate(false); });
  }
})();
