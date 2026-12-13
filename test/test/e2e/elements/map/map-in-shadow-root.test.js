// Converted for all implementations (mapml-test docs/PLAN.md). Upstream:
// MapML.js test/e2e/elements/map/map-in-shadow-root.test.js.
//
// The fullscreen button and the map menu's Fullscreen item make the viewer
// itself the fullscreen element, and take it out again, also when the
// viewer is inside another element's shadow root (docs/CONTRACT.md,
// "Fullscreen"). There document.fullscreenElement is the shadow host, so
// which viewer is fullscreen is read as upstream meant it, by :fullscreen
// (upstream: M.Util.getClosest(m._map.getContainer(), ':fullscreen'), a
// Leaflet-only read that quarantined three of its four tests). Upstream ran
// in one headed persistent context with slowMo; here each test loads its own
// page and waits for the viewers' layers (D4), in CBMTILE on upstream's
// fixture and in OSMTILE on a counterpart (D3), and finds the button through
// the contract's fullscreen-control. Added, as in
// elements/mapml-viewer/mapml-viewer-in-shadow-root.test.js (moved in there
// from MapML-OpenLayers test/fullscreen.test.js): in a shadow root, the
// button's title and the menu item's label follow the state, so the viewer
// can leave fullscreen.
import { test, expect } from '@playwright/test';
import { requires } from '../../../helpers/capabilities.js';

const PROJECTIONS = {
  CBMTILE: 'map-in-shadow-root.html',
  OSMTILE: 'map-in-shadow-rootOSMTILE.html'
};

const VIEWER = 'map[is="web-map"]';

async function open(page, file) {
  await page.goto(file, { waitUntil: 'networkidle' });
  await page.waitForLoadState('load');
  // the locator finds the viewers in the shadow root as well
  await page
    .locator(VIEWER)
    .evaluateAll((viewers) =>
      Promise.all(viewers.map((v) => v.whenLayersReady()))
    );
}

// The ids of the viewers that are fullscreen, in the document and in
// <host-element>'s shadow root, once the Fullscreen API has settled.
const expectFullscreen = (page, ...ids) =>
  expect
    .poll(() =>
      page.evaluate((selector) => {
        const host = document.querySelector('host-element').shadowRoot;
        return [
          ...host.querySelectorAll(selector),
          ...document.querySelectorAll(selector)
        ]
          .filter((v) => v.matches(':fullscreen'))
          .map((v) => v.id);
      }, VIEWER)
    )
    .toEqual(ids);

const expectFullscreenElement = (page, id) =>
  expect
    .poll(() => page.evaluate(() => document.fullscreenElement?.id ?? null))
    .toBe(id);

const fullscreenButton = (page, id) =>
  page.getByTestId(id).getByTestId('fullscreen-control').getByRole('button');

const menuItem = (page, id) =>
  page.getByTestId(id).locator('.mapml-contextmenu [data-id="fullscreen"]');

for (const [projection, file] of Object.entries(PROJECTIONS)) {
  test.describe(
    `Playwright map[is=web-map] fullscreen tests (${projection})`,
    { tag: [`@${projection}`, '@web-map'] },
    () => {
      test.beforeEach(async ({ page }) => {
        requires(test, projection, 'web-map');
        await open(page, file);
      });

      test('Fullscreen button makes shadow DOM map[is=web-map] element the fullscreen element', async ({
        page
      }) => {
        const fullscreenButton1 = fullscreenButton(page, 'map1');
        await expect(fullscreenButton1).toHaveAttribute(
          'title',
          'View fullscreen'
        );
        await fullscreenButton1.click();
        // the first viewer is fullscreen (document.fullscreenElement is its
        // shadow host)
        await expectFullscreen(page, 'map1');
        await expect(fullscreenButton1).toHaveAttribute(
          'title',
          'Exit fullscreen'
        );
        await fullscreenButton1.click();
        await expectFullscreen(page);
        await expect(fullscreenButton1).toHaveAttribute(
          'title',
          'View fullscreen'
        );

        // do the same with second map / element
        const fullscreenButton2 = fullscreenButton(page, 'map2');
        await fullscreenButton2.click();
        await expectFullscreen(page, 'map2');
        // try to click the fullscreen button of the other map that is not
        // in fullscreen: it is covered by the fullscreen one
        await fullscreenButton1.click({ timeout: 500 }).catch(() => {});
        // fullscreen element should not have changed
        await expectFullscreen(page, 'map2');
        await fullscreenButton2.click(); // exit fullscreen
        await expectFullscreen(page);
      });

      test('Context Menu Fullscreen Button makes shadow DOM map[is=web-map] element fullscreen', async ({
        page
      }) => {
        const map2 = page.getByTestId('map2');
        await map2.click();
        await page.keyboard.press('Shift+F10');
        await expect(menuItem(page, 'map2')).toHaveText('View fullscreen (F)');
        await page.keyboard.press('F');
        await expectFullscreen(page, 'map2');
        await map2.click();
        await page.keyboard.press('Shift+F10');
        await expect(menuItem(page, 'map2')).toHaveText('Exit fullscreen (F)');
        await page.keyboard.press('F'); // exit fullscreen
        await expectFullscreen(page);
      });

      test('Fullscreen button makes light DOM map[is=web-map] element the fullscreen element', async ({
        page
      }) => {
        const fullscreenButton3 = fullscreenButton(page, 'map3');
        await fullscreenButton3.click();
        await expectFullscreenElement(page, 'map3');
        await expectFullscreen(page, 'map3');

        // try to click the fullscreen button of the other map that is not
        // in fullscreen: it is covered by the fullscreen one
        await fullscreenButton(page, 'map2')
          .click({ timeout: 500 })
          .catch(() => {});
        // fullscreen element should not have changed
        await expectFullscreenElement(page, 'map3');
        await fullscreenButton3.click(); // exit fullscreen
        await expectFullscreenElement(page, null);
      });

      test('Context Menu Fullscreen Button light DOM map[is=web-map] element fullscreen', async ({
        page
      }) => {
        const map3 = page.getByTestId('map3');
        await map3.click();
        await page.keyboard.press('Shift+F10');
        await page.keyboard.press('F');
        await expectFullscreenElement(page, 'map3');
        await map3.click();
        await page.keyboard.press('Shift+F10');
        await page.keyboard.press('F'); // exit fullscreen
        await expectFullscreenElement(page, null);
      });
    }
  );
}
