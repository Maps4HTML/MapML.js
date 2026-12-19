// Converted for all implementations (mapml-test docs/PLAN.md). Upstream:
// MapML.js test/e2e/core/drag.test.js, quarantined here as
// drag-leaflet.test.js. Upstream counted the layer control's Leaflet
// fieldsets and read the drawing order from the z-index of Leaflet's layer
// containers. Here the layer control is used by role and name, as a user
// meets it, the DOM order is read from the viewer's `layers`, and the drawing
// order is judged from the map itself (D5): the base layer is opaque and
// covers the middle of the map, the US states are translucent over part of
// it, so with the base layer on top the map looks as it does with only the
// base layer checked (a reference captured on a page of its own), and below
// the states it doesn't. The static tile layer draws nothing at the
// fixture's zoom, as in upstream's fixture.
//
// Upstream's first test meant to drop a URL that isn't MapML on the map, but
// its DataTransfer handle was undefined (setData returns nothing), so it
// dropped nothing; here it drops the URL of an HTML page. Each test loads its
// own page (D4), in CBMTILE on upstream's fixture and again in OSMTILE on a
// counterpart (dragOSMTILE.html) (D3). Upstream's fixtures are
// <map is="web-map">s; the tests run again on <mapml-viewer> counterparts
// (dragMapmlViewer*.html), since the layer control isn't the viewer element's
// own (D3).
import { test, expect } from '@playwright/test';
import { requires, viewerNeeds } from '../../helpers/capabilities.js';
import { ANY_VIEWER } from '../../helpers/viewer.js';
import {
  differingPixels,
  mapPixels,
  settledMapPixels,
  trackRequests
} from '../../helpers/render.js';

const STATIC = 'Static MapML with tiles';
const STATES = 'US Population Density';
const FIXTURES = [
  {
    projection: 'CBMTILE',
    files: {
      'web-map': 'drag.html',
      'mapml-viewer': 'dragMapmlViewer.html'
    },
    base: 'Canada Base Map - Transportation (CBMT)'
  },
  {
    projection: 'OSMTILE',
    files: {
      'web-map': 'dragOSMTILE.html',
      'mapml-viewer': 'dragMapmlViewerOSMTILE.html'
    },
    base: 'OpenStreetMap'
  }
];

// The page has one viewer, of either element.
const VIEWER = `:is(${ANY_VIEWER})`;
const SIZE = 100;
// MapML-MapLibre's GPU may round a channel one level differently between
// two renders of the same thing.
const TOLERANCE = 2;
// How much of the middle of the map the states cover, at least, in both
// fixtures.
const STATES_COVER = (SIZE * SIZE) / 10;

// Load the fixture, with the layers named in `unchecked` unchecked.
async function open(page, file, unchecked = []) {
  await page.goto(file, { waitUntil: 'networkidle' });
  await page.waitForLoadState('load');
  await page.locator(VIEWER).evaluate(async (viewer, unchecked) => {
    await viewer.whenLayersReady();
    for (const layer of viewer.layers) {
      if (unchecked.includes(layer.label)) layer.checked = false;
    }
  }, unchecked);
}

// What the map looks like with only the base layer checked.
async function baseOnly(page, { file, base }) {
  await open(page, file, [base, STATIC, STATES]);
  const blank = await settledMapPixels(page, VIEWER, SIZE);
  await open(page, file, [STATIC, STATES]);
  // The tiles may be fetched after the page is network-idle: wait for the
  // base layer to draw over most of the middle of the map.
  await expect
    .poll(
      async () =>
        (
          await differingPixels(
            page,
            await mapPixels(page, VIEWER, SIZE),
            blank,
            TOLERANCE
          )
        ).length,
      { timeout: 15000 }
    )
    .toBeGreaterThan((SIZE * SIZE) / 2);
  return settledMapPixels(page, VIEWER, SIZE);
}

// How many pixels of the middle of the map differ from the base layer alone:
// none with the base layer on top, those under the states with the states on
// top. Each look takes a capture and a comparison, slow on a busy machine, so
// the polls allow for a few.
const unlikeBase = async (page, ref) =>
  (
    await differingPixels(
      page,
      await mapPixels(page, VIEWER, SIZE),
      ref,
      TOLERANCE
    )
  ).length;
const expectBaseOnTop = (page, ref) =>
  expect.poll(() => unlikeBase(page, ref), { timeout: 15000 }).toBe(0);
const expectBaseUnderStates = (page, ref) =>
  expect
    .poll(() => unlikeBase(page, ref), { timeout: 15000 })
    .toBeGreaterThan(STATES_COVER);

const layerControl = (page) => page.getByTestId('layer-control');
const layerGroup = (page, name) =>
  layerControl(page).getByRole('group', { name, exact: true });

// The layers' names, top to bottom, as the open layer control lists them.
async function listed(page, names) {
  await layerControl(page).hover();
  const tops = {};
  for (const name of names) {
    tops[name] = (await layerGroup(page, name).boundingBox()).y;
  }
  return [...names].sort((a, b) => tops[a] - tops[b]);
}

// The layers' names in DOM order.
const domOrder = (page) =>
  page
    .locator(VIEWER)
    .evaluate((viewer) => [...viewer.layers].map((l) => l.label));

// Drag the named layer in the layer control by `steps` places (down if
// positive), each a move of a bit more than the height of the layer it
// passes, as upstream did (its layers were all as tall). A layer is passed
// once the move is longer than that layer is tall, and not much longer, and
// the layers (`names`) aren't all as tall: a long name may wrap
// (gcds-ext-map's larger type wraps the CBMT layer's).
async function drag(page, name, steps, names) {
  await layerControl(page).hover();
  const boxes = {};
  for (const n of names) boxes[n] = await layerGroup(page, n).boundingBox();
  const order = [...names].sort((a, b) => boxes[a].y - boxes[b].y);
  const at = order.indexOf(name);
  const box = boxes[name];
  const x = box.x + box.width / 2;
  let y = box.y + box.height / 3;
  await page.mouse.move(x, y);
  for (let i = 1; i <= Math.abs(steps); i++) {
    const passed = boxes[order[at + Math.sign(steps) * i]];
    await page.mouse.down();
    y += Math.sign(steps) * passed.height * 1.1;
    await page.mouse.move(x, y);
    await page.mouse.up();
  }
}

for (const { projection, files, base } of FIXTURES) {
  for (const [is, file] of Object.entries(files)) {
    const fixture = { file, base };
    const LAYERS = [base, STATIC, STATES];

    test.describe(
      `UI Drag&Drop Test (${projection}, ${is})`,
      { tag: [`@${projection}`, `@${is}`] },
      () => {
        requires(test, projection, ...viewerNeeds(is));

        test('Dropping a page that is not MapML on the map adds no layer', async ({
          page
        }) => {
          await open(page, file);
          const url = new URL(`${file}?dropped`, page.url()).href;
          let fetched = 0;
          page.on('requestfinished', (request) => {
            if (request.url() === url) fetched++;
          });
          // Record the layers added from now on: an implementation may add
          // the layer and remove it once its content fails to load.
          await page.locator(VIEWER).evaluate((viewer) => {
            window.addedLayers = [];
            new MutationObserver((mutations) => {
              for (const { addedNodes } of mutations) {
                for (const node of addedNodes) {
                  if (node.nodeName === 'MAP-LAYER') addedLayers.push(node);
                }
              }
            }).observe(viewer, { childList: true });
          });

          const dataTransfer = await page.evaluateHandle((url) => {
            const dt = new DataTransfer();
            dt.items.add(url, 'text/plain');
            return dt;
          }, url);
          await page.dispatchEvent(VIEWER, 'drop', { dataTransfer });

          await expect
            .poll(
              async () =>
                fetched > 0 &&
                (await page.evaluate(() =>
                  addedLayers.every((layer) => !layer.isConnected)
                ))
            )
            .toBe(true);
          expect(await domOrder(page)).toEqual(LAYERS);
          expect(await listed(page, LAYERS)).toEqual(LAYERS);
        });

        test('Dropping a layer outside the layer control leaves the layers as they were', async ({
          page
        }) => {
          await open(page, file);
          await layerControl(page).hover();
          const box = await layerGroup(page, base).boundingBox();
          await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
          await page.mouse.down();
          await page.mouse.move(50, 50);
          await page.mouse.up();

          expect(await listed(page, LAYERS)).toEqual(LAYERS);
          expect(await domOrder(page)).toEqual(LAYERS);
        });

        test('Moving layer down one in control overlay', async ({ page }) => {
          const ref = await baseOnly(page, fixture);
          await open(page, file);
          await expectBaseUnderStates(page, ref);

          await drag(page, base, 1, LAYERS);

          const moved = [STATIC, base, STATES];
          await expect.poll(() => listed(page, LAYERS)).toEqual(moved);
          expect(await domOrder(page)).toEqual(moved);
          await expectBaseUnderStates(page, ref);
        });

        test('Moving layer up one in control overlay', async ({ page }) => {
          const ref = await baseOnly(page, fixture);
          await open(page, file);
          await expectBaseUnderStates(page, ref);

          await drag(page, STATIC, -1, LAYERS);

          const moved = [STATIC, base, STATES];
          await expect.poll(() => listed(page, LAYERS)).toEqual(moved);
          expect(await domOrder(page)).toEqual(moved);
          await expectBaseUnderStates(page, ref);
        });

        // The layer is moved, not removed and added again (MapML.js marks it
        // data-moving for the move): a <map-layer src> keeps its content
        // instead of fetching its document anew.
        test('Moving a remote layer in control overlay does not reload it', async ({
          page
        }) => {
          await open(page, file);
          const requests = trackRequests(page, /\.mapml(\?|$)/);

          await drag(page, STATES, -1, LAYERS);

          const moved = [base, STATES, STATIC];
          await expect.poll(() => listed(page, LAYERS)).toEqual(moved);
          expect(await domOrder(page)).toEqual(moved);
          await page.locator(VIEWER).evaluate((v) => v.whenLayersReady());
          expect(requests.urls).toEqual([]);
        });

        // MapML.js #955: re-checking a layer that had been moved in the layer
        // control put it back where it had been.
        test('Re-order checked bug (#955) test', async ({ page }) => {
          const ref = await baseOnly(page, fixture);
          await open(page, file);
          await expectBaseUnderStates(page, ref);
          expect(await listed(page, LAYERS)).toEqual(LAYERS);

          // move the base layer to the top of the layer stack
          await drag(page, base, 2, LAYERS);
          const moved = [STATIC, STATES, base];
          await expect.poll(() => listed(page, LAYERS)).toEqual(moved);
          expect(await domOrder(page)).toEqual(moved);
          await expectBaseOnTop(page, ref);

          const checkbox = layerControl(page).getByRole('checkbox', {
            name: base,
            exact: true
          });
          await expect(checkbox).toBeChecked();
          await checkbox.click();
          await expect(checkbox).not.toBeChecked();
          // still at the top of the layer stack despite being unchecked
          expect(await listed(page, LAYERS)).toEqual(moved);
          expect(await domOrder(page)).toEqual(moved);

          await checkbox.click();
          await expect(checkbox).toBeChecked();
          expect(await listed(page, LAYERS)).toEqual(moved);
          expect(await domOrder(page)).toEqual(moved);
          await expectBaseOnTop(page, ref);
        });
      }
    );
  }
}
