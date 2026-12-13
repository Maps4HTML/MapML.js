// Converted for all implementations (mapml-test docs/PLAN.md). Upstream:
// MapML.js test/e2e/core/missingMetaParameters.test.js.
//
// A layer's extent, when its markup leaves out <map-meta name="zoom"> (and
// <map-meta name="extent">), comes from its content: the bounds of its
// features, tiles or extents' <map-input>s, and their zooms, the native ones
// (`minNativeZoom`, `maxNativeZoom`) included, as MapML.js's `zoomBounds`.
// A templated layer's extent is its <map-input>s', not the features a
// request happened to fetch; a <map-tile> without `zoom` is at the map's
// zoom when it connected.
//
// Upstream opened one persistent context and slept before each read. Here
// each test loads its own page (D4) and waits for the layers. The first
// viewer is CBMTILE, the second WGS84 (D3). Upstream's fixture is a
// <map is="web-map">; the tests run again on a <mapml-viewer> counterpart,
// since the behaviour isn't the viewer element's own (D3).
import { test, expect } from '@playwright/test';
import { requires, viewerNeeds } from '../../helpers/capabilities.js';
import { VIEWERS } from '../../helpers/viewer.js';

const FILES = {
  'web-map': 'missingMetaParameters.html',
  'mapml-viewer': 'missingMetaParametersMapmlViewer.html'
};

async function layerExtent(page, selector) {
  return page.locator(selector).evaluate((layer) => layer.extent);
}

// pcrs values go through each implementation's resolutions (MapML-OpenLayers
// rounds them), so compare them to the centimetre.
function expectExtent(extent, { topLeft, bottomRight, zoom }) {
  expect(extent.topLeft.pcrs.horizontal).toBeCloseTo(topLeft.horizontal, 2);
  expect(extent.topLeft.pcrs.vertical).toBeCloseTo(topLeft.vertical, 2);
  expect(extent.bottomRight.pcrs.horizontal).toBeCloseTo(
    bottomRight.horizontal,
    2
  );
  expect(extent.bottomRight.pcrs.vertical).toBeCloseTo(bottomRight.vertical, 2);
  expect(extent.zoom).toEqual(zoom);
}

for (const [is, file] of Object.entries(FILES)) {
  test.describe(`${is}`, { tag: `@${is}` }, () => {
    requires(test, ...viewerNeeds(is));

    test.beforeEach(async ({ page }) => {
      await page.goto(file, { waitUntil: 'networkidle' });
      await page.waitForLoadState('load');
      for (const map of await page.locator(VIEWERS[is].selector).all()) {
        await map.evaluate((m) => m.whenLayersReady());
      }
    });

    test.describe(
      'Missing Parameters Test (CBMTILE)',
      { tag: '@CBMTILE' },
      () => {
        requires(test, 'CBMTILE');

        test("Static features with missing <map-meta name='zoom'></map-meta> & <map-meta name='extent'></map-meta>", async ({
          page
        }) => {
          expectExtent(await layerExtent(page, 'map-layer[label="Arizona"]'), {
            topLeft: {
              horizontal: -2056306.8122221958,
              vertical: -870644.8824683931
            },
            bottomRight: {
              horizontal: -614264.1987553611,
              vertical: -1731574.5341126453
            },
            zoom: {
              maxNativeZoom: 4,
              minNativeZoom: 2,
              minZoom: 0,
              maxZoom: 25
            }
          });
        });

        test("Static tiles with missing <map-meta name='zoom'></map-meta>", async ({
          page
        }) => {
          expectExtent(
            await layerExtent(
              page,
              'map-layer[label="Static MapML with tiles"]'
            ),
            {
              topLeft: {
                horizontal: -4175739.0398780815,
                vertical: 5443265.599864535
              },
              bottomRight: {
                horizontal: 5984281.280162558,
                vertical: -1330081.280162558
              },
              zoom: {
                maxNativeZoom: 3,
                minNativeZoom: 2,
                minZoom: 1,
                maxZoom: 4
              }
            }
          );
        });

        test("Templated features with missing <map-meta name='zoom'></map-meta>", async ({
          page
        }) => {
          expectExtent(await layerExtent(page, 'map-layer[label="Alabama"]'), {
            topLeft: {
              horizontal: 1501645.2210838948,
              vertical: -66110.70639331453
            },
            bottomRight: {
              horizontal: 1617642.4028044068,
              vertical: -222452.18449031282
            },
            zoom: {
              maxNativeZoom: 18,
              minNativeZoom: 2,
              minZoom: 2,
              maxZoom: 18
            }
          });
        });

        test("Templated image with missing <map-meta name='zoom'></map-meta>", async ({
          page
        }) => {
          expectExtent(await layerExtent(page, 'map-layer[label="Toporama"]'), {
            topLeft: { horizontal: 28448056, vertical: 42672085 },
            bottomRight: { horizontal: 38608077, vertical: 28448056 },
            zoom: {
              maxNativeZoom: 19,
              minNativeZoom: 0,
              minZoom: 0,
              maxZoom: 19
            }
          });
        });
      }
    );

    test.describe('Missing Parameters Test (WGS84)', { tag: '@WGS84' }, () => {
      requires(test, 'WGS84');

      test("Templated tiles with missing <map-meta name='zoom'></map-meta> & extent", async ({
        page
      }) => {
        expectExtent(
          await layerExtent(page, 'map-layer[label="Inline Countries"]'),
          {
            topLeft: { horizontal: -180, vertical: 90 },
            bottomRight: { horizontal: 180, vertical: -90 },
            zoom: { maxNativeZoom: 2, minNativeZoom: 0, minZoom: 0, maxZoom: 2 }
          }
        );
      });
    });
  });
}
