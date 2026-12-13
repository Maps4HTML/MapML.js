// Converted for all implementations (mapml-test docs/PLAN.md). Upstream:
// MapML.js test/e2e/elements/map-link/map-link-disabled.test.js.
//
// A <map-link>'s `disabled` attribute, set by the author before the link
// connects or toggled later: a disabled tile, image or features link draws
// nothing, a disabled stylesheet styles nothing and a disabled query link
// doesn't query; removing `disabled` brings each back (docs/CONTRACT.md,
// "Link elements"). Upstream compared Leaflet screenshots with baselines;
// here the map is compared with captures from the same run (D5): blank
// (white throughout), what the link drew before it was disabled, and the
// stylesheet's colours (its green, which the default style doesn't use).
// Upstream read a query's result from the <map-feature>s in the query link's
// shadow root and its clearing from that shadow root being emptied; here
// they are the query's popup (CONTRACT.md, "Feature popups"), the request
// for it, and the link's `extent` (null once a query link is disabled, as in
// MapML.js). Upstream moved the map with the layers' zoomTo(), on which the
// implementations differ; here it is the link's own zoomTo() (CONTRACT.md,
// "Link elements").
//
// Upstream's tests built on each other's page (the features link enabled by
// the first, the layers unchecked by the next); here each test loads its own
// page (D4), in OSMTILE on upstream's fixture and in CBMTILE on a
// counterpart (D3). Moved in from MapML-MapLibre
// tests/map-link-disabled.spec.ts: a tile link disabled when it connects,
// and `disabled` reflecting to the attribute. Upstream's skipped pmtiles
// stylesheet test is dropped: as its comment said, disabling such a
// stylesheet isn't meant to work as it does for CSS.
import { test, expect } from '@playwright/test';
import { requires } from '../../../helpers/capabilities.js';
import {
  countDifferingPixels,
  countPixelsOfColour,
  mapPixels,
  settledMapPixels,
  trackRequests
} from '../../../helpers/render.js';

const PROJECTIONS = {
  OSMTILE: 'map-link-disabled.html',
  CBMTILE: 'map-link-disabledCBMTILE.html'
};

const VIEWER = '[data-testid="viewer"]';
// The middle of the map: the restaurants, clear of the attribution button.
const SIZE = 400;
// MapML-MapLibre's GPU may round a channel one level differently between
// two renders of the same thing.
const SAME = 2;
const WHITE = [255, 255, 255];
// restaurants.css: .indian's stroke, .italian's and .mexican's fill
const GREEN = [0, 128, 0];
const QUERY = /restaurants\/african\.mapml/;
const STYLESHEET = 'stylesheet';

async function open(page, file) {
  await page.goto(file, { waitUntil: 'networkidle' });
  await page.waitForLoadState('load');
  await page.locator(VIEWER).evaluate((v) => v.whenLayersReady());
}

// The <map-link> with that data-testid, or the stylesheet link: upstream
// noted that MapML.js copies a stylesheet link's attributes, data-testid
// included, onto the <link> it generates.
const link = (page, testid) =>
  testid === STYLESHEET
    ? page.locator('map-link[rel=stylesheet]')
    : page.getByTestId(testid);

const setDisabled = (page, testid, disabled) =>
  link(page, testid).evaluate((l, d) => (l.disabled = d), disabled);

const uncheck = (page, ...testids) =>
  Promise.all(
    testids.map((id) =>
      page.getByTestId(id).evaluate((l) => (l.checked = false))
    )
  );

// Move the map to the link's extent, and wait until it has moved.
async function zoomToLink(page, testid) {
  const viewer = page.locator(VIEWER);
  const before = await viewer.evaluate((v) => [v.lat, v.lon, v.zoom].join());
  await link(page, testid).evaluate((l) => l.zoomTo());
  await expect
    .poll(() => viewer.evaluate((v) => [v.lat, v.lon, v.zoom].join()))
    .not.toBe(before);
}

// How many pixels of a capture aren't white.
async function painted(page, capture) {
  const total = capture.readUInt32BE(16) * capture.readUInt32BE(20);
  return total - (await countPixelsOfColour(page, capture, WHITE));
}

const green = (page, capture) =>
  countPixelsOfColour(page, capture, GREEN, SAME);

// The map once something is drawn and has finished drawing.
async function drawn(page) {
  await expect
    .poll(async () => painted(page, await mapPixels(page, VIEWER, SIZE)))
    .toBeGreaterThan(0);
  return settledMapPixels(page, VIEWER, SIZE);
}

async function expectBlankMap(page) {
  await expect
    .poll(async () => painted(page, await mapPixels(page, VIEWER, SIZE)))
    .toBe(0);
}

async function expectSameMap(page, capture) {
  await expect
    .poll(async () =>
      countDifferingPixels(
        page,
        await mapPixels(page, VIEWER, SIZE),
        capture,
        SAME
      )
    )
    .toBe(0);
}

const popups = (page) =>
  page
    .locator(VIEWER)
    .locator('.mapml-popup-content')
    .filter({ visible: true });

for (const [projection, file] of Object.entries(PROJECTIONS)) {
  test.describe(
    `map-link disabled (${projection})`,
    { tag: `@${projection}` },
    () => {
      requires(test, projection);

      test.beforeEach(async ({ page }) => {
        await open(page, file);
      });

      test('A templated link disabled by the author has no extent and draws nothing until enabled', async ({
        page
      }) => {
        const featuresLink = page.getByTestId('restaurants_templated_link');
        await expect(featuresLink).toHaveAttribute('disabled');
        expect(await featuresLink.evaluate((l) => l.extent)).toBeNull();
        await expectBlankMap(page);
        await setDisabled(page, 'restaurants_templated_link', false);
        await expect(featuresLink).not.toHaveAttribute('disabled');
        await drawn(page);
        expect(await featuresLink.evaluate((l) => l.extent)).not.toBeNull();
      });

      test('A tile link disabled when it connects draws nothing until enabled', async ({
        page
      }) => {
        await zoomToLink(page, 'tile_template');
        const tiles = await drawn(page);
        // the same layer again, its tile link disabled from the start
        await page.getByTestId('inline_tiles').evaluate((layer) => {
          const copy = layer.cloneNode(true);
          copy.querySelector('map-link[rel=tile]').setAttribute('disabled', '');
          layer.replaceWith(copy);
        });
        await expectBlankMap(page);
        const tileLink = page.getByTestId('tile_template');
        expect(await tileLink.evaluate((l) => l.extent)).toBeNull();
        await setDisabled(page, 'tile_template', false);
        await expectSameMap(page, tiles);
      });

      test('rel=stylesheet disabled attribute', async ({ page }) => {
        await setDisabled(page, 'restaurants_templated_link', false);
        // the stylesheet colours the restaurants
        const styled = await drawn(page);
        expect(await green(page, styled)).toBeGreaterThan(0);
        await setDisabled(page, STYLESHEET, true);
        // the restaurants are still drawn, in the default style
        await expect
          .poll(async () => {
            const now = await mapPixels(page, VIEWER, SIZE);
            return (await painted(page, now)) > 0 && (await green(page, now));
          })
          .toBe(0);
        // enable the stylesheet, ensure it styles again
        await setDisabled(page, STYLESHEET, false);
        await expectSameMap(page, styled);
      });

      test('rel=features disabled attribute', async ({ page }) => {
        await setDisabled(page, 'restaurants_templated_link', false);
        const restaurants = await drawn(page);
        await setDisabled(page, 'restaurants_templated_link', true);
        await expect(
          page.getByTestId('restaurants_templated_link')
        ).toHaveAttribute('disabled');
        await expectBlankMap(page);
        await setDisabled(page, 'restaurants_templated_link', false);
        await expectSameMap(page, restaurants);
      });

      test('rel=tile disabled attribute', async ({ page }) => {
        await zoomToLink(page, 'tile_template');
        const tiles = await drawn(page);
        await setDisabled(page, 'tile_template', true);
        await expectBlankMap(page);
        await setDisabled(page, 'tile_template', false);
        await expectSameMap(page, tiles);
      });

      test('rel=image disabled attribute', async ({ page }) => {
        await uncheck(page, 'inline_tiles');
        await page.getByTestId('inline_image').evaluate((l) => (l.checked = true));
        await zoomToLink(page, 'inline-link1');
        const image = await drawn(page);
        await setDisabled(page, 'inline-link1', true);
        await expectBlankMap(page);
        await setDisabled(page, 'inline-link1', false);
        await expectSameMap(page, image);
      });

      test('rel=query disabled attribute', async ({ page }) => {
        const queries = trackRequests(page, QUERY);
        const viewer = page.locator(VIEWER);
        const queryLink = page.getByTestId('query-link');
        await uncheck(page, 'inline_tiles');
        await zoomToLink(page, 'query-link');
        await viewer.click();
        // the query returns a feature, shown in its popup
        await expect(
          popups(page).locator('iframe').contentFrame().getByText('Hareg Cafe')
        ).not.toHaveCount(0);
        await viewer.getByRole('button', { name: 'Close popup' }).click();
        await expect(popups(page)).toHaveCount(0);

        await setDisabled(page, 'query-link', true);
        expect(await queryLink.evaluate((l) => l.extent)).toBeNull();
        queries.clear();
        await viewer.click();
        // nothing is asked for, so nothing is shown
        await page.waitForTimeout(1000);
        expect(queries.count(QUERY)).toBe(0);
        await expect(popups(page)).toHaveCount(0);

        // enable the query link, should return features again
        await setDisabled(page, 'query-link', false);
        await viewer.click();
        await expect(
          popups(page).locator('iframe').contentFrame().getByText('Hareg Cafe')
        ).not.toHaveCount(0);
        expect(queries.count(QUERY)).toBeGreaterThan(0);
      });
    }
  );
}
