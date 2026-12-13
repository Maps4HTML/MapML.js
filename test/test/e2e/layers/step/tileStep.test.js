// Converted for all implementations (mapml-test docs/PLAN.md). Upstream:
// MapML.js test/e2e/layers/step/tileStep.test.js (via request.js).
//
// A <map-input type="zoom" step="n"> makes its <map-link rel="tile">s fetch
// tiles only at the multiples of n within its native zooms (min/max), and
// beyond them at the nearest; at the zooms between, those tiles are drawn
// scaled (web-map-doc's map-input `step`; CONTRACT.md "Tile zooms").
//
// Upstream zoomed in a step at a time with the keyboard, in one persistent
// context, counting Leaflet's tile requests (how many, and which came last)
// against maps4html.org. The counts and the order are Leaflet's; what they
// meant is which zoom the tiles were fetched at, and that a zoom within a
// step fetches nothing. So each test loads the page itself (D4), moves with
// the viewer's zoomTo(), and checks that every tile fetched is at the
// expected zoom and that they include every tile of the view at that zoom;
// at a zoom within a step, or past the native zooms, that nothing is
// fetched and the layer is still drawn (D5: unchecking it changes the map),
// so from the tiles already fetched, scaled. The tiles are vendored (D8).
//
// WGS84 is upstream's fixture (a TMS link: its rows count up from the
// bottom); templatedTileLayerStepOSMTILE.html is an OSMTILE counterpart
// (D3) with step="2" on the vendored OpenStreetMap tiles, where zoom 3 draws
// zoom 2's tiles and zoom 4, past the native max of 3, zoom 3's.
import { test, expect } from '@playwright/test';
import { requires } from '../../../helpers/capabilities.js';
import {
  trackRequests,
  mapPixels,
  countDifferingPixels
} from '../../../helpers/render.js';

const VIEWER = 'mapml-viewer';
const SIZE = 200;
// A channel difference within this is the same pixel (MapML-MapLibre's GPU
// can differ by a level between two renderings of the same map).
const TOLERANCE = 2;
// The fewest pixels the layer covers in the capture: removing it changes
// more.
const DRAWN = 1000;

// Tile matrix origin and the PCRS size of a tile at zoom 0.
const TILE_MATRIX = {
  WGS84: { origin: [-180, 90], tile0: 180, cols0: 2, rows0: 1 },
  OSMTILE: {
    origin: [-20037508.342789244, 20037508.342789244],
    tile0: 40075016.68557849,
    cols0: 1,
    rows0: 1
  }
};

const PROJECTIONS = {
  WGS84: {
    file: 'step/templatedTileLayerStep.html',
    tiles: /\/tiles\/tms\/(\d+)\/(\d+)\/(\d+)\.png$/,
    tms: true,
    centre: [-10, -112],
    // The fixture's zoom, and the zoom of the tiles fetched at it.
    onAdd: [1, 0],
    // Zooming in from the first zoom to the second fetches the third's
    // tiles, or (null) none.
    zooms: [
      [1, 2, null],
      [2, 3, 3],
      [3, 4, null],
      [4, 5, 4],
      [5, 6, null]
    ],
    // At the zoom, a move to the centre fetches the tiles at the tile zoom
    // it brings into view.
    pan: { zoom: 4, centre: [11.1, -112], tileZoom: 3 }
  },
  OSMTILE: {
    file: 'step/templatedTileLayerStepOSMTILE.html',
    tiles: /\/tiles\/osmtile\/(\d+)\/(\d+)\/(\d+)\.png$/,
    tms: false,
    centre: [20, -75],
    onAdd: [1, 0],
    zooms: [
      [1, 2, 2],
      [2, 3, null],
      [3, 4, 3],
      [4, 5, null]
    ],
    pan: { zoom: 3, centre: [20, 30], tileZoom: 2 }
  }
};

async function open(page, file) {
  await page.goto(file, { waitUntil: 'networkidle' });
  await page.waitForLoadState('load');
  await page.locator(VIEWER).evaluate((v) => v.whenLayersReady());
}

// The map, once it has looked the same, and fetched nothing more, for a
// second: the implementation has fetched what this view needs.
async function settle(page, requests) {
  let previous = null;
  let count = -1;
  let same = 0;
  for (let i = 0; i < 80; i++) {
    const current = await mapPixels(page, VIEWER, SIZE);
    const n = requests.urls.length;
    same = previous?.equals(current) && n === count ? same + 1 : 0;
    if (same === 4) return current;
    previous = current;
    count = n;
    await page.waitForTimeout(250);
  }
  throw new Error('the map kept changing');
}

async function moveTo(page, requests, [lat, lon], zoom) {
  await page
    .locator(VIEWER)
    .evaluate((v, [lat, lon, zoom]) => v.zoomTo(lat, lon, zoom), [
      lat,
      lon,
      zoom
    ]);
  await expect.poll(() => page.locator(VIEWER).evaluate((v) => +v.zoom)).toBe(
    zoom
  );
  return settle(page, requests);
}

// Each tile fetched, as `zoom/col/row` with the row counted down from the
// top of the tile matrix.
function fetched(requests, { tiles, tms }) {
  return requests.urls.map((url) => {
    const [, z, col, row] = url.match(tiles).map(Number);
    return `${z}/${col}/${tms ? 2 ** z - 1 - row : row}`;
  });
}

// Every tile of the tile matrix at `zoom` that the map shows more than a
// pixel of, as `zoom/col/row`.
async function tilesInView(page, projection, zoom) {
  const { origin, tile0, cols0, rows0 } = TILE_MATRIX[projection];
  const { tl, br, width } = await page.locator(VIEWER).evaluate((v) => ({
    tl: v.extent.topLeft.pcrs,
    br: v.extent.bottomRight.pcrs,
    width: v.clientWidth
  }));
  const span = tile0 / 2 ** zoom;
  const px = (br.horizontal - tl.horizontal) / width;
  const col = (x) => Math.floor((x - origin[0]) / span);
  const row = (y) => Math.floor((origin[1] - y) / span);
  const tiles = [];
  for (
    let x = Math.max(0, col(tl.horizontal + px));
    x <= Math.min(cols0 * 2 ** zoom - 1, col(br.horizontal - px));
    x++
  ) {
    for (
      let y = Math.max(0, row(tl.vertical - px));
      y <= Math.min(rows0 * 2 ** zoom - 1, row(br.vertical + px));
      y++
    ) {
      tiles.push(`${zoom}/${x}/${y}`);
    }
  }
  return tiles;
}

// The tiles fetched are all at `tileZoom`, and with those fetched `before`,
// they take in the view.
async function expectFetchedAt(
  page,
  requests,
  projection,
  tileZoom,
  before = []
) {
  const tiles = fetched(requests, PROJECTIONS[projection]);
  expect(
    new Set(tiles.map((t) => +t.split('/')[0])),
    'the zoom of the tiles fetched'
  ).toEqual(new Set([tileZoom]));
  const missing = (await tilesInView(page, projection, tileZoom)).filter(
    (t) => !tiles.includes(t) && !before.includes(t)
  );
  expect(missing, 'tiles in view not fetched').toEqual([]);
}

// The layer is drawn: unchecking it changes the map.
async function expectDrawn(page, requests, withLayer) {
  await page.locator('map-layer').evaluate((l) => (l.checked = false));
  const without = await settle(page, requests);
  expect(
    await countDifferingPixels(page, withLayer, without, TOLERANCE)
  ).toBeGreaterThan(DRAWN);
}

for (const [projection, { file, centre, onAdd, zooms, pan }] of Object.entries(
  PROJECTIONS
)) {
  test.describe(
    `Templated tile layer with step (${projection})`,
    { tag: `@${projection}` },
    () => {
      requires(test, projection);

      let requests;
      test.beforeEach(async ({ page }) => {
        requests = trackRequests(page, PROJECTIONS[projection].tiles);
        await open(page, file);
      });

      test(`On add requests zoom level ${onAdd[1]}`, async ({ page }) => {
        const drawn = await settle(page, requests);
        await expectFetchedAt(page, requests, projection, onAdd[1]);
        await expectDrawn(page, requests, drawn);
      });

      for (const [from, to, tileZoom] of zooms) {
        const what =
          tileZoom === null
            ? 'requests nothing, draws the tiles it has'
            : `requests zoom level ${tileZoom}`;
        test(`At zoom level ${from}, zooming in to ${to} ${what}`, async ({
          page
        }) => {
          if (from !== onAdd[0]) {
            await moveTo(page, requests, centre, from);
          } else {
            await settle(page, requests);
          }
          requests.clear();
          const drawn = await moveTo(page, requests, centre, to);
          if (tileZoom === null) {
            expect(fetched(requests, PROJECTIONS[projection])).toEqual([]);
            await expectDrawn(page, requests, drawn);
          } else {
            await expectFetchedAt(page, requests, projection, tileZoom);
          }
        });
      }

      test('Panning makes new request as needed', async ({ page }) => {
        await moveTo(page, requests, centre, pan.zoom);
        const before = fetched(requests, PROJECTIONS[projection]);
        requests.clear();
        await moveTo(page, requests, pan.centre, pan.zoom);
        await expectFetchedAt(
          page,
          requests,
          projection,
          pan.tileZoom,
          before
        );
        expect(
          fetched(requests, PROJECTIONS[projection]).filter(
            (t) => !before.includes(t)
          ),
          'tiles new to the view'
        ).not.toEqual([]);
      });
    }
  );
}
