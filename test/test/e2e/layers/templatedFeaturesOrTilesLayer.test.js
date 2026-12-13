// Converted for all implementations (mapml-test docs/PLAN.md). Upstream:
// MapML.js test/e2e/layers/templatedFeaturesOrTilesLayer.test.js.
//
// templatedFeaturesOrTiles.html has one CBMTILE <mapml-viewer> with a
// <map-layer src="data/features-tiles-extents.mapml">. That document has four
// <map-feature>s, a <map-tile> and a <map-extent> whose
// <map-link rel="features"> fetches the same document again. The layer's
// shadow root holds all six; the link's holds the features and the tile but
// never the <map-extent>, which would fetch the document again, and so on
// without end (docs/CONTRACT.md, "Link elements").
//
// Upstream ran in one persistent context with slowMo, slept, and counted the
// two shadow roots. Each test now loads its own page (D4) and polls the
// counts. Added: the document is fetched twice (for the layer, and for its
// link's response) and no more, which is what the counts were guarding.
// MapML-MapLibre fetched it three times: a <map-layer src> in the page's
// markup fetched its document twice (fixed; MapML.js ignores the upgrade's
// initial src change, layer.js #hasConnected).
//
// Added, the <map-tile src> base (docs/CONTRACT.md, "Tile elements"): a
// relative src resolves against the tile's document, as a <map-link>'s href
// and tref do. The document's tile src was "data/cbmt/0/c3_r3.png", which
// only worked resolved against the page: MapML.js and MapML-OpenLayers did
// that, MapML-MapLibre resolved it against the document and got a 404. It is
// now "cbmt/0/c3_r3.png", right only against the document (/data/). Two more
// tests take a tile's document from another folder than the page and the
// link's own document (data/tiles/cbmt/tile-response.mapml, at /data/cbmt/),
// so only that document's URL resolves its tile: as a features response, and
// as a text/mapml tile.
//
// The spec stays in CBMTILE, upstream's fixture (D3): the document's features
// are in pcrs, tcrs and tilematrix coordinates of CBMTILE, and its tile is a
// CBMTILE tile.
//
// Added with the port tests, batch 5, on data/tiles/cbmt/draw-order/0/3/4.mapml:
// a feature, a red <map-tile> of column 3, row 4 at zoom 0, another feature,
// fetched as a features response (templatedFeaturesOrTilesDrawOrder.html)
// and as a text/mapml tile (templatedFeaturesOrTilesDrawOrderTile.html, no
// other tile having a document). Both draw in DOM order (docs/CONTRACT.md,
// "Drawing order"): the tile covers the first feature and the second covers
// the tile, which is drawn in its cell and nowhere else; removing the layer
// takes it all off the map. A <map-layer src> added after the map is ready,
// with a features link (draw-order-layer.mapml) or a text/mapml link whose
// tiles have no styles (draw-order-tile-layer.mapml, styled by its
// <map-head>), draws without a move. After a move, a features response's
// <map-tile>s are drawn in place of the previous one's. From
// MapML-OpenLayers test/templated-tiles.test.js, text-mapml-tiles.test.js and
// spearfish.test.js, and MapML-MapLibre tests/link-tile-mapml.spec.ts,
// wms-tile-mapml.spec.ts, spearfish-wms-mapml-tile.spec.ts,
// link-features.spec.ts and link-features-tiles.spec.ts.
//
// Supersedes MapML-MapLibre tests/link-features.spec.ts's "remote-mode graft
// filters out <map-extent> from the fetched fragment" test.
import { test, expect } from '@playwright/test';
import { requires } from '../../helpers/capabilities.js';
import { countPixelsOfColour, trackRequests } from '../../helpers/render.js';

const DOCUMENT = /\/features-tiles-extents\.mapml(\?|$)/;
const TILE = /\/c3_r3\.png$/;
// data/tiles/red-tile.png, and the fixtures' feature fill
const RED = [237, 28, 36];
const BLUE = [0, 0, 255];

const viewer = (page) => page.getByTestId('map');
const layer = (page) => page.getByTestId('test-layer');
const count = (locator, selector) =>
  locator.evaluate(
    (el, s) => el.shadowRoot?.querySelectorAll(s).length ?? 0,
    selector
  );

async function open(page, fixture) {
  const requests = trackRequests(page, /\.(png|mapml)(\?|$)/);
  await page.goto(fixture, { waitUntil: 'networkidle' });
  await page.waitForLoadState('load');
  await viewer(page).evaluate((v) => v.whenLayersReady());
  return requests;
}

// Every request for the tile is for `path`, and at least one was made.
async function expectTileFrom(page, requests, path) {
  await expect.poll(() => requests.count(TILE)).toBeGreaterThan(0);
  const expected = new URL(path, page.url()).href;
  expect(requests.urls.filter((url) => TILE.test(url))).toEqual(
    Array(requests.count(TILE)).fill(expected)
  );
  expect(requests.failed).toEqual([]);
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

test.describe('Tests to confirm that content cannot be recursively loaded @CBMTILE', () => {
  test.beforeEach(() => requires(test, 'CBMTILE'));

  test('Contents of features-tiles-extents.mapml copied to map-layer shadow root', async ({
    page
  }) => {
    await open(page, 'templatedFeaturesOrTiles.html');
    await expect
      .poll(() => count(layer(page), 'map-feature, map-tile, map-extent'))
      .toBe(6);
  });

  test('Contents of features-tiles-extents.mapml SELECTIVELY copied to map-link shadow root', async ({
    page
  }) => {
    await open(page, 'templatedFeaturesOrTiles.html');
    const link = page.getByTestId('test-link');
    await expect.poll(() => count(link, 'map-feature, map-tile')).toBe(5);
    // Neither the <map-extent> nor so its <map-link> was copied again.
    expect(await count(link, 'map-extent, map-link')).toBe(0);
    await expect(link).toHaveCount(1);
  });

  test('features-tiles-extents.mapml is fetched for the layer and for its link, and no more', async ({
    page
  }) => {
    const requests = await open(page, 'templatedFeaturesOrTiles.html');
    await expect
      .poll(() => count(page.getByTestId('test-link'), 'map-feature'))
      .toBe(4);
    await expect.poll(() => requests.count(DOCUMENT)).toBe(2);
    // A recursive fetch would follow the response's graft: give it time to.
    await page.waitForTimeout(1000);
    expect(requests.count(DOCUMENT)).toBe(2);
  });

  test('A <map-tile src> in a layer document and in its link response is relative to the document', async ({
    page
  }) => {
    const requests = await open(page, 'templatedFeaturesOrTiles.html');
    await expectTileFrom(page, requests, '/data/cbmt/0/c3_r3.png');
  });

  test('A <map-tile src> in a features response is relative to the response', async ({
    page
  }) => {
    const requests = await open(
      page,
      'templatedFeaturesOrTilesResponseBase.html'
    );
    await expect
      .poll(() => count(page.getByTestId('test-link'), 'map-tile'))
      .toBe(1);
    await expectTileFrom(page, requests, '/data/cbmt/0/c3_r3.png');
  });

  test('A <map-tile src> in a text/mapml tile is relative to the tile', async ({
    page
  }) => {
    const requests = await open(page, 'templatedFeaturesOrTilesTileBase.html');
    await expectTileFrom(page, requests, '/data/cbmt/0/c3_r3.png');
  });

  for (const [what, fixture] of [
    ['A features response', 'templatedFeaturesOrTilesDrawOrder.html'],
    ['A text/mapml tile', 'templatedFeaturesOrTilesDrawOrderTile.html']
  ]) {
    test(`${what} draws its <map-tile> and features in DOM order, the tile in its cell only`, async ({
      page
    }) => {
      const requests = await open(page, fixture);
      await expect
        .poll(() => requests.count(/\/red-tile\.png$/))
        .toBeGreaterThan(0);
      const map = await viewer(page).evaluate((v) => {
        const r = v.getBoundingClientRect();
        return {
          x: r.left + v.clientLeft,
          y: r.top + v.clientTop,
          width: v.clientWidth,
          height: v.clientHeight
        };
      });
      // A box in the tile matrix of zoom 0, on the page, a margin in from
      // its edges.
      const box = (x0, y0, x1, y1, margin = 0) =>
        viewer(page).evaluate(
          (v, { x0, y0, x1, y1, margin, map }) => {
            const tl = v.extent.topLeft.tilematrix[0];
            return {
              x: map.x + (x0 - tl.horizontal) * 256 + margin,
              y: map.y + (y0 - tl.vertical) * 256 + margin,
              width: (x1 - x0) * 256 - 2 * margin,
              height: (y1 - y0) * 256 - 2 * margin
            };
          },
          { x0, y0, x1, y1, margin, map }
        );
      const cell = await box(3, 4, 4, 5);
      // The whole cell is on the map (which has no controls).
      expect(cell.x).toBeGreaterThan(map.x);
      expect(cell.y).toBeGreaterThan(map.y);
      expect(cell.x + cell.width).toBeLessThan(map.x + map.width);
      expect(cell.y + cell.height).toBeLessThan(map.y + map.height);
      const under = await box(3.1, 4.1, 3.4, 4.9, 4);
      const over = await box(3.6, 4.1, 3.9, 4.9, 4);

      const count = async (clip, colour) =>
        countPixelsOfColour(page, await settled(page, clip), colour, 10);
      // the over feature is drawn before anything is compared
      await expect.poll(() => count(over, BLUE)).toBeGreaterThan(0);
      const overArea = over.width * over.height;
      const underArea = under.width * under.height;
      // The tile covers the feature before it...
      expect(await count(under, BLUE)).toBe(0);
      expect(await count(under, RED)).toBeGreaterThan(underArea / 2);
      // ...and the feature after it covers the tile.
      expect(await count(over, RED)).toBe(0);
      expect(await count(over, BLUE)).toBeGreaterThan(overArea * 0.95);
      // The tile is drawn in its cell, and nowhere else.
      expect(await count(map, RED)).toBe(await count(cell, RED));
      expect(await count(cell, RED)).toBeGreaterThan(
        (cell.width * cell.height) / 2
      );
    });

    // Added, from MapML-MapLibre tests/link-tile-mapml.spec.ts: removing the
    // layer takes what it drew, tile image and features, off the map.
    test(`Removing the layer of ${what.toLowerCase()} takes its <map-tile> and features off the map`, async ({
      page
    }) => {
      await open(page, fixture);
      const map = await viewer(page).evaluate((v) => {
        const r = v.getBoundingClientRect();
        return {
          x: r.left + v.clientLeft,
          y: r.top + v.clientTop,
          width: v.clientWidth,
          height: v.clientHeight
        };
      });
      const count = async (colour) =>
        countPixelsOfColour(page, await settled(page, map), colour, 10);
      await expect.poll(() => count(BLUE)).toBeGreaterThan(1000);
      expect(await count(RED)).toBeGreaterThan(1000);

      await layer(page).evaluate((l) => l.remove());
      await expect.poll(() => count(BLUE)).toBe(0);
      expect(await count(RED)).toBe(0);
    });
  }
  // The whole map, on the page.
  const mapBox = (page) =>
    viewer(page).evaluate((v) => {
      const r = v.getBoundingClientRect();
      return {
        x: r.left + v.clientLeft,
        y: r.top + v.clientTop,
        width: v.clientWidth,
        height: v.clientHeight
      };
    });
  const GREEN = [34, 177, 76];

  // Added, from MapML-MapLibre tests/link-features.spec.ts: a <map-layer
  // src> added by script after the map is ready, whose document has a
  // features link, fetches and draws its response with no move. And from
  // MapML-OpenLayers test/text-mapml-tiles.test.js, the same with a
  // text/mapml link, whose tiles have no styles: the <map-style> in the
  // layer's <map-head> styles their features.
  for (const [what, src] of [
    ['features response', 'data/cbmt/draw-order-layer.mapml'],
    ['text/mapml tiles', 'data/cbmt/draw-order-tile-layer.mapml']
  ])
    test(`A remote layer added after the map is ready draws its ${what} without a move`, async ({
      page
    }) => {
      await open(page, 'templatedFeaturesOrTilesDrawOrder.html');
      await layer(page).evaluate((l) => l.remove());
      const map = await mapBox(page);
      const count = async (colour) =>
        countPixelsOfColour(page, await settled(page, map), colour, 10);
      expect(await count(RED)).toBe(0);
      const view = () =>
        viewer(page).evaluate((v) => [v.lat, v.lon, v.zoom].join());
      const before = await view();

      await viewer(page).evaluate(async (v, src) => {
        v.insertAdjacentHTML(
          'beforeend',
          `<map-layer label="Added" src="${src}" checked></map-layer>`
        );
        await v.lastElementChild.whenReady();
      }, src);
      await expect.poll(() => count(BLUE)).toBeGreaterThan(1000);
      expect(await count(RED)).toBeGreaterThan(1000);
      expect(await view()).toBe(before);
    });

  // Added, from MapML-MapLibre tests/link-features-tiles.spec.ts: after a
  // move, the <map-tile>s of the new response are drawn in place of the
  // previous one's, and nothing fails.
  test("A features response's <map-tile>s are replaced by the next response's after a move", async ({
    page
  }) => {
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    let responses = 0;
    await page.route('**/draw-order/0/3/4.mapml?*', (route) => {
      // the first response's tile is red, in column 3; the next ones'
      // green, in column 2
      const [col, colour] = responses++ === 0 ? [3, 'red'] : [2, 'green'];
      return route.fulfill({
        contentType: 'text/mapml',
        body: `<mapml- xmlns="http://www.w3.org/1999/xhtml">
          <map-head><map-meta name="projection" content="CBMTILE"></map-meta></map-head>
          <map-body>
            <map-tile zoom="0" row="4" col="${col}" src="/tiles/${colour}-tile.png"></map-tile>
          </map-body>
        </mapml->`
      });
    });
    await open(page, 'templatedFeaturesOrTilesDrawOrder.html');
    const map = await mapBox(page);
    const count = async (colour) =>
      countPixelsOfColour(page, await settled(page, map), colour, 10);
    await expect.poll(() => count(RED)).toBeGreaterThan(1000);
    expect(await count(GREEN)).toBe(0);

    // a little east: both columns stay in view
    await viewer(page).evaluate((v) => v.zoomTo(+v.lat, +v.lon + 2, 0));
    await expect.poll(() => count(GREEN)).toBeGreaterThan(1000);
    await expect.poll(() => count(RED)).toBe(0);
    expect(
      await page
        .getByTestId('test-link')
        .evaluate((l) => l.shadowRoot.querySelectorAll('map-tile').length)
    ).toBe(1);
    expect(errors).toEqual([]);
  });
});
