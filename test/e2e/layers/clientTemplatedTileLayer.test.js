// Converted for all implementations (mapml-test docs/PLAN.md). Upstream:
// MapML.js test/e2e/layers/clientTemplatedTileLayer.test.js.
//
// A <map-link rel="tile"> without a tref is drawn by the author: the link
// dispatches `tileloadstart` for each tile of the map, and the element the
// listener passes to `e.detail.appendTile()` is drawn in that tile
// (CONTRACT.md, "Custom tiles"; web-map-doc's map-link "Custom Rendering
// API"). Upstream found the elements in Leaflet's `.mapml-tile-group`s, in
// Leaflet's tile order. Here the fixture's listener records each tile and its
// element, so the spec reads the events and judges where each element is
// drawn against the map's `extent`, without naming the renderer (D2):
//
// - the tiles announced are upstream's (the map's tiles, including those
//   beyond the link's extent, which is only two columns wide), each once,
//   with upstream's text;
// - each element covers its tile; a pan announces only the tiles it brings
//   into view; past the link's native zoom its tiles are drawn scaled;
// - unchecking the layer takes its tiles off the map, and checking it again
//   announces them again.
//
// WGS84 is upstream's fixture; clientTemplatedTileLayerOSMTILE.html is the
// same layer in OSMTILE.
import { test, expect } from '@playwright/test';
import { requires } from '../../helpers/capabilities.js';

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

// How far (px) a drawn tile may be from where `extent` puts it: the
// implementations round the map's pixel origin differently.
const TOLERANCE = 1.5;

const PROJECTIONS = {
  WGS84: {
    file: 'clientTemplatedTileLayer.html',
    tiles: ['101', '001', '201', '111', '011', '211'],
    // Brings column 3 into view, keeps columns 1 and 2.
    pan: [0, 45, 1],
    // Past the link's only native zoom (1), within its extent.
    zoomIn: [0, -45, 2]
  },
  OSMTILE: {
    file: 'clientTemplatedTileLayerOSMTILE.html',
    tiles: ['002', '102', '202', '012', '112', '212', '022', '122', '222'],
    pan: [40, 60, 2],
    zoomIn: [20, -45, 3]
  }
};

async function open(page, file) {
  await page.goto(file, { waitUntil: 'networkidle' });
  await page.waitForLoadState('load');
  await page.evaluate(() =>
    document.querySelector('mapml-viewer').whenLayersReady()
  );
}

const announced = (page) =>
  page.evaluate(() =>
    window.customTiles.map((t) => `${t.x}${t.y}${t.zoom}`)
  );

// The tiles the map shows, by `extent`: every tile of the tile matrix at
// `zoom` that overlaps the map by more than a pixel.
async function tilesInView(page, projection, zoom) {
  const { origin, tile0, cols0, rows0 } = TILE_MATRIX[projection];
  const { tl, br, width } = await page.evaluate(() => {
    const viewer = document.querySelector('mapml-viewer');
    const { topLeft, bottomRight } = viewer.extent;
    return {
      tl: topLeft.pcrs,
      br: bottomRight.pcrs,
      width: viewer.clientWidth
    };
  });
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
      tiles.push(`${x}${y}${zoom}`);
    }
  }
  return tiles.sort();
}

// For each tile on the map (its latest element, connected and visible), how
// far (px) its element's box is from where `extent` puts the tile.
function misplacements(page, projection) {
  return page.evaluate(
    ({ origin, tile0 }) => {
      const viewer = document.querySelector('mapml-viewer');
      const v = viewer.getBoundingClientRect();
      const { topLeft, bottomRight } = viewer.extent;
      const tl = topLeft.pcrs;
      const br = bottomRight.pcrs;
      const toX = (x) =>
        viewer.clientLeft +
        ((x - tl.horizontal) / (br.horizontal - tl.horizontal)) *
          viewer.clientWidth;
      const toY = (y) =>
        viewer.clientTop +
        ((tl.vertical - y) / (tl.vertical - br.vertical)) *
          viewer.clientHeight;
      const latest = new Map();
      for (const t of window.customTiles) {
        latest.set(`${t.x}${t.y}${t.zoom}`, t);
      }
      const out = {};
      for (const [key, { x, y, zoom, element }] of latest) {
        if (!element.isConnected || !element.checkVisibility()) continue;
        const span = tile0 / 2 ** zoom;
        const r = element.getBoundingClientRect();
        const expected = [
          toX(origin[0] + x * span),
          toY(origin[1] - y * span),
          toX(origin[0] + (x + 1) * span),
          toY(origin[1] - (y + 1) * span)
        ];
        const drawn = [
          r.left - v.left,
          r.top - v.top,
          r.right - v.left,
          r.bottom - v.top
        ];
        out[key] = Math.max(
          ...drawn.map((d, i) => Math.abs(d - expected[i]))
        );
      }
      return out;
    },
    TILE_MATRIX[projection]
  );
}

// The tiles whose element is on the map.
const shown = (page) =>
  page.evaluate(() =>
    [
      ...new Set(
        window.customTiles
          .filter(
            (t) => t.element.isConnected && t.element.checkVisibility()
          )
          .map((t) => `${t.x}${t.y}${t.zoom}`)
      )
    ].sort()
  );

// Every tile the map shows has its element where `extent` puts the tile.
async function expectTilesInPlace(page, projection, zoom) {
  await expect
    .poll(async () => {
      const expected = await tilesInView(page, projection, zoom);
      const off = await misplacements(page, projection);
      return expected.length > 0
        ? expected.filter((tile) => !(off[tile] < TOLERANCE))
        : ['none in view'];
    }, 'tiles not where extent puts them')
    .toEqual([]);
}

async function moveTo(page, [lat, lon, zoom]) {
  await page.evaluate(
    ([lat, lon, zoom]) =>
      document.querySelector('mapml-viewer').zoomTo(lat, lon, zoom),
    [lat, lon, zoom]
  );
  await expect
    .poll(() =>
      page.evaluate(() => +document.querySelector('mapml-viewer').zoom)
    )
    .toBe(zoom);
}

for (const [projection, { file, tiles, pan, zoomIn }] of Object.entries(
  PROJECTIONS
)) {
  test.describe(
    `Playwright Client Tile Tests (${projection})`,
    { tag: `@${projection}` },
    () => {
      requires(test, projection);

      test.beforeEach(async ({ page }) => {
        await open(page, file);
      });

      test('Custom Tiles Loaded In, Accurate Coordinates', async ({
        page
      }) => {
        await expect
          .poll(async () => (await announced(page)).sort())
          .toEqual([...tiles].sort());
        // Each tile once, and its element drawn, with its coordinates.
        expect(await announced(page)).toHaveLength(tiles.length);
        expect(await shown(page)).toEqual([...tiles].sort());
        expect(
          await page.evaluate(() =>
            window.customTiles.map((t) => t.element.textContent)
          )
        ).toEqual(await announced(page));
      });

      test('Each custom tile covers its tile on the map', async ({ page }) => {
        const zoom = Number(tiles[0].at(-1));
        await expect.poll(async () => (await announced(page)).length).toBe(
          tiles.length
        );
        await expectTilesInPlace(page, projection, zoom);

        // A pan announces the tiles it brings into view, and not again
        // those that stay.
        await moveTo(page, pan);
        await expectTilesInPlace(page, projection, zoom);
        const after = await announced(page);
        for (const tile of await tilesInView(page, projection, zoom)) {
          expect(
            after.filter((t) => t === tile),
            `tile ${tile} announced once`
          ).toHaveLength(1);
        }

        // Past the link's native zoom, its native tiles are drawn scaled.
        await moveTo(page, zoomIn);
        await expectTilesInPlace(page, projection, zoom);
        expect(
          new Set((await announced(page)).map((t) => t.at(-1))),
          'only native tiles'
        ).toEqual(new Set([String(zoom)]));
      });

      test('Unchecking the layer removes its custom tiles, checking it announces them again', async ({
        page
      }) => {
        await expect.poll(async () => (await announced(page)).length).toBe(
          tiles.length
        );
        await page.evaluate(() => {
          document.querySelector('map-layer').checked = false;
        });
        await expect.poll(() => shown(page)).toEqual([]);

        await page.evaluate(() => {
          window.customTiles.length = 0;
          document.querySelector('map-layer').checked = true;
        });
        await expect
          .poll(async () => (await announced(page)).sort())
          .toEqual([...tiles].sort());
        expect(await shown(page)).toEqual([...tiles].sort());
      });
    }
  );
}
