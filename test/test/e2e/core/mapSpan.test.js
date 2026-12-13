// Converted for all implementations (mapml-test docs/PLAN.md). Upstream:
// MapML.js test/e2e/core/mapSpan.test.js, which read Leaflet's SVG: the
// `style` and `d` of the paths of the first feature in the first tile, found
// by position. Its second test only reached the feature it meant (fclass.73,
// MapML.js#559) because its fixture's tref ({row}_{col}) loaded a single tile
// file holding that feature alone, data/osmtile/2/1_1.mapml, and 404ed the
// rest.
//
// Now the behaviours are judged by what the viewers paint (D5), on
// mapSpan.html (WGS84, upstream's projection for the first test) and
// mapSpanOSMTILE.html (OSMTILE, the second's). Each has a pair of tiled
// viewers and seven inline ones that show the same view, differing only in
// their markup, so their captures can be compared:
//
// - A <map-span> in a polygon's coordinates is drawn on its own, so a
//   stylesheet can hide it. Tiled content (upstream's tiles, all of them now)
//   wraps the edges a tile clipped a feature along in one, and hides them.
// - A polygon with a hidden span is still filled whole, and stroked along the
//   rest of its boundary.
// - Whitespace around a <map-span> (pretty-printed markup) doesn't change
//   what is drawn (MapML.js#559: it turned the outline into a point marker).
// - A <map-span> takes its attributes as MapML.js's path for it does: an
//   inline style draws its run alone, a tabindex makes it a focus stop named
//   by its aria-label; a plain one draws like the rest of the outline and is
//   no stop (moved from MapML-OpenLayers test/map-span-subring.test.js).
import { test, expect } from '@playwright/test';
import { requires } from '../../helpers/capabilities.js';
import {
  differingPixels,
  pixelsOfColour,
  settledMapPixels
} from '../../helpers/render.js';

const PROJECTIONS = {
  WGS84: 'mapSpan.html',
  OSMTILE: 'mapSpanOSMTILE.html'
};

// The size of the captures: the middle 200px of each 300px viewer.
const SIZE = 200;
// How far (0-255, in any channel) two pixels may differ and still be the
// same. MapLibre's GPU fill rounds differently by a level when the same ring
// starts at another vertex (#span-ends); a drawn edge or a misdrawn outline
// changes pixels by far more.
const SAME = 2;
// The tiled viewers' colours: countries are stroked blue, and their
// tile-clip edges red. A pixel counts as one of them when each channel is
// within TOLERANCE of it (the middle of a stroke, not its antialiased rim).
const RED = [255, 0, 0];
const BLUE = [0, 0, 255];
const YELLOW = [255, 255, 0];
const TOLERANCE = 64;
// How far (CSS px) from a tile boundary a tile-clip edge's stroke paints:
// half its 2px width, plus antialiasing.
const NEAR = 3;

// How far each point of a capture of `selector` is from the nearest tile
// boundary, from the viewer's extent: its top-left corner's tilematrix
// coordinates at its zoom, and 256px tiles.
async function distanceFromTileBoundary(page, selector) {
  const { col, row, width, height } = await page
    .locator(selector)
    .evaluate((v) => {
      const zoom = +v.zoom;
      const { horizontal, vertical } = v.extent.topLeft.tilematrix[zoom];
      // The map inside the border, which the centred capture is centred on.
      return {
        col: horizontal,
        row: vertical,
        width: v.clientWidth,
        height: v.clientHeight
      };
    });
  const toBoundary = (px, origin) => {
    const t = (px / 256 + origin) % 1;
    return Math.min(t, 1 - t) * 256;
  };
  return ([x, y]) =>
    Math.min(
      toBoundary(x + (width - SIZE) / 2, col),
      toBoundary(y + (height - SIZE) / 2, row)
    );
}

for (const [projection, file] of Object.entries(PROJECTIONS)) {
  test.describe(`<map-span> (${projection})`, { tag: `@${projection}` }, () => {
    requires(test, projection);
    // Nine viewers, two of them drawing tile documents: on a busy machine
    // the page takes far longer than usual to settle.
    test.slow();

    test.beforeEach(async ({ page }) => {
      await page.goto(file, { waitUntil: 'networkidle' });
      await page.waitForLoadState('load');
      await page.evaluate(() =>
        Promise.all(
          [...document.querySelectorAll('mapml-viewer')].map((v) =>
            v.whenLayersReady()
          )
        )
      );
      // The tiled viewers fetch their tile documents after the page settles,
      // and drawing them can keep the page busy for a few seconds (the WGS84
      // tiles are 1.7MB of coordinates, loaded by both viewers), so every
      // test starts once they have finished. A screenshot waits for the page
      // to finish drawing, so on a busy machine the first capture alone can
      // take 10s or more (about 3s otherwise).
      for (const tiled of ['#tiles-hidden', '#tiles-shown']) {
        await settledMapPixels(page, tiled, SIZE, { timeout: 30_000 });
      }
    });

    test('<map-span> hides tile boundaries', async ({ page }) => {
      // Drawn, the spans are the tile-clip edges: they run along the tile
      // boundaries, and nowhere else...
      const shown = await settledMapPixels(page, '#tiles-shown', SIZE);
      const edges = await pixelsOfColour(page, shown, RED, TOLERANCE);
      expect(edges.length, 'red pixels').toBeGreaterThan(0);
      const distance = await distanceFromTileBoundary(page, '#tiles-shown');
      expect(
        edges.filter((p) => distance(p) > NEAR).length,
        'red pixels away from the tile boundaries'
      ).toBe(0);
      // ...and with display: none they are gone, though styled red there too,
      // while the countries are still drawn.
      const hidden = await settledMapPixels(page, '#tiles-hidden', SIZE);
      expect(
        (await pixelsOfColour(page, hidden, RED, TOLERANCE)).length,
        'red pixels with the spans hidden'
      ).toBe(0);
      expect(
        (await pixelsOfColour(page, hidden, BLUE, TOLERANCE)).length,
        'blue pixels with the spans hidden'
      ).toBeGreaterThan(0);
    });

    test("a hidden <map-span> is left out of its polygon's outline", async ({
      page
    }) => {
      // The polygon is filled whole and stroked along the rest of its
      // boundary, exactly like a fill-only polygon plus a line, whether a
      // span closes the ring or spans open and close it...
      const reference = await settledMapPixels(page, '#reference', SIZE);
      for (const id of ['#span', '#span-ends']) {
        const span = await settledMapPixels(page, id, SIZE);
        expect(
          (await differingPixels(page, span, reference, SAME)).length,
          `${id}: pixels differing from the fill and line`
        ).toBe(0);
      }
      // ...which isn't what the polygon looks like stroked all the way round.
      const closed = await settledMapPixels(page, '#closed', SIZE);
      expect(
        (await differingPixels(page, reference, closed, SAME)).length,
        'pixels differing from the closed polygon'
      ).toBeGreaterThan(0);
    });

    // https://github.com/Maps4HTML/MapML.js/issues/559#issuecomment-959805896
    test('White space parsing for map-coordinates', async ({ page }) => {
      // Pretty-printed and compact markup draw the same polygon...
      const pretty = await settledMapPixels(page, '#span', SIZE);
      const compact = await settledMapPixels(page, '#compact', SIZE);
      expect(
        (await differingPixels(page, pretty, compact, SAME)).length,
        'pixels differing between pretty-printed and compact'
      ).toBe(0);
      // ...with its span hidden (not, say, two blank maps).
      const closed = await settledMapPixels(page, '#closed', SIZE);
      expect(
        (await differingPixels(page, compact, closed, SAME)).length,
        'pixels differing from the closed polygon'
      ).toBeGreaterThan(0);
    });
    test('A <map-span> with an inline style draws its run in that style', async ({
      page
    }) => {
      // #styled's western edge is stroked yellow, and nothing else is...
      const styled = await settledMapPixels(page, '#styled', SIZE);
      const yellow = await pixelsOfColour(page, styled, YELLOW, TOLERANCE);
      expect(yellow.length, 'yellow pixels').toBeGreaterThan(0);
      expect(
        yellow.filter(([x]) => x > SIZE / 3).length,
        'yellow pixels away from the western edge'
      ).toBe(0);
      // ...while the rest of the outline keeps the feature's style.
      expect(
        (await pixelsOfColour(page, styled, BLUE, TOLERANCE)).length,
        'blue pixels'
      ).toBeGreaterThan(0);
    });

    test('A plain <map-span> draws like the rest of its outline', async ({
      page
    }) => {
      const plain = await settledMapPixels(page, '#plain', SIZE);
      const closed = await settledMapPixels(page, '#closed', SIZE);
      expect(
        (await differingPixels(page, plain, closed, SAME)).length,
        'pixels differing from the closed polygon'
      ).toBe(0);
    });

    // MapML.js puts a sub-part with a tabindex in the feature index, beside
    // its feature (geometry.js updateInteraction), and names its path by the
    // sub-part's aria-label (featureRenderer.js _createPath).
    test('A <map-span> with a tabindex is a focus stop named by its aria-label', async ({
      page
    }) => {
      // Click an empty part of the map, which focuses it, Tab onto the stop
      // nearest the centre (the feature's), then ArrowDown `n` times: the
      // name of the element with focus.
      const stopAfter = async (id, n) => {
        await page
          .locator(id)
          .click({ position: { x: 150, y: 280 }, force: true });
        await page.keyboard.press('Tab');
        for (let i = 0; i < n; i++) await page.keyboard.press('ArrowDown');
        return page.evaluate(() => {
          let el = document.activeElement;
          while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement;
          return el.getAttribute('aria-label');
        });
      };
      expect(await stopAfter('#styled', 0)).toBe('Feature');
      expect(await stopAfter('#styled', 1)).toBe('West edge');
      // a plain span is no stop: the feature's is the only one
      expect(await stopAfter('#plain', 0)).toBe('Feature');
      expect(await stopAfter('#plain', 1)).toBe('Feature');
    });
  });
}
