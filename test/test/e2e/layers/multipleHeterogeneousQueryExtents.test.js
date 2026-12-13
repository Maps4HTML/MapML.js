// Converted for all implementations (mapml-test docs/PLAN.md). Upstream:
// MapML.js test/e2e/layers/multipleHeterogeneousQueryExtents.test.js.
//
// A <map-layer> with a tile extent and two query extents covering the middle
// of the map, one answered with text/html, the other with text/mapml (six
// features). A click there queries every checked extent's query link, and the
// popup pages through all the results in the extents' DOM order: an HTML
// response is one result, a MapML response one per feature (CONTRACT.md,
// "Queries"). Dragging an extent in the layer control changes that order;
// an unchecked layer or extent, or a removed extent, isn't queried; only the
// top queryable layer is.
//
// Upstream opened one page in a persistent context (slowMo 250) where each
// test went on from the previous one's state, checked only the first (and,
// after the drag, the last) result, and read Leaflet's DOM: the layer
// control's fieldsets by position, the overlay and popup panes' children
// (the last two tests were quarantined as Leaflet-only). Here each test loads
// its own page (D4), in CBMTILE on upstream's fixture and again in OSMTILE
// (D3) on a counterpart, multipleHeterogeneousQueryExtentsOSMTILE.html, whose
// MapML response is data/tiles/osmtile/us_map_query_osmtile.mapml. Every
// result is read, in order, from the popup's iframe (CONTRACT.md, "Feature
// popups"); the layer control is used by role and name; that nothing was
// queried is judged by the requests made and the popup not opening.
//
// Added: an extent checked again is queried again (moved in from
// MapML-MapLibre tests/wms-query.spec.ts), and only the top queryable layer
// is queried, the one below it once it is unchecked. Also from
// MapML-MapLibre tests/wms-query.spec.ts: a text/plain response is one
// result showing its text, an HTML or plain-text result's "Zoom to here"
// goes to the click, and a removed layer isn't queried.
import { test, expect } from '@playwright/test';
import { requires } from '../../helpers/capabilities.js';
import { trackRequests } from '../../helpers/render.js';

// Each fixture, and its view, where both query extents are in the middle;
// and the zoom an HTML result's "Zoom to here" goes to, the greatest showing
// whole a tile at the view's zoom (as MapML.js measured it).
const CENTRE = { lat: 40.59994213516742, lon: -102.62078167264747 };
const PROJECTIONS = {
  CBMTILE: {
    file: 'multipleHeterogeneousQueryExtents.html',
    view: { ...CENTRE, zoom: 2 },
    zoomToHere: 3
  },
  OSMTILE: {
    file: 'multipleHeterogeneousQueryExtentsOSMTILE.html',
    view: { ...CENTRE, zoom: 3 },
    zoomToHere: 3
  }
};

const LAYER = 'Multiple Heterogeneous Query Extents';
const TILES = 'cbmt';
const HTML = 'HTML query response';
const MAPML = 'MapML query response';
const QUERIES = /html_query_response|us_map_query/;

// The results of each query extent, as the popup shows them.
const HTML_RESULTS = ['This is an HTML document response for a MapML query.'];
const PLAIN_RESULT = 'name: Ottawa';
const MAPML_RESULTS = [
  'Alabama',
  'Arizona',
  'PCRS Test',
  'TCRS Test',
  'TILEMATRIX Test',
  'No Geometry'
];

const viewer = (page) => page.locator('mapml-viewer');
const popups = (page) =>
  viewer(page).locator('.mapml-popup-content').filter({ visible: true });
const layerEl = (page) => page.locator(`map-layer[label="${LAYER}"]`);

async function open(page, file) {
  await page.goto(file, { waitUntil: 'networkidle' });
  await page.waitForLoadState('load');
  await viewer(page).evaluate((v) => v.whenLayersReady());
}

// Click the middle of the fixture's view, where both query extents are, as
// upstream. Opening a popup may have panned the map to show it (each
// implementation pans its own way), so go back there first.
async function query(page, { lat, lon, zoom }) {
  await viewer(page).evaluate(
    (v, { lat, lon, zoom }) => {
      const near = (a, b) => Math.abs(+a - b) < 1e-4;
      if (near(v.lat, lat) && near(v.lon, lon) && +v.zoom === zoom) return;
      return new Promise((resolve) => {
        v.addEventListener('map-moveend', () => resolve(), { once: true });
        v.zoomTo(lat, lon, zoom);
      });
    },
    { lat, lon, zoom }
  );
  await viewer(page).click();
}

// Wait for the popup to show `expected`, one result per page, paging through
// them with Next Feature.
async function expectResults(page, expected) {
  const popup = popups(page);
  const dialog = viewer(page).getByRole('dialog');
  const count = dialog.locator('.mapml-feature-count');
  const body = popup.locator('iframe').contentFrame().locator('body');
  for (let i = 0; i < expected.length; i++) {
    if (i > 0) await dialog.getByTitle('Next Feature').click();
    await expect(count).toHaveText(`${i + 1}/${expected.length}`, {
      useInnerText: true
    });
    await expect(body).toHaveText(expected[i], { useInnerText: true });
  }
}

const layerControl = (page) => viewer(page).getByTestId('layer-control');
const layerGroup = (page) =>
  layerControl(page).getByRole('group', { name: LAYER, exact: true });
const extentGroup = (page, name) =>
  layerGroup(page).getByRole('group', { name, exact: true });
const checkbox = (group, name) =>
  group.getByRole('checkbox', { name, exact: true });

// Open the layer control (by hovering it) and the layer's settings, where its
// extents are. The settings button is found by its aria-expanded, not its
// (localized) title; the layer's comes before its extents'.
async function openSettings(page) {
  if (!(await layerGroup(page).isVisible())) {
    await layerControl(page).hover();
  }
  await expect(layerGroup(page)).toBeVisible();
  if (!(await extentGroup(page, TILES).isVisible())) {
    await layerGroup(page)
      .getByRole('button', { expanded: false })
      .first()
      .click();
  }
  await expect(extentGroup(page, TILES)).toBeVisible();
}

// The extents' names, top to bottom, as the layer control lists them.
async function listed(page) {
  await openSettings(page);
  const tops = {};
  for (const name of [TILES, HTML, MAPML]) {
    tops[name] = (await extentGroup(page, name).boundingBox()).y;
  }
  return Object.keys(tops).sort((a, b) => tops[a] - tops[b]);
}

// The extents' labels in DOM order.
const domOrder = (page) =>
  layerEl(page).evaluate((l) =>
    [...l.querySelectorAll(':scope > map-extent')].map((e) => e.label)
  );

// Drag the named extent in the layer control down by one place, from its
// name, where MapML.js's drag starts, by a bit more than its height.
async function dragDown(page, name) {
  await openSettings(page);
  const box = await extentGroup(page, name).boundingBox();
  const label = await extentGroup(page, name)
    .getByText(name, { exact: true })
    .boundingBox();
  const x = label.x + label.width / 2;
  const y = label.y + label.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y + box.height * 1.1);
  await page.mouse.up();
}

for (const [projection, { file, view, zoomToHere }] of Object.entries(
  PROJECTIONS
)) {
  test.describe(
    `Multiple Extent Queries with heterogeneous response content types (${projection})`,
    { tag: `@${projection}` },
    () => {
      requires(test, projection);

      test.beforeEach(async ({ page }) => {
        await open(page, file);
      });

      test('Query multiple overlapping extents which return heterogeneous document types (text/mapml, text/html)', async ({
        page
      }) => {
        await query(page, view);
        await expectResults(page, [...HTML_RESULTS, ...MAPML_RESULTS]);
      });

      test('Re-order queryable extents, verify response order changes accordingly', async ({
        page
      }) => {
        expect(await listed(page)).toEqual([TILES, HTML, MAPML]);
        await dragDown(page, HTML);
        await expect.poll(() => listed(page)).toEqual([TILES, MAPML, HTML]);
        expect(await domOrder(page)).toEqual([TILES, MAPML, HTML]);

        await query(page, view);
        await expectResults(page, [...MAPML_RESULTS, ...HTML_RESULTS]);
      });

      test('An unchecked layer is not queried, and is again once checked', async ({
        page
      }) => {
        const requests = trackRequests(page, QUERIES);
        await openSettings(page);
        const layerBox = checkbox(layerGroup(page), LAYER);
        await layerBox.click();
        await expect(layerBox).not.toBeChecked();
        await expect(layerEl(page)).not.toHaveAttribute('checked');

        await query(page, view);
        // a query would have been fetched by now
        await page.waitForTimeout(1000);
        expect(requests.urls).toEqual([]);
        await expect(popups(page)).toHaveCount(0);

        await openSettings(page);
        await layerBox.click();
        await expect(layerBox).toBeChecked();
        await query(page, view);
        await expectResults(page, [...HTML_RESULTS, ...MAPML_RESULTS]);
      });

      test('An unchecked extent is not queried, and is again once checked', async ({
        page
      }) => {
        const requests = trackRequests(page, QUERIES);
        await openSettings(page);
        const extentBox = checkbox(extentGroup(page, HTML), HTML);
        await extentBox.click();
        await expect(extentBox).not.toBeChecked();

        await query(page, view);
        await expectResults(page, MAPML_RESULTS);
        expect(requests.count(/html_query_response/)).toBe(0);

        await viewer(page).getByRole('button', { name: 'Close popup' }).click();
        await expect(popups(page)).toHaveCount(0);
        await openSettings(page);
        await extentBox.click();
        await expect(extentBox).toBeChecked();
        await query(page, view);
        await expectResults(page, [...HTML_RESULTS, ...MAPML_RESULTS]);
      });

      test('A removed extent is not queried', async ({ page }) => {
        const requests = trackRequests(page, QUERIES);
        await openSettings(page);
        await extentGroup(page, HTML)
          .getByRole('button', { name: 'Remove Sub-layer' })
          .click();
        await expect(extentGroup(page, HTML)).toHaveCount(0);
        expect(await domOrder(page)).toEqual([TILES, MAPML]);

        await query(page, view);
        await expectResults(page, MAPML_RESULTS);
        expect(requests.count(/html_query_response/)).toBe(0);
      });

      // Added (moved from MapML-MapLibre tests/wms-query.spec.ts): a
      // text/plain response is one result showing its text.
      test('A text/plain response is one result showing its text', async ({
        page
      }) => {
        await page.route(/html_query_response/, (route) =>
          route.fulfill({
            status: 200,
            contentType: 'text/plain',
            body: PLAIN_RESULT
          })
        );
        await query(page, view);
        await expectResults(page, [PLAIN_RESULT, ...MAPML_RESULTS]);
      });

      // Added (moved from MapML-MapLibre tests/wms-query.spec.ts): an HTML or
      // plain-text result has no geometry, so it is a point where the map
      // was clicked, and its "Zoom to here" goes there, at the greatest
      // zoom showing whole the tile centred there (CONTRACT.md, "Queries").
      for (const type of ['text/html', 'text/plain']) {
        test(`Zoom to here goes to the click for a ${type} result`, async ({
          page
        }) => {
          await page.route(/html_query_response/, (route) =>
            route.fulfill({
              status: 200,
              contentType: type,
              body: PLAIN_RESULT
            })
          );
          await query(page, view);
          await expect(
            viewer(page).getByRole('dialog').locator('.mapml-feature-count')
          ).toHaveText('1/7', { useInnerText: true });
          await expect(
            popups(page).locator('iframe').contentFrame().locator('body')
          ).toHaveText(PLAIN_RESULT, { useInnerText: true });
          await viewer(page)
            .getByRole('dialog')
            .getByRole('link', { name: 'Zoom to here' })
            .click();
          await expect(popups(page)).toHaveCount(0);
          await expect
            .poll(() =>
              viewer(page).evaluate((v) => ({
                lat: +v.lat,
                lon: +v.lon,
                zoom: +v.zoom
              }))
            )
            .toEqual({
              lat: expect.closeTo(view.lat, 1),
              lon: expect.closeTo(view.lon, 1),
              zoom: zoomToHere
            });
        });
      }

      // Added (moved from MapML-MapLibre tests/wms-query.spec.ts).
      test('A removed layer is not queried', async ({ page }) => {
        const requests = trackRequests(page, QUERIES);
        await layerEl(page).evaluate((l) => l.remove());
        await query(page, view);
        // a query would have been fetched by now
        await page.waitForTimeout(1000);
        expect(requests.urls).toEqual([]);
        await expect(popups(page)).toHaveCount(0);
      });

      test('Only the top queryable layer is queried', async ({ page }) => {
        const requests = trackRequests(page, QUERIES);
        // a copy of the layer, with only its HTML query extent, on top
        await viewer(page).evaluate(async (v, html) => {
          const top = v.querySelector('map-layer').cloneNode(true);
          top.setAttribute('label', 'Top');
          for (const e of top.querySelectorAll('map-extent')) {
            if (e.getAttribute('label') !== html) e.remove();
          }
          v.appendChild(top);
          await top.whenReady();
        }, HTML);
        await query(page, view);
        await expectResults(page, HTML_RESULTS);
        expect(requests.count(/us_map_query/)).toBe(0);

        // with the top layer unchecked, the one below is queried
        await viewer(page).getByRole('button', { name: 'Close popup' }).click();
        await expect(popups(page)).toHaveCount(0);
        await page
          .locator('map-layer[label="Top"]')
          .evaluate((l) => (l.checked = false));
        requests.clear();
        await query(page, view);
        await expectResults(page, [...HTML_RESULTS, ...MAPML_RESULTS]);
        expect(requests.count(/html_query_response/)).toBe(1);
      });
    }
  );
}
