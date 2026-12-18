// Converted for all implementations (mapml-test docs/PLAN.md). Upstream:
// MapML.js test/e2e/web-map/mapCssNoDomination.test.js.
//
// mapCssNoDomination.html is a <map is="web-map" width="600" height="600">
// that the page's CSS (`map[is="web-map"]:defined { width: 300px; height:
// 300px }`) would size 300x300. A web-map's attributes are its inline style,
// so they beat the CSS and the map is 600x600 (docs/CONTRACT.md "Width and
// height"): the opposite of mapml-viewer/cssDomination.test.js, whose
// <mapml-viewer> is sized like an <img>. Upstream's one test, misnamed "Css
// Values Dominate Attribute Values", read the `width`/`height` properties
// (the computed size, 600) and the attributes in a persistent context. Each
// test now loads its page (D4), in CBMTILE on upstream's fixture and in
// OSMTILE on mapCssNoDominationOSMTILE.html (D3).
//
// Added, as in cssDomination.test.js: the whole map is that size, not just
// the element's box (its extent is a 600x600 map's, its controls are in the
// box and it is drawn out to the box's far corner), and changing the
// attributes resizes the box and the map, the CSS notwithstanding.
import { test, expect } from '@playwright/test';
import { requires } from '../../helpers/capabilities.js';
import { CONTROLS } from '../../helpers/viewer.js';
import { settledMapPixels, countPixelsOfColour } from '../../helpers/render.js';

const FIXTURES = {
  CBMTILE: 'mapCssNoDomination.html',
  OSMTILE: 'mapCssNoDominationOSMTILE.html'
};
// The attributes' size; the CSS says 300.
const SIZE = 600;
const viewer = 'body > map';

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
        Math.round(
          bottomRight.tcrs[zoom].horizontal - topLeft.tcrs[zoom].horizontal
        ),
        Math.round(
          bottomRight.tcrs[zoom].vertical - topLeft.tcrs[zoom].vertical
        )
      ]
    };
  });
}

function sized(attribute) {
  return {
    properties: [attribute, attribute],
    attributes: [`${attribute}`, `${attribute}`],
    box: [attribute, attribute],
    extent: [attribute, attribute]
  };
}

// Every visible control lies inside the viewer's box.
async function expectControlsInside(page) {
  const host = await page.locator(viewer).boundingBox();
  for (const testid of Object.values(CONTROLS)) {
    const control = page.getByTestId(testid);
    if (!(await control.isVisible())) continue;
    const box = await control.boundingBox();
    expect(box.x, testid).toBeGreaterThanOrEqual(host.x);
    expect(box.y, testid).toBeGreaterThanOrEqual(host.y);
    expect(box.x + box.width, testid).toBeLessThanOrEqual(host.x + host.width);
    expect(box.y + box.height, testid).toBeLessThanOrEqual(
      host.y + host.height
    );
  }
}

for (const [projection, fixture] of Object.entries(FIXTURES)) {
  test.describe(
    `Attributes size web-map over the page's CSS (${projection})`,
    { tag: [`@${projection}`, '@web-map'] },
    () => {
      requires(test, projection, 'web-map');
      test.beforeEach(async ({ page }) => {
        await load(page, fixture);
      });

      test('Attribute Values Dominate Css Values', async ({ page }) => {
        const { properties, attributes, box } = await size(page);
        expect(attributes).toEqual(['600', '600']);
        expect(properties).toEqual([SIZE, SIZE]);
        expect(box).toEqual([SIZE, SIZE]);
      });

      test('The whole map is the size the attributes give it', async ({
        page
      }) => {
        expect(await size(page)).toEqual(sized(SIZE));
        await expectControlsInside(page);

        // The map is drawn beyond the CSS's 300x300, out to the far corner
        // of the box (clear of the controls there).
        await settledMapPixels(page, viewer, SIZE - 120);
        const host = await page.locator(viewer).boundingBox();
        const clip = {
          x: host.x + 320,
          y: host.y + 320,
          width: 200,
          height: 200
        };
        const capture = await page.screenshot({ clip });
        expect(await countPixelsOfColour(page, capture, [255, 255, 255])).toBe(
          0
        );
      });

      test('Changing the attributes resizes the map over the CSS', async ({
        page
      }) => {
        await page.locator(viewer).evaluate((v) => {
          v.width = 400;
          v.height = 400;
        });
        await expect.poll(() => size(page)).toEqual(sized(400));
        await expectControlsInside(page);
      });
    }
  );
}
