/*
 * icon-points.js — lightweight points for unlocking alternate app
 * icons (owner decision 2026-12-27: 「アイコン解放＝軽量ポイント制」).
 *
 * Rules (DECISIONS.md, MEDICINE app):
 *  - Earn ONLY from existing behaviour — no new earning features:
 *      open "今日の成分" (daily spotlight)      +5  (once per day)
 *      read a guide article to the end          +10 (once per article, ever)
 *      open a never-before-seen ingredient      +2  (once per ingredient, ever)
 *  - Daily earning cap: 50 pt/day. Repeat tapping / back-and-forth
 *    navigation cannot farm points: every award is keyed (per day,
 *    per article, per ingredient) and the cap clamps the rest.
 *  - Unlocks: watercolor = 50 pt, metal = 200 pt. The gouache
 *    primary (candidate A) is unlocked from the start. Emblem /
 *    poster stay unlocked (their integrate-or-keep decision is
 *    still open; the points system only gates what the owner named).
 *  - Points are NOT purchasable — there is no payment element at all.
 *  - Storage is on-device only (localStorage), matching the app's
 *    local-only design. Nothing is sent anywhere.
 *  - ABSOLUTE: only the icon artwork is ever locked. Medicine,
 *    safety and guide content is never gated by points.
 *
 * The module is deliberately self-hooking so it needs no edits to
 * the room's own code (core-data.js / daily-spotlight.js):
 *  - it wraps window.openDetail / window.openXDetail once they
 *    appear (first-view ingredient awards),
 *  - it binds the daily spotlight button (#dsGo) when it renders,
 *  - it watches for guide blocks (.guideblock) and awards when a
 *    sentinel at the block's end becomes fully visible (read to
 *    the end), keyed by a hash of the block's text.
 * It works in the native app bundle AND in a plain browser (the Web
 * icon picker reads the same storage), and dispatches
 * 'med-icon-points-changed' on window after every award so the
 * pickers can re-render their lock states.
 *
 * Injected by tools/inject-app-icon.cjs together with app-icon.js.
 */
(function () {
  'use strict';

  var STORAGE_KEY = 'med-icon-points-v1';
  var DAILY_CAP = 50;
  var AWARDS = { daily: 5, guide: 10, first: 2 };
  var COSTS = { gouache: 0, watercolor: 50, metal: 200, emblem: 0, poster: 0 };

  function todayKey(d) {
    d = d || new Date();
    var m = d.getMonth() + 1, day = d.getDate();
    return d.getFullYear() + '-' + (m < 10 ? '0' : '') + m + '-' + (day < 10 ? '0' : '') + day;
  }

  function load() {
    var s = null;
    try { s = JSON.parse(window.localStorage.getItem(STORAGE_KEY) || 'null'); } catch (e) {}
    if (!s || typeof s !== 'object') s = {};
    if (typeof s.total !== 'number' || !(s.total >= 0)) s.total = 0;
    if (!s.seen || typeof s.seen !== 'object') s.seen = {};       // ingredient id -> 1
    if (!s.guides || typeof s.guides !== 'object') s.guides = {}; // article hash -> 1
    if (!s.days || typeof s.days !== 'object') s.days = {};       // 'YYYY-MM-DD' -> earned that day
    if (typeof s.dailyLast !== 'string') s.dailyLast = '';        // last day the daily award was given
    return s;
  }
  function save(s) {
    try { window.localStorage.setItem(STORAGE_KEY, JSON.stringify(s)); } catch (e) {}
  }

  function earnedToday(s) {
    var v = s.days[todayKey()];
    return typeof v === 'number' ? v : 0;
  }

  /* Core award path. kind: 'daily' | 'guide' | 'first'; key: the
     article hash / ingredient id for keyed kinds. Returns the
     points actually granted (0 when keyed-out or capped). */
  function award(kind, key) {
    if (!AWARDS.hasOwnProperty(kind)) return 0;
    var s = load();
    if (kind === 'daily') {
      if (s.dailyLast === todayKey()) return 0;
    } else if (kind === 'guide') {
      if (!key || s.guides[key]) return 0;
    } else if (kind === 'first') {
      if (!key || s.seen[key]) return 0;
    }
    var room = DAILY_CAP - earnedToday(s);
    if (room <= 0) return 0;
    var pts = Math.min(AWARDS[kind], room);
    if (kind === 'daily') s.dailyLast = todayKey();
    else if (kind === 'guide') s.guides[key] = 1;
    else if (kind === 'first') s.seen[key] = 1;
    s.days[todayKey()] = earnedToday(s) + pts;
    s.total += pts;
    save(s);
    try {
      window.dispatchEvent(new CustomEvent('med-icon-points-changed', {
        detail: { total: s.total, kind: kind, key: key || null, granted: pts }
      }));
    } catch (e) {}
    return pts;
  }

  function isUnlocked(variantKey, total) {
    var cost = COSTS[variantKey];
    if (cost == null) return true;
    if (typeof total !== 'number') total = load().total;
    return total >= cost;
  }

  /* ---- hook: first-view ingredient detail (+2) ------------------ */
  function wrapDetail() {
    var wrapped = false;
    ['openDetail', 'openXDetail'].forEach(function (fn) {
      var orig = window[fn];
      if (typeof orig !== 'function' || orig.__iconPointsWrapped) return;
      var w = function (id) {
        try { if (id != null) award('first', String(id)); } catch (e) {}
        return orig.apply(this, arguments);
      };
      w.__iconPointsWrapped = true;
      window[fn] = w;
      wrapped = true;
    });
    return wrapped && typeof window.openDetail === 'function';
  }

  /* ---- hook: daily spotlight (+5, once/day) --------------------- */
  function bindDaily() {
    var btn = document.getElementById('dsGo');
    if (!btn || btn.__iconPointsBound) return !!btn;
    btn.__iconPointsBound = true;
    btn.addEventListener('click', function () { award('daily'); });
    return true;
  }

  /* ---- hook: guide article read to the end (+10, once/article) -- */
  function hashText(str) {
    var h = 5381;
    for (var i = 0; i < str.length; i++) h = ((h << 5) + h + str.charCodeAt(i)) | 0;
    return 'g' + (h >>> 0).toString(36);
  }
  /* "Read to the end" = the article's end has reached the
     viewport (or been scrolled past — a jump scroll to the bottom
     also counts as reaching the end). A sentinel div appended at
     the end of each guide block marks the end; both an
     IntersectionObserver and a scroll-position check test it, so
     fast/jump scrolling cannot skip the award. */
  var guideSentinels = []; // {el, key, done}
  var guideObserver = null;
  var guideScrollTick = false;
  function checkGuideEnds() {
    guideSentinels.forEach(function (g) {
      if (g.done) return;
      var r = g.el.getBoundingClientRect();
      if (r.height > 0 && r.bottom <= window.innerHeight + 4) {
        g.done = true;
        award('guide', g.key);
        if (guideObserver) guideObserver.unobserve(g.el);
      }
    });
  }
  function onGuideScroll() {
    if (guideScrollTick) return;
    guideScrollTick = true;
    setTimeout(function () { guideScrollTick = false; checkGuideEnds(); }, 120);
  }
  function watchGuides() {
    var blocks = document.querySelectorAll('.guideblock');
    if (!blocks.length) return;
    if (!guideObserver && 'IntersectionObserver' in window) {
      guideObserver = new IntersectionObserver(function (entries) {
        entries.forEach(function (en) { if (en.isIntersecting) checkGuideEnds(); });
      }, { threshold: 1.0 });
    }
    for (var i = 0; i < blocks.length; i++) {
      var b = blocks[i];
      if (b.__iconPointsWatched) continue;
      b.__iconPointsWatched = true;
      var sentinel = document.createElement('div');
      sentinel.setAttribute('aria-hidden', 'true');
      sentinel.style.cssText = 'height:1px;width:1px;overflow:hidden';
      b.appendChild(sentinel);
      guideSentinels.push({ el: sentinel, key: hashText((b.textContent || '').slice(0, 400)), done: false });
      if (guideObserver) guideObserver.observe(sentinel);
    }
    checkGuideEnds();
  }

  function init() {
    window.addEventListener('scroll', onGuideScroll, { passive: true });
    window.addEventListener('resize', onGuideScroll);
    var tries = 0;
    var iv = setInterval(function () {
      var doneDetail = wrapDetail();
      bindDaily();
      watchGuides();
      // Keep watching: the spotlight, detail functions and guide
      // blocks all appear asynchronously / on demand.
      if (++tries > 240) clearInterval(iv); // ~2 minutes of retries
      if (doneDetail && document.getElementById('dsGo') && tries > 20) {
        // Core hooks are live; keep a slow watch for guide blocks
        // rendered later by the symptom checker.
        clearInterval(iv);
        setInterval(watchGuides, 1500);
        setInterval(bindDaily, 1500);
      }
    }, 500);
    // Results re-render replaces guide blocks; observe DOM churn.
    if ('MutationObserver' in window && document.body) {
      var pending = false;
      new MutationObserver(function () {
        if (pending) return;
        pending = true;
        setTimeout(function () { pending = false; watchGuides(); bindDaily(); }, 300);
      }).observe(document.body, { childList: true, subtree: true });
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

  window.MedicineIconPoints = {
    storageKey: STORAGE_KEY,
    dailyCap: DAILY_CAP,
    awards: AWARDS,
    costs: COSTS,
    total: function () { return load().total; },
    earnedToday: function () { return earnedToday(load()); },
    isUnlocked: isUnlocked,
    award: award,
    _load: load
  };
})();
