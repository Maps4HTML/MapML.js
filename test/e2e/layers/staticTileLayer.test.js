// Converted for all implementations (mapml-test docs/PLAN.md). Upstream:
// MapML.js test/e2e/layers/staticTileLayer.test.js.
//
// staticTileLayer.html is a CBMTILE <map is="web-map"> at zoom 2, 900x400,
// with two layers of inline <map-tile>s: the first (zoom 1 to 4) has three
// tiles at zoom 2 and one at zoom 3, the second (zoom 0 to 10) one at zoom 0.
//
// Upstream ran the shared isVisible and zoomLimit suites (quarantined here
// until the zoom buttons had data-testids) and extentProperty, and read, in
// one persistent context, whether each <map-tile> had a `_tileDiv` (Leaflet's
// rendered tile) at the initial zoom: the zoom 2 tiles did, the zoom 3 tile
// didn't. Each test now loads the page itself (D4), and whether a tile is
// drawn is judged by pixels (D5): with the controls off, it is drawn when
// removing it changes the map. That is checked at every zoom either side of
// the tiles', where a tile at another zoom must not be drawn: MapML.js (a
// Leaflet GridLayer) draws a <map-tile> only at the map zoom equal to its own
// (docs/CONTRACT.md, "Tile elements"). The zooms are chosen so that each
// tile, if it were drawn scaled, would be in view. The render tests run in
// CBMTILE on upstream's fixture and in OSMTILE (D3) on a counterpart,
// staticTileLayerOSMTILE.html, whose second layer's tile is at zoom 1, since
// MapML-MapLibre can't show OSMTILE's zoom 0 on a 400px-tall map. All of
// it runs again on <mapml-viewer> counterparts (staticTileLayerMapmlViewer*.html),
// since <map-tile> isn't the viewer element's own (D3).
import { test, expect } from '@playwright/test';
import { requires, viewerNeeds } from '../../helpers/capabilities.js';
import { ANY_VIEWER } from '../../helpers/viewer.js';
import { countDifferingPixels } from '../../helpers/render.js';

import isVisible from './general/isVisible.js';
import zoomLimit from './general/zoomLimit.js';
import extentProperty from './general/extentProperty.js';

let expectedPCRS = {
    topLeft: {
      horizontal: -4175739.0398780815,
      vertical: 5443265.599864535
    },
    bottomRight: {
      horizontal: 5984281.280162558,
      vertical: -1330081.280162558
    }
  },
  expectedGCRS = {
    topLeft: {
      horizontal: -133.75137103791573,
      vertical: 36.915777752306546
    },
    bottomRight: {
      horizontal: 13.251318374931316,
      vertical: 26.63127363018255
    }
  };

// The page has one viewer, of either element.
const VIEWER = `:is(${ANY_VIEWER})`;
// A channel difference within this is the same pixel (MapML-MapLibre's GPU
// can differ by a level between two renderings of the same map).
const TOLERANCE = 2;
// The fewest pixels a tile in view covers: removing a drawn one changes more.
const DRAWN = 1000;

const PROJECTIONS = [
  {
    projection: 'CBMTILE',
    fixtures: {
      'web-map': 'staticTileLayer.html',
      'mapml-viewer': 'staticTileLayerMapmlViewer.html'
    },
    lat: 59.87304909,
    lon: -53.22587225,
    zooms: [0, 1, 2, 3, 4]
  },
  {
    projection: 'OSMTILE',
    fixtures: {
      'web-map': 'staticTileLayerOSMTILE.html',
      'mapml-viewer': 'staticTileLayerMapmlViewerOSMTILE.html'
    },
    lat: 40.97989807,
    lon: -45,
    zooms: [1, 2, 3, 4]
  }
];
const INITIAL_ZOOM = 2;

// A capture of the whole map once it has stopped changing.
async function steady(page) {
  let previous = null;
  let same = 0;
  for (let i = 0; i < 60; i++) {
    const current = await page.locator(VIEWER).screenshot();
    same = previous?.equals(current) ? same + 1 : 0;
    if (same === 3) return current;
    previous = current;
    await page.waitForTimeout(250);
  }
  throw new Error('the map kept changing');
}

// Remove the <map-tile>s `selector` matches, run `measure(before)` on the
// map as it was, and put them back where they were.
async function withoutTiles(page, selector, measure) {
  const before = await steady(page);
  const removed = await page.locator(VIEWER).evaluateHandle((map, s) => {
    return [...map.querySelectorAll(s)].map((tile) => {
      const place = [tile.parentNode, tile.nextSibling];
      tile.remove();
      return [tile, ...place];
    });
  }, selector);
  try {
    return await measure(before);
  } finally {
    await removed.evaluate((tiles) => {
      for (const [tile, parent, next] of tiles.reverse()) {
        parent.insertBefore(tile, next);
      }
    });
    await removed.dispose();
  }
}

// How many pixels the map changes by once it has settled without the tiles.
const changeWithout = (page, selector) =>
  withoutTiles(page, selector, async (before) =>
    countDifferingPixels(page, before, await steady(page), TOLERANCE)
  );

async function expectDrawn(page, selector) {
  await withoutTiles(page, selector, (before) =>
    expect
      .poll(
        async () =>
          countDifferingPixels(
            page,
            before,
            await page.locator(VIEWER).screenshot(),
            TOLERANCE
          ),
        { message: `${selector} drawn` }
      )
      .toBeGreaterThan(DRAWN)
  );
}

for (const is of Object.keys(PROJECTIONS[0].fixtures)) {
  test.describe(
    `Playwright StaticTile Layer Tests (${is})`,
    { tag: `@${is}` },
    () => {
      requires(test, ...viewerNeeds(is));
      test.describe('Upstream fixture (CBMTILE)', { tag: '@CBMTILE' }, () => {
        requires(test, 'CBMTILE');

        const fixture = PROJECTIONS[0].fixtures[is];
        isVisible.test(fixture, 3, 3);
        zoomLimit.test(fixture, 2, 2);
        extentProperty.test(fixture, expectedPCRS, expectedGCRS);
      });

      for (const { projection, fixtures, lat, lon, zooms } of PROJECTIONS) {
        const fixture = fixtures[is];
        test.describe(
          `General Tests (${projection})`,
          { tag: `@${projection}` },
          () => {
            requires(test, projection);

            test.beforeEach(async ({ page }) => {
              await page.goto(fixture, { waitUntil: 'networkidle' });
              await page.waitForLoadState('load');
              await page.locator(VIEWER).evaluate((map) => {
                map.controls = false;
                return map.whenLayersReady();
              });
            });

            for (const zoom of zooms) {
              const title =
                zoom === INITIAL_ZOOM
                  ? 'Correct tiles render on initial map zoom level'
                  : `Correct tiles render at map zoom ${zoom}`;
              test(title, async ({ page }) => {
                if (zoom !== INITIAL_ZOOM) {
                  await page
                    .locator(VIEWER)
                    .evaluate(
                      (map, [lat, lon, zoom]) => map.zoomTo(lat, lon, zoom),
                      [lat, lon, zoom]
                    );
                  await expect
                    .poll(() =>
                      page.locator(VIEWER).evaluate((map) => +map.zoom)
                    )
                    .toBe(zoom);
                }
                expect(
                  await changeWithout(page, `map-tile:not([zoom="${zoom}"])`),
                  `the tiles at other zooms than ${zoom} are not drawn`
                ).toBe(0);
                const here = await page
                  .locator(VIEWER)
                  .evaluate(
                    (map, zoom) =>
                      [...map.querySelectorAll(`map-tile[zoom="${zoom}"]`)].map(
                        (t) =>
                          `map-tile[zoom="${zoom}"][col="${t.col}"][row="${t.row}"]`
                      ),
                    zoom
                  );
                for (const tile of here) await expectDrawn(page, tile);
              });
            }
          }
        );
      }
    }
  );
}
