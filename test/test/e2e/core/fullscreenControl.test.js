// Converted for all implementations (mapml-test docs/PLAN.md). Upstream:
// MapML.js test/e2e/core/fullscreenControl.test.js. Upstream opened each page
// in one headed persistent context (slowMo 250) and found the button by
// Leaflet's control DOM; its button test was quarantined as Leaflet-only.
// Here each test loads its own page and waits for the viewers' layers (D4),
// finds the button through the contract's fullscreen-control (CONTRACT.md),
// and waits for document.fullscreenElement, which the Fullscreen API sets
// asynchronously. Upstream's scenarios run in CBMTILE on upstream's fixtures
// and again in OSMTILE (D3) on counterparts, for <mapml-viewer> and
// <map is="web-map"> alike. Added (moved in from MapML-OpenLayers
// test/fullscreen.test.js and MapML-MapLibre tests/fullscreen-control.spec.ts):
// the button's title follows the state, and the context menu item exits
// fullscreen as well as entering it. Added: the menu item's label follows the
// state, as MapML.js's setViewFullScreenInnerHTML makes it.
import { test, expect } from '@playwright/test';
import { requires, viewerNeeds } from '../../helpers/capabilities.js';
import { VIEWERS } from '../../helpers/viewer.js';

const PROJECTIONS = {
  CBMTILE: {
    'mapml-viewer': 'fullscreenControlMapmlViewer.html',
    'web-map': 'fullscreenControlWebMap.html'
  },
  OSMTILE: {
    'mapml-viewer': 'fullscreenControlMapmlViewerOSMTILE.html',
    'web-map': 'fullscreenControlWebMapOSMTILE.html'
  }
};

async function open(page, file, selector) {
  await page.goto(file, { waitUntil: 'networkidle' });
  await page.waitForLoadState('load');
  await page
    .locator(selector)
    .evaluateAll((viewers) =>
      Promise.all(viewers.map((v) => v.whenLayersReady()))
    );
}

// The id of the fullscreen element, once the Fullscreen API has settled on it.
const expectFullscreen = (page, id) =>
  expect
    .poll(() => page.evaluate(() => document.fullscreenElement?.id ?? null))
    .toBe(id);

const fullscreenButton = (page, id) =>
  page.locator(`#${id}`).getByTestId('fullscreen-control').getByRole('button');

for (const [projection, files] of Object.entries(PROJECTIONS)) {
  for (const [is, file] of Object.entries(files)) {
    const { selector } = VIEWERS[is];
    const element = is === 'web-map' ? 'map' : 'mapml-viewer';

    test.describe(
      `Playwright ${is} fullscreen tests (${projection})`,
      { tag: [`@${projection}`, `@${is}`] },
      () => {
        requires(test, projection, ...viewerNeeds(is));

        test.beforeEach(async ({ page }) => {
          await open(page, file, selector);
        });

        test(`Fullscreen button makes ${element} element the fullscreen element`, async ({
          page
        }) => {
          await fullscreenButton(page, 'map1').click();
          // the first viewer should be returned by document.fullscreenElement
          await expectFullscreen(page, 'map1');
          await fullscreenButton(page, 'map1').click();
          await expectFullscreen(page, null);
          await fullscreenButton(page, 'map2').click();
          await expectFullscreen(page, 'map2');
          // try to click the fullscreen button of the other map that is not
          // in fullscreen: it is covered by the fullscreen one
          await fullscreenButton(page, 'map1')
            .click({ timeout: 500 })
            .catch(() => {});
          // fullscreen element should not have changed
          await expectFullscreen(page, 'map2');
        });

        test(`Fullscreen button's title follows the fullscreen state`, async ({
          page
        }) => {
          const button = fullscreenButton(page, 'map1');
          await expect(button).toHaveAttribute('title', 'View fullscreen');
          await button.click();
          await expectFullscreen(page, 'map1');
          await expect(button).toHaveAttribute('title', 'Exit fullscreen');
          await button.click();
          await expectFullscreen(page, null);
          await expect(button).toHaveAttribute('title', 'View fullscreen');
        });

        test(`Context Menu Fullscreen Button makes the ${element} element fullscreen`, async ({
          page
        }) => {
          const item = page
            .locator('#map1')
            .locator('.mapml-contextmenu [data-id="fullscreen"]');
          await page.click('body > #map1');
          await page.keyboard.press('Shift+F10');
          await expect(item).toHaveText('View fullscreen (F)');
          await page.keyboard.press('F');
          await expectFullscreen(page, 'map1');
          // and the same item takes it out of fullscreen again
          await page.keyboard.press('Shift+F10');
          await expect(item).toHaveText('Exit fullscreen (F)');
          await page.keyboard.press('F');
          await expectFullscreen(page, null);
        });
      }
    );
  }
}
