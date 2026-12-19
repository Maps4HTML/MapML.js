// Converted for all implementations (mapml-test docs/PLAN.md). Upstream:
// MapML.js test/e2e/mapml-viewer/cssDomination.test.js.
//
// cssDomination.html is a <mapml-viewer width="600" height="600"> that the
// page's CSS (`mapml-viewer:defined { width: 300px; height: 300px }`) sizes
// 300x300: author CSS beats the attributes, as it does an <img>'s. Upstream
// read the `width`/`height` properties (the computed size, 300) and the
// attributes ("600") in a persistent context shared by its one test. Each
// test now loads its page (D4), in CBMTILE on upstream's fixture and in
// OSMTILE on cssDominationOSMTILE.html (D3).
//
// Added: the whole map is that size, not just the element's box. Its extent
// is a 300x300 map's, its controls are in the box, and nothing is drawn
// outside it (MapML.js and MapML-OpenLayers gave the map inside the box the
// attributes' size: MapML.js clipped it, showing its top left quarter with
// the author's centre in the corner, and MapML-OpenLayers spilled it onto
// the page). And changing the attributes changes nothing while the CSS sizes
// the map: the same box, extent and drawing (D5).
import { test, expect } from '@playwright/test';
import { requires } from '../../helpers/capabilities.js';
import { CONTROLS } from '../../helpers/viewer.js';
import {
  settledMapPixels,
  countDifferingPixels,
  countPixelsOfColour
} from '../../helpers/render.js';

const FIXTURES = {
  CBMTILE: 'cssDomination.html',
  OSMTILE: 'cssDominationOSMTILE.html'
};
// The CSS's size; the attributes say 600.
const SIZE = 300;
const viewer = 'body > mapml-viewer';

async function load(page, fixture) {
  await page.goto(fixture, { waitUntil: 'networkidle' });
  await page.waitForLoadState('load');
  await page.locator(viewer).evaluate((v) => v.whenLayersReady());
}

// The viewer's size as its properties, its attributes and its box say, and
// its extent's size in pixels (tcrs units) at its zoom.
function size(page) {
  return page.locator(viewer).evaluate((v) => {
    const box = v.getBoundingClientRect();
    const { topLeft, bottomRight } = v.extent;
    const zoom = +v.zoom;
    return {
      properties: [v.width, v.height],
      attributes: [v.getAttribute('width'), v.getAttribute('height')],
      box: [box.width, box.height],
      extent: [
        bottomRight.tcrs[zoom].horizontal - topLeft.tcrs[zoom].horizontal,
        bottomRight.tcrs[zoom].vertical - topLeft.tcrs[zoom].vertical
      ]
    };
  });
}

function expectSize(actual, attribute) {
  expect(actual.properties).toEqual([SIZE, SIZE]);
  expect(actual.attributes).toEqual([`${attribute}`, `${attribute}`]);
  expect(actual.box).toEqual([SIZE, SIZE]);
  expect(actual.extent[0]).toBeCloseTo(SIZE, 0);
  expect(actual.extent[1]).toBeCloseTo(SIZE, 0);
}

for (const [projection, fixture] of Object.entries(FIXTURES)) {
  test.describe(
    `CSS sizes mapml-viewer over its attributes (${projection})`,
    { tag: `@${projection}` },
    () => {
      requires(test, projection);
      test.beforeEach(async ({ page }) => {
        await load(page, fixture);
      });

      test('Css Values Dominate Attribute Values', async ({ page }) => {
        const { properties, attributes, box } = await size(page);
        expect(attributes).toEqual(['600', '600']);
        expect(properties).toEqual([SIZE, SIZE]);
        expect(box).toEqual([SIZE, SIZE]);
      });

      test('The whole map is the size the CSS gives it', async ({ page }) => {
        expectSize(await size(page), 600);

        const host = await page.locator(viewer).boundingBox();
        for (const testid of Object.values(CONTROLS)) {
          const control = page.getByTestId(testid);
          if (!(await control.isVisible())) continue;
          const box = await control.boundingBox();
          expect(box.x, testid).toBeGreaterThanOrEqual(host.x);
          expect(box.y, testid).toBeGreaterThanOrEqual(host.y);
          expect(box.x + box.width, testid).toBeLessThanOrEqual(
            host.x + host.width
          );
          expect(box.y + box.height, testid).toBeLessThanOrEqual(
            host.y + host.height
          );
        }

        // The page is white beside and below the box, where the attributes'
        // 600x600 would reach.
        await settledMapPixels(page, viewer, SIZE);
        for (const clip of [
          { x: host.x + host.width, y: host.y, width: 600, height: 600 },
          { x: host.x, y: host.y + host.height, width: host.width, height: 300 }
        ]) {
          const capture = await page.screenshot({ clip });
          expect(
            await countPixelsOfColour(page, capture, [255, 255, 255])
          ).toBe(clip.width * clip.height);
        }
      });

      test('Changing the attributes leaves the map as the CSS sizes it', async ({
        page
      }) => {
        // The middle of the map, clear of the controls.
        const middle = SIZE - 120;
        const before = await settledMapPixels(page, viewer, middle);
        const extent = await page
          .locator(viewer)
          .evaluate((v) => JSON.stringify(v.extent));

        await page.locator(viewer).evaluate((v) => {
          v.width = 400;
          v.height = 400;
        });

        expectSize(await size(page), 400);
        expect(
          await page.locator(viewer).evaluate((v) => JSON.stringify(v.extent))
        ).toBe(extent);
        const after = await settledMapPixels(page, viewer, middle);
        expect(await countDifferingPixels(page, before, after, 2)).toBe(0);
      });
    }
  );
}
