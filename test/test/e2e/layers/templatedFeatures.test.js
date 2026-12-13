// Converted for all implementations (mapml-test docs/PLAN.md). Upstream:
// MapML.js test/e2e/layers/templatedFeatures.test.js.
//
// templatedFeatures.html has two CBMTILE <map is="web-map">s, 500px square.
// map1, at zoom 3, has "Alabama", a <map-link rel="features"> fetching
// data/alabama_feature.mapml (a feature in each of pcrs, tcrs, tilematrix
// and gcrs), and "Static MapML with tiles". map2, at zoom 17 in Ottawa, has
// "Restaurants", a features link fetching restaurants/restaurants.mapml (8
// features), whose <map-meta name="extent"> bounds it. It stays in CBMTILE
// (D3): its coordinates and the extents expected of them are CBMTILE's.
//
// Upstream ran the shared isVisible and zoomLimit suites (quarantined here
// until the zoom buttons had data-testids) and extentProperty, and, in one
// persistent context where each test went on from the state the previous
// one left, slept before reading: the link's shadow root and its features,
// the map's extent before and after the layer's zoomTo() and then a
// feature's, the `d` of the tilematrix, pcrs and tcrs features' SVG paths,
// and a private `_layerControlCheckbox`. Each test now loads the page itself
// (D4) and waits for what it reads. The map's extent is compared to within a
// pixel at its zoom (MapML.js and MapML-MapLibre round the map's top left to
// a whole pixel, MapML-OpenLayers doesn't; as in elements/map-extent). What
// a feature draws is judged by pixels (D5), as in layers/featureLayer: it is
// styled in a colour nothing else on the map has, and where that colour is
// painted must match upstream's `d`, which is in the map's pixels at load.
// The layer control is read by its roles (docs/CONTRACT.md, "Link
// elements").
//
// Added, from MapML-OpenLayers test/templated-features.test.js: the fetched
// features are drawn; out of bounds the link fetches nothing; back in bounds
// the layer is enabled again and its features fetched again.
//
// Fixture: alabama_feature.mapml's three features carry a class naming their
// coordinate system (tilematrix, pcrs, tcrs), for the colours.
//
// Added with the port tests, batch 5, from MapML-MapLibre
// tests/link-features.spec.ts, map1's response replaced (page.route) by a
// point, a line and a polygon: unchecking the layer leaves none of them on
// the map, and checking it draws them again; a failed response (HTTP 500)
// leaves the layer enabled, and the next move fetches and draws.
//
// The tests run again on a <mapml-viewer> counterpart,
// templatedFeaturesMapmlViewer.html, since the layer isn't the viewer
// element's own (D3).
import { test, expect } from '@playwright/test';
import { requires, viewerNeeds } from '../../helpers/capabilities.js';
import { VIEWERS } from '../../helpers/viewer.js';
import {
  boxOfColour,
  countPixelsOfColour,
  mapPixels,
  settledMapPixels,
  trackRequests
} from '../../helpers/render.js';

import isVisible from './general/isVisible.js';
import zoomLimit from './general/zoomLimit.js';
import extentProperty from './general/extentProperty.js';

let expectedPCRS = {
    topLeft: {
      horizontal: 1501645.2210838948,
      vertical: -66110.70639331453
    },
    bottomRight: {
      horizontal: 1617642.4028044068,
      vertical: -222452.18449031282
    }
  },
  expectedGCRS = {
    topLeft: {
      horizontal: -76,
      vertical: 45.999999999999936
    },
    bottomRight: {
      horizontal: -74,
      vertical: 44.99999999999991
    }
  };

const FILES = {
  'web-map': 'templatedFeatures.html',
  'mapml-viewer': 'templatedFeaturesMapmlViewer.html'
};
const MAP1 = '[data-testid="map1"]';
const MAP2 = '[data-testid="map2"]';
// The maps are 500px square; captures take all of map1, so their pixels are
// the map's.
const SIZE = 500;
// CBMTILE's metres per pixel at the zooms the views are compared at.
const PIXEL = {
  16: 7.9375158750317505,
  17: 4.6302175937685215,
  22: 0.31750063500127002
};
// How far (CSS px) a painted edge may be from upstream's path: half the
// stroke, and antialiasing.
const NEAR = 3;
// A pixel is a feature's colour when each channel is within this of it.
const TOLERANCE = 8;

// Each feature's colour, and the box of upstream's path `d` clipped to the
// map: [[left, right], [top, bottom]].
const FEATURES = {
  // M382 -28L809 -28L809 399L382 399z
  tilematrix: {
    colour: [255, 0, 255],
    box: [
      [382, 500],
      [0, 399]
    ]
  },
  // M88 681L21 78L-436 201L-346 561z: its right edge leaves the map at
  // x 68 (from 88,681 to 21,78, at y 500)
  pcrs: {
    colour: [255, 255, 0],
    box: [
      [0, 68],
      [78, 500]
    ]
  },
  // M307 456L599 467L612 629L381 599z
  tcrs: {
    colour: [0, 255, 255],
    box: [
      [307, 500],
      [456, 500]
    ]
  }
};

// map2's views: at load, after the layer's zoomTo(), after the first
// restaurant's zoomTo().
const VIEWS = {
  load: {
    zoom: 17,
    xmin: 1509616.5079163536,
    ymax: -170323.5596054569,
    xmax: 1511931.6167132407,
    ymin: -172638.668402344
  },
  layer: {
    zoom: 16,
    xmin: 1508601.8288036585,
    ymax: -169068.77063754946,
    xmax: 1512570.5867411792,
    ymin: -173037.52857506275
  },
  // 2024-01-23 updated map-feature.zoom getter to respect map-meta max before
  // max zoom of parent extent (removed parent extent from consideration, use
  // map zoom when feature connects to dom as zoom instead
  feature: {
    zoom: 22,
    xmin: 1509600.685801372,
    ymax: -171597.66319532692,
    xmax: 1509759.436118871,
    ymin: -171756.41351282597
  }
};

const restaurants = (page) => page.getByTestId('restaurants');
const restaurantsLink = (page) =>
  restaurants(page).locator('map-extent > map-link');
const featureCount = (page) =>
  restaurantsLink(page).evaluate(
    (l) => l.shadowRoot?.querySelectorAll('map-feature').length ?? 0
  );

async function open(page, file, is) {
  await page.goto(file, { waitUntil: 'networkidle' });
  await page.waitForLoadState('load');
  await page
    .locator(VIEWERS[is].selector)
    .evaluateAll((maps) => Promise.all(maps.map((m) => m.whenLayersReady())));
}

async function expectView(page, expected) {
  await expect
    .poll(() => page.locator(MAP2).evaluate((map) => +map.zoom))
    .toBe(expected.zoom);
  const pixel = PIXEL[expected.zoom];
  // A view the same to within a pixel; the extent may settle a frame after
  // the zoom.
  await expect
    .poll(async () => {
      const view = await page.locator(MAP2).evaluate((map) => ({
        xmin: map.extent.topLeft.pcrs.horizontal,
        ymin: map.extent.bottomRight.pcrs.vertical,
        xmax: map.extent.bottomRight.pcrs.horizontal,
        ymax: map.extent.topLeft.pcrs.vertical
      }));
      return Object.fromEntries(
        Object.keys(view).map((edge) => [
          edge,
          Math.abs(view[edge] - expected[edge]) <= pixel * (1 + 1e-6)
            ? 'within a pixel'
            : view[edge]
        ])
      );
    })
    .toEqual({
      xmin: 'within a pixel',
      ymin: 'within a pixel',
      xmax: 'within a pixel',
      ymax: 'within a pixel'
    });
}

// The layer is (or isn't) disabled, and the layer control shows it.
async function expectDisabled(page, disabled) {
  const layer = restaurants(page);
  if (disabled) await expect(layer).toHaveAttribute('disabled');
  else await expect(layer).not.toHaveAttribute('disabled');
  const layerControl = page.locator(MAP2).getByTestId('layer-control');
  await layerControl.hover();
  const group = layerControl.getByRole('group', {
    name: 'Restaurants',
    exact: true
  });
  const checkbox = group.getByRole('checkbox', {
    name: 'Restaurants',
    exact: true
  });
  if (disabled) await expect(checkbox).toBeDisabled();
  else await expect(checkbox).toBeEnabled();
  await expect(group.getByText('Restaurants', { exact: true })).toHaveCSS(
    'font-style',
    disabled ? 'italic' : 'normal'
  );
  await page.mouse.move(0, 0);
}

// Paint the named feature of map1 fully in its colour, with a <map-style> in
// its layer, and hide map1's controls and its other layer, which would
// otherwise cover or blend with it. The class is doubled to outdo the
// response's own `.all` rule (fill-opacity 0.7, stroke-dasharray).
async function paint(page, name) {
  await page.locator(MAP1).evaluate(
    (map, [name, colour]) => {
      map.controls = false;
      map.querySelector(
        ':scope > map-layer[label="Static MapML with tiles"]'
      ).checked = false;
      const hex =
        '#' + colour.map((n) => n.toString(16).padStart(2, '0')).join('');
      const style = document.createElement('map-style');
      style.textContent = `.${name}.${name} { fill: ${hex}; fill-opacity: 1;
        stroke: ${hex}; stroke-opacity: 1; stroke-dasharray: none; }`;
      map
        .querySelector(':scope > map-layer[label="Alabama"]')
        .appendChild(style);
    },
    [name, FEATURES[name].colour]
  );
}

// The box the named feature's colour is painted in, once it is painted.
async function paintedBox(page, name) {
  let box;
  await expect
    .poll(async () => {
      const capture = await mapPixels(page, MAP1, SIZE);
      box = await boxOfColour(page, capture, FEATURES[name].colour, TOLERANCE);
      return box;
    }, `${name} feature painted`)
    .not.toBeNull();
  return box;
}

async function expectPaintedAsUpstream(page, name) {
  await paint(page, name);
  const painted = await paintedBox(page, name);
  const expected = FEATURES[name].box;
  for (const axis of [0, 1]) {
    for (const end of [0, 1]) {
      expect(
        Math.abs(painted[axis][end] - expected[axis][end]),
        `${name}: painted ${JSON.stringify(painted)}, upstream ${JSON.stringify(expected)}`
      ).toBeLessThanOrEqual(NEAR);
    }
  }
}

for (const [is, file] of Object.entries(FILES)) {
  test.describe(
    `Playwright templatedFeatures Layer Tests (${is})`,
    { tag: ['@CBMTILE', `@${is}`] },
    () => {
      requires(test, 'CBMTILE', ...viewerNeeds(is));

      isVisible.test(file, 3, 2);
      zoomLimit.test(file, 2, 1);
      extentProperty.test(file, expectedPCRS, expectedGCRS);

      test.beforeEach(async ({ page }) => {
        await open(page, file, is);
      });

      test.describe('Templated Features in shadowRoot', () => {
        test("Templated features attaches to MapExtent's shadow root", async ({
          page
        }) => {
          // the response's features, in the link's shadow root
          // (docs/CONTRACT.md, "Public API that specs may use")
          await expect.poll(() => featureCount(page)).toBe(8);
        });

        test('Templated features are drawn', async ({ page }) => {
          await expect.poll(() => featureCount(page)).toBe(8);
          await page.locator(MAP2).evaluate((map) => (map.controls = false));
          // the map changes when the layer is hidden
          const drawn = await settledMapPixels(page, MAP2, SIZE);
          await restaurants(page).evaluate((l) => (l.checked = false));
          await expect
            .poll(async () => (await mapPixels(page, MAP2, SIZE)).equals(drawn))
            .toBe(false);
        });
      });

      test.describe('Templated Features Zoom To Extent Tests', () => {
        test('Zoom to layer applies meta extent', async ({ page }) => {
          await expectView(page, VIEWS.load);
          await restaurants(page).evaluate((layer) => layer.zoomTo());
          await expectView(page, VIEWS.layer);
        });

        test('Templated features zoomTo method test', async ({ page }) => {
          // where the previous test leaves the map
          await restaurants(page).evaluate((layer) => layer.zoomTo());
          await expectView(page, VIEWS.layer);
          // The move fetched the features again (docs/CONTRACT.md, "Link
          // elements"): zoom to the first, once there is one.
          await expect
            .poll(() =>
              restaurantsLink(page).evaluate((link) => {
                const feature = link.shadowRoot?.querySelector('map-feature');
                feature?.zoomTo();
                return Boolean(feature);
              })
            )
            .toBe(true);
          await expectView(page, VIEWS.feature);
        });
      });

      test.describe('Retreived Features Loading Tests', () => {
        test('Loading in tilematrix cs feature', async ({ page }) => {
          await expectPaintedAsUpstream(page, 'tilematrix');
        });

        test('Loading in pcrs feature', async ({ page }) => {
          await expectPaintedAsUpstream(page, 'pcrs');
        });

        test('Loading in tcrs feature', async ({ page }) => {
          await expectPaintedAsUpstream(page, 'tcrs');
        });

        test('templated features disabled when panned out of bounds', async ({
          page
        }) => {
          await expect.poll(() => featureCount(page)).toBe(8);
          await expectDisabled(page, false);
          await page.locator(MAP2).evaluate((map) => {
            map.zoomTo(45.428, -75.346, 14);
          });
          await expectDisabled(page, true);
        });

        test('templated features enabled and fetched again when panned back in bounds', async ({
          page
        }) => {
          await expect.poll(() => featureCount(page)).toBe(8);
          const requests = trackRequests(
            page,
            /restaurants\/restaurants\.mapml/
          );
          await page.locator(MAP2).evaluate((map) => {
            map.zoomTo(45.428, -75.346, 14);
          });
          await expectDisabled(page, true);
          // out of view, the link fetches nothing (docs/CONTRACT.md, "Link
          // elements")
          expect(requests.urls).toEqual([]);

          await page.locator(MAP2).evaluate((map) => {
            map.zoomTo(45.4069740362364, -75.70155300710053, 17);
          });
          await expectDisabled(page, false);
          await expect.poll(() => requests.count(/./)).toBeGreaterThan(0);
          await expect.poll(() => featureCount(page)).toBe(8);
        });
      });
    }
  );
}

// Added, from MapML-MapLibre tests/link-features.spec.ts: map1's features
// response is replaced by a point, a line and a polygon, each in a colour
// nothing else on the map has (its controls and other layer are hidden).
const SHAPES = {
  point: { colour: [255, 0, 0], hex: '#ff0000' },
  line: { colour: [0, 160, 0], hex: '#00a000' },
  polygon: { colour: [0, 0, 255], hex: '#0000ff' }
};
const SHAPES_RESPONSE = `<mapml- xmlns="http://www.w3.org/1999/xhtml">
  <map-head><map-meta name="projection" content="CBMTILE"></map-meta></map-head>
  <map-body>
    <map-feature class="point"><map-geometry cs="gcrs"><map-point>
      <map-coordinates>-75.2202344 45.505204</map-coordinates>
    </map-point></map-geometry></map-feature>
    <map-feature class="line"><map-geometry cs="gcrs"><map-linestring>
      <map-coordinates>-82 49 -68 49</map-coordinates>
    </map-linestring></map-geometry></map-feature>
    <map-feature class="polygon"><map-geometry cs="gcrs"><map-polygon>
      <map-coordinates>-86 38 -80 38 -80 42 -86 42 -86 38</map-coordinates>
    </map-polygon></map-geometry></map-feature>
  </map-body>
</mapml->`;
const ALABAMA_RESPONSE = '**/data/alabama_feature.mapml*';

for (const [is, file] of Object.entries(FILES)) {
  test.describe(
    `A features link's response, its failure and its layer unchecked (${is})`,
    { tag: ['@CBMTILE', `@${is}`] },
    () => {
      requires(test, 'CBMTILE', ...viewerNeeds(is));

      const alabama = (page) =>
        page.locator(MAP1).locator(':scope > map-layer[label="Alabama"]');
      const alabamaLink = (page) => alabama(page).locator('map-link');

      // map1 with its controls and static tiles hidden, and the shapes in
      // their colours.
      async function openShapes(page) {
        await open(page, file, is);
        await page.locator(MAP1).evaluate((map, shapes) => {
          map.controls = false;
          map.querySelector(
            ':scope > map-layer[label="Static MapML with tiles"]'
          ).checked = false;
          const style = document.createElement('map-style');
          style.textContent = Object.entries(shapes)
            .map(
              ([name, { hex }]) => `.${name} { fill: ${hex}; fill-opacity: 1;
              stroke: ${hex}; stroke-opacity: 1; stroke-width: 4; }`
            )
            .join('\n');
          map
            .querySelector(':scope > map-layer[label="Alabama"]')
            .append(style);
        }, SHAPES);
      }

      // How many pixels of map1 each shape's colour is painted on.
      async function painted(page) {
        const capture = await settledMapPixels(page, MAP1, SIZE);
        const counts = {};
        for (const [name, { colour }] of Object.entries(SHAPES)) {
          counts[name] = await countPixelsOfColour(
            page,
            capture,
            colour,
            TOLERANCE
          );
        }
        return counts;
      }

      test('Unchecking the layer leaves nothing it drew on the map, and checking it draws it again', async ({
        page
      }) => {
        await page.route(ALABAMA_RESPONSE, (route) =>
          route.fulfill({ contentType: 'text/mapml', body: SHAPES_RESPONSE })
        );
        await openShapes(page);
        await expect
          .poll(async () =>
            Object.values(await painted(page)).every((n) => n > 20)
          )
          .toBe(true);

        await alabama(page).evaluate((l) => (l.checked = false));
        await expect
          .poll(() => painted(page))
          .toEqual({ point: 0, line: 0, polygon: 0 });

        await alabama(page).evaluate((l) => (l.checked = true));
        await expect
          .poll(async () =>
            Object.values(await painted(page)).every((n) => n > 20)
          )
          .toBe(true);
      });

      test('A failed response leaves the layer working: the next move fetches again', async ({
        page
      }) => {
        const errors = [];
        page.on('pageerror', (error) => errors.push(error.message));
        let failed = 0;
        await page.route(ALABAMA_RESPONSE, (route) => {
          if (failed === 0) {
            failed++;
            return route.fulfill({
              status: 500,
              contentType: 'text/plain',
              body: 'Internal Server Error'
            });
          }
          return route.fulfill({
            contentType: 'text/mapml',
            body: SHAPES_RESPONSE
          });
        });
        await openShapes(page);
        await expect.poll(() => failed).toBe(1);
        await expect(alabama(page)).not.toHaveAttribute('disabled');
        expect(
          await alabamaLink(page).evaluate(
            (l) => l.shadowRoot?.querySelectorAll('map-feature').length ?? 0
          )
        ).toBe(0);

        // a move fetches again, and the response is drawn
        await page.locator(MAP1).evaluate((map) => map.zoomTo(45.6, -75.3, 3));
        await expect
          .poll(async () =>
            Object.values(await painted(page)).every((n) => n > 20)
          )
          .toBe(true);
        expect(errors).toEqual([]);
      });
    }
  );
}
