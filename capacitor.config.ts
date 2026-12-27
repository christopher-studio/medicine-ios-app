import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'io.github.christopherstudio.medicine',
  appName: 'お薬ガイド',
  webDir: 'www',
  // Bundled-assets app: no server.url. The WebView serves the snapshot in
  // www/ from inside the app package, so the guide works fully offline.
  // (A remote-URL wrapper is deliberately NOT used — see the STUDIO app
  // pipeline notes and medicine-app-2026-12-26/PLAN.md.)
  ios: {
    backgroundColor: '#EEF3F2',
    contentInset: 'never',
    preferredContentMode: 'mobile',
    limitsNavigationsToAppBoundDomains: false,
  },
  server: {
    androidScheme: 'https',
  },
  plugins: {
    SplashScreen: {
      // The bundled www/native-shell.js hides the splash once the first
      // page has loaded, so the first paint is never covered longer than
      // needed and never flashes white before it.
      launchAutoHide: false,
    },
  },
};

export default config;
