// Converted for all implementations (mapml-test docs/PLAN.md). Upstream:
// MapML.js test/e2e/core/mapElement.test.js. Upstream ran in one persistent
// context where each test went on from the map position the previous one
// left, slept after loading and moving, compared the extent exactly, found
// the reload button by Leaflet's control markup and read the private
// _history (that test was quarantined as Leaflet-only), and read the
// attribution control through the private _map.
//
// Here each test loads its own page (D4), in CBMTILE on upstream's fixture
// and again in OSMTILE on mapElementOSMTILE.html (D3), and waits for moves on
// map-moveend. The extent is checked to within a pixel at the map's zoom, per
// coordinate system: upstream's values in CBMTILE, MapML.js's in OSMTILE
// (Leaflet rounds its pixel origin to a whole pixel, which the other
// implementations don't). gcrs is checked in OSMTILE only: in CBMTILE,
// MapML.js's top-left gcrs isn't the top-left corner (see PROJECTIONS).
// Reload is the contract's reload-control, and an emptied history is the
// reload button disabled. The attribution control is the contract's
// attribution-control.
//
// Added: the default projection of a <mapml-viewer> as well as a web-map;
// the attribution control's label in French; and (moved in from
// MapML-OpenLayers test/attribution.test.js) its toggle named with the same
// label.
import { test, expect } from '@playwright/test';
import { requires } from '../../helpers/capabilities.js';
import { createViewer, VIEWERS } from '../../helpers/viewer.js';

// Per projection: the fixture; the zoom range of its layer; and where the
// map starts and where `zoomTo(...to)` takes it, as its zoom, one pixel
// there in metres (and in degrees, at the extent's top-left longitude and
// latitude), and the top-left of its extent in pcrs, gcrs, and tilematrix
// and tcrs at zoom 0. `zero` is one pixel at zoom 0 in metres.
//
// gcrs is checked in OSMTILE only. MapML.js's extent takes the top-left
// longitude from the bottom-left corner and the latitude from the top-right
// one, which is the top-left corner only where meridians and parallels are
// straight (OSMTILE, WGS84). In CBMTILE (Lambert conformal conic) it is
// neither corner (CONTRACT.md "Extent gcrs", checked against proj4 in
// mapml-viewer/extentGcrs), and upstream's views reach past the North Pole.
const PROJECTIONS = {
  CBMTILE: {
    file: 'mapElement.html',
    zooms: { minZoom: 0, maxZoom: 3 },
    zero: 38364.660062653464,
    // upstream's
    start: {
      zoom: 0,
      pixel: 38364.660062653464,
      pcrs: { horizontal: -9373489.01871137, vertical: 11303798.154262971 },
      tilematrix: { horizontal: 2.57421875, vertical: 2.8515625 },
      tcrs: { horizontal: 659, vertical: 730 }
    },
    moved: {
      to: [81, -63, 1],
      zoom: 1,
      pixel: 22489.62831258996,
      pcrs: { horizontal: -5059449.140631609, vertical: 10388337.990009308 },
      tilematrix: {
        horizontal: 3.0134698275862073,
        vertical: 2.944773706896552
      },
      tcrs: { horizontal: 771.4482758620691, vertical: 753.8620689655173 }
    }
  },
  OSMTILE: {
    file: 'mapElementOSMTILE.html',
    zooms: { minZoom: 2, maxZoom: 3 },
    zero: 156543.0339,
    // measured on MapML.js
    start: {
      zoom: 2,
      pixel: 39135.758475,
      degrees: { horizontal: 0.35, vertical: 0.044 },
      pcrs: { horizontal: -20037508.342789244, vertical: 17689362.83386863 },
      gcrs: { horizontal: -180, vertical: 82.85338229176081 },
      tilematrix: { horizontal: 0, vertical: 0.05859375 },
      tcrs: { horizontal: 0, vertical: 15 }
    },
    moved: {
      to: [60, -63, 3],
      zoom: 3,
      pixel: 19567.8792375,
      degrees: { horizontal: 0.18, vertical: 0.037 },
      pcrs: { horizontal: -11897270.578531114, vertical: 14264983.966692735 },
      gcrs: { horizontal: -106.875, vertical: 77.80477074199557 },
      tilematrix: { horizontal: 0.203125, vertical: 0.14404296875 },
      tcrs: { horizontal: 52, vertical: 36.875 }
    }
  }
};

// The attribution control's label, the locale's btnAttribution.
const ATTRIBUTION = {
  en: 'Map data attribution',
  fr: 'Attribution des données cartographiques'
};

const viewer = (page) => page.getByTestId('firstmap');
const reload = (page) =>
  viewer(page).getByTestId('reload-control').getByRole('button');

// Load the page and wait for its layer.
async function open(page, file) {
  await page.goto(file, { waitUntil: 'networkidle' });
  await page.waitForLoadState('load');
  await viewer(page).evaluate((v) => v.whenLayersReady());
}

// Run `action` and wait for the map to come to rest at `zoom`.
async function moved(page, action, zoom) {
  await viewer(page).evaluate((v, zoom) => {
    window.moved = new Promise((resolve) => {
      const done = () => {
        if (+v.zoom !== zoom) return;
        v.removeEventListener('map-moveend', done);
        resolve();
      };
      v.addEventListener('map-moveend', done);
    });
  }, zoom);
  await action();
  await page.evaluate(() => window.moved);
}

// The map's extent is `projection`'s, with its layer's zoom range, and its
// top-left is `expected`'s to within a pixel in each coordinate system it
// gives.
async function expectExtent(page, projection, expected) {
  const { zooms, zero } = PROJECTIONS[projection];
  const extent = await viewer(page).evaluate((v) => ({
    zoom: +v.zoom,
    projection: v.extent.projection,
    zooms: v.extent.zoom,
    topLeft: v.extent.topLeft
  }));
  expect(extent.zoom).toBe(expected.zoom);
  expect(extent.projection).toBe(projection);
  expect(extent.zooms).toEqual(zooms);
  // one pixel at the map's zoom, in each coordinate system
  const tcrsPixel = expected.pixel / zero;
  const tolerance = {
    pcrs: { horizontal: expected.pixel, vertical: expected.pixel },
    gcrs: expected.degrees,
    tilematrix: { horizontal: tcrsPixel / 256, vertical: tcrsPixel / 256 },
    tcrs: { horizontal: tcrsPixel, vertical: tcrsPixel }
  };
  for (const cs of Object.keys(tolerance)) {
    if (!expected[cs]) continue;
    let actual = extent.topLeft[cs];
    // tilematrix and tcrs are given for every zoom: upstream checked zoom 0
    if (Array.isArray(actual)) actual = actual[0];
    for (const axis of ['horizontal', 'vertical']) {
      expect(
        Math.abs(actual[axis] - expected[cs][axis]),
        `${cs} ${axis} ${actual[axis]}`
      ).toBeLessThanOrEqual(tolerance[cs][axis]);
    }
  }
}

for (const [projection, { file, start, moved: to }] of Object.entries(
  PROJECTIONS
)) {
  test.describe(
    `Playwright Map Element Tests (${projection})`,
    { tag: [`@${projection}`, '@web-map'] },
    () => {
      requires(test, projection, 'web-map');

      test.beforeEach(async ({ page }) => {
        await open(page, file);
      });

      test('Initial map element extent', async ({ page }) => {
        await expectExtent(page, projection, start);
      });

      test("Panned and zoomed initial map's extent", async ({ page }) => {
        await moved(
          page,
          () => viewer(page).evaluate((v, to) => v.zoomTo(...to), to.to),
          to.zoom
        );
        await expectExtent(page, projection, to);
      });

      test('Reload button takes you back to initial state', async ({
        page
      }) => {
        await moved(
          page,
          () => viewer(page).evaluate((v, to) => v.zoomTo(...to), to.to),
          to.zoom
        );
        await expect(reload(page)).toBeEnabled();
        await moved(page, () => reload(page).click(), start.zoom);
        await expectExtent(page, projection, start);
        // the history starts over: there is nothing to go back to
        await expect(reload(page)).toBeDisabled();
      });
    }
  );
}

// Every test opens the web-map fixture.
test.describe('Playwright Map Element Tests', { tag: '@web-map' }, () => {
  requires(test, 'web-map');
  test.beforeEach(async ({ page }) => {
    await open(page, 'mapElementOSMTILE.html');
  });

  for (const is of Object.keys(VIEWERS)) {
    test(`Default projection, when no projection attribute, is OSMTILE (${is})`, async ({
      page
    }) => {
      const created = await createViewer(page, {}, { is });
      // the fixture's web-map has a projection; the created one is last
      const projection = await created
        .last()
        .evaluate((map) => map.projection);
      expect(projection).toEqual('OSMTILE');
    });
  }

  test("Ensure attribution control has role='group' aria-label='Map data attribution'", async ({
    page
  }) => {
    const control = viewer(page).getByTestId('attribution-control');
    await expect(control).toHaveAttribute('role', 'group');
    await expect(control).toHaveAttribute('aria-label', ATTRIBUTION.en);
    // its disclosure toggle is named the same
    const toggle = control.getByLabel(ATTRIBUTION.en, { exact: true });
    await expect(toggle).toHaveAttribute('title', ATTRIBUTION.en);
  });

  test('The attribution control is labelled in the viewer language', async ({
    page
  }) => {
    const fr = await createViewer(page, { lang: 'fr' });
    const control = fr.getByTestId('attribution-control');
    await expect(control).toHaveAttribute('role', 'group');
    await expect(control).toHaveAttribute('aria-label', ATTRIBUTION.fr);
    const toggle = control.getByLabel(ATTRIBUTION.fr, { exact: true });
    await expect(toggle).toHaveAttribute('title', ATTRIBUTION.fr);
  });
});
