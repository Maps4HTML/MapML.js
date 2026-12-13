// Converted for all implementations (mapml-test docs/PLAN.md). Upstream:
// MapML.js test/e2e/elements/map-tile/map-tile.test.js.
//
// <map-tile> elements added to or removed from a <map-layer> are drawn, or
// stop being drawn, and of two tiles at the same position the last one is
// drawn. Upstream compared whole-page Leaflet screenshots and read
// MapML.js's internals (_tileDiv, _tileLayer._container, the shadow root's
// <img>s), after fixed sleeps, in one persistent context. Here each test
// loads its own page (D4), in CBMTILE on upstream's fixture and in OSMTILE on
// a counterpart (D3), and what is drawn is judged by pixels (D5): each tile
// image (D8) is mostly one colour that nothing else on the map has, so a
// capture says which tiles are drawn. Upstream's "changing src attribute
// updates tile image" is elements/map-tile/map-tile-row-col-zoom-immutable's
// "src attribute can still be changed after initialization".
//
// Added with the port tests, batch 6, from MapML-OpenLayers
// test/static-tiles.test.js: a <map-tile>'s extent is its cell of the tile
// matrix, and its zoom range is its zoom alone.
import { test, expect } from '@playwright/test';
import { requires } from '../../../helpers/capabilities.js';
import {
  countPixelsOfColour,
  settledMapPixels
} from '../../../helpers/render.js';

const PROJECTIONS = {
  CBMTILE: 'map-tile-test.html',
  OSMTILE: 'map-tile-testOSMTILE.html'
};

const VIEWER = '[data-testid="viewer"]';
// The middle of the map, clear of the controls (their shadows reach 50px in).
const SIZE = 360;
// The middle of the tile under the map centre.
const CENTRE = 40;
// MapML-MapLibre's GPU may round a channel one level differently between
// two renders of the same thing.
const SAME = 2;
// The dominant colours of data/tiles/{red,green,blue}-tile.png.
const COLOURS = {
  red: [237, 28, 36],
  green: [34, 177, 76],
  blue: [0, 162, 232]
};

async function open(page, file) {
  await page.goto(file, { waitUntil: 'networkidle' });
  await page.waitForLoadState('load');
  await page.locator(VIEWER).evaluate((v) => v.whenLayersReady());
}

// The tile under the map centre, at the map's zoom.
const centreTile = (page) =>
  page.locator(VIEWER).evaluate((v) => {
    const zoom = +v.zoom;
    const tl = v.extent.topLeft.tilematrix[zoom];
    const br = v.extent.bottomRight.tilematrix[zoom];
    return {
      zoom,
      col: Math.floor((tl.horizontal + br.horizontal) / 2),
      row: Math.floor((tl.vertical + br.vertical) / 2)
    };
  });

// Append a <map-tile> for `tile` ({zoom, col, row}) drawn from `colour`'s
// image to the layer.
const addTile = (page, tile, colour) =>
  page.locator('map-layer').evaluate(
    (layer, { tile, src }) => {
      const t = document.createElement('map-tile');
      t.setAttribute('zoom', tile.zoom);
      t.setAttribute('row', tile.row);
      t.setAttribute('col', tile.col);
      t.setAttribute('src', src);
      layer.appendChild(t);
    },
    { tile, src: `tiles/${colour}-tile.png` }
  );

// Which tile colours a settled capture of the middle `size` px of the map
// shows.
async function shown(page, size) {
  const capture = await settledMapPixels(page, VIEWER, size);
  const out = {};
  for (const [name, rgb] of Object.entries(COLOURS)) {
    out[name] = (await countPixelsOfColour(page, capture, rgb, SAME)) > 0;
  }
  return out;
}

const expectShown = (page, expected, size = SIZE) =>
  expect
    .poll(() => shown(page, size))
    .toEqual({ red: false, green: false, blue: false, ...expected });

for (const [projection, file] of Object.entries(PROJECTIONS)) {
  test.describe(
    `Map Tile Dynamic Updates Tests (${projection})`,
    { tag: `@${projection}` },
    () => {
      test.beforeEach(async ({ page }) => {
        requires(test, projection);
        await open(page, file);
        // the fixture draws green tiles all over the map
        await expectShown(page, { green: true });
        await expectShown(page, { green: true }, CENTRE);
      });

      test("extent is the tile's cell at its zoom", async ({ page }) => {
        const { zoom, col, row } = await centreTile(page);
        const extent = await page
          .locator(`map-tile[zoom="${zoom}"][col="${col}"][row="${row}"]`)
          .evaluate((tile) => {
            const { projection, zoom, topLeft, bottomRight } = tile.extent;
            return {
              projection,
              zoom,
              topLeft: topLeft.tilematrix[tile.zoom],
              bottomRight: bottomRight.tilematrix[tile.zoom]
            };
          });
        expect(extent.projection).toBe(projection);
        expect(extent.zoom).toEqual({
          minZoom: zoom,
          maxZoom: zoom,
          minNativeZoom: zoom,
          maxNativeZoom: zoom
        });
        expect(extent.topLeft.horizontal).toBeCloseTo(col, 6);
        expect(extent.topLeft.vertical).toBeCloseTo(row, 6);
        expect(extent.bottomRight.horizontal).toBeCloseTo(col + 1, 6);
        expect(extent.bottomRight.vertical).toBeCloseTo(row + 1, 6);
      });

      test('removing map-tile from DOM removes it from map rendering', async ({
        page
      }) => {
        const { zoom, col, row } = await centreTile(page);
        await page
          .locator(`map-tile[zoom="${zoom}"][col="${col}"][row="${row}"]`)
          .evaluate((tile) => tile.remove());
        await expect(page.locator('map-tile')).not.toHaveCount(0);

        // its place is empty, and the other tiles are still drawn
        await expectShown(page, {}, CENTRE);
        await expectShown(page, { green: true });
      });

      test('removing every map-tile leaves nothing drawn', async ({ page }) => {
        await page
          .locator('map-layer')
          .evaluate((layer) =>
            layer.querySelectorAll('map-tile').forEach((t) => t.remove())
          );
        await expect(page.locator('map-tile')).toHaveCount(0);
        await expectShown(page, {});
      });

      test('adding map-tile to DOM renders it on map', async ({ page }) => {
        await addTile(page, await centreTile(page), 'blue');
        await expectShown(page, { blue: true }, CENTRE);
      });

      test('coordinate collision - last tile wins', async ({ page }) => {
        const tile = await centreTile(page);
        await addTile(page, tile, 'red');
        await expectShown(page, { red: true }, CENTRE);

        // Add a second tile at the same position
        await addTile(page, tile, 'blue');
        await expectShown(page, { blue: true }, CENTRE);
        await expect(page.locator('map-tile[src$="red-tile.png"]')).toHaveCount(
          1
        );
      });

      test('tile content replaced while a layer is unchecked is not restored when it is checked again', async ({
        page
      }) => {
        // Regression test for a <map-layer> whose <map-tile> children are
        // generated, as a script rendering tiles for the current view does.
        // Replacing them while the layer is unchecked used to leave the
        // discarded tiles attached to the map, so checking the layer again
        // drew them again alongside the current ones.
        const { zoom, col, row } = await centreTile(page);
        const layer = page.locator('map-layer');
        await layer.evaluate((l) => l.removeAttribute('checked'));
        await expectShown(page, {});

        // While the layer is hidden, replace every tile with a new set drawn
        // from a different image, the way a generator regenerates content
        // for a view that changed while the layer was switched off.
        await layer.evaluate((l) =>
          l.querySelectorAll('map-tile').forEach((t) => t.remove())
        );
        for (const [c, r] of [
          [col - 1, row - 1],
          [col - 1, row],
          [col, row - 1],
          [col, row]
        ]) {
          await addTile(page, { zoom, col: c, row: r }, 'red');
        }
        // nothing is drawn while the layer is unchecked
        await expectShown(page, {});

        await layer.evaluate((l) => l.setAttribute('checked', ''));
        // only the tiles that are still in the DOM may be drawn
        await expectShown(page, { red: true });
      });
    }
  );
}
