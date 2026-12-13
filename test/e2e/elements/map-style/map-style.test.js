// Converted for all implementations (mapml-test docs/PLAN.md). Upstream:
// MapML.js test/e2e/elements/map-style/map-style.test.js.
//
// A <map-style>'s CSS styles the features its selectors select, and follows
// the element: edited, added or removed, the map is restyled. Upstream checked
// the edit by reading MapML.js's internal styleElement; here each style
// strokes its features in a colour nothing else on the map has, and the map
// is checked for which of those colours it shows (D5).
//
// Upstream's one test ran in a persistent context; each test now loads its
// own page (D4), in OSMTILE on upstream's fixture and in CBMTILE on a
// counterpart (D3). Moved in from MapML-OpenLayers test/map-style.test.js and
// MapML-MapLibre tests/map-style.spec.ts: a style styles only the features it
// selects, lines, points and multipoints as well as polygons, a class on a <map-polygon>
// (alone or in a <map-multipolygon>)
// styles it, and a <map-style> added or removed after the map is ready
// restyles it.
import { test, expect } from '@playwright/test';
import { requires } from '../../../helpers/capabilities.js';
import {
  countDifferingPixels,
  countPixelsOfColour,
  mapPixels,
  pixelsOfColour,
  settledMapPixels
} from '../../../helpers/render.js';

const PROJECTIONS = {
  OSMTILE: 'map-style.html',
  CBMTILE: 'map-styleCBMTILE.html'
};

const VIEWER = 'mapml-viewer';
// The middle of the map, clear of the controls.
const SIZE = 360;
// MapML-MapLibre's GPU may round a channel one level differently between
// two renders of the same thing.
const SAME = 2;
// Stroke colours (fills are drawn translucent): the fixture's .poly is
// black, and red once upstream's test edits it; the others are the tests'.
const COLOURS = {
  black: [0, 0, 0],
  red: [255, 0, 0],
  lime: [0, 255, 0],
  aqua: [0, 255, 255],
  magenta: [255, 0, 255],
  orange: [255, 165, 0]
};

async function open(page, file) {
  await page.goto(file, { waitUntil: 'networkidle' });
  await page.waitForLoadState('load');
  await page.locator(VIEWER).evaluate((v) => v.whenLayersReady());
}

// The names of the COLOURS the map shows.
async function shownColours(page) {
  const capture = await mapPixels(page, VIEWER, SIZE);
  const shown = [];
  for (const [name, rgb] of Object.entries(COLOURS)) {
    if ((await countPixelsOfColour(page, capture, rgb, SAME)) > 0) {
      shown.push(name);
    }
  }
  return shown;
}

const expectShown = (page, colours) =>
  expect.poll(() => shownColours(page)).toEqual(colours);

// Append a checked <map-layer> holding `markup` to the viewer and wait until
// it's ready. In `markup`, SQUARE(w, e) is a gcrs <map-polygon>'s coordinates
// for a square between `w` and `e` degrees east of the map's centre, `cls`
// the class to put on it (if any).
async function addLayer(page, markup) {
  await page.locator(VIEWER).evaluate(async (viewer, markup) => {
    const lat = +viewer.lat;
    const lon = +viewer.lon;
    const square = (w, e) =>
      `${lon + w} ${lat - 5} ${lon + e} ${lat - 5} ${lon + e} ${lat + 5} ` +
      `${lon + w} ${lat + 5} ${lon + w} ${lat - 5}`;
    const layer = document.createElement('map-layer');
    layer.setAttribute('label', 'Squares');
    layer.setAttribute('checked', '');
    layer.innerHTML = markup.replace(/SQUARE\((-?\d+), (-?\d+)\)/g, (_, w, e) =>
      square(+w, +e)
    );
    viewer.append(layer);
    await layer.whenReady();
  }, markup);
}

// A <map-feature> drawing a square, with `polygonAttrs` on its <map-polygon>.
const squareFeature = (w, e, { featureAttrs = '', polygonAttrs = '' } = {}) => `
  <map-feature ${featureAttrs}>
    <map-geometry cs="gcrs">
      <map-polygon ${polygonAttrs}>
        <map-coordinates>SQUARE(${w}, ${e})</map-coordinates>
      </map-polygon>
    </map-geometry>
  </map-feature>`;

const addedLayer = (page) => page.locator('map-layer[label="Squares"]');

for (const [projection, file] of Object.entries(PROJECTIONS)) {
  test.describe(
    `map-style element (${projection})`,
    { tag: `@${projection}` },
    () => {
      requires(test, projection);

      test.beforeEach(async ({ page }) => {
        await open(page, file);
      });

      test('mutation observer - style changes when map-style gets updated', async ({
        page
      }) => {
        const mapStyle = page.locator('map-style');
        await expect(mapStyle).toHaveText('.poly {stroke: black; fill:black}');
        await expectShown(page, ['black']);

        // Change the map-style element to red
        await mapStyle.evaluate((mapStyle) => {
          mapStyle.textContent = '.poly {stroke: red; fill:red}';
        });

        // the polygon should now be red
        await expectShown(page, ['red']);
      });

      test('a map-style styles only the features it selects', async ({
        page
      }) => {
        await addLayer(
          page,
          `<map-style>.a {stroke: lime}</map-style>
           ${squareFeature(-14, -4, { featureAttrs: 'class="a"' })}
           ${squareFeature(4, 14)}`
        );
        await expectShown(page, ['black', 'lime']);
        // only the western square, the one of class a, is lime
        const capture = await mapPixels(page, VIEWER, SIZE);
        const lime = await pixelsOfColour(page, capture, COLOURS.lime, SAME);
        expect(lime.every(([x]) => x < SIZE / 2)).toBe(true);
      });

      // (The multipoint, each of whose points is drawn, moved in from
      // MapML-OpenLayers test/feature.test.js.)
      test('a map-style styles lines and points', async ({ page }) => {
        await page.locator(VIEWER).evaluate(async (viewer) => {
          const lat = +viewer.lat;
          const lon = +viewer.lon;
          const layer = document.createElement('map-layer');
          layer.setAttribute('label', 'Squares');
          layer.setAttribute('checked', '');
          layer.innerHTML = `
            <map-style>.line {stroke: lime} .point {stroke: aqua}
              .multipoint {stroke: magenta}</map-style>
            <map-feature class="multipoint">
              <map-geometry cs="gcrs">
                <map-multipoint>
                  <map-coordinates>${lon - 9} ${lat - 4} ${lon + 4} ${lat - 4}</map-coordinates>
                </map-multipoint>
              </map-geometry>
            </map-feature>
            <map-feature class="line">
              <map-geometry cs="gcrs">
                <map-linestring>
                  <map-coordinates>${lon - 14} ${lat} ${lon - 4} ${lat}</map-coordinates>
                </map-linestring>
              </map-geometry>
            </map-feature>
            <map-feature class="point">
              <map-geometry cs="gcrs">
                <map-point><map-coordinates>${lon + 9} ${lat}</map-coordinates></map-point>
              </map-geometry>
            </map-feature>`;
          viewer.append(layer);
          await layer.whenReady();
        });
        await expectShown(page, ['black', 'lime', 'aqua', 'magenta']);
        const magenta = await pixelsOfColour(
          page,
          await mapPixels(page, VIEWER, SIZE),
          COLOURS.magenta,
          SAME
        );
        expect(magenta.some(([x]) => x < SIZE / 2)).toBe(true);
        expect(magenta.some(([x]) => x > SIZE / 2)).toBe(true);
      });

      test('a class on a map-polygon styles it', async ({ page }) => {
        await addLayer(
          page,
          `<map-style>.b {stroke: aqua}</map-style>
           ${squareFeature(-5, 5, { polygonAttrs: 'class="b"' })}`
        );
        await expectShown(page, ['black', 'aqua']);
      });

      test('a class on the map-polygons of a map-multipolygon styles them', async ({
        page
      }) => {
        await addLayer(
          page,
          `<map-style>.c {stroke: magenta}</map-style>
           <map-feature>
             <map-geometry cs="gcrs">
               <map-multipolygon>
                 <map-polygon class="c"><map-coordinates>SQUARE(-14, -4)</map-coordinates></map-polygon>
                 <map-polygon class="c"><map-coordinates>SQUARE(4, 14)</map-coordinates></map-polygon>
               </map-multipolygon>
             </map-geometry>
           </map-feature>`
        );
        await expectShown(page, ['black', 'magenta']);
        // both squares are magenta
        const capture = await mapPixels(page, VIEWER, SIZE);
        const magenta = await pixelsOfColour(
          page,
          capture,
          COLOURS.magenta,
          SAME
        );
        expect(magenta.some(([x]) => x < SIZE / 2)).toBe(true);
        expect(magenta.some(([x]) => x > SIZE / 2)).toBe(true);
      });

      test('a map-style added after the map is ready styles its features', async ({
        page
      }) => {
        await addLayer(
          page,
          squareFeature(-5, 5, { featureAttrs: 'class="d"' })
        );
        await expectShown(page, ['black']);
        await addedLayer(page).evaluate((layer) => {
          const style = document.createElement('map-style');
          style.textContent = '.d {stroke: orange}';
          layer.prepend(style);
        });
        await expectShown(page, ['black', 'orange']);
      });

      test('a map-style removed after the map is ready stops styling its features', async ({
        page
      }) => {
        await addLayer(
          page,
          `<map-style>.e {stroke: lime}</map-style>
           ${squareFeature(-5, 5, { featureAttrs: 'class="e"' })}`
        );
        await expectShown(page, ['black', 'lime']);
        await addedLayer(page)
          .locator('map-style')
          .evaluate((style) => style.remove());
        await expectShown(page, ['black']);
        // the square is still drawn: hiding its layer changes the map
        const unstyled = await settledMapPixels(page, VIEWER, SIZE);
        await addedLayer(page).evaluate((layer) => (layer.checked = false));
        await expect
          .poll(async () =>
            countDifferingPixels(
              page,
              unstyled,
              await mapPixels(page, VIEWER, SIZE),
              SAME
            )
          )
          .toBeGreaterThan(0);
      });
    }
  );
}
