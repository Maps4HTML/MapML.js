// Converted for all implementations (mapml-test docs/PLAN.md). Upstream:
// MapML.js test/e2e/layers/templatedFeaturesCleanup.test.js.
//
// renderer.html has one CBMTILE <mapml-viewer>, 500px square, at zoom 0 over
// Ottawa, with one <map-link rel="features"> fetching
// data/us_pop_density.mapml (52 US states, filled at fill-opacity 0.7) after
// every move. Its subject is that the link draws only its latest response:
// when a move fetches the features again, what the previous response drew
// goes.
//
// Upstream slept, then counted the <svg>s in the link's Leaflet renderer
// container (_templatedLayer._container) after zooming in four times, and
// again after panning and Reload, in one persistent context. Now each test
// loads its own page (D4), waits for each move and for the fetches it makes,
// and judges the drawing by pixels (D5): the response is the same whatever
// the view, and its fill is translucent, so a previous response still drawn
// darkens the map where the two overlap. After the moves, the map must look
// as it does with one response drawn: after the zooms, as it does once the
// layer is removed and added again there; after Reload, as it did at load.
// The link's shadow root must hold one response's features (docs/CONTRACT.md,
// "Link elements"). The spec stays in CBMTILE, upstream's fixture (D3): the
// response's coordinates are gcrs, but its <map-meta name="projection"> is
// CBMTILE.
//
// Supersedes MapML-MapLibre tests/link-features.spec.ts's "renderer cleanup
// fidelity" test (MapLibre's feature source ids kept across refetches).
import { test, expect } from '@playwright/test';
import { requires } from '../../helpers/capabilities.js';
import { move } from '../../helpers/featureIndex.js';
import {
  countDifferingPixels,
  settledMapPixels
} from '../../helpers/render.js';

const MAP = '[data-testid="map"]';
// The capture: the middle of the map, clear of the controls.
const SIZE = 300;
// MapML-MapLibre's GPU compositing can be a level off between captures.
const TOLERANCE = 2;
// How many pixels may still differ: gcds-ext-map's features, whose elements
// load lazily, are drawn over several frames, and a response drawn again
// can then be anti-aliased a little differently along the states' edges (up
// to some 25 pixels, by up to 10 levels). A previous response still drawn
// darkens every state it overlaps, thousands of pixels (decided 2026-12-12).
const EDGE_NOISE = 50;
// us_pop_density.mapml's features.
const FEATURES = 52;
const RESPONSE = /\/us_pop_density\.mapml/;

const viewer = (page) => page.getByTestId('map');
const layer = (page) => page.getByTestId('test-layer');
const link = (page) => page.getByTestId('test-link');
const featureCount = (page) =>
  link(page).evaluate(
    (l) => l.shadowRoot?.querySelectorAll('map-feature').length ?? 0
  );

// Follow the link's fetches: how many were made, and how many are in flight.
function trackFetches(page) {
  const state = { made: 0, pending: 0 };
  const done = (req) => {
    if (RESPONSE.test(req.url())) state.pending--;
  };
  page.on('request', (req) => {
    if (!RESPONSE.test(req.url())) return;
    state.made++;
    state.pending++;
  });
  page.on('requestfinished', done);
  page.on('requestfailed', done);
  return state;
}

// Wait for a fetch after the `made`th to have landed, and the map to show it.
async function drawn(page, fetches, made) {
  await expect
    .poll(() => fetches.made > made && fetches.pending === 0)
    .toBe(true);
  await expect.poll(() => featureCount(page)).toBe(FEATURES);
  return settledMapPixels(page, MAP, SIZE);
}

async function open(page) {
  const fetches = trackFetches(page);
  await page.goto('renderer.html', { waitUntil: 'networkidle' });
  await page.waitForLoadState('load');
  await viewer(page).evaluate((v) => v.whenLayersReady());
  return { fetches, atLoad: await drawn(page, fetches, 0) };
}

async function zoomIn(page, times) {
  for (let i = 0; i < times; i++) {
    await move(viewer(page), null, () =>
      viewer(page).getByTestId('zoom-in-button').click()
    );
  }
}

test.describe('Templated features cleanup test @CBMTILE', () => {
  test.beforeEach(() => requires(test, 'CBMTILE'));

  test('Templated <map-link rel="features"> draws only its latest response after zooming in', async ({
    page
  }) => {
    const { fetches } = await open(page);
    let made = fetches.made;
    await zoomIn(page, 4);
    await expect(viewer(page)).toHaveAttribute('zoom', '4');
    const zoomed = await drawn(page, fetches, made);

    // The same view, with the layer drawing one response only.
    made = fetches.made;
    await page.evaluate(async (selector) => {
      const v = document.querySelector(selector);
      const l = v.querySelector('map-layer');
      l.remove();
      v.appendChild(l);
      await l.whenReady();
    }, MAP);
    const fresh = await drawn(page, fetches, made);
    expect(
      await countDifferingPixels(page, zoomed, fresh, TOLERANCE)
    ).toBeLessThanOrEqual(EDGE_NOISE);

    // And the features are drawn there: hiding the layer changes the map.
    await layer(page).evaluate((l) => (l.checked = false));
    const hidden = await settledMapPixels(page, MAP, SIZE);
    expect(
      await countDifferingPixels(page, fresh, hidden, TOLERANCE)
    ).toBeGreaterThan(SIZE * 10);
  });

  test('Templated <map-link rel="features"> draws only its latest response after panning and Reload', async ({
    page
  }) => {
    const { fetches, atLoad } = await open(page);
    await zoomIn(page, 4);
    for (let i = 0; i < 3; i++) {
      await move(viewer(page), null, () => viewer(page).press('ArrowLeft'));
    }
    const made = fetches.made;
    await move(viewer(page), null, () =>
      viewer(page).getByTestId('reload-control').getByRole('button').click()
    );
    await expect(viewer(page)).toHaveAttribute('zoom', '0');
    const reloaded = await drawn(page, fetches, made);
    expect(
      await countDifferingPixels(page, atLoad, reloaded, TOLERANCE)
    ).toBeLessThanOrEqual(EDGE_NOISE);
  });
});
