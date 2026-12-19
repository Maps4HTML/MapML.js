// Converted for all implementations (mapml-test docs/PLAN.md). Upstream:
// MapML.js test/e2e/elements/map-link/pmtiles/map-link-pmtiles-styles.test.js.
//
// A <map-link rel="tile" type="application/pmtiles"> is styled by the first
// enabled vector tile stylesheet in its scope, in document order: its own
// <map-extent>'s, else its layer's (for remote content, the fetched
// document's <map-head>) (docs/CONTRACT.md, "Vector tile stylesheets").
// The stylesheet's format is the implementation's: MapML.js reads
// application/pmtiles+stylesheet modules, the ports MapLibre style JSON. The
// tests run once per format (D3), on fixtures alike but for their stylesheet
// links: map-link-pmtiles-styles.html with dark.mapml, lightTheme.js and
// darkTheme.js, and map-link-pmtiles-styles-json.html with dark-json.mapml,
// light.json and dark.json.
//
// Upstream compared Leaflet screenshots of protomaps' light and dark themes
// with baselines. Here both stylesheets in each format draw the archive's
// earth and roads in colours of their own, which nothing else on the page
// has (D5): the stylesheet a tile link should get must have drawn the map,
// and the other stylesheet nothing. Upstream checked the layers without
// waiting for them and slept; here each test loads its own page (D4) and
// polls until the map is drawn.
import { test, expect } from '@playwright/test';
import { requires } from '../../../../helpers/capabilities.js';
import {
  countDifferingPixels,
  countPixelsOfColour,
  mapPixels,
  settledMapPixels
} from '../../../../helpers/render.js';

const FORMATS = [
  {
    capability: 'pmtiles-stylesheet',
    type: 'application/pmtiles+stylesheet',
    page: 'pmtiles/map-link-pmtiles-styles.html'
  },
  {
    capability: 'maplibre-style-json',
    type: 'application/vnd.maplibre-style+json',
    page: 'pmtiles/map-link-pmtiles-styles-json.html'
  }
];

// lightTheme.js and light.json; darkTheme.js and dark.json.
const LIGHT = { name: 'light', earth: [255, 215, 0], roads: [255, 0, 255] };
const DARK = { name: 'dark', earth: [0, 32, 96], roads: [0, 255, 255] };
const VIEWER = 'mapml-viewer';
// The middle of the 500px map, clear of the controls' shadows.
const SIZE = 360;
// MapML-MapLibre's colours can be a level off.
const TOLERANCE = 2;

// Waits until the map is drawn in `theme`'s colours, and returns the
// capture: its earth fills most of the map and its roads cross it, and
// nothing is drawn in the other stylesheet's colours.
async function expectStyledBy(page, theme) {
  const other = theme === LIGHT ? DARK : LIGHT;
  await expect
    .poll(
      async () =>
        countPixelsOfColour(
          page,
          await mapPixels(page, VIEWER, SIZE),
          theme.earth,
          TOLERANCE
        ),
      { message: `the ${theme.name} stylesheet's earth fills the map` }
    )
    .toBeGreaterThan((SIZE * SIZE) / 2);
  const capture = await settledMapPixels(page, VIEWER, SIZE);
  expect
    .soft(
      await countPixelsOfColour(page, capture, theme.roads, TOLERANCE),
      `the ${theme.name} stylesheet's roads are drawn`
    )
    .toBeGreaterThan(1000);
  for (const part of ['earth', 'roads']) {
    expect
      .soft(
        await countPixelsOfColour(page, capture, other[part], TOLERANCE),
        `nothing is drawn in the ${other.name} stylesheet's ${part} colour`
      )
      .toBe(0);
  }
  return capture;
}

async function check(page, testid, checked) {
  await page.getByTestId(testid).evaluate((el, c) => (el.checked = c), checked);
}

for (const format of FORMATS) {
  test.describe(`pmtiles map-link stylesheets (${format.type})`, {
    tag: `@${format.capability}`
  }, () => {
    requires(test, format.capability);

    test.beforeEach(async ({ page }) => {
      await page.goto(format.page, { waitUntil: 'networkidle' });
      await page.waitForLoadState('load');
      await page.locator(VIEWER).evaluate((v) => v.whenLayersReady());
    });

    test('map-link styles load correctly from within remote mapml', async ({
      page
    }) => {
      // Both extents are checked; the dark one is later, so drawn on top,
      // with the first stylesheet in its own extent.
      await check(page, 'dark', true);
      await expectStyledBy(page, DARK);
    });

    test('map-link in remote content selects correct stylesheet link from context', async ({
      page
    }) => {
      // The light extent has no stylesheet: the first in the remote
      // document's <map-head> applies.
      await check(page, 'dark', true);
      await check(page, 'dark-me', false);
      await expectStyledBy(page, LIGHT);
    });

    test('map-link in local content selects correct stylesheet link from context', async ({
      page
    }) => {
      // The local light extent has no stylesheet: the layer's first applies.
      await check(page, 'local-layer', true);
      await check(page, 'local-dark-me', false);
      await expectStyledBy(page, LIGHT);
    });

    test("map-link in local content selects its extent's first stylesheet", async ({
      page
    }) => {
      await check(page, 'local-layer', true);
      await check(page, 'local-light-me', false);
      await expectStyledBy(page, DARK);
    });

    test('a stylesheet draws the same from remote and local content', async ({
      page
    }) => {
      await check(page, 'dark', true);
      await check(page, 'dark-me', false);
      const remote = await expectStyledBy(page, LIGHT);
      await check(page, 'dark', false);
      await check(page, 'local-layer', true);
      await check(page, 'local-dark-me', false);
      // Poll: the local layer draws the same as the remote one did, once
      // it has drawn.
      await expect
        .poll(async () =>
          countDifferingPixels(
            page,
            remote,
            await mapPixels(page, VIEWER, SIZE),
            TOLERANCE
          )
        )
        .toBe(0);
    });
  });
}
