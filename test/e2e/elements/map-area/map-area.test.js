// New for all implementations (mapml-test docs/PLAN.md); MapML.js ships
// `<area is="map-area">` (src/map-area.js) without a spec.
//
// A client-side image map made a web map: a `<map is="web-map" name>` whose
// `<area is="map-area">` children are drawn over its layers, each covering
// the pixels its `coords` name at the map's initial view, styled by its
// computed CSS (`fill`, `stroke`, ...), and opening its `href` when clicked;
// an area without an `href` is inert. The `<img usemap>` poster is hidden
// once the map is up (docs/CONTRACT.md, "Area elements"). Areas are found on
// the map by their colours, which nothing else on it has (D5).
//
// Moved in from MapML-OpenLayers test/map-area.test.js and MapML-MapLibre
// tests/map-area.spec.ts, which read the areas' features from the renderer;
// and MapML-MapLibre tests/web-map.spec.ts's `areas`. Run in OSMTILE and
// CBMTILE (D3).
//
// An area with an `href` is a keyboard focus stop among the features, a link
// named by its `alt` (MapML-MapLibre tests/map-area.spec.ts, which the
// contract took up).
import { test, expect } from '@playwright/test';
import { requires } from '../../../helpers/capabilities.js';
import { results } from '../../../helpers/featureIndex.js';
import {
  boxOfColour,
  countPixelsOfColour,
  mapPixels
} from '../../../helpers/render.js';

const PROJECTIONS = {
  OSMTILE: 'map-area.html',
  CBMTILE: 'map-areaCBMTILE.html'
};

const VIEWER = '[data-testid="viewer"]';
const SAME = 2;
// Edges are antialiased, and a circle's radius is converted to and from
// map units.
const NEAR = 3;
const MAGENTA = [255, 0, 255];
const CYAN = [0, 255, 255];
const YELLOW = [255, 255, 0];
const BLUE = [0, 0, 255];
const ORANGE = [255, 128, 0];

// Each area's fill, and the box its coords name ([[left, right], [top,
// bottom]], in map pixels). #inert also has a 6px stroke, half of it inside
// the box, over its fill.
const AREAS = {
  rect: { colour: MAGENTA, box: [[50, 200], [50, 150]] },
  circle: { colour: CYAN, box: [[320, 440], [60, 180]] },
  poly: { colour: YELLOW, box: [[300, 440], [240, 350]] },
  inert: { colour: ORANGE, box: [[83, 157], [243, 317]] }
};

const viewer = (page) => page.locator(VIEWER);

async function open(page, file) {
  await page.goto(file, { waitUntil: 'networkidle' });
  await page.waitForLoadState('load');
  await viewer(page).evaluate((v) => v.whenLayersReady());
}

// The whole map, inside its border.
async function capture(page) {
  const box = await viewer(page).boundingBox();
  const [left, top, width, height] = await viewer(page).evaluate((v) => [
    v.clientLeft,
    v.clientTop,
    v.clientWidth,
    v.clientHeight
  ]);
  return page.screenshot({
    clip: { x: box.x + left, y: box.y + top, width, height }
  });
}

const expectBox = async (page, colour, box) => {
  await expect
    .poll(async () => {
      const found = await boxOfColour(page, await capture(page), colour, SAME);
      return (
        found !== null &&
        found.every((range, axis) =>
          range.every((edge, i) => Math.abs(edge - box[axis][i]) <= NEAR)
        )
      );
    })
    .toBe(true);
};

const colourOnMap = async (page, colour) =>
  countPixelsOfColour(page, await capture(page), colour, SAME);

// Click the map at a pixel of the map.
async function clickMap(page, [x, y]) {
  const box = await viewer(page).boundingBox();
  const [left, top] = await viewer(page).evaluate((v) => [
    v.clientLeft,
    v.clientTop
  ]);
  await page.mouse.click(box.x + left + x, box.y + top + y);
}

// The name and role of the element with focus, through the shadow roots.
const focused = (page) =>
  page.evaluate(() => {
    let el = document.activeElement;
    while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement;
    return {
      name: el?.getAttribute('aria-label') ?? null,
      role: el?.getAttribute('role') ?? null
    };
  });

// Tab onto the map, then onto the stop nearest its centre: the circle, then
// the polygon (their boxes' centres are 113px and 118px from the map's
// centre), then the rectangle.
async function tabToAreas(page) {
  await expect(
    viewer(page).getByRole('link', { name: 'Circle', exact: true })
  ).toBeAttached();
  await page.evaluate(() => document.activeElement?.blur());
  await page.keyboard.press('Tab'); // the map
  await page.keyboard.press('Tab'); // the nearest stop
  await expect.poll(() => focused(page)).toEqual({
    name: 'Circle',
    role: 'link'
  });
}
for (const [projection, file] of Object.entries(PROJECTIONS)) {
  test.describe(
    `<area is="map-area"> (${projection})`,
    { tag: [`@${projection}`, '@web-map', '@map-area'] },
    () => {
      requires(test, projection, 'web-map', 'map-area');

      test.beforeEach(async ({ page }) => {
        await open(page, file);
      });

      test('An area is an HTMLAreaElement whose properties give its attributes', async ({
        page
      }) => {
        const rect = page.locator('#rect');
        expect(
          await rect.evaluate(
            (a) =>
              a instanceof HTMLAreaElement &&
              customElements.get('map-area') !== undefined
          )
        ).toBe(true);
        await expect(rect).toHaveJSProperty('shape', 'rect');
        await expect(rect).toHaveJSProperty('coords', '50,50,200,150');
        await expect(rect).toHaveJSProperty('alt', 'Rectangle');
        expect(
          await page.evaluate(
            () => document.createElement('area', { is: 'map-area' }).shape
          )
        ).toBe('default');
      });

      test('The web map lists its areas', async ({ page }) => {
        expect(
          await viewer(page).evaluate((v) => [...v.areas].map((a) => a.id))
        ).toEqual(['rect', 'circle', 'poly', 'inert']);
      });

      test('The poster is hidden', async ({ page }) => {
        await expect(page.locator('img[usemap="#areas"]')).toBeHidden();
      });

      test('Each area is drawn over the layers, covering its coords', async ({
        page
      }) => {
        for (const { colour, box } of Object.values(AREAS)) {
          await expectBox(page, colour, box);
        }
        // the rectangle's whole box, the tiles under it covered
        const [[l, r], [t, b]] = AREAS.rect.box;
        expect(await colourOnMap(page, MAGENTA)).toBeGreaterThanOrEqual(
          (r - l - 2) * (b - t - 2)
        );
      });

      test("An area's stroke comes from its CSS too", async ({ page }) => {
        // #inert's 6px blue stroke, centred on the edges of 80,240,160,320
        await expectBox(page, BLUE, [
          [77, 163],
          [237, 323]
        ]);
      });

      test('Clicking an area opens its href; an area without one is inert', async ({
        page
      }) => {
        await expectBox(page, MAGENTA, AREAS.rect.box);
        const opened = [];
        page.context().on('page', (p) => opened.push(p));
        await clickMap(page, [120, 280]); // #inert
        // Two clicks in quick succession are a double click, which zooms.
        await page.waitForTimeout(600);
        const popup = page.context().waitForEvent('page');
        await clickMap(page, [125, 100]); // #rect
        await expect.poll(async () => (await popup).url()).toMatch(
          /\/empty\.html#rect$/
        );
        expect(opened).toHaveLength(1);
      });

      test('Removing an area erases only its shape', async ({ page }) => {
        await expectBox(page, MAGENTA, AREAS.rect.box);
        await page.locator('#rect').evaluate((a) => a.remove());
        await expect.poll(() => colourOnMap(page, MAGENTA)).toBe(0);
        await expectBox(page, CYAN, AREAS.circle.box);
        expect(await viewer(page).evaluate((v) => v.areas.length)).toBe(3);
      });

      test('An area without a shape covers the whole map', async ({ page }) => {
        await page.evaluate(() => {
          const map = document.querySelector('map[is="web-map"]');
          for (const a of [...map.areas]) a.remove();
          const area = document.createElement('area', { is: 'map-area' });
          area.setAttribute('style', 'fill: rgb(255, 0, 255); fill-opacity: 1');
          map.appendChild(area);
        });
        const SIZE = 200;
        await expect
          .poll(async () =>
            countPixelsOfColour(
              page,
              await mapPixels(page, VIEWER, SIZE),
              MAGENTA,
              SAME
            )
          )
          .toBe(SIZE * SIZE);
      });

      test('An area with an href is a link focus stop; one without is not', async ({
        page
      }) => {
        await tabToAreas(page);
        // the arrow keys go round the areas with an href, nearest first
        for (const [key, name] of [
          ['ArrowDown', 'Polygon'],
          ['ArrowRight', 'Rectangle'],
          ['ArrowDown', 'Circle'],
          ['ArrowUp', 'Rectangle']
        ]) {
          await page.keyboard.press(key);
          await expect.poll(() => focused(page)).toEqual({ name, role: 'link' });
        }
        await expect(
          viewer(page).getByRole('link', { name: 'Inert' })
        ).toHaveCount(0);
        // a stop shows no tooltip
        await expect(
          viewer(page).locator('[role="tooltip"]').filter({ visible: true })
        ).toHaveCount(0);
      });

      test('Enter on an area stop opens its href', async ({ page }) => {
        await tabToAreas(page);
        const popup = page.context().waitForEvent('page');
        await page.keyboard.press('Enter');
        await expect.poll(async () => (await popup).url()).toMatch(
          /\/empty\.html#circle$/
        );
      });

      test('Escape on an area stop focuses the map', async ({ page }) => {
        await tabToAreas(page);
        await page.keyboard.press('Escape');
        await expect
          .poll(async () => {
            const { role } = await focused(page);
            const inMap = await page.evaluate(() => {
              const map = document.querySelector('map[is="web-map"]');
              return map.contains(document.activeElement);
            });
            return inMap && role !== 'link';
          })
          .toBe(true);
      });

      test('The feature index overlay lists areas by their alt', async ({
        page
      }) => {
        await viewer(page).evaluate((v) => (v.featureIndex = true));
        await page.evaluate(() => document.activeElement?.blur());
        await page.keyboard.press('Tab'); // the map
        // the circle and the polygon overlap the reticle, a 96px square at
        // the map's centre; the rectangle doesn't
        const rows = results(viewer(page));
        await expect(rows).toHaveText([/^1 Circle\b/, /^2 Polygon\b/]);
        await page.keyboard.press('2');
        await expect.poll(() => focused(page)).toEqual({
          name: 'Polygon',
          role: 'link'
        });
      });
    }
  );
}
