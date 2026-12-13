// Converted for all implementations (mapml-test docs/PLAN.md). Upstream:
// MapML.js test/e2e/core/styleParsing.test.js, which compared the ids of a
// layer's <map-style> and <map-link rel="stylesheet"> elements, in source
// order, with those of the <style> and <link> elements MapML.js renders into
// its Leaflet containers (layer._layer._container, _extentLayer._container,
// the .leaflet-tile of a text/mapml tile), for each place a style can come
// from.
//
// What that order is for is the cascade: of two equally specific rules, the
// later one wins. So now the order is judged by what the viewers paint (D5):
// in each viewer of styleParsing.html three style sources (a stylesheet link,
// a <map-style>, another link) paint three squares, each source overriding
// the one before it for some of them. Applied in source order they come out
// red, lime and blue; in any other order, or with a source left out, a colour
// is missing. OSMTILE only: the order styles apply in has nothing to do with
// the projection (upstream's CBMTILE and WGS84 came with the data it reused).
import { test, expect } from '@playwright/test';
import { mapPixels, pixelsOfColour } from '../../helpers/render.js';

const SIZE = 200;
// Each square is about 57px a side at zoom 2; a colour that paints one has
// thousands of pixels, and an edge blending two has none to speak of.
const MOST_OF_A_SQUARE = 1000;
const TOLERANCE = 32;
const COLOURS = { red: [255, 0, 0], lime: [0, 255, 0], blue: [0, 0, 255] };

// Which of the colours the viewer paints a square's worth of.
async function coloursPainted(page, selector) {
  const capture = await mapPixels(page, selector, SIZE);
  const painted = {};
  for (const [name, rgb] of Object.entries(COLOURS)) {
    const n = (await pixelsOfColour(page, capture, rgb, TOLERANCE)).length;
    painted[name] = n > MOST_OF_A_SQUARE;
  }
  return painted;
}

// Waits for the stylesheets (fetched separately) to apply, and for tiled
// content to draw.
async function expectStylesInSourceOrder(page, selector) {
  await expect
    .poll(() => coloursPainted(page, selector), { timeout: 15_000 })
    .toEqual({ red: true, lime: true, blue: true });
}

test.describe('map-style and map-link[rel=stylesheet] tests', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('styleParsing.html', { waitUntil: 'networkidle' });
    await page.waitForLoadState('load');
    await page.evaluate(() =>
      Promise.all(
        [...document.querySelectorAll('mapml-viewer')].map((v) =>
          v.whenLayersReady()
        )
      )
    );
  });

  test('Local-content (no src) styles apply in the order found', async ({
    page
  }) => {
    await expectStylesInSourceOrder(page, '#layer');
  });

  test(`Local layer content (no src) map-link[rel=features] remote styles \
apply in the order found`, async ({ page }) => {
    await expectStylesInSourceOrder(page, '#features');
  });

  test('Local style children of map-extent apply in the order found', async ({
    page
  }) => {
    await expectStylesInSourceOrder(page, '#extent');
  });

  test(`Local content map-link[rel=tile][type=text/mapml] with remote styles \
embedded in text/mapml tiles apply in the order found in the tile`, async ({
    page
  }) => {
    await expectStylesInSourceOrder(page, '#tiles');
  });

  test('Remote styles (map-layer src) in the map-head apply in the order found', async ({
    page
  }) => {
    await expectStylesInSourceOrder(page, '#remote');
  });

  test(`Remote (map-layer src) styles in the remote map-extent apply in the \
order found`, async ({ page }) => {
    await expectStylesInSourceOrder(page, '#remote-extent');
  });

  test(`Remote (map-layer src) styles embedded within loaded tiles apply in \
the order found in the tile`, async ({ page }) => {
    await expectStylesInSourceOrder(page, '#remote-tiles');
  });
});
