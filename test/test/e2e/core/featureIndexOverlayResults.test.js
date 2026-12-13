// Converted for all implementations (mapml-test docs/PLAN.md). Upstream:
// MapML.js test/e2e/core/featureIndexOverlayResults.test.js. Upstream ran in
// one headed persistent context (slowMo 1000) where each test started from
// the page and map position the previous one left, slept after each key, read
// the results list through Leaflet-specific DOM paths, and found popups in
// Leaflet's popup pane (those two tests were quarantined). Here each test
// loads its own page (D4) and makes the moves it needs, waiting for each one
// to end; upstream's scenario runs in CBMTILE (upstream's fixture) and again
// in OSMTILE (D3) on featureIndexOverlayOSMTILE.html, whose expected values
// were measured on MapML.js. The results list and popups are read through the
// contract (docs/CONTRACT.md, "Feature index overlay" and "Feature popups").
// Upstream's (10, 600) page click on #map2 is a locator click near the map's
// left edge, clear of the features. What each test asserts is upstream's,
// plus (moved in from MapML-MapLibre tests/feature-index-control.spec.ts)
// that the reticle stays hidden behind a popup opened from the index.
import { test, expect } from '@playwright/test';
import { requires } from '../../helpers/capabilities.js';
import {
  OVERLAY,
  RETICLE,
  SR_ONLY,
  expectOverlay,
  move,
  open,
  results
} from '../../helpers/featureIndex.js';

const PROJECTIONS = {
  CBMTILE: {
    file: 'featureIndexOverlay.html',
    // The rows after one ArrowRight from the start.
    moved: { count: 2, first: '1 Maine' }
  },
  OSMTILE: {
    file: 'featureIndexOverlayOSMTILE.html',
    // OSMTILE zoom 3 covers a little more ground than CBMTILE zoom 2, so
    // the same pan leaves Massachusetts behind (measured on MapML.js).
    moved: { count: 1, first: '1 Maine' }
  }
};

for (const [projection, { file, moved }] of Object.entries(PROJECTIONS)) {
  test.describe(
    `Feature Index Overlay results test (${projection})`,
    { tag: `@${projection}` },
    () => {
      requires(test, projection);

      test.beforeEach(async ({ page }) => {
        await open(page, file);
      });

      // Tab into #map1 and expect its first page of results.
      async function firstPage(page) {
        const rows = results(page.locator('#map1'));
        await page.keyboard.press('Tab');
        await expect(rows).toHaveCount(8);
        return rows;
      }

      test('Feature index content is correct', async ({ page }) => {
        const rows = await firstPage(page);
        await expect(rows.nth(0)).toContainText('1 Vermont');
        await expect(rows.nth(7)).toContainText('9 More results');
      });

      test('Feature index more results are correct', async ({ page }) => {
        const rows = await firstPage(page);
        await page.keyboard.press('9');

        await expect(rows).toHaveCount(5);
        await expect(rows.nth(0)).toContainText('1 Pennsylvania');
        await expect(rows.nth(4)).toContainText('8 Previous results');
      });

      test('Feature index previous results are correct', async ({ page }) => {
        const rows = await firstPage(page);
        await page.keyboard.press('9');
        await expect(rows).toHaveCount(5);
        await page.keyboard.press('8');

        await expect(rows).toHaveCount(8);
      });

      test('Feature index content is correct on moveend', async ({ page }) => {
        const map1 = page.locator('#map1');
        const rows = await firstPage(page);
        await move(map1, 'ArrowRight');

        await expect(rows).toHaveCount(moved.count);
        await expect(rows.nth(0)).toContainText(moved.first);
      });

      test('Feature index message for "No features found", reticle still visible', async ({
        page
      }) => {
        const map1 = page.locator('#map1');
        await firstPage(page);
        await move(map1, 'ArrowRight');
        await move(map1, 'ArrowUp');

        await expectOverlay(map1);
        await expect(results(map1)).toHaveText(['No features found']);
      });

      // Focus #map2 and move until the two restaurants are under the reticle.
      // Every move re-fetches the layer's restaurants, and until they arrive
      // the list can still name the features the move cleared, which number
      // keys can't open; upstream's slowMo gave them time to, so each move
      // waits for its fetch, and for the response to be drawn.
      async function restaurants(page, first = '1 Hareg Cafe & Variety') {
        const map2 = page.locator('#map2');
        await map2.click({ position: { x: 10, y: 100 } });
        for (const key of ['ArrowRight', 'Control+ArrowUp']) {
          const fetched = page.waitForResponse(/\/restaurants\//);
          await move(map2, key);
          await (await fetched).finished();
          await page.evaluate(async () => {
            for (let i = 0; i < 2; i++) {
              await new Promise((resolve) => requestAnimationFrame(resolve));
            }
          });
        }
        await expect(results(map2).nth(0)).toContainText(first);
        return map2;
      }

      // The open popup's content: the visible one, as a closed popup may
      // stay in the DOM.
      const popups = (viewer) =>
        viewer.locator('.mapml-popup-content').filter({ visible: true });

      test('Popup test with templated features', async ({ page }) => {
        const map2 = await restaurants(page);
        await page.keyboard.press('1');

        await expect(popups(map2)).toHaveCount(1);
        await expect(popups(map2)).toContainText('Hareg Cafe & Variety');
      });

      test('Opening another popup with index keys closes already open popup', async ({
        page
      }) => {
        const map2 = await restaurants(page);
        await page.keyboard.press('1');
        await expect(popups(map2)).toContainText('Hareg Cafe & Variety');
        await page.keyboard.press('2');

        await expect(popups(map2)).toHaveCount(1);
        await expect(popups(map2)).toContainText('Banditos');
        await expect(map2.locator(OVERLAY)).not.toHaveClass(SR_ONLY);
        // Added: the reticle stays hidden behind the popup.
        await expect(map2.locator(RETICLE)).toBeHidden();
      });

      // Focus is on the map itself: the viewer, not a stop inside it.
      const mapFocused = (viewer) =>
        viewer.evaluate(
          (v) =>
            document.activeElement === v &&
            !['button', 'link'].includes(
              v.shadowRoot.activeElement?.getAttribute('role')
            ) &&
            v.shadowRoot.activeElement?.tagName !== 'BUTTON'
        );

      // Added: Escape in a popup opened from the index, after another key
      // switched popups, closes it and focuses the map, where the reticle
      // shows again (CONTRACT.md "Feature popups"); moved in from
      // MapML-OpenLayers test/feature-index.test.js and MapML-MapLibre
      // tests/feature-index-control.spec.ts.
      test('Escape in a popup opened from the index focuses the map', async ({
        page
      }) => {
        const map2 = await restaurants(page);
        await page.keyboard.press('1');
        await expect(popups(map2)).toContainText('Hareg Cafe & Variety');
        await page.keyboard.press('2');
        await expect(popups(map2)).toHaveCount(1);
        await expect(popups(map2)).toContainText('Banditos');

        await page.keyboard.press('Escape');
        await expect(popups(map2)).toHaveCount(0);
        await expect.poll(() => mapFocused(map2)).toBe(true);
        await expectOverlay(map2);
      });

      // Added: the number key of a feature without a popup (a linked one)
      // closes the open popup and focuses that feature, behind which the
      // reticle stays hidden (MapML.js FeatureIndexOverlay._onKeyDown);
      // moved in from MapML-OpenLayers test/feature-index.test.js and
      // MapML-MapLibre tests/feature-index-control.spec.ts. The linked
      // feature is added at the map centre.
      test('The key of a feature without a popup closes the open popup and focuses it', async ({
        page
      }) => {
        await page.locator('#map2').evaluate(async (v) => {
          const { topLeft, bottomRight } = v.extent;
          const lon =
            +v.lon +
            (80 * (bottomRight.gcrs.horizontal - topLeft.gcrs.horizontal)) /
              v.clientWidth;
          const lat =
            +v.lat +
            (16 * (topLeft.gcrs.vertical - bottomRight.gcrs.vertical)) /
              v.clientHeight;
          const layer = document.createElement('map-layer');
          layer.setAttribute('label', 'Linked');
          layer.setAttribute('checked', '');
          layer.innerHTML = `<map-meta name="projection" content="${v.projection}"></map-meta>
            <map-feature>
              <map-featurecaption>Linked place</map-featurecaption>
              <map-geometry cs="gcrs"><map-a href="https://example.com/">
                <map-point><map-coordinates>${lon} ${lat}</map-coordinates></map-point>
              </map-a></map-geometry>
            </map-feature>`;
          v.appendChild(layer);
          await layer.whenReady();
        });
        const map2 = await restaurants(page, '1 Linked place');
        const row = results(map2).filter({ hasText: 'Linked place' });
        await expect(row).toHaveCount(1);
        const key = (await row.locator('kbd').textContent()).trim();
        const popupKey = (
          await results(map2)
            .filter({ hasText: 'Hareg Cafe & Variety' })
            .locator('kbd')
            .textContent()
        ).trim();

        await page.keyboard.press(popupKey);
        await expect(popups(map2)).toContainText('Hareg Cafe & Variety');
        await page.keyboard.press(key);
        await expect(popups(map2)).toHaveCount(0);
        await expect(
          map2.getByRole('link', { name: 'Linked place' })
        ).toBeFocused();
        await expect(map2.locator(RETICLE)).toBeHidden();
      });

      // Added: the list follows a move made by script, not only one made
      // with the keyboard or pointer; moved in from MapML-MapLibre
      // tests/feature-index-control.spec.ts.
      test('The results follow a zoomTo() made by script', async ({ page }) => {
        const map1 = page.locator('#map1');
        const rows = await firstPage(page);
        const zoomTo = (lat, lon) =>
          move(map1, null, () =>
            map1.evaluate((v, [lat, lon]) => v.zoomTo(lat, lon, 2), [lat, lon])
          );

        await zoomTo(45.5, -40); // the Atlantic
        await expect(rows).toHaveText(['No features found']);
        await zoomTo(45.505204, -75.2202344);
        await expect(rows).toHaveCount(8);
        await expect(rows.nth(0)).toContainText('1 Vermont');
      });

      // Added: after a press and drag on the map, with focus outside the
      // viewer before, the number keys work: the press focuses the map
      // (Leaflet focuses its container); moved in from MapML-OpenLayers
      // test/feature-index.test.js.
      test('After a mouse drag on the map, a number key opens a popup', async ({
        page
      }) => {
        const map1 = page.locator('#map1');
        const box = await map1.boundingBox();
        const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
        await move(map1, null, async () => {
          await page.mouse.move(x, y);
          await page.mouse.down();
          await page.mouse.move(x + 10, y + 10);
          await page.mouse.move(x + 20, y + 20);
          await page.mouse.up();
        });
        await page.keyboard.press('1');
        await expect(popups(map1)).toHaveCount(1);
      });
    }
  );
}
