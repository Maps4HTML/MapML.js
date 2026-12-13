// Converted for all implementations (mapml-test docs/PLAN.md). Upstream:
// MapML.js test/e2e/layers/templatedFeaturesFilter.test.js.
//
// templatedFeaturesFilter.html has a 500px square CBMTILE viewer at zoom 17 in
// Ottawa, with "Restaurants": a <map-extent> whose <map-select name="cuisine">
// (its first <map-option>, "All cuisines", selected, with value
// "restaurants"; the others with a label and only their text) fills the
// {cuisine} of a <map-link rel="features" tref="restaurants/{cuisine}.mapml">.
// restaurants.mapml has 8 restaurants, italian.mapml 1 of them (The
// Prescott). The spec runs again in OSMTILE (D3) on
// templatedFeaturesFilterOSMTILE.html, the same at zoom 15.
//
// Upstream ran in one persistent context, its first test's toHaveCount wasn't
// awaited (so it asserted nothing), and its third relied on the second, which
// opened the layer control through Leaflet's .leaflet-top.leaflet-right and
// was quarantined, to have opened the select. Each test now loads the page
// itself (D4) and opens the select as a user does, through the layer
// control's roles (docs/CONTRACT.md, "Select elements"). The features are
// counted in the link's shadow root ("Link elements"), and that the map draws
// the selection is judged by pixels (D5).
//
// Added, from MapML-MapLibre tests/map-select.spec.ts: the select is
// labelled with the <map-select>'s name; the link fetches once at load, with
// the selected option's value, and choosing another fetches with that one;
// choosing one leaves the select open. From MapML-OpenLayers
// test/templated-image-select.test.js: the arrow keys on the select choose an
// option, and don't pan the map. From MapML-OpenLayers
// test/remote-extent-layer-control.test.js: all of it again with the layer
// remote (<map-layer src>), its <map-extent> and <map-select> in the layer's
// shadow root, on templatedFeaturesFilterRemote.html and
// templatedFeaturesFilterRemoteOSMTILE.html, whose documents
// (templatedFeaturesFilter.mapml, templatedFeaturesFilterOSMTILE.mapml) have
// the inline fixtures' layer content.
import { test, expect } from '@playwright/test';
import { requires } from '../../helpers/capabilities.js';
import {
  countDifferingPixels,
  settledMapPixels,
  trackRequests
} from '../../helpers/render.js';
import { closeLayerControl, openSelect } from '../../helpers/viewer.js';

const FIXTURES = [
  { projection: 'CBMTILE', file: 'templatedFeaturesFilter.html' },
  { projection: 'OSMTILE', file: 'templatedFeaturesFilterOSMTILE.html' },
  {
    projection: 'CBMTILE',
    file: 'templatedFeaturesFilterRemote.html',
    remote: true
  },
  {
    projection: 'OSMTILE',
    file: 'templatedFeaturesFilterRemoteOSMTILE.html',
    remote: true
  }
];

const VIEWER = 'mapml-viewer';
// Captures take the whole map (500px square), with the layer control closed.
const SIZE = 500;

const viewer = (page) => page.locator(VIEWER);
// in the layer's shadow root when it is remote
const link = (page) => page.locator('map-extent > map-link');
const featureCount = (page) =>
  link(page).evaluate(
    (l) => l.shadowRoot?.querySelectorAll('map-feature').length ?? 0
  );
const openCuisine = (page) =>
  openSelect(viewer(page), {
    layer: 'Restaurants',
    extent: 'Sub-layer',
    name: 'cuisine'
  });

async function open(page, fixture) {
  await page.goto(fixture, { waitUntil: 'networkidle' });
  await page.waitForLoadState('load');
  await viewer(page).evaluate((v) => v.whenLayersReady());
}

for (const { projection, file: fixture, remote } of FIXTURES) {
  test.describe(
    `Simple query by select values without map extent filter tests (${projection}${remote ? ', remote' : ''})`,
    { tag: `@${projection}` },
    () => {
      requires(test, projection);

      test('All features loaded at start', async ({ page }) => {
        const requests = trackRequests(page, /restaurants\/[^/]*\.mapml/);
        await open(page, fixture);
        await expect.poll(() => featureCount(page)).toBe(8);
        // The first fetch is for the selected option's value.
        expect(requests.urls.map((u) => new URL(u).pathname)).toEqual([
          '/restaurants/restaurants.mapml'
        ]);
      });

      test('User can select/filter features by category', async ({
        page
      }) => {
        const requests = trackRequests(page, /restaurants\/[^/]*\.mapml/);
        await open(page, fixture);
        await expect.poll(() => featureCount(page)).toBe(8);
        const all = await settledMapPixels(page, VIEWER, SIZE);

        const cuisine = await openCuisine(page);
        await cuisine.selectOption('italian');
        await expect.poll(() => featureCount(page)).toBe(1);
        expect(new URL(requests.urls.at(-1)).pathname).toBe(
          '/restaurants/italian.mapml'
        );
        // The select stays open, with its value.
        await expect(cuisine).toBeVisible();
        await expect(cuisine).toHaveValue('italian');

        // The map draws the one restaurant instead of the eight...
        await closeLayerControl(viewer(page));
        const italian = await settledMapPixels(page, VIEWER, SIZE);
        expect(await countDifferingPixels(page, all, italian)).toBeGreaterThan(
          0
        );

        // ...and the eight again when they are chosen again.
        await (await openCuisine(page)).selectOption('restaurants');
        await expect.poll(() => featureCount(page)).toBe(8);
        await closeLayerControl(viewer(page));
        await expect
          .poll(async () =>
            countDifferingPixels(
              page,
              all,
              await settledMapPixels(page, VIEWER, SIZE),
              2
            )
          )
          .toBe(0);
      });

      test('The arrow keys choose an option, keeping focus, without moving the map', async ({
        page
      }) => {
        await open(page, fixture);
        const centre = () =>
          viewer(page).evaluate((v) => [v.lat, v.lon, v.zoom]);
        const before = await centre();
        const cuisine = await openCuisine(page);
        await cuisine.focus();
        await page.keyboard.press('ArrowDown');
        await expect(cuisine).toHaveValue('italian');
        await expect.poll(() => featureCount(page)).toBe(1);
        await expect(cuisine).toBeVisible();
        await expect(cuisine).toBeFocused();
        expect(await centre()).toEqual(before);
      });

      test('<map-select> <map-option> attributes are copied to layer control <option> elements', async ({
        page
      }) => {
        await open(page, fixture);
        const cuisine = await openCuisine(page);
        const options = cuisine.locator('option');
        await expect(options).toHaveCount(7);
        const first = await options
          .nth(0)
          .evaluate((o) => ({
            selected: o.selected,
            label: o.label,
            value: o.value
          }));
        expect(first).toEqual({
          selected: true,
          label: 'All cuisines',
          value: 'restaurants'
        });
        expect(await options.nth(2).evaluate((o) => o.value)).toEqual(
          'african'
        );
        await expect(cuisine).toHaveValue('restaurants');
      });
    }
  );
}
