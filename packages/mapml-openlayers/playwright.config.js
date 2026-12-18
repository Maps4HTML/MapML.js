import { defineConfig, devices } from '@playwright/test';

/**
 * Playwright e2e config. Specs live under `test/` and drive demo/fixture
 * pages served by the Vite dev server (reused if already running on 5173).
 * Chromium-only for now; add Firefox/WebKit when parity is meaningful.
 */
export default defineConfig({
  testDir: 'test',
  testMatch: /.*\.test\.js$/,
  testIgnore: '**/unit/**',
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL: 'http://localhost:5173',
    trace: 'retain-on-failure'
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] }
    }
  ],
  webServer: {
    command: 'npm run dev -- --port=5173 --strictPort',
    url: 'http://localhost:5173/demo/',
    reuseExistingServer: !process.env.CI,
    stdout: 'ignore',
    stderr: 'pipe',
    timeout: 60_000
  }
});
