// Converted for all implementations (mapml-test docs/PLAN.md). Upstream:
// MapML.js test/e2e/core/reticle.test.js. Upstream ran in one headed
// persistent context (slowMo 500) where each test started from the focus and
// map position the previous one left, slept after each arrow key, and read
// the crosshair's computed display through Leaflet's DOM (div > div). Here
// each test loads its own page (D4) and does what it needs to get there,
// waiting for each move; in CBMTILE on upstream's fixture and again in
// OSMTILE on a counterpart (D3). The crosshair is found by its contract class
// and judged by visibility (docs/CONTRACT.md, "Query crosshair"). What each
// test asserts is upstream's.
import { test, expect } from '@playwright/test';
import { requires } from '../../helpers/capabilities.js';
import { move, open } from '../../helpers/featureIndex.js';

const PROJECTIONS = {
  CBMTILE: 'reticle.html',
  OSMTILE: 'reticleOSMTILE.html'
};

const CROSSHAIR = '.mapml-crosshair';

// Answer the Fire layer's GetFeatureInfo (registered after the beforeEach's
// abort, so it wins) and record each request's query string.
async function stubQuery(page) {
  const queries = [];
  await page.route(/GetFeatureInfo/, (route) => {
    queries.push(new URL(route.request().url()).searchParams);
    return route.fulfill({
      status: 200,
      contentType: 'text/html',
      body: '<p>Fire danger: low</p>'
    });
  });
  return queries;
}

// The visible popup's query response.
function queryResponse(page) {
  return page
    .locator('.mapml-popup-content')
    .filter({ visible: true })
    .locator('iframe')
    .contentFrame()
    .locator('body');
}

for (const [projection, file] of Object.entries(PROJECTIONS)) {
  test.describe(
    `Crosshair Reticle Tests (${projection})`,
    { tag: `@${projection}` },
    () => {
      requires(test, projection);

      test.beforeEach(async ({ page }) => {
        // The Fire layer's WMS tiles and query (CBMTILE) are remote; none
        // of the tests needs them.
        await page.route(/^https:\/\//, (route) => route.abort());
        await open(page, file);
      });

      test('Crosshair hidden onload, shows on focus', async ({ page }) => {
        const crosshair = page.locator(CROSSHAIR);
        await expect(crosshair).toBeHidden();
        await page.keyboard.press('Tab');
        await expect(crosshair).toBeVisible();

        // Added (in place of MapML-MapLibre tests/crosshair.spec.ts's check
        // that the crosshair is mounted beside the canvas): it marks the
        // map centre, to within the viewer's border.
        const map = await page.locator('mapml-viewer').boundingBox();
        const mark = await crosshair.boundingBox();
        expect(
          Math.abs(mark.x + mark.width / 2 - (map.x + map.width / 2))
        ).toBeLessThanOrEqual(3);
        expect(
          Math.abs(mark.y + mark.height / 2 - (map.y + map.height / 2))
        ).toBeLessThanOrEqual(3);
      });

      test('Crosshair remains on map move with arrow keys', async ({
        page
      }) => {
        const viewer = page.locator('mapml-viewer');
        const crosshair = page.locator(CROSSHAIR);
        await page.keyboard.press('Tab');
        for (const key of ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']) {
          await move(viewer, key);
        }
        await expect(crosshair).toBeVisible();
      });

      test('Crosshair shows on esc but hidden on tab out', async ({ page }) => {
        const viewer = page.locator('mapml-viewer');
        const crosshair = page.locator(CROSSHAIR);
        await page.keyboard.press('Tab');
        await move(viewer, 'ArrowUp');
        await page.keyboard.press('Escape');
        await expect(crosshair).toBeVisible();

        await page.click('body');
        await page.keyboard.press('Tab');
        await move(viewer, 'ArrowUp');
        await page.keyboard.press('Tab');
        await expect(crosshair).toBeHidden();
      });

      test('Crosshair hidden when queryable layer is unselected, shows on reselect', async ({
        page
      }) => {
        const viewer = page.locator('mapml-viewer');
        const crosshair = page.locator(CROSSHAIR);
        const layer = page.locator('#query');
        await page.keyboard.press('Tab');
        await move(viewer, 'ArrowUp');
        await layer.evaluate((l) => l.removeAttribute('checked'));
        await expect(crosshair).toBeHidden();

        await layer.evaluate((l) => l.setAttribute('checked', ''));
        await expect(crosshair).toBeVisible();
      });

      // Added (moved in from MapML-MapLibre tests/crosshair.spec.ts): the
      // query extent, rather than its layer, unchecked and checked again.
      test('Crosshair hidden when the query extent is unselected, shows on reselect', async ({
        page
      }) => {
        const viewer = page.locator('mapml-viewer');
        const crosshair = page.locator(CROSSHAIR);
        const extent = page.locator('#query > map-extent');
        await page.keyboard.press('Tab');
        await move(viewer, 'ArrowUp');
        await expect(crosshair).toBeVisible();
        await extent.evaluate((e) => e.removeAttribute('checked'));
        await expect(crosshair).toBeHidden();

        await extent.evaluate((e) => e.setAttribute('checked', ''));
        await expect(crosshair).toBeVisible();
      });

      // Added: focus that a mouse press didn't cause, here a feature's
      // blur() returning focus to the map, shows the crosshair as a key
      // does; a mouse press doesn't.
      test('Crosshair shows when a script focuses the map, not on a mouse press', async ({
        page
      }) => {
        const viewer = page.locator('mapml-viewer');
        const crosshair = page.locator(CROSSHAIR);
        const feature = page.locator('map-feature').first();
        const box = await viewer.boundingBox();
        await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
        await expect(viewer).toBeFocused();
        await expect(crosshair).toBeHidden();

        await feature.evaluate((f) => f.focus());
        await expect(crosshair).toBeHidden();
        await feature.evaluate((f) => f.blur());
        await expect(crosshair).toBeVisible();
      });

      // Added (moved in from MapML-MapLibre tests/crosshair.spec.ts): Space
      // and Enter query the map where the crosshair is, the map centre, and
      // Space doesn't scroll the page.
      for (const key of ['Space', 'Enter']) {
        test(`${key} queries the map at the crosshair`, async ({ page }) => {
          const queries = await stubQuery(page);
          await page.evaluate(() => {
            const spacer = document.createElement('div');
            spacer.style.height = '3000px';
            document.body.appendChild(spacer);
          });
          await page.keyboard.press('Tab');
          await expect(page.locator(CROSSHAIR)).toBeVisible();
          await page.keyboard.press(key);

          await expect(queryResponse(page)).toHaveText('Fire danger: low');
          expect(queries).toHaveLength(1);
          expect(queries[0].get('i')).toBe('250');
          expect(queries[0].get('j')).toBe('250');
          expect(await page.evaluate(() => window.scrollY)).toBe(0);
        });
      }

      // Added (moved in from MapML-MapLibre tests/crosshair.spec.ts): with no
      // queryable layer, neither key queries.
      test('Space and Enter do not query without a queryable layer', async ({
        page
      }) => {
        const queries = await stubQuery(page);
        await page.locator('#query').evaluate((l) => (l.checked = false));
        await page.keyboard.press('Tab');
        await page.keyboard.press('Space');
        await page.keyboard.press('Enter');
        await page.waitForTimeout(500);
        expect(queries).toHaveLength(0);
      });

      // Added: once the query popup is closed, the result leaves no focus
      // stop behind: with no other features to stop at (Arizona unchecked),
      // Tab from the map goes to the first control.
      for (const close of ['Escape', 'Enter on the close button']) {
        test(`Tab from the map goes to the controls after the query popup closes (${close})`, async ({
          page
        }) => {
          await stubQuery(page);
          await page
            .locator('map-layer[label="Arizona"]')
            .evaluate((l) => (l.checked = false));
          await page.keyboard.press('Tab');
          await page.keyboard.press('Space');
          await expect(queryResponse(page)).toHaveText('Fire danger: low');
          if (close === 'Escape') {
            await page.keyboard.press('Escape');
          } else {
            await page
              .getByRole('button', { name: 'Close popup' })
              .focus();
            await page.keyboard.press('Enter');
          }
          await expect(
            page.locator('.mapml-popup-content').filter({ visible: true })
          ).toHaveCount(0);
          await expect(page.locator(CROSSHAIR)).toBeVisible();

          await page.keyboard.press('Tab');
          await expect(page.getByTestId('zoom-in-button')).toBeFocused();
        });
      }

      // Added (moved from MapML-MapLibre tests/wms-query.spec.ts): after a
      // mouse press opened the query popup, the key that leaves it for the
      // map shows the crosshair: Escape, or Enter on "Zoom to here", which
      // also goes to the click.
      for (const leave of ['Escape', 'Enter on Zoom to here']) {
        test(`Crosshair shows on the map after a clicked query popup (${leave})`, async ({
          page
        }) => {
          const viewer = page.locator('mapml-viewer');
          const crosshair = page.locator(CROSSHAIR);
          await stubQuery(page);
          // no feature where the map is clicked
          await page
            .locator('map-layer[label="Arizona"]')
            .evaluate((l) => (l.checked = false));
          await viewer.click();
          await expect(queryResponse(page)).toHaveText('Fire danger: low');
          await expect(crosshair).toBeHidden();
          const start = await viewer.evaluate((v) => ({
            lat: +v.lat,
            lon: +v.lon,
            zoom: +v.zoom
          }));
          if (leave === 'Escape') {
            await page.keyboard.press('Escape');
          } else {
            // it goes to the click, the map's centre (to within a few px),
            // however opening the popup panned the map
            await page.getByRole('link', { name: 'Zoom to here' }).focus();
            await page.keyboard.press('Enter');
            await expect
              .poll(async () => {
                const { lat, lon, zoom } = await viewer.evaluate((v) => ({
                  lat: +v.lat,
                  lon: +v.lon,
                  zoom: +v.zoom
                }));
                return { lat, lon, zoomedIn: zoom >= start.zoom };
              })
              .toEqual({
                lat: expect.closeTo(start.lat, 0),
                lon: expect.closeTo(start.lon, 0),
                zoomedIn: true
              });
          }
          await expect(
            page.locator('.mapml-popup-content').filter({ visible: true })
          ).toHaveCount(0);
          await expect(viewer).toBeFocused();
          await expect(crosshair).toBeVisible();
        });
      }

      // Added: as in MapML.js (_popupClosed), the Enter that closes the
      // popup doesn't query the map again.
      test('Enter on the popup close button does not query again', async ({
        page
      }) => {
        const queries = await stubQuery(page);
        await page.keyboard.press('Tab');
        await page.keyboard.press('Enter');
        await expect(queryResponse(page)).toHaveText('Fire danger: low');

        const close = page.getByRole('button', { name: 'Close popup' });
        await close.focus();
        await page.keyboard.press('Enter');
        await expect(
          page.locator('.mapml-popup-content').filter({ visible: true })
        ).toHaveCount(0);
        await page.waitForTimeout(500);
        expect(queries).toHaveLength(1);
      });

      // Added (moved in from MapML-MapLibre tests/crosshair.spec.ts): a mouse
      // user doesn't need the crosshair, so pressing the mouse button on the
      // map hides it, though the map keeps focus.
      test('Crosshair hidden on a mouse press on the map', async ({ page }) => {
        const viewer = page.locator('mapml-viewer');
        const crosshair = page.locator(CROSSHAIR);
        await page.keyboard.press('Tab');
        await move(viewer, 'ArrowUp');
        await expect(crosshair).toBeVisible();

        const box = await viewer.boundingBox();
        await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
        await page.mouse.down();
        await expect(crosshair).toBeHidden();
        await page.mouse.up();
      });
    }
  );
}
