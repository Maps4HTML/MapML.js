// Converted for all implementations (mapml-test docs/PLAN.md). Upstream:
// MapML.js test/e2e/core/featureIndexOverlayFocus.test.js. Upstream ran in one
// headed persistent context (slowMo 250) where each test started from the
// focus and map position the previous one left, slept after Tab, and found
// controls and menu items by their English titles and text. Here each test
// loads its own page (D4) and does what it needs to get there, in CBMTILE on
// upstream's fixture and again in OSMTILE on a counterpart (D3). Controls are
// found by their contract data-testid, menu items by data-id, and the
// feature index overlay by its contract classes (docs/CONTRACT.md). What each
// test asserts is upstream's.
import { test } from '@playwright/test';
import { requires } from '../../helpers/capabilities.js';
import { expectOverlay, move, open } from '../../helpers/featureIndex.js';

test.use({
  geolocation: { longitude: -75.705278, latitude: 45.397778 },
  permissions: ['geolocation']
});

const PROJECTIONS = {
  CBMTILE: 'featureIndexOverlay.html',
  OSMTILE: 'featureIndexOverlayOSMTILE.html'
};

for (const [projection, file] of Object.entries(PROJECTIONS)) {
  test.describe(
    `Feature Index Overlay Focus tests (${projection})`,
    { tag: `@${projection}` },
    () => {
      requires(test, projection);

      test.beforeEach(async ({ page }) => {
        await open(page, file);
      });

      test('Feature index overlay and reticle shows on focus', async ({
        page
      }) => {
        const map1 = page.locator('#map1');
        await expectOverlay(map1, false);

        await page.keyboard.press('Tab');
        await expectOverlay(map1);
      });

      // Added: static stops the map moving, not what happens on focus.
      test('Feature index overlay and reticle show on focus on a static map', async ({
        page
      }) => {
        const map1 = page.locator('#map1');
        await map1.evaluate((map) => map.setAttribute('static', ''));
        await expectOverlay(map1, false);

        await page.keyboard.press('Tab');
        await expectOverlay(map1);

        await page.keyboard.press('Shift+Tab');
        await expectOverlay(map1, false);
      });

      test('Feature index overlay and reticle show on fullscreen', async ({
        page
      }) => {
        const map1 = page.locator('#map1');
        await map1.getByTestId('fullscreen-control').click();
        await expectOverlay(map1);
      });

      test('Feature index overlay and reticle show on reload', async ({
        page
      }) => {
        const map1 = page.locator('#map1');
        await page.keyboard.press('Tab');
        await move(map1, 'ArrowRight');
        await map1.getByTestId('reload-control').click();
        await expectOverlay(map1);
      });

      test('Feature index overlay and reticle show on history-based navigation', async ({
        page
      }) => {
        const map1 = page.locator('#map1');
        const back = map1.locator('.mapml-contextmenu [data-id="back"]');
        await page.keyboard.press('Tab');
        for (const key of ['ArrowRight', 'ArrowUp', 'ArrowRight', 'ArrowLeft']) {
          await move(map1, key);
        }
        // Each Back is waited for: the map takes focus back from the closed
        // menu after it, which the next Shift+F10 needs (upstream's slowMo
        // gave it the time).
        for (let i = 0; i < 2; i++) {
          await page.keyboard.press('Shift+F10');
          await move(map1, null, () => back.click());
        }
        await expectOverlay(map1);
      });

      test('Feature index overlay and reticle show on geolocation activation, deactivation', async ({
        page
      }) => {
        const map3 = page.locator('#map3');
        const locate = map3.getByTestId('locate-control');
        await locate.click();
        await expectOverlay(map3);

        await locate.click();
        await expectOverlay(map3);
      });

      test('Feature index overlay and reticle show after following a link', async ({
        page
      }) => {
        const map3 = page.locator('#map3');
        await map3.click();
        await page.keyboard.press('Tab');
        await page.keyboard.press('Enter');
        await expectOverlay(map3);
      });
    }
  );
}
