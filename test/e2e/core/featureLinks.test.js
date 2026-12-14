// Converted for all implementations (mapml-test docs/PLAN.md). Upstream:
// MapML.js test/e2e/core/featureLinks.test.js. Upstream ran in one persistent
// context where each test started from the map the previous one left (the
// second and third removed the first test's layer through Leaflet's layer
// control DOM, which is why they were quarantined), slept after every key
// press, and counted the map's child elements to see that a layer was added.
// Here each test loads its own page (D4), in CBMTILE on upstream's fixture
// and again in OSMTILE on a counterpart, featureLinksOSMTILE.html (D3), and
// reaches its feature from the initial view, so the second and third tests'
// ArrowDown counts are those of that view (upstream's 9 and 8 counted from
// where the first test left the map). A layer being added is read through
// the viewer's public layers and the new layer's label. Remote tiles are not
// requested: only the linked layers' documents matter here.
//
// Added for all implementations: the sub-parts' stops are links named by
// their <map-a>'s aria-label (upstream's fixture gained the labels), the
// sub-point's link zooms to the layer it adds and leaves its feature's popup
// closed; and, on featureLinksPointer.html / featureLinksPointerOSMTILE.html,
// a linked run inside a linked line (its own stop, its own link previewed,
// clicked and followed) and the colours a link is drawn in before and after
// it is followed (CONTRACT.md "Link colours").
import { test, expect } from '@playwright/test';
import { requires, viewerNeeds } from '../../helpers/capabilities.js';
import { ANY_VIEWER } from '../../helpers/viewer.js';
import { differingPixels, settledMapPixels } from '../../helpers/render.js';

// Per projection: the fixture, the label of the layer each link adds (`zoom`:
// the one followed without inplace, `inplace`: with it), and where MapML.js
// zooms to the first: the map's zoom, its pcrs extent and one pixel there in
// metres.
const PROJECTIONS = {
  CBMTILE: {
    // upstream's <map is="web-map">, and a <mapml-viewer> counterpart, since
    // links aren't the viewer element's own (D3)
    files: {
      'web-map': 'featureLinks.html',
      'mapml-viewer': 'featureLinksMapmlViewer.html'
    },
    pointer: 'featureLinksPointer.html',
    labels: {
      zoom: 'Canada Base Map - Geometry',
      inplace: 'Fire Danger (forecast)'
    },
    // upstream's extent, in gcrs: top left (-129.071567338887,
    // 36.4112695268206), bottom right (26.18468754289824, 2.850936151427951)
    zoomed: {
      zoom: 1,
      topLeft: { horizontal: -5486752.07857082, vertical: 6655059.690119375 },
      bottomRight: {
        horizontal: 5758062.077724159,
        vertical: -4589754.466175608
      },
      pixel: 22489.62831258996
    }
  },
  OSMTILE: {
    files: {
      'web-map': 'featureLinksOSMTILE.html',
      'mapml-viewer': 'featureLinksMapmlViewerOSMTILE.html'
    },
    pointer: 'featureLinksPointerOSMTILE.html',
    labels: {
      zoom: 'OpenStreetMap (test tiles, north-west)',
      inplace: 'OpenStreetMap (test tiles)'
    },
    // measured on MapML.js
    zoomed: {
      zoom: 1,
      topLeft: {
        horizontal: -29586633.412399746,
        vertical: 29586633.412399746
      },
      bottomRight: {
        horizontal: 9549125.069610499,
        vertical: -9549125.069610499
      },
      pixel: 78271.51695
    }
  }
};

const viewer = (page) => page.locator(`body > :is(${ANY_VIEWER})`);
const popups = (page) =>
  page.locator('.mapml-popup-content').filter({ visible: true });
const preview = (page) =>
  page.locator('.mapml-link-preview').filter({ visible: true });

// Tab onto the map, Tab onto the nearest feature, then ArrowDown `n` times
// through the features and linked sub-parts in view, nearest the map centre
// first, as MapML.js orders them.
async function focusStop(page, n) {
  for (let i = 0; i < 2; i++) await page.keyboard.press('Tab');
  for (let i = 0; i < n; i++) await page.keyboard.press('ArrowDown');
}

// The role and accessible name of the element with focus, inside the
// viewer's shadow root.
const focused = (page) =>
  page.evaluate(() => {
    let el = document.activeElement;
    while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement;
    return {
      role: el.getAttribute('role'),
      name: el.getAttribute('aria-label')
    };
  });

// Press Enter and wait for the link to have been followed; returns the label
// of the layer it adds. Once the new layer is ready, MapML.js zooms to it
// (unless the link is inplace) and then returns focus to the map (the
// contract's "Feature index overlay"), so focus back on the map, inside the
// viewer and not on a stop, says the zoom is done. The layer's whenReady()
// can't say it: MapML.js's polls, and may resolve here before it does for
// the link, which then zooms up to 200ms later.
async function followLink(page, map = viewer(page)) {
  await page.keyboard.press('Enter');
  return linkFollowed(map);
}

async function linkFollowed(map) {
  await map.evaluate(async (map) => {
    const mapFocused = () => {
      let el = document.activeElement;
      while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement;
      const role =
        el?.getAttribute('role') ??
        (el?.tagName === 'BUTTON' ? 'button' : null);
      return (
        map.matches(':focus-within') && role !== 'link' && role !== 'button'
      );
    };
    while (map.layers.length < 2 || !mapFocused()) {
      await new Promise((resolve) => requestAnimationFrame(resolve));
    }
  });
  return map.evaluate(async (map) => {
    const layer = map.layers[map.layers.length - 1];
    await layer.whenReady();
    return layer.label;
  });
}

const layerCount = (page) => viewer(page).evaluate((map) => map.layers.length);

const extent = (page, cs) =>
  viewer(page).evaluate(
    (map, cs) => ({
      zoom: map.zoom,
      topLeft: map.extent.topLeft[cs],
      bottomRight: map.extent.bottomRight[cs]
    }),
    cs
  );

const CORNERS = ['topLeft', 'bottomRight'];
const AXES = ['horizontal', 'vertical'];

// The map is where MapML.js zooms to after following a link to the layer
// `zoomed` describes. Upstream compared the extent's gcrs corners exactly.
// Leaflet rounds its pixel origin to a whole pixel, which other renderers
// needn't, so the map is checked to be at MapML.js's zoom with its pcrs
// corners within a pixel of MapML.js's.
async function expectZoomedTo(page, zoomed) {
  const { zoom, pixel, ...expected } = zoomed;
  const actual = await extent(page, 'pcrs');
  expect(actual.zoom).toEqual(zoom);
  for (const corner of CORNERS) {
    for (const axis of AXES) {
      expect(
        Math.abs(actual[corner][axis] - expected[corner][axis])
      ).toBeLessThan(pixel);
    }
  }
}

// The captures of the link colour viewers: their middle 150px, which holds
// the 100px square. How far (0-255, in any channel) two pixels may differ
// and still be the same: MapLibre's GPU rounds a level differently between
// two viewers drawing the same thing.
const SQUARE = 150;
const SAME = 2;

for (const [projection, config] of Object.entries(PROJECTIONS)) {
  for (const [is, file] of Object.entries(config.files)) {
    test.describe(
      `Playwright Feature Links Tests (${projection}, ${is})`,
      { tag: [`@${projection}`, `@${is}`] },
      () => {
        requires(test, projection, ...viewerNeeds(is));

        test.beforeEach(async ({ page }) => {
          await page.route(/^https:\/\//, (route) => route.abort());
          await page.goto(file, { waitUntil: 'networkidle' });
          await page.waitForLoadState('load');
          await viewer(page).evaluate((map) => map.whenLayersReady());
        });

        test.describe('Sub Part Link Tests', () => {
          test('Sub-point link adds new layer', async ({ page }) => {
            await focusStop(page, 3); // the point subpart of the 'Accessible Square' feature
            // a linked sub-part's stop is a link named by its <map-a>
            expect(await focused(page)).toEqual({
              role: 'link',
              name: 'Corner link'
            });
            expect(await followLink(page)).toEqual(config.labels.zoom);
            expect(await layerCount(page)).toEqual(2);
            // the sub-part's link is followed, zooming to the layer it adds,
            // and its feature's popup isn't opened
            await expectZoomedTo(page, config.zoomed);
            await expect(popups(page)).toHaveCount(0);
          });

          test('Sub-point inplace link adds new layer, parent feature has separate link', async ({
            page
          }) => {
            await focusStop(page, 6); // the point of the 'Inplace' feature
            expect(await focused(page)).toEqual({
              role: 'link',
              name: 'Inplace point'
            });
            const extentBeforeLink = await extent(page, 'gcrs');
            expect(await followLink(page)).toEqual(config.labels.inplace);
            expect(await layerCount(page)).toEqual(2);
            const extentAfterLink = await extent(page, 'gcrs');
            for (const corner of CORNERS) {
              for (const axis of AXES) {
                expect(extentAfterLink[corner][axis]).toBeCloseTo(
                  extentBeforeLink[corner][axis],
                  6
                );
              }
            }
          });
        });

        test.describe('Main Part Link Tests', () => {
          test('Main part adds new layer', async ({ page }) => {
            await focusStop(page, 5); // the main part of the 'Inplace' feature
            expect(await focused(page)).toEqual({
              role: 'link',
              name: 'Inplace'
            });
            expect(await followLink(page)).toEqual(config.labels.zoom);
            expect(await layerCount(page)).toEqual(2);
            await expectZoomedTo(page, config.zoomed);
          });
        });
      }
    );
  }
}

for (const [projection, config] of Object.entries(PROJECTIONS)) {
  test.describe(
    `Feature links by pointer, and link colours (${projection})`,
    { tag: `@${projection}` },
    () => {
      requires(test, projection);

      const parts = (page) => page.locator('#parts');
      const stop = (page, map, name) =>
        page.locator(map).getByRole('link', { name, exact: true });
      // A link's href, resolved against the page, as the preview shows it.
      const resolved = (page, href) => new URL(href, page.url()).href;

      test.beforeEach(async ({ page }) => {
        // the page the squares link to is stubbed; the linked layers' remote
        // tiles aren't needed
        await page.context().route(/^https:\/\//, (route) =>
          route.request().isNavigationRequest()
            ? route.fulfill({
                contentType: 'text/html',
                body: '<!DOCTYPE html><title>Linked page</title>'
              })
            : route.abort()
        );
        await page.goto(config.pointer, { waitUntil: 'networkidle' });
        await page.waitForLoadState('load');
        await page.evaluate(() =>
          Promise.all(
            [...document.querySelectorAll('mapml-viewer')].map((v) =>
              v.whenLayersReady()
            )
          )
        );
      });

      test('A linked run inside a linked feature is a focus stop of its own', async ({
        page
      }) => {
        await expect(stop(page, '#parts', 'Linked line')).toHaveCount(1);
        await expect(stop(page, '#parts', 'Line end')).toHaveCount(1);
        // Tab onto the map (the first on the page), then onto the feature
        // (the stop nearest the centre), then ArrowDown onto the run, which
        // follows its own link
        await focusStop(page, 0);
        expect(await focused(page)).toEqual({
          role: 'link',
          name: 'Linked line'
        });
        await page.keyboard.press('ArrowDown');
        expect(await focused(page)).toEqual({ role: 'link', name: 'Line end' });
        expect(await followLink(page, parts(page))).toEqual(
          config.labels.inplace
        );
        expect(await parts(page).evaluate((map) => map.layers.length)).toBe(2);
      });

      test("Hovering a linked run previews its own link, the rest of the feature the feature's", async ({
        page
      }) => {
        const [line, end] = await parts(page).evaluate((map) =>
          [...map.querySelectorAll('map-a')].map((a) => a.getAttribute('href'))
        );
        // onto the map, clear of the line, first: MapML.js removes a preview
        // shown by a pointer entering the map and a link at once
        await parts(page).hover({ position: { x: 20, y: 280 }, force: true });
        await stop(page, '#parts', 'Line end').hover({ force: true });
        await expect(preview(page)).toHaveCount(1);
        await expect(preview(page).locator('p')).toHaveText(
          resolved(page, end)
        );
        await stop(page, '#parts', 'Linked line').hover({ force: true });
        await expect(preview(page).locator('p')).toHaveText(
          resolved(page, line)
        );
      });

      test('Clicking a linked run follows its own link', async ({ page }) => {
        await stop(page, '#parts', 'Line end').click({ force: true });
        expect(await linkFollowed(parts(page))).toEqual(config.labels.inplace);
        expect(await parts(page).evaluate((map) => map.layers.length)).toBe(2);
      });

      // MapML.js draws a link in #0000EE, 1px wide, and once followed in
      // #6c00a2 (featureRenderer.js, path.js), unless the author's CSS styles
      // it. #link-colour and #visited-colour draw the same square, unlinked,
      // styled that way. Focus and the pointer are moved off the link before
      // each capture: a focused or hovered link is drawn as the
      // implementation's focus indicator.
      for (const by of ['click', 'keyboard']) {
        test(`A link is drawn in the link colour, and in the visited colour once followed by ${by}`, async ({
          page
        }) => {
          const capture = (id) => settledMapPixels(page, id, SQUARE);
          const linkColour = await capture('#link-colour');
          const visitedColour = await capture('#visited-colour');
          expect(
            (await differingPixels(page, linkColour, visitedColour, SAME))
              .length,
            'pixels differing between the two colours'
          ).toBeGreaterThan(0);
          expect(
            (
              await differingPixels(
                page,
                await capture('#link'),
                linkColour,
                SAME
              )
            ).length,
            'pixels differing from the link colour'
          ).toBe(0);

          const square = stop(page, '#link', 'Square');
          const opened = page.waitForEvent('popup');
          if (by === 'click') {
            await square.click({ force: true });
          } else {
            await square.focus();
            await page.keyboard.press('Enter');
          }
          const popup = await opened;
          // loaded before it is closed: closing a page whose navigation the
          // route above hasn't answered yet can hang, on a busy machine,
          // until the test times out
          await popup.waitForLoadState();
          await popup.close();
          // focus back to the map, and the pointer off it
          await square.focus();
          await page.keyboard.press('Escape');
          await page.mouse.move(0, 0);
          await expect
            .poll(
              async () =>
                (
                  await differingPixels(
                    page,
                    await capture('#link'),
                    visitedColour,
                    SAME
                  )
                ).length,
              { message: 'pixels differing from the visited colour' }
            )
            .toBe(0);
        });
      }
    }
  );
}
