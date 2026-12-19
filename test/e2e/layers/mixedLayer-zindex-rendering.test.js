// Converted for all implementations (mapml-test docs/PLAN.md). Upstream:
// MapML.js test/e2e/layers/mixedLayer-zindex-rendering.test.js.
//
// A layer's content draws in its DOM order, later on top: a run of inline
// <map-feature>s, then a run of inline <map-tile>s, then two <map-extent>s
// (red tiles, then a blue image, unchecked), then another <map-feature>
// (Colorado) (CONTRACT.md, "Drawing order").
//
// Upstream compared screenshots of the whole viewer with Leaflet baselines,
// in one persistent context. Here each test loads its own page (D4), in
// CBMTILE on upstream's fixture and again in OSMTILE on a counterpart,
// mixedLayerOSMTILE.html (D3), and the order is judged from the map itself
// (D5): which of the tiles' three colours fills the middle of the map, and
// whether Colorado shows (the map changes when it goes, and is drawn again
// when it comes back). Upstream's "DOM order change" test moved the red
// extent below the inline tiles and expected the map not to change, which
// was MapML.js keeping the tiles' stale z-index; the extent now draws in its
// new place, as do a moved feature and content added after load. Upstream's
// last two tests only counted the fixture's elements and compared the map
// with the first test's baseline; they are folded into the first test.
//
// Moved in: MapML-OpenLayers test/extent-feature-order.test.js (features after
// an extent draw over it), test/static-tiles.test.js "each run becomes one
// sub-layer, z-ordered by document position" and test/extent-reorder.test.js
// "reordering the <map-extent> elements in the DOM re-renders in order", and
// MapML-MapLibre tests/layer-reorder.spec.ts "async-loaded layer respects DOM
// z-order" (a <map-extent> and a <map-layer> added under what is already
// drawn), and tests/map-link-ordering.spec.ts (an extent's tile links draw in
// their DOM order).
import { test, expect } from '@playwright/test';
import { requires } from '../../helpers/capabilities.js';
import {
  countDifferingPixels,
  countPixelsOfColour,
  mapPixels,
  trackRequests
} from '../../helpers/render.js';

const PROJECTIONS = {
  CBMTILE: 'mixedLayer.html',
  OSMTILE: 'mixedLayerOSMTILE.html'
};

const VIEWER = 'mapml-viewer';
const COLOURS = {
  red: [237, 28, 36],
  green: [34, 177, 76],
  blue: [0, 162, 232]
};
// The middle of the 500px map, clear of the controls.
const SIZE = 360;
// The tiles' black lines and white labels take the rest.
const MOSTLY = 0.7;
// MapML-MapLibre's GPU may round a channel one level differently between
// two renders of the same thing.
const TOLERANCE = 2;
// Colorado is some 50 x 40 px at zoom 2.
const COLORADO = 200;

const layer = (page) => page.locator('mapml-viewer > map-layer').first();

async function open(page, file) {
  await page.goto(file, { waitUntil: 'networkidle' });
  await page.waitForLoadState('load');
  await page.locator(VIEWER).evaluate((v) => v.whenLayersReady());
}

// The map, once it has looked the same for a second: content a move or an
// insertion took off the map has had time to come back, so a frame without
// it can't pass for the order under test.
async function steady(page, size) {
  let previous = null;
  let same = 0;
  for (let i = 0; i < 60; i++) {
    const current = await mapPixels(page, VIEWER, size);
    same = previous?.equals(current) ? same + 1 : 0;
    if (same === 3) return current;
    previous = current;
    await page.waitForTimeout(250);
  }
  throw new Error('the map kept changing');
}

// The tile colour filling the middle of the map, or 'none'.
async function fill(page) {
  const capture = await steady(page, SIZE);
  for (const [name, colour] of Object.entries(COLOURS)) {
    const n = await countPixelsOfColour(page, capture, colour, 3);
    if (n > MOSTLY * SIZE * SIZE) return name;
  }
  return 'none';
}

const expectFill = (page, colour) =>
  expect.poll(() => fill(page), { timeout: 20000 }).toBe(colour);

// The whole map, controls and all (they are the same in every capture).
const whole = (page) => steady(page, 500);

// Wait for the whole map to differ from `capture` by at least Colorado (or,
// with `same`, to look like it again).
async function expectChange(page, capture, { same = false } = {}) {
  const differing = async () =>
    countDifferingPixels(page, capture, await whole(page), TOLERANCE);
  const poll = expect.poll(differing, { timeout: 20000 });
  await (same ? poll.toBe(0) : poll.toBeGreaterThan(COLORADO));
}

// Colorado, the last <map-feature>.
const COLORADO_FEATURE = 'map-feature:last-of-type';

for (const [projection, file] of Object.entries(PROJECTIONS)) {
  test.describe(
    `Mixed Layer Z-Index Rendering Tests (${projection})`,
    { tag: `@${projection}` },
    () => {
      requires(test, projection);

      test.beforeEach(async ({ page }) => {
        await open(page, file);
      });

      test('baseline rendering - red map-extent over green inline tiles and features', async ({
        page
      }) => {
        const extents = await layer(page).evaluate((l) =>
          Array.from(l.querySelectorAll('map-extent'), (e) => ({
            checked: e.checked,
            label: e.getAttribute('label')
          }))
        );
        expect(extents).toEqual([
          { checked: true, label: 'map-extent red tiles' },
          { checked: false, label: 'map-extent blue image' }
        ]);
        await expectFill(page, 'red');

        // Colorado, after the extent, draws over it.
        const before = await whole(page);
        await layer(page).evaluate((l, s) => l.querySelector(s).remove(), COLORADO_FEATURE);
        await expectChange(page, before);
      });

      test('map-extent unchecked state shows underlying green tiles', async ({
        page
      }) => {
        await layer(page).evaluate((l) => {
          l.querySelector('map-extent').checked = false;
        });
        // The tiles draw over the features before them.
        await expectFill(page, 'green');
        expect(
          await layer(page).evaluate((l) => l.querySelector('map-extent').checked)
        ).toBe(false);
      });

      test('blue map-extent renders over all other content when checked', async ({
        page
      }) => {
        await layer(page).evaluate((l) => {
          l.querySelectorAll('map-extent')[1].checked = true;
        });
        await expectFill(page, 'blue');
        expect(
          await layer(page).evaluate((l) => ({
            checked: l.querySelectorAll('map-extent')[1].checked,
            label: l.querySelectorAll('map-extent')[1].getAttribute('label')
          }))
        ).toEqual({ checked: true, label: 'map-extent blue image' });

        // Except Colorado, which comes after it.
        const before = await whole(page);
        await layer(page).evaluate((l, s) => l.querySelector(s).remove(), COLORADO_FEATURE);
        await expectChange(page, before);
      });

      test('DOM order change affects z-index rendering', async ({ page }) => {
        await expectFill(page, 'red');
        // The red extent, moved after the first feature, is under the tiles.
        await layer(page).evaluate((l) => {
          l.querySelector('map-feature').after(l.querySelector('map-extent'));
        });
        await expectFill(page, 'green');
        // And over them again, moved back before the blue extent.
        await layer(page).evaluate((l) => {
          const [red, blue] = l.querySelectorAll('map-extent');
          blue.before(red);
        });
        await expectFill(page, 'red');
      });

      test("an extent's tile links draw in their DOM order", async ({
        page
      }) => {
        await expectFill(page, 'red');
        // The red extent replaced by a copy holding a green tile link, then
        // the red one: the later is on top.
        const replaceRedExtent = (order) =>
          layer(page).evaluate((l, order) => {
            const extent = l.querySelector('map-extent');
            const copy = extent.cloneNode(true);
            for (const link of copy.querySelectorAll('map-link[rel=tile]')) {
              if (!link.getAttribute('tref').includes('red')) link.remove();
            }
            const red = copy.querySelector('map-link[rel=tile]');
            const green = red.cloneNode();
            green.setAttribute('tref', 'tiles/green-tile.png?{z}/{y}/{x}');
            if (order === 'green, red') red.before(green);
            else red.after(green);
            extent.replaceWith(copy);
          }, order);
        await replaceRedExtent('green, red');
        await expectFill(page, 'red');
        await replaceRedExtent('red, green');
        await expectFill(page, 'green');
      });

      test('a tile link added after its siblings draws over them', async ({
        page
      }) => {
        await expectFill(page, 'red');
        await layer(page).evaluate((l) => {
          const red = l.querySelector('map-extent > map-link[rel=tile]');
          const green = red.cloneNode();
          green.setAttribute('tref', 'tiles/green-tile.png?{z}/{y}/{x}');
          red.after(green);
        });
        await expectFill(page, 'green');
      });

      test('a moved feature draws in its new place', async ({ page }) => {
        await expectFill(page, 'red');
        const before = await whole(page);
        // Colorado, moved before the red extent, is under it.
        await layer(page).evaluate((l, s) => {
          l.querySelector('map-extent').before(l.querySelector(s));
        }, COLORADO_FEATURE);
        await expectChange(page, before);
        await expectFill(page, 'red');
        // And over it again, moved back to the end.
        await layer(page).evaluate((l) => {
          const features = l.querySelectorAll('map-feature');
          const colorado = Array.from(features).find(
            (f) => !f.hasAttribute('min')
          );
          l.append(colorado);
        });
        await expectChange(page, before, { same: true });
      });

      test('an extent added before the content draws under it', async ({
        page
      }) => {
        const requests = trackRequests(page, /blue-tile\.png/);
        // A checked copy of the blue extent, as the layer's first content.
        await layer(page).evaluate((l) => {
          const blue = l.querySelectorAll('map-extent')[1].cloneNode(true);
          blue.setAttribute('checked', '');
          blue.id = 'added';
          l.querySelector('map-feature').before(blue);
        });
        await expect.poll(() => requests.count(/blue-tile\.png/)).toBeGreaterThan(0);
        await expectFill(page, 'red');
        // Moved to the end, it draws over everything.
        await layer(page).evaluate((l) => l.append(l.querySelector('#added')));
        await expectFill(page, 'blue');
      });

      test('a layer added before the others draws under them', async ({
        page
      }) => {
        const requests = trackRequests(page, /blue-tile\.png/);
        await page.locator(VIEWER).evaluate((v) => {
          const blue = v
            .querySelectorAll('map-layer map-extent')[1]
            .cloneNode(true);
          blue.setAttribute('checked', '');
          const added = document.createElement('map-layer');
          added.id = 'added';
          added.setAttribute('label', 'Blue');
          added.setAttribute('checked', '');
          added.append(blue);
          v.prepend(added);
        });
        await expect.poll(() => requests.count(/blue-tile\.png/)).toBeGreaterThan(0);
        await expectFill(page, 'red');
        // Moved to the end, it draws over the others.
        await page
          .locator(VIEWER)
          .evaluate((v) => v.append(v.querySelector('#added')));
        await expectFill(page, 'blue');
      });
    }
  );
}
