# お薬ガイド (Medicine Guide) — iOS app

Standalone iOS app for the STUDIO **MEDICINE** room (お薬ガイド).
Capacitor 7 bundle build, following the same pipeline as the STUDIO
app: this repo does **not** contain the web assets. At build time the
workflow checks out the website repository
(`christopher-studio/christopher-studio.github.io`) at the commit
pinned in `bundle/bundle-meta.json` and assembles `www/` from it with
`tools/assemble.cjs`, verifying every file's byte size against
`bundle/bundle-files.json` (490 files). Site drift fails the build
loudly instead of silently shipping a stale bundle.

App-side layers applied at assemble time (the live website is never
modified):

- **Standalone transform** — cross-room links and portal returns are
  rewired to the guide home; Google Fonts is replaced with bundled
  OFL fonts (`bundle/additions/fonts/`).
- **Bundle additions** — the dual-language core (`studio-dual.js/.css`)
  and `shared/landing.js`, which the room loads from outside
  `medicine-guide/` on the website.
- **Native shell** (`native/native-shell.js`) — Service Worker kill
  switch, live-origin media fallback, localStorage mirroring via
  @capacitor/preferences.
- **Data foundation** (PLAN §6 step 1) — `data-version.json` (data
  version + per-dataset sha256), `record-meta.json` (per-record
  verification level and last-verified date), `pop-structured.json`
  (population info structured into pregnancy / lactation / child /
  elderly), displayed by `native/data-foundation.js`.

Identifiers: appId `io.github.christopherstudio.medicine`, iOS 16.0+,
free, Medical category. No dosage **calculation** is implemented
anywhere (App Review Guideline 1.4.2) — doses are reference display
only.

Build: unsigned CI on `macos-15` + Xcode 26.x (see
`.github/workflows/ios-build.yml`). Signing / TestFlight come after
the STUDIO pipeline has passed them once.
