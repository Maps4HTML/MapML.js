// Converted for all implementations (mapml-test docs/PLAN.md). Upstream:
// MapML.js test/e2e/core/focusControls.test.js. Upstream opened the page in a
// persistent context and slept a second for it to load. Here each test loads
// its own page and waits for the viewers' layers (D4), in CBMTILE on
// upstream's fixture and again in OSMTILE on a counterpart,
// focusControlsOSMTILE.html, whose query returns
// data/tiles/osmtile/query-feature.mapml (D3). The query popup and its
// closing are read through the contract (CONTRACT.md, "Feature popups").
// Added (moved in from MapML-MapLibre tests/map-feature.spec.ts): the same
// button in an inline feature's popup, on a second viewer in each fixture.
import { test, expect } from '@playwright/test';
import { requires } from '../../helpers/capabilities.js';

const PROJECTIONS = {
  CBMTILE: 'focusControls.html',
  OSMTILE: 'focusControlsOSMTILE.html'
};

async function open(page, file) {
  await page.route(/^https:\/\//, (route) => route.abort());
  await page.goto(file, { waitUntil: 'networkidle' });
  await page.waitForLoadState('load');
  await page
    .locator('mapml-viewer')
    .evaluateAll((viewers) =>
      Promise.all(viewers.map((v) => v.whenLayersReady()))
    );
}

const popups = (viewer) =>
  viewer.locator('.mapml-popup-content').filter({ visible: true });

for (const [projection, file] of Object.entries(PROJECTIONS)) {
  test.describe(
    `Playwright Keyboard Navigation + Query Layer Tests (${projection})`,
    { tag: `@${projection}` },
    () => {
      requires(test, projection);

      test.beforeEach(async ({ page }) => {
        await open(page, file);
      });

      test('Focus Controls button after query focuses the zoom in control', async ({
        page
      }) => {
        const viewer = page.getByTestId('viewer');
        await viewer.click();
        await expect(popups(viewer)).toHaveCount(1);
        // A query response's properties are shown in a sandboxed iframe.
        await expect(
          popups(viewer)
            .locator('iframe')
            .contentFrame()
            .getByRole('heading', { name: 'Test' })
        ).toBeVisible();
        await viewer.getByTitle('Focus Controls').click();
        await expect(viewer.getByTitle('Zoom in')).toBeFocused();
        await expect(popups(viewer)).toHaveCount(0);
      });

      test('Focus Controls button in a feature popup focuses the zoom in control', async ({
        page
      }) => {
        const viewer = page.getByTestId('inline-viewer');
        await viewer.click();
        await expect(popups(viewer)).toHaveCount(1);
        await expect(
          popups(viewer).getByRole('heading', { name: 'Inline' })
        ).toBeVisible();
        await viewer.getByTitle('Focus Controls').click();
        await expect(viewer.getByTitle('Zoom in')).toBeFocused();
        await expect(popups(viewer)).toHaveCount(0);
      });
    }
  );
}
