// Converted for all implementations (mapml-test docs/PLAN.md). Upstream:
// MapML.js test/e2e/elements/map-link/map-link-media.test.js.
//
// A <map-link media> is a query for its viewer's matchMedia: while it doesn't
// match, the link is `disabled` (and so is a layer with no other link), draws
// nothing and fetches nothing; when it matches again, or `media` is removed,
// it draws again (docs/CONTRACT.md, "Link elements"). Upstream compared the
// map with a Leaflet screenshot baseline once the media was removed; here it
// is compared with what the link drew before (D5), and a link that doesn't
// match is checked to leave the map blank.
//
// Upstream's tests built on each other's page (the map left at zoom 15 or
// 16, the media left removed); here each test loads its own page (D4), in
// OSMTILE on upstream's fixture and in CBMTILE on a counterpart (D3). Moved
// in from MapML-OpenLayers test/map-link-media.test.js: a media query that
// doesn't parse never matches; and from MapML-MapLibre
// tests/map-link-media.spec.ts: nothing is fetched while the query doesn't
// match.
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
  OSMTILE: 'map-link-media.html',
  CBMTILE: 'map-link-mediaCBMTILE.html'
};

const VIEWER = '[data-testid="viewer"]';
// The middle of the map, clear of the controls (their shadows reach 50px in).
const SIZE = 360;
// MapML-MapLibre's GPU may round a channel one level differently between
// two renders of the same thing.
const SAME = 2;
const WHITE = [255, 255, 255];
const RESTAURANTS = /restaurants\/\w+\.mapml/;

async function open(page, file) {
  await page.goto(file, { waitUntil: 'networkidle' });
  await page.waitForLoadState('load');
  await page.locator(VIEWER).evaluate((v) => v.whenLayersReady());
}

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

async function expectEnabled(page) {
  await expect(page.locator('map-layer')).not.toHaveAttribute('disabled');
  await expect(page.getByTestId('features-link')).not.toHaveAttribute(
    'disabled'
  );
}

async function expectDisabled(page) {
  await expect(page.locator('map-layer')).toHaveAttribute('disabled');
  await expect(page.getByTestId('features-link')).toHaveAttribute('disabled');
}

const setMedia = (page, media) =>
  page
    .getByTestId('features-link')
    .evaluate((l, media) => (l.media = media), media);

for (const [projection, file] of Object.entries(PROJECTIONS)) {
  test.describe(
    `map-link media attribute (${projection})`,
    { tag: `@${projection}` },
    () => {
      requires(test, projection);

      test.beforeEach(async ({ page }) => {
        await open(page, file);
      });

      test('map-link is disabled when media attribute does not match', async ({
        page
      }) => {
        await expectEnabled(page);
        await drawn(page);

        // zoom out so that media attribute no longer matches, features should be disabled
        await zoomTo(page, 10);
        await expectDisabled(page);
        await expectBlankMap(page);

        // and nothing is fetched for them while it doesn't match
        const requests = trackRequests(page, RESTAURANTS);
        const viewer = page.locator(VIEWER);
        await viewer.evaluate((v) => v.zoomTo(v.lat + 0.01, v.lon + 0.01, 10));
        await expect(viewer).not.toHaveAttribute('lat', '45.406314');
        await page.waitForTimeout(500);
        expect(requests.count(RESTAURANTS)).toBe(0);

        // zoom in so that media attribute matches, features should not be disabled
        await viewer.evaluate((v) => v.zoomTo(45.406314, -75.6883335, 15));
        await expect(viewer).toHaveAttribute('zoom', '15');
        await expectEnabled(page);
        await drawn(page);
        expect(requests.count(RESTAURANTS)).toBeGreaterThan(0);
      });

      test('remove media attribute works', async ({ page }) => {
        await setMedia(page, '');

        // zooming out no longer disables features
        await zoomTo(page, 10);
        await expectEnabled(page);
        await drawn(page);
      });

      test('set media attribute works', async ({ page }) => {
        const featuresLink = page.getByTestId('features-link');
        await featuresLink.evaluate((l) => l.removeAttribute('media'));
        await featuresLink.evaluate((l) =>
          l.setAttribute('media', '(11 < map-zoom <= 18)')
        );

        // zoom out so that media attribute no longer matches, features should be disabled
        await zoomTo(page, 10);
        await expectDisabled(page);
        await expectBlankMap(page);

        // zoom in so that media attribute matches, features should not be disabled
        await zoomTo(page, 15);
        await expectEnabled(page);
        await drawn(page);
      });

      test('modify media attribute works', async ({ page }) => {
        await page
          .getByTestId('features-link')
          .evaluate((l) => l.setAttribute('media', '(15 < map-zoom <= 18)'));

        // the media attribute no longer matches, features should be disabled
        await expectDisabled(page);
        await expectBlankMap(page);

        // zoom in so that media attribute matches, features should not be disabled
        await zoomTo(page, 16);
        await expectEnabled(page);
        await drawn(page);
      });

      test('map-link rel=features is enabled when non-matching media attribute removed', async ({
        page
      }) => {
        const featuresLink = page.getByTestId('features-link');
        const restaurants = await drawn(page);
        await setMedia(page, '(16 < map-zoom <= 18)');
        await expect(featuresLink).toHaveAttribute('disabled');
        await expectBlankMap(page);
        await featuresLink.evaluate((l) => l.removeAttribute('media'));
        await expect(featuresLink).not.toHaveAttribute('disabled');
        await expectSameMap(page, restaurants);
      });

      test('a media query that does not parse never matches', async ({
        page
      }) => {
        await setMedia(page, '(foo ');
        await expectDisabled(page);
        await expectBlankMap(page);
      });
    }
  );
}
