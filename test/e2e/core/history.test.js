// Converted for all implementations (mapml-test docs/PLAN.md). Upstream:
// MapML.js test/e2e/core/history.test.js. Upstream ran in one headed
// persistent context (slowMo 250) where each test went on from the map
// position the previous one left, slept after each key press, and read the
// viewer's private _history (each entry the map centre in TCRS pixels, which
// MapML.js records so that a position with no lat/lon, beyond the CBMTILE
// pole, can still be returned to) and Leaflet's pixel bounds.
//
// Here each test loads its own page and replays the moves it needs (D4), in
// CBMTILE on upstream's fixture and again in OSMTILE on a counterpart,
// historyOSMTILE.html (D3). A position is the map centre in TCRS at the map's
// zoom, read from the public extent, so upstream's history values are checked
// where the map goes when back() and forward() return to them. Each move is
// waited for (map-moveend at the zoom it ends at) instead of a fixed sleep.
//
// MapML.js returns to a position recorded at another zoom only roughly (its
// back() and forward() pan, then zoom about the centre), so across zoom
// levels only the zoom is checked; within one zoom, the position is.
//
// Added (moved in from the ports' own tests): the reload button is enabled
// once the map moves, and reload returns the map to where it started and
// starts the history over.
import { test, expect } from '@playwright/test';
import { impl, requires } from '../../helpers/capabilities.js';

// Per projection: the fixture, and where the map starts. In CBMTILE the
// three ArrowUp presses carry the map past the pole, out of the projection.
const PROJECTIONS = {
  CBMTILE: {
    file: 'mapml-viewer.html',
    start: { zoom: 0, x: 909, y: 1030 }, // upstream's
    outOfProjection: true
  },
  OSMTILE: {
    file: 'historyOSMTILE.html',
    start: { zoom: 2, x: 512, y: 602 } // measured on MapML.js
  }
};

// MapML-MapLibre can't follow upstream's moves out of the projection: its
// camera centre is a lng/lat, and the positions past the CBMTILE pole have
// none (proj4's inverse there doesn't map back to them), so MapLibre stops the
// map at the nearest one that does, (913,875), with the longitude at the 85E
// cut. Fixable only once MapLibre takes a centre in projected coordinates:
// https://github.com/prushforth/MapML-MapLibre/issues/2
const LNGLAT_CAMERA =
  "MapML-MapLibre: MapLibre's lng/lat camera can't centre the map past the CBMTILE pole";
const fixmeOutOfProjection = (outOfProjection) =>
  test.fixme(
    outOfProjection && impl.name === 'MapML-MapLibre',
    LNGLAT_CAMERA
  );

// The keyboard pans 80px (MapML.js's handlers/keyboard.js, Leaflet's panDelta).
const PAN = 80;

const viewer = (page) => page.getByTestId('testviewer');
const reload = (page) =>
  viewer(page).getByTestId('reload-control').getByRole('button');

// Nothing to go back to: reload is disabled, and so is the map menu's Back.
async function expectNoHistory(page) {
  await expect(reload(page)).toBeDisabled();
  await page.keyboard.press('Shift+F10');
  await expect(
    viewer(page).locator('.mapml-contextmenu [data-id="back"]')
  ).toBeDisabled();
}

// Load the page, wait for its layer, and focus the map as upstream does.
async function open(page, file) {
  await page.goto(file, { waitUntil: 'networkidle' });
  await page.waitForLoadState('load');
  await viewer(page).evaluate((v) => v.whenLayersReady());
  await page.keyboard.press('Tab');
}

// The map centre in TCRS at the map's zoom.
const position = (page) =>
  viewer(page).evaluate((v) => {
    const zoom = +v.zoom;
    const { topLeft, bottomRight } = v.extent;
    const tl = topLeft.tcrs[zoom];
    const br = bottomRight.tcrs[zoom];
    return {
      zoom,
      x: (tl.horizontal + br.horizontal) / 2,
      y: (tl.vertical + br.vertical) / 2
    };
  });

// Implementations measure to different sub-pixel precision.
async function expectPosition(page, expected) {
  const actual = await position(page);
  expect(actual.zoom).toBe(expected.zoom);
  expect(actual.x).toBeCloseTo(expected.x, 0);
  expect(actual.y).toBeCloseTo(expected.y, 0);
}

// Run `action` and wait for the map to come to rest at `zoom`; a move across
// zoom levels can end more than one map-moveend later. Returns the position.
async function move(page, action, zoom) {
  await viewer(page).evaluate((v, zoom) => {
    window.moved = new Promise((resolve) => {
      const done = () => {
        if (+v.zoom !== zoom) return;
        v.removeEventListener('map-moveend', done);
        resolve();
      };
      v.addEventListener('map-moveend', done);
    });
  }, zoom);
  await action();
  await page.evaluate(() => window.moved);
  return position(page);
}

const press = (page, key, zoom) =>
  move(page, () => page.keyboard.press(key), zoom);
const traverse = (page, method, zoom) =>
  move(page, () => viewer(page).evaluate((v, m) => v[m](), method), zoom);

// Upstream's moves: three ArrowUp presses, then zoom in and ArrowUp. Returns
// the positions after the zoom in and after the last ArrowUp (upstream's
// history[4] and history[5]).
async function upAndZoomIn(page, start) {
  for (let i = 0; i < 3; i++) await press(page, 'ArrowUp', start.zoom);
  const zoomedIn = await press(page, 'Equal', start.zoom + 1);
  const last = await press(page, 'ArrowUp', start.zoom + 1);
  return { zoomedIn, last };
}

for (const [projection, { file, start, outOfProjection }] of Object.entries(
  PROJECTIONS
)) {
  test.describe(
    `History test (${projection})`,
    { tag: `@${projection}` },
    () => {
      requires(test, projection);

      test.beforeEach(async ({ page }) => {
        await open(page, file);
        await expectPosition(page, start);
      });

      //https://github.com/Maps4HTML/MapML.js/issues/550
      test('History does not get added to when trying to zoom out at min zoom level', async ({
        page
      }) => {
        await page.keyboard.press('Minus');
        // The next move is the only one recorded: one back() undoes it.
        await press(page, 'ArrowUp', start.zoom);
        await traverse(page, 'back', start.zoom);
        await expectPosition(page, start);
        await expectNoHistory(page);
      });

      test(`History values are correct during vertical motion${
        outOfProjection ? ' out of projection' : ''
      }`, async ({ page }) => {
        fixmeOutOfProjection(outOfProjection);
        for (let i = 1; i <= 3; i++) {
          await press(page, 'ArrowUp', start.zoom);
          await expectPosition(page, { ...start, y: start.y - i * PAN });
        }
        // upstream's history[2] and history[3]
        await traverse(page, 'back', start.zoom);
        await expectPosition(page, { ...start, y: start.y - 2 * PAN });
        await traverse(page, 'forward', start.zoom);
        await expectPosition(page, { ...start, y: start.y - 3 * PAN });
      });

      test('History across zoom levels', async ({ page }) => {
        fixmeOutOfProjection(outOfProjection);
        const { zoomedIn, last } = await upAndZoomIn(page, start);
        expect(zoomedIn.zoom).toBe(start.zoom + 1);
        expect(last.x).toBeCloseTo(zoomedIn.x, 0);
        expect(last.y).toBeCloseTo(zoomedIn.y - PAN, 0);
        // Back past the zoom in, to the position recorded before it, and
        // forward again.
        await traverse(page, 'back', start.zoom + 1);
        await traverse(page, 'back', start.zoom);
        await traverse(page, 'forward', start.zoom + 1);
      });

      test('Back function', async ({ page }) => {
        const { zoomedIn } = await upAndZoomIn(page, start);
        await traverse(page, 'back', start.zoom + 1);
        await expectPosition(page, zoomedIn);
      });

      test('Forward function', async ({ page }) => {
        const { last } = await upAndZoomIn(page, start);
        await traverse(page, 'back', start.zoom + 1);
        await traverse(page, 'forward', start.zoom + 1);
        await expectPosition(page, last);
      });

      // Added (moved in from MapML-OpenLayers test/history.test.js and
      // MapML-MapLibre tests/smoke.spec.ts).
      test('The reload button is enabled once the map moves', async ({
        page
      }) => {
        await expect(reload(page)).toBeDisabled();
        await press(page, 'ArrowUp', start.zoom);
        await expect(reload(page)).toBeEnabled();
      });

      test('Reload returns the map to where it started and starts the history over', async ({
        page
      }) => {
        for (let i = 0; i < 2; i++) await press(page, 'ArrowUp', start.zoom);
        await move(page, () => reload(page).click(), start.zoom);
        await expectPosition(page, start);
        await expectNoHistory(page);
      });
    }
  );
}
