// No upstream original. Moved in from MapML-OpenLayers test/keyboard.test.js
// ("the viewport shows a focus ring on keyboard focus"); CONTRACT.md "Map
// focus ring". As in MapML.js, the map is ringed while it has focus itself,
// by Tab or by a script, except after a mouse press on it, until a key is
// pressed; and not while a feature, a control or anything outside the viewer
// has focus. MapML.js draws two rings that between them make that rule: the
// browser's :focus-visible outline on Leaflet's container, which Leaflet
// hides after a mouse press until a key is pressed, and its .mapml-outline,
// after a key event on the map. The ring's colour and width are each
// implementation's own, so it is judged by pixels (D5): a strip across the
// middle of each of the map's four edges, clear of the controls, compared
// with the same strip while nothing in the viewer has focus. Runs on both
// viewer elements, in CBMTILE and OSMTILE (D3).
import { test, expect } from '@playwright/test';
import { requires, viewerNeeds } from '../../helpers/capabilities.js';
import { countDifferingPixels } from '../../helpers/render.js';
import { ANY_VIEWER } from '../../helpers/viewer.js';

const FILES = {
  'mapml-viewer': { CBMTILE: 'mapml-viewer.html', OSMTILE: 'historyOSMTILE.html' },
  'web-map': { CBMTILE: 'map.html', OSMTILE: 'mapOSMTILE.html' }
};

// Each strip runs along the middle 40% of an edge, from OUTSIDE px outside
// the viewer's border box to INSIDE px within it.
const OUTSIDE = 6;
const INSIDE = 10;

const viewer = (page) => page.locator(ANY_VIEWER);

// Whether focus is in the viewer. A web-map's focus can rest inside its
// shadow host (a child of the <map>), where toBeFocused() can't see it.
const expectFocusIn = (page, inViewer = true) =>
  expect
    .poll(() => viewer(page).evaluate((v) => v.matches(':focus-within')))
    .toBe(inViewer);

async function strips(page) {
  const b = await viewer(page).boundingBox();
  const along = (start, length) => [start + length * 0.3, length * 0.4];
  const [x, width] = along(b.x, b.width);
  const [y, height] = along(b.y, b.height);
  const band = OUTSIDE + INSIDE;
  const clips = [
    { x, y: b.y - OUTSIDE, width, height: band },
    { x, y: b.y + b.height - INSIDE, width, height: band },
    { x: b.x - OUTSIDE, y, width: band, height },
    { x: b.x + b.width - INSIDE, y, width: band, height }
  ];
  return Promise.all(clips.map((clip) => page.screenshot({ clip })));
}

// The strips once two captures in a row agree, so the map has finished
// drawing.
async function settledStrips(page) {
  let previous = null;
  await expect
    .poll(async () => {
      const current = await strips(page);
      const settled =
        previous !== null && current.every((s, i) => s.equals(previous[i]));
      previous = current;
      return settled;
    })
    .toBe(true);
  return previous;
}

// How many pixels of each edge's strip differ from the unfocused map's.
async function ringPixels(page, unfocused) {
  const now = await strips(page);
  return Promise.all(
    now.map((s, i) => countDifferingPixels(page, s, unfocused[i], 8))
  );
}

const expectRing = (page, unfocused) =>
  expect
    .poll(async () => (await ringPixels(page, unfocused)).every((n) => n > 0))
    .toBe(true);

// Checked again a moment later, so a ring drawn late isn't missed.
async function expectNoRing(page, unfocused) {
  await expect.poll(() => ringPixels(page, unfocused)).toEqual([0, 0, 0, 0]);
  await page.waitForTimeout(250);
  expect(await ringPixels(page, unfocused)).toEqual([0, 0, 0, 0]);
}

async function pressMap(page) {
  const b = await viewer(page).boundingBox();
  await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
}

for (const [kind, perProjection] of Object.entries(FILES)) {
  for (const [projection, file] of Object.entries(perProjection)) {
    test.describe(
      `Map focus ring, ${kind} (${projection})`,
      { tag: [`@${projection}`, `@${kind}`] },
      () => {
        requires(test, projection, ...viewerNeeds(kind));

        let unfocused;
        test.beforeEach(async ({ page }) => {
          await page.goto(file, { waitUntil: 'networkidle' });
          await page.waitForLoadState('load');
          await viewer(page).evaluate((v) => v.whenLayersReady());
          unfocused = await settledStrips(page);
        });

        test('Tab to the map rings it', async ({ page }) => {
          await page.keyboard.press('Tab');
          await expectFocusIn(page);
          await expectRing(page, unfocused);
        });

        test('Tab on to a control takes the ring away', async ({ page }) => {
          await page.keyboard.press('Tab');
          await expectRing(page, unfocused);
          await page.keyboard.press('Tab');
          await expect(
            viewer(page).getByTestId('zoom-in-button')
          ).toBeFocused();
          await expectNoRing(page, unfocused);
        });

        test('Focus leaving the viewer takes the ring away', async ({
          page
        }) => {
          await page.keyboard.press('Tab');
          await expectRing(page, unfocused);
          await page.keyboard.press('Shift+Tab');
          await expectFocusIn(page, false);
          await expectNoRing(page, unfocused);
        });

        test('A mouse press on the map rings it only once a key is pressed', async ({
          page
        }) => {
          await pressMap(page);
          await expectFocusIn(page);
          await expectNoRing(page, unfocused);
          await page.keyboard.press('Shift');
          await expectRing(page, unfocused);
        });

        // A feature's blur() returns focus to the map by script, as in
        // core/reticle. The feature is a point at the map's centre, clear of
        // the strips; focused, it takes the map's ring away.
        async function focusByScript(page) {
          const feature = page.locator('map-feature');
          if (!(await feature.count())) {
            await viewer(page).evaluate((v) => {
              const layer = document.createElement('map-layer');
              layer.setAttribute('label', 'A point');
              layer.setAttribute('checked', '');
              layer.innerHTML = `<map-feature><map-geometry cs="gcrs"><map-point>
                <map-coordinates>${v.lon} ${v.lat}</map-coordinates>
              </map-point></map-geometry></map-feature>`;
              v.appendChild(layer);
              return layer.whenReady();
            });
          }
          await feature.evaluate((f) => f.focus());
          await expectNoRing(page, unfocused);
          await feature.evaluate((f) => f.blur());
          await expectFocusIn(page);
        }

        test('A script focusing the map rings it', async ({ page }) => {
          await focusByScript(page);
          await expectRing(page, unfocused);
        });

        test('After a mouse press on the map, a script focusing it rings it only once a key is pressed', async ({
          page
        }) => {
          await pressMap(page);
          await focusByScript(page);
          await expectNoRing(page, unfocused);
          await page.keyboard.press('Shift');
          await expectRing(page, unfocused);
        });

        test('A mouse press on the ringed map takes the ring away', async ({
          page
        }) => {
          await page.keyboard.press('Tab');
          await expectRing(page, unfocused);
          await pressMap(page);
          await expectFocusIn(page);
          await expectNoRing(page, unfocused);
        });
      }
    );
  }
}
