// Converted for all implementations (mapml-test docs/PLAN.md). Upstream:
// MapML.js test/e2e/layers/CustomProjectionLayers.test.js.
//
// A map in a custom projection, British National Grid, defined with
// defineCustomProjection by a script that runs after the viewer has been
// parsed: its tiled <map-extent> and its <map-feature> draw in that
// projection, a feature's zoomTo() and popup work there, and
// defineCustomProjection rejects bad definitions.
//
// Upstream checked that the extent and the feature had a Leaflet layer
// (`_extentLayer`, `_featureLayer`), which isn't public. Here the extent is
// judged by the tiles it asks for, which are only the right ones if the
// map's tile matrix is BNG's, and by the map's pixels (D5), and the feature
// by where it draws. Upstream's popup test found the "Zoom to here" link by
// MapML.js's class; here it is found by its role and name in the popup
// (CONTRACT.md, "Feature popups").
//
// Upstream requested the tiles from the OS Maps API; the fixture now uses
// those tiles, for the views the tests use, from data/tiles/bng (D8).
// Upstream's tests shared one page in a persistent context; each test now
// loads its own (D4). MapML-OpenLayers' test/custom-projection.test.js
// rejection cases are moved in.
import { test, expect } from '@playwright/test';
import { requires } from '../../helpers/capabilities.js';
import {
  differingPixels,
  failedInView,
  settledMapPixels,
  trackRequests
} from '../../helpers/render.js';

const VIEWER = 'mapml-viewer';
const TILES = 'OS Roads tile map in BNG custom projection';
const LONDON = 'London';
const SIZE = 200;
// MapML-MapLibre's GPU may round a channel one level differently between
// two renders of the same thing.
const TOLERANCE = 2;

const layer = (page, label) => page.locator(`map-layer[label="${label}"]`);

async function open(page) {
  await page.goto('CustomProjectionLayers.html', { waitUntil: 'networkidle' });
  await page.waitForLoadState('load');
  await page.locator(VIEWER).evaluate((map) => map.whenLayersReady());
}

// A tile URL's { zoom, col, row }, for failedInView.
const tileOf = (url) => {
  const m = /\/tiles\/bng\/(\d+)\/c(\d+)_r(\d+)\.png$/.exec(url);
  return m && { zoom: +m[1], col: +m[2], row: +m[3] };
};

// The map's centre capture with the layer shown and with it hidden.
async function withAndWithout(page, label) {
  const shown = await settledMapPixels(page, VIEWER, SIZE);
  await layer(page, label).evaluate((l) => (l.checked = false));
  const hidden = await settledMapPixels(page, VIEWER, SIZE);
  return { shown, hidden };
}

test.describe(
  'Custom Projection Feature & Extent Tests',
  { tag: '@custom-projection' },
  () => {
    requires(test, 'custom-projection');

    test.beforeEach(async ({ page }) => {
      await page.route(/^https:\/\//, (route) => route.abort());
    });

    test('the map-extent draws its tiles in the custom projection', async ({
      page
    }) => {
      const requests = trackRequests(page);
      await open(page);
      expect(
        await page.locator(VIEWER).evaluate((v) => v.extent.projection)
      ).toBe('BNG');
      // London is in BNG's zoom-0 tile column 3, row 5 (Web Mercator's
      // would be 0/0/0).
      await expect
        .poll(() => requests.count(/\/tiles\/bng\/0\/c3_r5\.png$/))
        .toBeGreaterThan(0);
      expect(await failedInView(page, requests.failed, tileOf, VIEWER)).toEqual(
        []
      );
      // The London layer, hidden first, isn't what draws.
      await layer(page, LONDON).evaluate((l) => (l.checked = false));
      const { shown, hidden } = await withAndWithout(page, TILES);
      expect(
        (await differingPixels(page, shown, hidden, TOLERANCE)).length
      ).toBeGreaterThan(0);
    });

    test('an inline layer waits for a custom projection defined on load', async ({
      page
    }) => {
      // GeoServer's MapML preview defines its custom projection once the
      // page has loaded, writes the extent's units in upper case, and
      // offers alternates in the built-in projections.
      const requests = trackRequests(page);
      await page.goto('CustomProjectionInlineAlternate.html', {
        waitUntil: 'networkidle'
      });
      await page.waitForLoadState('load');
      const viewer = page.locator(VIEWER);
      await viewer.evaluate((map) => map.whenLayersReady());
      // MapML.js gives the projection's name in upper case.
      expect((await viewer.getAttribute('projection')).toUpperCase()).toBe(
        'MY_BNG'
      );
      expect(
        await layer(page, 'Inline layer in My_BNG').getAttribute('src')
      ).toBeNull();
      expect(requests.count(/osmtile-alternate\.mapml$/)).toBe(0);
    });

    test('the map-feature draws where it is in the custom projection', async ({
      page
    }) => {
      await open(page);
      // Where London is in the capture, in CSS px, from the map's extent
      // and the feature's (a tile centred on the point).
      const at = await page.locator(VIEWER).evaluate((v) => {
        const tl = v.extent.topLeft.pcrs;
        const br = v.extent.bottomRight.pcrs;
        const f = document.querySelector('#LondonPoint').extent;
        const x =
          (f.topLeft.pcrs.horizontal + f.bottomRight.pcrs.horizontal) / 2;
        const y = (f.topLeft.pcrs.vertical + f.bottomRight.pcrs.vertical) / 2;
        const res = (br.horizontal - tl.horizontal) / v.width;
        return [
          (x - tl.horizontal) / res - (v.width - 200) / 2,
          (tl.vertical - y) / res - (v.height - 200) / 2
        ];
      });
      const { shown, hidden } = await withAndWithout(page, LONDON);
      const drawn = await differingPixels(page, shown, hidden, TOLERANCE);
      expect(drawn.length).toBeGreaterThan(0);
      // MapML.js draws a point as a marker whose tip is on it, the others
      // as a circle centred on it.
      const near = drawn.filter(
        ([x, y]) => Math.hypot(x - at[0], y - at[1]) < 8
      );
      expect(near.length, `drawn near ${at}`).toBeGreaterThan(0);
    });

    test('feature method - ZoomTo()', async ({ page }) => {
      await open(page);
      const viewer = page.locator(VIEWER);
      await page.locator('#LondonPoint').evaluate((f) => f.zoomTo());
      await expect(viewer).toHaveAttribute('zoom', '2');
      const { topLeft, bottomRight } = await viewer.evaluate((v) => ({
        topLeft: v.extent.topLeft.gcrs,
        bottomRight: v.extent.bottomRight.gcrs
      }));
      // Upstream's values, to within a quarter of a pixel at zoom 2 (224 m):
      // MapML.js puts the map's corners on whole pixels, which the others
      // needn't.
      expect(topLeft.horizontal).toBeCloseTo(-0.9410810217335936, 3);
      expect(topLeft.vertical).toBeCloseTo(51.98599427568946, 3);
      expect(bottomRight.horizontal).toBeCloseTo(0.713006572604242, 3);
      expect(bottomRight.vertical).toBeCloseTo(51.005402746850955, 3);
    });

    test('Popup displays Zoom link', async ({ page }) => {
      await open(page);
      const viewer = page.locator(VIEWER);
      await expect(
        viewer.getByRole('button', { name: LONDON, exact: true })
      ).toBeAttached();
      await page.click('body');
      await page.keyboard.press('Tab'); // the map
      await page.keyboard.press('Tab'); // the feature
      await page.keyboard.press('Enter');
      const popup = viewer.getByRole('dialog').filter({ visible: true });
      await expect(popup.locator('.mapml-popup-content')).toContainText(
        'London Point!'
      );
      await expect(
        popup.getByRole('link', { name: 'Zoom to here' })
      ).toBeVisible();
    });

    test('defineCustomProjection rejects an incomplete definition, or a name with a colon', async ({
      page
    }) => {
      await open(page);
      const messages = await page.locator(VIEWER).evaluate((v) =>
        [
          '{"projection":"INCOMPLETE"}',
          '{"projection":"EPSG:9999","proj4string":"+proj=longlat +datum=WGS84 +no_defs","origin":[0,0],"resolutions":[1],"bounds":[[0,0],[1,1]]}'
        ].map((template) => {
          try {
            return `defined ${v.defineCustomProjection(template)}`;
          } catch (e) {
            return e.message;
          }
        })
      );
      expect(messages).toEqual([
        'Incomplete TCRS Definition',
        '":" is not permitted in projection name'
      ]);
    });
  }
);
