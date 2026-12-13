// Converted for all implementations (mapml-test docs/PLAN.md). Upstream:
// MapML.js test/e2e/elements/map-tile/map-tile-row-col-zoom-immutable.test.js.
//
// A <map-tile>'s row, col and zoom say which tile it is; once it has
// connected they don't change, whether written as attributes or properties,
// and it stays drawn where it was. Its src can still change, and the tile is
// drawn again from the new image (docs/CONTRACT.md, "Tile elements").
// Upstream read only the attributes back, after fixed sleeps, in one
// persistent context; here each test loads its own page (D4), in OSMTILE on
// upstream's fixture and in CBMTILE on a counterpart (D3), and what is drawn
// is judged by pixels (D5): the tile is a real red tile (D8, where upstream's
// was a 1x1 data: URL), and the src it changes to a green one.
import { test, expect } from '@playwright/test';
import { requires } from '../../../helpers/capabilities.js';
import {
  countDifferingPixels,
  countPixelsOfColour,
  settledMapPixels
} from '../../../helpers/render.js';

const PROJECTIONS = {
  OSMTILE: 'test-immutable.html',
  CBMTILE: 'test-immutableCBMTILE.html'
};

const VIEWER = '[data-testid="viewer"]';
const TILE = '#test-tile';
// The middle of the map, clear of the controls (their shadows reach 50px in).
const SIZE = 360;
// MapML-MapLibre's GPU may round a channel one level differently between
// two renders of the same thing.
const SAME = 2;
// The dominant colours of data/tiles/red-tile.png and green-tile.png.
const RED = [237, 28, 36];
const GREEN = [34, 177, 76];
const GREEN_SRC = 'tiles/green-tile.png';

async function open(page, file) {
  await page.goto(file, { waitUntil: 'networkidle' });
  await page.waitForLoadState('load');
  await page.locator(VIEWER).evaluate((v) => v.whenLayersReady());
}

const identity = (page) =>
  page.locator(TILE).evaluate((tile) => ({
    attributes: {
      row: tile.getAttribute('row'),
      col: tile.getAttribute('col'),
      zoom: tile.getAttribute('zoom')
    },
    properties: { row: tile.row, col: tile.col, zoom: tile.zoom }
  }));

async function expectColours(page, { red, green }) {
  await expect
    .poll(async () => {
      const capture = await settledMapPixels(page, VIEWER, SIZE);
      return {
        red: (await countPixelsOfColour(page, capture, RED, SAME)) > 0,
        green: (await countPixelsOfColour(page, capture, GREEN, SAME)) > 0
      };
    })
    .toEqual({ red, green });
}

for (const [projection, file] of Object.entries(PROJECTIONS)) {
  test.describe(`Map Tile Immutable Attributes Tests (${projection})`, () => {
    test.beforeEach(async ({ page }) => {
      requires(test, projection);
      await open(page, file);
      await expectColours(page, { red: true, green: false });
    });

    test(`row, col, zoom attributes become immutable after initialization @${projection}`, async ({
      page
    }) => {
      const initial = await identity(page);
      const { row, col, zoom } = initial.attributes;
      expect(initial.properties).toEqual({ row: +row, col: +col, zoom: +zoom });
      const before = await settledMapPixels(page, VIEWER, SIZE);

      // Try to change via setAttribute - should be ignored
      await page.locator(TILE).evaluate((tile) => {
        tile.setAttribute('row', '5');
        tile.setAttribute('col', '6');
        tile.setAttribute('zoom', '3');
      });
      expect(await identity(page)).toEqual(initial);

      // Try to change via property setters - should also be ignored
      await page.locator(TILE).evaluate((tile) => {
        tile.row = 10;
        tile.col = 11;
        tile.zoom = 4;
      });
      expect(await identity(page)).toEqual(initial);

      // The tile is still drawn where it was.
      const after = await settledMapPixels(page, VIEWER, SIZE);
      expect(await countDifferingPixels(page, before, after, SAME)).toBe(0);
    });

    test(`src attribute can still be changed after initialization @${projection}`, async ({
      page
    }) => {
      const initial = await identity(page);
      await page
        .locator(TILE)
        .evaluate((tile, src) => tile.setAttribute('src', src), GREEN_SRC);

      await expect(page.locator(TILE)).toHaveAttribute('src', GREEN_SRC);
      // The same tile, drawn from the new image.
      expect(await identity(page)).toEqual(initial);
      await expectColours(page, { red: false, green: true });
    });
  });
}
