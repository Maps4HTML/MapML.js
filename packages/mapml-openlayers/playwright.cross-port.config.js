// Cross-port suite: MapML.js's own e2e specs + fixtures, run against the
// OpenLayers implementation to surface real porting differences. Deliberately
// mirrors MapML.js's playwright.config.js (no `projects`, same timeout) so
// screenshot snapshot filenames and browser defaults line up with the upstream
// baselines committed under `*.test.js-snapshots/`.
//
// `*-leaflet.test.js` specs assert Leaflet internals and can never pass here.
import { defineConfig } from '@playwright/test';

export default defineConfig({
  timeout: 30000,
  testDir: './cross-port-test/e2e',
  testMatch: /.*\.test\.js$/,
  testIgnore: '**/*-leaflet.test.js',
  reporter: 'list',
  webServer: {
    command: 'npm run dev -- --port=5173 --strictPort',
    url: 'http://localhost:5173/demo/',
    reuseExistingServer: !process.env.CI,
    stdout: 'ignore',
    stderr: 'pipe',
    timeout: 60_000
  },
  use: {
    headless: true,
    browserName: 'chromium',
    baseURL: 'http://localhost:5173/',
    ignoreHTTPSErrors: true
  }
});
