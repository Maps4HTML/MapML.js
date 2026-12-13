// Converted for all implementations (mapml-test docs/PLAN.md). Upstream:
// MapML.js test/e2e/layers/templatedMapMLTileLayer.test.js.
//
// templatedMapMLTileLayer.html has one full-window OSMTILE <mapml-viewer> at
// zoom 2, with one <map-link rel="tile" type="text/mapml"> whose tiles are
// MapML documents of countries (data/tiles/osmtile/{zoom}/{row}/{col}.mapml,
// every tile of zooms 0 and 2 with rows 0 to 2). Its location inputs bound it
// to columns 15 to 19 and rows 20 to 23 of zoom 6, i.e. columns 0 and 1 of
// row 1 at zoom 2, and its zoom input's native zooms are 0 to 2 while the
// link draws to zoom 6, so beyond zoom 2 the zoom 2 tiles are drawn scaled
// (docs/CONTRACT.md, "Tile zooms").
//
// Upstream counted the <svg>s in the link's Leaflet tile container
// (_templatedLayer._container) after a fixed wait: 2. Now the tiles spanning
// the link's extent are read from its `extent`, and (D5) the spec checks that
// only their documents are fetched, out of the twelve in view, and that the
// map is drawn on within them and nowhere else (hiding the layer changes
// those pixels only). A second test zooms in past the native zooms: nothing
// more is fetched and the zoom 2 tiles are still drawn. The fixture and its
// data are OSMTILE's, and the spec is about its tile matrix (D3).
//
// Supersedes MapML-OpenLayers test/text-mapml-tiles.test.js's "only the tile
// documents covering the view are requested" test.
import { test, expect } from '@playwright/test';
import { requires } from '../../helpers/capabilities.js';
import { move } from '../../helpers/featureIndex.js';
import {
  countDifferingPixels,
  settledMapPixels,
  trackRequests
} from '../../helpers/render.js';

const VIEWER = 'mapml-viewer';
const TILE_SIZE = 256;
// Strokes along a tile's edge reach a little past it.
const MARGIN = 4;
// The map's sides are left out of what is compared beyond the tiles: the
// controls are there, and MapML.js redraws its attribution button when a
// layer is hidden.
const CONTROLS = 60;
// MapML-MapLibre's GPU compositing can be a level off between captures.
const TOLERANCE = 2;
const TILE_DOCUMENT = /\/tiles\/osmtile\/(\d+)\/(\d+)\/(\d+)\.mapml$/;

const viewer = (page) => page.locator(VIEWER);
const layer = (page) => page.locator('map-layer');
const link = (page) => page.getByTestId('templated-link');

async function open(page) {
  const requests = trackRequests(page, TILE_DOCUMENT);
  await page.goto('templatedMapMLTileLayer.html', {
    waitUntil: 'networkidle'
  });
  await page.waitForLoadState('load');
  await viewer(page).evaluate((v) => v.whenLayersReady());
  return requests;
}

// The tile documents fetched, as `zoom/row/col`, each once.
const fetched = (requests) =>
  [
    ...new Set(
      requests.urls.map((url) => {
        const [, zoom, row, col] = url.match(TILE_DOCUMENT);
        return `${zoom}/${row}/${col}`;
      })
    )
  ].sort();

// The tiles of the map's zoom that the link's extent spans (MapML.js
// TemplatedTileLayer: the tile matrix bounds of the template's extent).
function spannedTiles(page) {
  return link(page).evaluate((l) => {
    const zoom = +l.closest('mapml-viewer').zoom;
    const tl = l.extent.topLeft.tilematrix[zoom];
    const br = l.extent.bottomRight.tilematrix[zoom];
    const tiles = [];
    for (let row = Math.floor(tl.vertical); row <= br.vertical; row++) {
      for (let col = Math.floor(tl.horizontal); col <= br.horizontal; col++) {
        tiles.push({ zoom, row, col });
      }
    }
    return tiles;
  });
}

// A tile's box on the page, from the map's extent at its zoom.
function tileBox(page, { zoom, row, col }) {
  return viewer(page).evaluate(
    (v, { zoom, row, col, size }) => {
      const tl = v.extent.topLeft.tilematrix[zoom];
      const r = v.getBoundingClientRect();
      return {
        x: r.left + v.clientLeft + (col - tl.horizontal) * size,
        y: r.top + v.clientTop + (row - tl.vertical) * size,
        width: size,
        height: size
      };
    },
    { zoom, row, col, size: TILE_SIZE }
  );
}

// The page's pixels in `clip`, once two captures agree.
async function settled(page, clip) {
  let previous = null;
  await expect
    .poll(async () => {
      const current = await page.screenshot({ clip });
      const same = previous !== null && current.equals(previous);
      previous = current;
      return same;
    })
    .toBe(true);
  return previous;
}

// How many pixels of each clip hiding the layer changes.
async function drawnIn(page, clips) {
  const shown = [];
  for (const clip of clips) shown.push(await settled(page, clip));
  await layer(page).evaluate((l) => (l.checked = false));
  const counts = [];
  for (const [i, clip] of clips.entries()) {
    const hidden = await settled(page, clip);
    counts.push(await countDifferingPixels(page, shown[i], hidden, TOLERANCE));
  }
  await layer(page).evaluate((l) => (l.checked = true));
  return counts;
}

test.describe(
  'Playwright TemplatedMapMLTile Layer Tests',
  { tag: '@OSMTILE' },
  () => {
    requires(test, 'OSMTILE');

    test('Test that ONLY tiles spanning the layer extent are loaded and rendered', async ({
      page
    }) => {
      const requests = await open(page);
      const tiles = await spannedTiles(page);
      // Upstream's count: columns 0 and 1 of row 1.
      expect(tiles).toHaveLength(2);
      const expected = tiles.map((t) => `${t.zoom}/${t.row}/${t.col}`).sort();
      await expect.poll(() => fetched(requests)).toEqual(expected);
      await settledMapPixels(page, VIEWER, 200);
      expect(fetched(requests)).toEqual(expected);
      expect(requests.failed).toEqual([]);

      // The two tiles are side by side: their box, and the rest of the map
      // clear of the controls.
      const [left, right] = await Promise.all(
        tiles.map((t) => tileBox(page, t))
      );
      const map = await viewer(page).evaluate((v, inset) => {
        const r = v.getBoundingClientRect();
        return {
          x: r.left + v.clientLeft + inset,
          y: r.top + v.clientTop,
          width: v.clientWidth - 2 * inset,
          height: v.clientHeight
        };
      }, CONTROLS);
      const box = {
        x0: Math.max(map.x, left.x - MARGIN),
        y0: Math.max(map.y, left.y - MARGIN),
        x1: Math.min(map.x + map.width, right.x + right.width + MARGIN),
        y1: Math.min(map.y + map.height, left.y + left.height + MARGIN)
      };
      const outside = [
        // above, below, left and right of the tiles
        { x: map.x, y: map.y, width: map.width, height: box.y0 - map.y },
        {
          x: map.x,
          y: box.y1,
          width: map.width,
          height: map.y + map.height - box.y1
        },
        { x: map.x, y: box.y0, width: box.x0 - map.x, height: box.y1 - box.y0 },
        {
          x: box.x1,
          y: box.y0,
          width: map.x + map.width - box.x1,
          height: box.y1 - box.y0
        }
      ].filter((clip) => clip.width > 0 && clip.height > 0);
      expect(outside.length).toBeGreaterThan(0);

      const counts = await drawnIn(page, [left, right, ...outside]);
      // Each tile is drawn...
      expect(counts[0]).toBeGreaterThan(1000);
      expect(counts[1]).toBeGreaterThan(1000);
      // ...and nothing else.
      expect(counts.slice(2)).toEqual(outside.map(() => 0));
    });

    test('Beyond its native zooms, the link draws the tiles of its last native zoom, fetching nothing more', async ({
      page
    }) => {
      const requests = await open(page);
      await expect.poll(() => fetched(requests)).toHaveLength(2);
      await settledMapPixels(page, VIEWER, 200);
      const atLoad = fetched(requests);
      // Native zooms 0 to 2; the link draws to zoom 6.
      await expect
        .poll(() =>
          link(page).evaluate((l) => [
            l.extent.zoom.maxNativeZoom,
            l.extent.zoom.maxZoom
          ])
        )
        .toEqual([2, 6]);

      for (const zoom of [3, 6]) {
        // Within the link's extent (columns 15 to 19, rows 20 to 23 of
        // zoom 6), so in view at every zoom.
        await move(viewer(page), null, () =>
          viewer(page).evaluate((v, z) => v.zoomTo(48, -82, z), zoom)
        );
        await expect(viewer(page)).toHaveAttribute('zoom', String(zoom));
        await expect(layer(page)).not.toHaveAttribute('disabled');
        const map = await viewer(page).boundingBox();
        const middle = {
          x: map.x + map.width / 2 - 150,
          y: map.y + map.height / 2 - 150,
          width: 300,
          height: 300
        };
        const [drawn] = await drawnIn(page, [middle]);
        expect(drawn).toBeGreaterThan(1000);
        expect(fetched(requests)).toEqual(atLoad);
      }
    });
  }
);
