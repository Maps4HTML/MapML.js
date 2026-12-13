// Converted for all implementations (mapml-test docs/PLAN.md). Upstream:
// MapML.js test/e2e/core/projectionDefault.test.js.
//
// A viewer without a projection attribute is in OSMTILE, and draws its
// content in Web Mercator. Upstream read Leaflet's CRS (_map.options) for the
// second half, in a test quarantined as Leaflet-only, and judged the layer's
// rendering by the `d` of the feature's SVG path, after a sleep, in one
// persistent context. Now each test loads its own page (D4), and the
// rectangle, styled in a colour nothing else on the map has, is found by
// pixels (D5) where upstream's path put it: that position is also what says
// the map is Web Mercator (drawn equirectangular, its top edge would be 8px
// lower). Upstream's fixture is a <mapml-viewer>; projectionDefaultWebMap.html
// is the same in a <map is="web-map">, which has its own default in MapML.js.
import { test, expect } from '@playwright/test';
import { pixelsOfColour } from '../../helpers/render.js';
import { VIEWERS } from '../../helpers/viewer.js';
import { requires, viewerNeeds } from '../../helpers/capabilities.js';

const FIXTURES = {
  'mapml-viewer': 'projectionDefault.html',
  'web-map': 'projectionDefaultWebMap.html'
};

const MAGENTA = [255, 0, 255];
// Where upstream's path (M62 27L62 75L206 75L206 27L62 27z) put the
// rectangle, in CSS px from the map's top left, and how far (CSS px) a drawn
// edge may be from it: the path's coordinates were rounded, and only pixels
// the fill covers whole are counted.
const RECTANGLE = { left: 62, top: 27, right: 206, bottom: 75 };
const NEAR = 1.5;

// The box of the pixels of `viewer` drawn in `colour`, in CSS px from the top
// left of its content (inside its border), once two captures agree and some
// pixels are in that colour.
async function drawnBox(page, viewer, colour) {
  const [borderLeft, borderTop] = await viewer.evaluate((v) => [
    v.clientLeft,
    v.clientTop
  ]);
  let previous = null;
  let drawn = [];
  await expect
    .poll(async () => {
      const capture = await viewer.screenshot();
      const settled = previous !== null && capture.equals(previous);
      previous = capture;
      drawn = await pixelsOfColour(page, capture, colour);
      return settled && drawn.length > 0;
    })
    .toBe(true);
  const xs = drawn.map(([x]) => x - borderLeft);
  const ys = drawn.map(([, y]) => y - borderTop);
  return {
    left: Math.min(...xs),
    top: Math.min(...ys),
    right: Math.max(...xs) + 1,
    bottom: Math.max(...ys) + 1
  };
}

for (const [name, file] of Object.entries(FIXTURES)) {
  test.describe(`Viewer with no projection attribute (${name})`, { tag: `@${name}` }, () => {
    requires(test, ...viewerNeeds(name));
    const selector = VIEWERS[name].selector;

    test.beforeEach(async ({ page }) => {
      await page.goto(file, { waitUntil: 'networkidle' });
      await page.waitForLoadState('load');
      await page.locator(selector).evaluate((v) => v.whenLayersReady());
    });

    test('Viewer defaults to OSMTILE', async ({ page }) => {
      const viewer = page.locator(selector);
      expect(await viewer.getAttribute('projection')).toBeNull();
      expect(await viewer.evaluate((v) => v.projection)).toEqual('OSMTILE');
      expect(
        await viewer.evaluate(
          (v) => v.matchMedia('(map-projection: OSMTILE)').matches
        )
      ).toBe(true);
    });

    test('layer renders', async ({ page }) => {
      const box = await drawnBox(page, page.locator(selector), MAGENTA);
      for (const edge of Object.keys(RECTANGLE)) {
        expect(
          Math.abs(box[edge] - RECTANGLE[edge]),
          `${edge} edge at ${box[edge]}, upstream's at ${RECTANGLE[edge]}`
        ).toBeLessThanOrEqual(NEAR);
      }
    });
  });
}
