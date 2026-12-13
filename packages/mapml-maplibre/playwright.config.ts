import { defineConfig, devices } from '@playwright/test';

/**
 * Playwright config for MapML-MapLibre smoke tests.
 *
 * - `tests/` holds renderer-level smoke specs (load demo, assert canvas, assert
 *   tile requests, assert control behaviour).
 * - Vite dev server is reused if already running on port 5174 (MapML-OpenLayers'
 *   uses 5173), otherwise
 *   Playwright starts it for the duration of the run.
 * - Chromium-only for now; add Firefox/WebKit when feature parity is meaningful.
 */
export default defineConfig({
  testDir: 'tests',
  testMatch: /.*\.spec\.ts$/,
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL: 'http://localhost:5174',
    trace: 'retain-on-failure'
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] }
    }
  ],
  webServer: {
    command: 'npm run dev -- --port=5174 --strictPort',
    url: 'http://localhost:5174/demo/',
    reuseExistingServer: !process.env.CI,
    stdout: 'ignore',
    stderr: 'pipe',
    timeout: 60_000
  }
});
