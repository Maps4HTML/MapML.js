// New for all implementations (mapml-test docs/PLAN.md); MapML.js has no
// spec of its own for it.
//
// A `<map-link rel="stylesheet">` added to a layer after it has drawn styles
// its features, in its place among the layer's styles; removed, its rules
// no longer apply, and the layer's other styles do again; one whose `href`
// fails to load styles nothing, and the features draw as they did
// (docs/CONTRACT.md, "Feature styles: the cascade"). Stylesheets present when
// the layer loads are core/styleParsing's; a `disabled` one,
// map-link-disabled's. What a stylesheet does is checked by the colour it
// gives, which nothing else on the map has, and a restyled map is compared
// with the one the layer drew first (D5).
//
// Moved in from MapML-MapLibre tests/map-link-stylesheet.spec.ts (a
// stylesheet added at run time, removed, failing), which read MapLibre's
// paint properties. Run in OSMTILE and CBMTILE (D3).
import { test, expect } from '@playwright/test';
import { requires } from '../../../helpers/capabilities.js';
import {
  countDifferingPixels,
  countPixelsOfColour,
  mapPixels,
  settledMapPixels
} from '../../../helpers/render.js';

const PROJECTIONS = {
  OSMTILE: 'map-link-stylesheet.html',
  CBMTILE: 'map-link-stylesheetCBMTILE.html'
};

const VIEWER = '[data-testid="viewer"]';
// The middle of the map, clear of the controls, all of it in the area.
const SIZE = 200;
const SAME = 2;
const MAGENTA = [255, 0, 255];
const CYAN = [0, 255, 255];

async function open(page, file) {
  await page.goto(file, { waitUntil: 'networkidle' });
  await page.waitForLoadState('load');
  await page.locator(VIEWER).evaluate((v) => v.whenLayersReady());
}

// Append a stylesheet link for `href` to the layer.
const addStylesheet = (page, href) =>
  page.getByTestId('layer').evaluate((layer, href) => {
    const link = document.createElement('map-link');
    link.setAttribute('rel', 'stylesheet');
    link.setAttribute('href', href);
    layer.appendChild(link);
  }, href);

const removeStylesheet = (page, href) =>
  page
    .locator(`map-link[rel=stylesheet][href="${href}"]`)
    .evaluate((link) => link.remove());

// Wait until the whole middle of the map is `colour`.
async function expectArea(page, colour) {
  await expect
    .poll(async () =>
      countPixelsOfColour(
        page,
        await mapPixels(page, VIEWER, SIZE),
        colour,
        SAME
      )
    )
    .toBe(SIZE * SIZE);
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
    `<map-link rel="stylesheet"> (${projection})`,
    { tag: `@${projection}` },
    () => {
      requires(test, projection);

      test.beforeEach(async ({ page }) => {
        await open(page, file);
      });

      test('A stylesheet link added to a drawn layer styles its features', async ({
        page
      }) => {
        const unstyled = await settledMapPixels(page, VIEWER, SIZE);
        expect(
          await countPixelsOfColour(page, unstyled, MAGENTA, SAME)
        ).toBe(0);
        await addStylesheet(page, 'stylesheet-magenta.css');
        await expectArea(page, MAGENTA);
      });

      test('Removing a stylesheet link takes its styles away', async ({
        page
      }) => {
        const unstyled = await settledMapPixels(page, VIEWER, SIZE);
        await addStylesheet(page, 'stylesheet-magenta.css');
        await expectArea(page, MAGENTA);
        await removeStylesheet(page, 'stylesheet-magenta.css');
        await expectSameMap(page, unstyled);
      });

      test('Removing the later of two stylesheets restores the earlier', async ({
        page
      }) => {
        await addStylesheet(page, 'stylesheet-magenta.css');
        await expectArea(page, MAGENTA);
        await addStylesheet(page, 'stylesheet-cyan.css');
        await expectArea(page, CYAN);
        await removeStylesheet(page, 'stylesheet-cyan.css');
        await expectArea(page, MAGENTA);
      });

      test('A stylesheet that fails to load styles nothing', async ({
        page
      }) => {
        const unstyled = await settledMapPixels(page, VIEWER, SIZE);
        // Chromium may report the 404 as a failed request rather than a
        // response, so wait for it to end either way.
        const missing = page.waitForRequest((r) =>
          r.url().endsWith('/missing.css')
        );
        await addStylesheet(page, 'missing.css');
        await (await missing).response();
        await expectSameMap(page, unstyled);
        // and a stylesheet added after it still applies
        await addStylesheet(page, 'stylesheet-magenta.css');
        await expectArea(page, MAGENTA);
      });
    }
  );
}
