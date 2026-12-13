// Converted for all implementations (mapml-test docs/PLAN.md). Upstream:
// MapML.js test/e2e/core/metaDefault.test.js.
//
// What a layer means when its markup leaves out <map-meta>s, in a CBMTILE
// viewer (metaDefault.html):
//
// - A layer's projection, without a <map-meta name="projection">, is its
//   viewer's, so a <map-meta name="extent"> in tilematrix coordinates is
//   read in that projection. The fetched layer, data/missing_min_max.mapml,
//   is a Canada Base Map document with no projection <map-meta>, whose
//   <map-extent units="CBMTILE"> and <map-head> each carry the same zoom-17
//   tilematrix extent. Upstream expected that box read in CBMTILE until
//   MapML.js#916, which swapped in the values MapML.js then produced: the box
//   read in OSMTILE (MapML.js's fallback) unioned with the same box read in
//   CBMTILE, a "layer extent" that ran from 26°N to 11°S and sent
//   layer.zoomTo() to the Bering Sea. The pre-#916 values are restored here.
// - A layer's coordinates, without a <map-meta name="cs">, are gcrs, so a
//   point feature is drawn where its longitude and latitude are. Upstream
//   checked that the layers' first SVG path had a `d`; here each layer is
//   shown alone, centred on its point, and must draw something there and
//   nowhere else (D5).
import { test, expect } from '@playwright/test';
import { requires } from '../../helpers/capabilities.js';
import { differingPixels, settledMapPixels } from '../../helpers/render.js';

// pcrs values go through each implementation's resolutions (MapML-OpenLayers
// rounds them), and gcrs values through proj4's inverse projection, whose
// transcendental math varies in the last ulp or two between browser/V8
// versions, so compare them approximately: to the centimetre and the
// millionth of a degree.
const expectPcrsCloseTo = (received, expected) => {
  expect(received.horizontal).toBeCloseTo(expected.horizontal, 2);
  expect(received.vertical).toBeCloseTo(expected.vertical, 2);
};
const expectGcrsCloseTo = (received, expected) => {
  expect(received.horizontal).toBeCloseTo(expected.horizontal, 6);
  expect(received.vertical).toBeCloseTo(expected.vertical, 6);
};

const expectedFetchedLayer = {
  pcrs: {
    topLeft: { horizontal: -3263369.215138428, vertical: 4046262.80585894 },
    bottomRight: {
      horizontal: 3823752.959105924,
      vertical: -1554448.395563461
    }
  },
  gcrs: {
    topLeft: { horizontal: -125.78104358919225, vertical: 56.11474703973131 },
    bottomRight: {
      horizontal: -5.116088318047697,
      vertical: 28.87016583287855
    }
  }
};
const expectedInlineLayer = {
  pcrs: {
    topLeft: { horizontal: -7786477, vertical: 7928344 },
    bottomRight: { horizontal: 7148753, vertical: -927808 }
  },
  gcrs: {
    topLeft: { horizontal: -155.3514099767017, vertical: 22.2852694215843 },
    bottomRight: {
      horizontal: 32.23057852696884,
      vertical: 10.170068283825733
    }
  }
};

// The size of the captures: the middle of the 500px viewer.
const SIZE = 200;
// The zoom the point features are looked at.
const ZOOM = 8;
// How far (CSS px) from the point a marker may paint: MapML.js draws a pin
// standing on it, the others a circle around it.
const NEAR = 50;
// How far (CSS px) a marker's edge may stop short of its point: a pin's tip
// is antialiased.
const ON = 2;

function expectExtent(extent, expected) {
  for (const key of ['zoom', 'topLeft', 'bottomRight', 'projection']) {
    expect(extent, key).toHaveProperty(key);
  }
  expectPcrsCloseTo(extent.topLeft.pcrs, expected.pcrs.topLeft);
  expectPcrsCloseTo(extent.bottomRight.pcrs, expected.pcrs.bottomRight);
  expectGcrsCloseTo(extent.topLeft.gcrs, expected.gcrs.topLeft);
  expectGcrsCloseTo(extent.bottomRight.gcrs, expected.gcrs.bottomRight);
}

// Where (CSS px from the middle of the viewer) the layer `id` paints, shown
// on its own, centred on (lon, lat): its capture compared with the same view
// without it.
async function paintedAround(page, id, lon, lat) {
  const viewer = page.locator('mapml-viewer');
  await viewer.evaluate(
    (v, { id, lon, lat, zoom }) => {
      for (const layer of v.layers) layer.checked = layer.id === id;
      v.zoomTo(lat, lon, zoom);
    },
    { id, lon, lat, zoom: ZOOM }
  );
  await expect(viewer).toHaveAttribute('zoom', String(ZOOM));
  const shown = await settledMapPixels(page, 'mapml-viewer', SIZE);
  await page.locator(`map-layer#${id}`).evaluate((l) => (l.checked = false));
  const hidden = await settledMapPixels(page, 'mapml-viewer', SIZE);
  return (await differingPixels(page, shown, hidden)).map(([x, y]) => [
    x - SIZE / 2,
    y - SIZE / 2
  ]);
}

// The marker covers its point (a pin's tip, a circle's middle) and paints
// nowhere far from it.
function expectDrawnAtCentre(painted) {
  expect(painted.length, 'pixels the layer paints').toBeGreaterThan(0);
  const xs = painted.map(([x]) => x);
  const ys = painted.map(([, y]) => y);
  expect(Math.min(...xs), 'left of the marker').toBeLessThanOrEqual(ON);
  expect(Math.max(...xs), 'right of the marker').toBeGreaterThanOrEqual(-ON);
  expect(Math.min(...ys), 'top of the marker').toBeLessThanOrEqual(ON);
  expect(Math.max(...ys), 'bottom of the marker').toBeGreaterThanOrEqual(-ON);
  expect(
    painted.filter(([x, y]) => Math.hypot(x, y) > NEAR),
    'pixels it paints away from its point'
  ).toEqual([]);
}

test.describe('Missing min/max attributes, <map-meta> defaults (CBMTILE)', {
  tag: '@CBMTILE'
}, () => {
  requires(test, 'CBMTILE');

  test.beforeEach(async ({ page }) => {
    await page.goto('metaDefault.html', { waitUntil: 'networkidle' });
    await page
      .locator('mapml-viewer')
      .evaluate((v) => v.whenLayersReady());
  });

  test('Fetched layer extent test', async ({ page }) => {
    const extent = await page
      .locator('mapml-viewer > map-layer:nth-child(1)')
      .evaluate((layer) => layer.extent);
    expectExtent(extent, expectedFetchedLayer);
  });

  test('Inline layer extent test', async ({ page }) => {
    const extent = await page
      .locator('mapml-viewer > map-layer:nth-child(2)')
      .evaluate((layer) => layer.extent);
    expectExtent(extent, expectedInlineLayer);
  });

  test("Layer with no map-meta's is rendered on map", async ({ page }) => {
    expectDrawnAtCentre(
      await paintedAround(page, 'defaultMeta', -79.477626, 43.764814)
    );
  });

  test("Fetched layer with no map-meta's is rendered on map", async ({
    page
  }) => {
    expectDrawnAtCentre(
      await paintedAround(page, 'defaultMetaFetched', -75.715027, 45.424721)
    );
  });
});
