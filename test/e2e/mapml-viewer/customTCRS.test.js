// Converted for all implementations (mapml-test docs/PLAN.md). Upstream:
// MapML.js test/e2e/mapml-viewer/customTCRS.test.js.
//
// customTCRS.html has three viewers, each switched to a custom projection by
// a script that runs after it has been parsed. The first starts in OSMTILE
// and is switched to "basic", a TCRS whose origin [0, 0] is inside its
// bounds, so its tiles have negative columns and rows: its CBMTILE layer is
// disabled, and its layer of two <map-tile>s (zoom 2, row -23, columns -9
// and -10) in "basic" draws. The second, 500px square, is in "other" (a
// copy of CBMTILE): its static Arizona layer is out of view and disabled,
// and its Alabama layer's <map-link rel="features"> fetches
// data/alabama_feature.mapml, a feature in each of pcrs, tcrs, tilematrix
// and the default coordinate system. The third's script defines "oth:er",
// which defineCustomProjection rejects.
//
// Upstream's tests shared one page in a persistent context, and slept;
// each test now loads the page itself (D4) and waits for what it reads.
// Upstream counted the first viewer's <map-tile> elements, which are the
// fixture's markup whether or not they draw; here the tiles are judged by
// their requests and by where the layer draws (D5): over the part of the
// map the tiles cover in "basic". Upstream read the `d` of the features'
// SVG paths (`_groupEl`, private); here, as in layers/templatedFeatures,
// each feature is styled in a colour nothing else on the map has, and where
// that colour is painted must match upstream's `d`, which is in the map's
// pixels at load. Upstream read the third viewer's script's progress from
// a <p>; that is kept, with the error it stopped on.
//
// Added, from MapML-OpenLayers test/custom-projection-disable.test.js: the
// mismatched layer's <map-extent> is disabled too.
//
// Fixture: alabama_feature.mapml's default-cs feature carries a
// `defaultcs` class, for its colour.
import { test, expect } from '@playwright/test';
import { requires } from '../../helpers/capabilities.js';
import {
  boxOfColour,
  differingPixels,
  mapPixels,
  settledMapPixels,
  trackRequests
} from '../../helpers/render.js';

const MAP1 = 'body > mapml-viewer:nth-child(1)';
const MAP2 = '[data-testid="map2"]';
// The first viewer is the default 300x150; captures take its middle 150px
// square, its full height. The second is 500px square; captures take all
// of it, so their pixels are the map's.
const SIZE1 = 150;
const SIZE2 = 500;
// How far (CSS px) a painted edge may be from where it is expected: half
// a stroke, and antialiasing.
const NEAR = 3;
// MapML-MapLibre's GPU may round a channel one level differently between
// two renders of the same thing.
const TOLERANCE = 2;
// A pixel is a feature's colour when each channel is within this of it.
const COLOUR_TOLERANCE = 8;

// The two <map-tile>s' PCRS box in "basic": columns -10 and -9, row -23 at
// zoom 2 (2048 m/px, 256px tiles), from the origin [0, 0].
const TILES = {
  xmin: -10 * 256 * 2048,
  xmax: -8 * 256 * 2048,
  ymin: 22 * 256 * 2048,
  ymax: 23 * 256 * 2048
};

// Each feature's colour, and the box of upstream's path `d` clipped to the
// map: [[left, right], [top, bottom]].
const FEATURES = {
  // M382 -28L809 -28L809 399L382 399z
  tilematrix: { colour: [255, 0, 255], box: [[382, 500], [0, 399]] },
  // M88 681L21 78L-436 201L-346 561z: its right edge leaves the map at
  // x 68 (from 88,681 to 21,78, at y 500)
  pcrs: { colour: [255, 255, 0], box: [[0, 68], [78, 500]] },
  // M307 456L599 467L612 629L381 599z
  tcrs: { colour: [0, 255, 255], box: [[307, 500], [456, 500]] },
  // M150 429L171 426 ... L139 430L150 429z (Alabama, in gcrs): x from 139
  // to 188, y from 426 to 501
  defaultcs: { colour: [0, 255, 0], box: [[139, 188], [426, 500]] }
};

async function open(page) {
  await page.goto('customTCRS.html', { waitUntil: 'networkidle' });
  await page.waitForLoadState('load');
  await page
    .locator('mapml-viewer')
    .evaluateAll((maps) => Promise.all(maps.map((m) => m.whenLayersReady())));
}

// [[left, right], [top, bottom]] of `pixels`, or null when there are none.
function boxOf(pixels) {
  if (pixels.length === 0) return null;
  const xs = pixels.map(([x]) => x);
  const ys = pixels.map(([, y]) => y);
  return [
    [Math.min(...xs), Math.max(...xs)],
    [Math.min(...ys), Math.max(...ys)]
  ];
}

const isNear = (painted, expected) =>
  [0, 1].every((axis) =>
    [0, 1].every(
      (end) => Math.abs(painted[axis][end] - expected[axis][end]) <= NEAR
    )
  );

// Where PCRS box `b` is in a `size`px square capture of the middle of the
// map, from the map's extent: [[left, right], [top, bottom]], clipped to
// the capture.
function inCapture(map, b, size) {
  return map.evaluate(
    (v, [b, size]) => {
      const tl = v.extent.topLeft.pcrs;
      const br = v.extent.bottomRight.pcrs;
      const res = (br.horizontal - tl.horizontal) / v.clientWidth;
      const dx = (v.clientWidth - size) / 2;
      const dy = (v.clientHeight - size) / 2;
      const clip = (n) => Math.min(size, Math.max(0, n));
      return [
        [
          clip((b.xmin - tl.horizontal) / res - dx),
          clip((b.xmax - tl.horizontal) / res - dx)
        ],
        [
          clip((tl.vertical - b.ymax) / res - dy),
          clip((tl.vertical - b.ymin) / res - dy)
        ]
      ];
    },
    [b, size]
  );
}

test.describe(
  'Playwright Custom TCRS Tests',
  { tag: '@custom-projection' },
  () => {
    requires(test, 'custom-projection');

    test('Simple Custom TCRS, tiles load, mismatched layer disabled', async ({
      page
    }) => {
      const requests = trackRequests(page);
      await open(page);
      const map = page.locator(MAP1);
      await expect(map).toHaveAttribute('projection', 'basic');
      const cbmt = map.locator('map-layer[label="CBMT"]');
      const tiles = map.locator('map-layer[label="Static MapML with tiles"]');
      await expect(cbmt).toHaveAttribute('disabled');
      // Its document's one <map-extent>, in its shadow root once, though the
      // projection change re-attached the layer while it was loading.
      await expect(cbmt.locator('map-extent')).toHaveCount(1);
      await expect(cbmt.locator('map-extent')).toHaveAttribute('disabled');
      await expect(tiles).not.toHaveAttribute('disabled');

      const TILE = /\/data\/cbmt\/3\/c1[67]_r18\.png$/;
      await expect
        .poll(() =>
          Math.min(
            requests.count(/\/c16_r18\.png$/),
            requests.count(/\/c17_r18\.png$/)
          )
        )
        .toBeGreaterThan(0);
      expect(requests.failed.filter((url) => TILE.test(url))).toEqual([]);

      // The layer draws where its tiles are in "basic": all the way across
      // the top of the map, down to their bottom edge.
      await map.evaluate((m) => (m.controls = false));
      const shown = await settledMapPixels(page, MAP1, SIZE1);
      await tiles.evaluate((l) => (l.checked = false));
      const hidden = await settledMapPixels(page, MAP1, SIZE1);
      const drawn = boxOf(
        await differingPixels(page, shown, hidden, TOLERANCE)
      );
      const expected = await inCapture(map, TILES, SIZE1);
      expect(
        drawn && isNear(drawn, expected),
        `drawn ${JSON.stringify(drawn)}, expected ${JSON.stringify(expected)}`
      ).toBe(true);
    });

    test('A projection name containing a colon is invalid', async ({
      page
    }) => {
      const errors = [];
      page.on('pageerror', (e) => errors.push(e.message));
      await open(page);
      // The third viewer's script stopped at defineCustomProjection.
      await expect(page.locator('body > p')).toHaveText('passing');
      expect(errors).toContain('":" is not permitted in projection name');
    });

    test('Complex Custom TCRS, static features loaded, templated features loaded', async ({
      page
    }) => {
      await open(page);
      const map = page.locator(MAP2);
      await expect(map).toHaveAttribute('projection', 'other');
      await expect(map.locator('map-layer[label="Arizona"]')).toHaveAttribute(
        'disabled'
      );
      await expect(
        map.locator('map-layer[label="Alabama"]')
      ).not.toHaveAttribute('disabled');

      // Paint each fetched feature fully in its colour, with a <map-style>
      // in its layer, and hide the controls, which would cover them. The
      // class is doubled to outdo the response's own `.all` rule
      // (fill-opacity 0.7, stroke-dasharray).
      await map.evaluate((m, features) => {
        m.controls = false;
        const style = document.createElement('map-style');
        style.textContent = Object.entries(features)
          .map(([name, { colour }]) => {
            const hex =
              '#' +
              colour.map((n) => n.toString(16).padStart(2, '0')).join('');
            return `.${name}.${name} { fill: ${hex}; fill-opacity: 1;
              stroke: ${hex}; stroke-opacity: 1; stroke-dasharray: none; }`;
          })
          .join('\n');
        m.querySelector('map-layer[label="Alabama"]').appendChild(style);
      }, FEATURES);

      const AS_UPSTREAM = Object.fromEntries(
        Object.keys(FEATURES).map((name) => [name, 'as upstream'])
      );
      await expect
        .poll(async () => {
          const capture = await mapPixels(page, MAP2, SIZE2);
          const out = {};
          for (const [name, { colour, box }] of Object.entries(FEATURES)) {
            const painted = await boxOfColour(
              page,
              capture,
              colour,
              COLOUR_TOLERANCE
            );
            out[name] =
              painted && isNear(painted, box) ? 'as upstream' : painted;
          }
          return out;
        }, 'each feature painted where upstream draws it')
        .toEqual(AS_UPSTREAM);
    });
  }
);
