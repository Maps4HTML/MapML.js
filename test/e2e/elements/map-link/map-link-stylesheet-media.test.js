// Converted for all implementations (mapml-test docs/PLAN.md). Upstream:
// MapML.js test/e2e/elements/map-link/map-link-stylesheet-media.test.js.
//
// A <map-link rel=stylesheet media> is a query for its viewer's matchMedia:
// while it doesn't match, the link is `disabled` and its stylesheet styles
// nothing; when `media` is removed it styles again. `media` and `disabled`
// write the same state, so the last write wins: removing `disabled` styles
// again even while a `media` that doesn't match is present, until the
// query's result next changes (docs/CONTRACT.md, "Link elements").
// Upstream compared the map with Leaflet screenshot baselines; here the
// restaurants are checked for red.css's red, which the default style doesn't
// use, and a restyled map is compared with the one the stylesheet drew
// first (D5).
//
// Upstream's tests built on each other's page (the media left set by the
// first, removed by the second); here each test loads its own page (D4), in
// OSMTILE on upstream's fixture and in CBMTILE on a counterpart (D3). Moved
// in from MapML-OpenLayers test/map-link-stylesheet-media.test.js and
// MapML-MapLibre tests/map-link-stylesheet-media.spec.ts: a media that
// doesn't match sets the link's `disabled` attribute. Added: a media that
// stops matching, then matches again, as the map zooms.
import { test, expect } from '@playwright/test';
import { requires } from '../../../helpers/capabilities.js';
import {
  countDifferingPixels,
  countPixelsOfColour,
  mapPixels,
  settledMapPixels
} from '../../../helpers/render.js';

const PROJECTIONS = {
  OSMTILE: 'map-link-stylesheet-media.html',
  CBMTILE: 'map-link-stylesheet-mediaCBMTILE.html'
};

const VIEWER = '[data-testid="viewer"]';
// The middle of the map, clear of the controls (their shadows reach 50px in).
const SIZE = 360;
// MapML-MapLibre's GPU may round a channel one level differently between
// two renders of the same thing.
const SAME = 2;
const WHITE = [255, 255, 255];
// red.css: .restaurant's stroke (the ports draw point fills translucent, or
// not at all, so the stroke is what shows the colour everywhere)
const RED = [255, 0, 0];
// at the fixtures' zoom 14
const NOT_MATCHING = '(14 < map-zoom <= 18)';

async function open(page, file) {
  await page.goto(file, { waitUntil: 'networkidle' });
  await page.waitForLoadState('load');
  await page.locator(VIEWER).evaluate((v) => v.whenLayersReady());
}

const stylesheetLink = (page) =>
  page.locator('map-link[rel=stylesheet][href="red.css"]');

const setMedia = (page, media) =>
  stylesheetLink(page).evaluate((l, media) => (l.media = media), media);

const setDisabled = (page, disabled) =>
  stylesheetLink(page).evaluate((l, d) => (l.disabled = d), disabled);

// Move the map to `zoom`, staying where it is, and wait until it is there.
async function zoomTo(page, zoom) {
  const viewer = page.locator(VIEWER);
  await viewer.evaluate((v, zoom) => v.zoomTo(v.lat, v.lon, zoom), zoom);
  await expect(viewer).toHaveAttribute('zoom', String(zoom));
}

// How many pixels of a capture aren't white.
async function painted(page, capture) {
  const total = capture.readUInt32BE(16) * capture.readUInt32BE(20);
  return total - (await countPixelsOfColour(page, capture, WHITE));
}

const red = (page, capture) => countPixelsOfColour(page, capture, RED, SAME);

// The map once the stylesheet has coloured the restaurants and they have
// finished drawing.
async function styled(page) {
  await expect
    .poll(async () => red(page, await mapPixels(page, VIEWER, SIZE)))
    .toBeGreaterThan(0);
  return settledMapPixels(page, VIEWER, SIZE);
}

// The restaurants are still drawn, in the default style.
async function expectUnstyled(page) {
  await expect
    .poll(async () => {
      const now = await mapPixels(page, VIEWER, SIZE);
      return (await painted(page, now)) > 0 && (await red(page, now));
    })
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

for (const [projection, file] of Object.entries(PROJECTIONS)) {
  test.describe(
    `map-link rel=stylesheet media attribute (${projection})`,
    { tag: `@${projection}` },
    () => {
      requires(test, projection);

      test.beforeEach(async ({ page }) => {
        await open(page, file);
      });

      test('when a map-link disables due to a media query, the styles should be removed', async ({
        page
      }) => {
        // map starts off at zoom 14, styled red
        await styled(page);
        await setMedia(page, NOT_MATCHING);
        await expect(stylesheetLink(page)).toHaveAttribute('disabled');
        await expectUnstyled(page);
      });

      test('when a map-link enables due to a mq being removed, the styles should apply', async ({
        page
      }) => {
        const restaurants = await styled(page);
        await setMedia(page, NOT_MATCHING);
        await expectUnstyled(page);
        await stylesheetLink(page).evaluate((l) => l.removeAttribute('media'));
        await expect(stylesheetLink(page)).not.toHaveAttribute('disabled');
        await expectSameMap(page, restaurants);
      });

      test('when a map-link enables due to disabled attribute removed ensure styles change', async ({
        page
      }) => {
        const restaurants = await styled(page);
        await setDisabled(page, true);
        await expectUnstyled(page);
        await setDisabled(page, false);
        await expectSameMap(page, restaurants);
      });

      test('when disabled is removed while a non-matching media query is present, the styles apply', async ({
        page
      }) => {
        const restaurants = await styled(page);
        await setDisabled(page, true);
        await expectUnstyled(page);
        await setMedia(page, NOT_MATCHING);
        await expectUnstyled(page);
        // disabled overrides the media query because they compete to change it
        await setDisabled(page, false);
        await expect(stylesheetLink(page)).not.toHaveAttribute('disabled');
        await expectSameMap(page, restaurants);
      });

      test('the styles follow the media query as the map zooms', async ({
        page
      }) => {
        await setMedia(page, '(13 < map-zoom <= 18)');
        await styled(page);
        await zoomTo(page, 13);
        await expect(stylesheetLink(page)).toHaveAttribute('disabled');
        await expectUnstyled(page);
        await zoomTo(page, 14);
        await expect(stylesheetLink(page)).not.toHaveAttribute('disabled');
        await styled(page);
      });
    }
  );
}
