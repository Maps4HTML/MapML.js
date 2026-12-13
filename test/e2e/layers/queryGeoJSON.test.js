// Converted for all implementations (mapml-test docs/PLAN.md). Upstream:
// MapML.js test/e2e/layers/queryGeoJSON.test.js.
//
// One layer with five query extents, whose links answer with GeoJSON
// (MapML.js QueryHandler: the response is converted with geojson2mapml, one
// result per feature, its properties a table). In the links' DOM order:
//
//   1. a CRS:84 polygon around Ottawa, without properties (geo+json);
//   2. a point in projected coordinates, the collection naming its CRS with
//      a `crs` member (json);
//   3. the same point without a `crs` member: coordinates past CRS:84's
//      range are taken to be projected (json);
//   4. a feature with a null geometry, put at the clicked location
//      (geo+json);
//   5. a CRS:84 point in the Yukon, served as `application/geojson`, a media
//      type that isn't GeoJSON's but is read as GeoJSON.
//
// Projected coordinates are read in the map's pcrs, whatever the `crs`
// member names (MapML.js sets the result's cs meta to pcrs).
//
// Upstream opened one page in a persistent context, checked the popup's
// count, and read each result's cs meta and geometry from Leaflet's
// `_mapmlFeatures` (all but the first test were fixme'd for the ports). Here
// each test loads its own page (D4) and reads what a user sees (D2): each
// result's properties in the popup, and where its "Zoom to here" goes
// (CONTRACT.md, "Queries": its feature's zoomTo()), which says in
// which cs its geometry was read, or that a null geometry was put where the
// map was clicked. The map is clicked off its centre so that this place is
// not where the map already is.
//
// Added (moved from MapML-MapLibre's wms-query.spec.ts): edited in flight
// (page.route), the first link's response is an empty FeatureCollection,
// which adds no result, or JSON that isn't GeoJSON, which is one result
// showing its text, put at the click like any response without geometry; or
// a failed request, which adds no result; every link's response empty opens
// no popup; and the result shown is drawn where it is (judged by pixels).
//
// It runs in OSMTILE on upstream's fixture and in CBMTILE (D3) on a
// counterpart, queryGeoJSONCBMTILE.html, the same but for the projection and
// its location inputs, in pcrs without min and max (whole-world gcrs bounds
// make no extent in a conic projection). There the projected point, in
// EPSG:3978 (CBMTILE's pcrs) as its `crs` member says, is in Vermont.
import { test, expect } from '@playwright/test';
import { requires } from '../../helpers/capabilities.js';
import { clickWhenStill } from '../../helpers/viewer.js';
import {
  boxOfDifference,
  mapPixels,
  settledMapPixels,
  trackRequests
} from '../../helpers/render.js';

const VIEWER = 'mapml-viewer';
const QUERIES = /\/data\/query\/geojson/;
const ALL_LINKS = '**/data/query/geojson*';
const FIRST_LINK = '**/data/query/geojsonFeature?*';
const CLICK = { x: 150, y: 350 };

// Each result's properties, as a table's row headers and cells.
const RESULTS = [
  { name: 'the CRS:84 polygon', th: [], td: [] },
  {
    name: 'the projected point with a crs member',
    th: ['name', 'value'],
    td: ['Test Point with CRS', '42']
  },
  {
    name: 'the projected point without a crs member',
    th: ['name', 'value'],
    td: ['Test Point projected no CRS', '99']
  },
  {
    name: 'the feature with a null geometry',
    th: ['Source', 'Ordre', 'Superficie', 'Shape'],
    td: ['PIEN', '4', '286350.56', 'Polygon']
  },
  {
    name: 'the point served as application/geojson',
    th: ['CURRENT_FLAG'],
    td: ['Y']
  }
];

// Where each result's "Zoom to here" goes, as MapML.js measured it: the
// polygon's centre; the projected point, read in pcrs; the click; the Yukon.
const PROJECTIONS = {
  OSMTILE: {
    file: 'queryGeoJSON.html',
    places: [
      { lat: 45.3964, lon: -75.708, zoom: 10 },
      { lat: -2.0732, lon: 16.4061, zoom: 10 },
      { lat: -2.0732, lon: 16.4061, zoom: 10 },
      { lat: 45.3037, lon: -75.8373, zoom: 10 },
      { lat: 64.0431, lon: -139.1278, zoom: 10 }
    ]
  },
  CBMTILE: {
    file: 'queryGeoJSONCBMTILE.html',
    places: [
      { lat: 45.3964, lon: -75.709, zoom: 11 },
      { lat: 44.0059, lon: -72.2434, zoom: 12 },
      { lat: 44.0059, lon: -72.2434, zoom: 12 },
      { lat: 45.3351, lon: -75.875, zoom: 12 },
      { lat: 64.0431, lon: -139.1278, zoom: 12 }
    ]
  }
};

const viewer = (page) => page.locator('mapml-viewer');
const popups = (page) =>
  viewer(page).locator('.mapml-popup-content').filter({ visible: true });
const dialog = (page) => viewer(page).getByRole('dialog');

// Answer the first link (or those `links` match) with `body`, as GeoJSON.
async function answerFirstLink(page, body, links = FIRST_LINK) {
  await page.route(links, (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/geo+json',
      body: JSON.stringify(body)
    })
  );
}

async function followZoomToHere(page, place) {
  await clickWhenStill(
    dialog(page).getByRole('link', { name: 'Zoom to here' })
  );
  await expect
    .poll(() =>
      viewer(page).evaluate((v) => ({
        lat: +v.lat,
        lon: +v.lon,
        zoom: +v.zoom
      }))
    )
    .toEqual({
      lat: expect.closeTo(place.lat, 3),
      lon: expect.closeTo(place.lon, 3),
      zoom: place.zoom
    });
}

// The view's top left in pcrs and its resolution (pcrs units per px).
const viewOf = (page) =>
  viewer(page).evaluate((v) => {
    const { topLeft, bottomRight } = v.extent;
    return {
      left: topLeft.pcrs.horizontal,
      top: topLeft.pcrs.vertical,
      res: (bottomRight.pcrs.horizontal - topLeft.pcrs.horizontal) / v.width
    };
  });

// Move the map to `place`, if it isn't there, and wait for it to get there.
async function goTo(page, place) {
  await viewer(page).evaluate((v, { lat, lon, zoom }) => {
    const near = (a, b) => Math.abs(+a - b) < 1e-4;
    if (near(v.lat, lat) && near(v.lon, lon) && +v.zoom === zoom) return;
    return new Promise((resolve) => {
      v.addEventListener('map-moveend', () => resolve(), { once: true });
      v.zoomTo(lat, lon, zoom);
    });
  }, place);
}

async function open(page, file) {
  await page.goto(file, { waitUntil: 'networkidle' });
  await page.waitForLoadState('load');
  await viewer(page).evaluate((v) => v.whenLayersReady());
}

// Wait for the popup to show result `n` of 5, with its properties.
async function expectResult(page, n) {
  const { th, td } = RESULTS[n - 1];
  await expect(popups(page)).toHaveCount(1);
  await expect(dialog(page).locator('.mapml-feature-count')).toHaveText(
    `${n}/5`,
    { useInnerText: true }
  );
  const table = popups(page).locator('iframe').contentFrame().locator('table');
  await expect(table).toHaveCount(1);
  await expect(table.locator('tbody th')).toHaveText(th);
  await expect(table.locator('tbody td')).toHaveText(td);
}

for (const [projection, { file, places }] of Object.entries(PROJECTIONS)) {
  test.describe(
    `GeoJSON Query Response (${projection})`,
    { tag: `@${projection}` },
    () => {
      requires(test, projection);

      let errors;
      test.beforeEach(async ({ page }) => {
        errors = [];
        page.on('pageerror', (err) => errors.push(err.message));
      });

      test.afterEach(() => {
        expect(errors).toEqual([]);
      });

      test('Query returns features from all five GeoJSON extents', async ({
        page
      }) => {
        await open(page, file);
        const requests = trackRequests(page, QUERIES);

        await viewer(page).click({ position: CLICK });
        await expectResult(page, 1);
        for (let n = 2; n <= RESULTS.length; n++) {
          await clickWhenStill(dialog(page).getByTitle('Next Feature'));
          await expectResult(page, n);
        }

        for (const link of [
          'geojsonFeature',
          'geojsonProjectedWithCrs',
          'geojsonProjectedNoCrs',
          'geojsonNullGeometry',
          'geojsonErroneousMediaType'
        ]) {
          expect(requests.count(new RegExp(`/${link}\\?`)), link).toBe(1);
        }
      });

      for (const [i, { name }] of RESULTS.entries()) {
        test(`Zoom to here goes to ${name}`, async ({ page }) => {
          const place = places[i];
          await open(page, file);
          await viewer(page).click({ position: CLICK });
          await expectResult(page, 1);
          for (let n = 2; n <= i + 1; n++) {
            await clickWhenStill(dialog(page).getByTitle('Next Feature'));
            await expectResult(page, n);
          }
          await followZoomToHere(page, place);
        });
      }

      // Added (moved from MapML-MapLibre tests/wms-query.spec.ts): while the
      // popup shows a GeoJSON result, the map draws it where it is. Centred
      // on the polygon (where its "Zoom to here" goes, two zooms out), with
      // the controls off, the map draws nothing else, so what differs from
      // the map before the query is the polygon, centred on the map.
      test('A GeoJSON result is drawn where it is', async ({ page }) => {
        const SIZE = 470;
        // two zooms out, so that it is small enough to measure
        const place = { ...places[0], zoom: places[0].zoom - 2 };
        await open(page, file);
        await viewer(page).evaluate((v) => v.removeAttribute('controls'));
        await goTo(page, place);
        await page.mouse.move(1200, 700);
        const blank = await settledMapPixels(page, VIEWER, SIZE);
        await viewer(page).click({ position: CLICK });
        await expectResult(page, 1);
        await page.mouse.move(1200, 700);
        // back to the polygon, however opening the popup panned the map
        await expect
          .poll(async () => {
            await goTo(page, place);
            const before = await viewOf(page);
            await page.waitForTimeout(200);
            const after = await viewOf(page);
            return before.left === after.left && before.top === after.top;
          })
          .toBe(true);
        const popup = await dialog(page).elementHandle();
        await popup.evaluate((el) => (el.style.visibility = 'hidden'));
        await expect
          .poll(
            async () => {
              const capture = await mapPixels(page, VIEWER, SIZE);
              const box = await boxOfDifference(page, blank, capture, 8);
              if (!box) return 'nothing drawn';
              const [[left, right], [top, bottom]] = box;
              return [(left + right) / 2, (top + bottom) / 2].map((c) => {
                const off = Math.round(c - SIZE / 2);
                return Math.abs(off) <= 3 ? 0 : off;
              });
            },
            { timeout: 10000 }
          )
          .toEqual([0, 0]);
      });

      // Added (moved from MapML-MapLibre tests/wms-query.spec.ts): a link
      // whose request fails adds no result; the others' still show.
      test('A failing link adds no result', async ({ page }) => {
        await page.route(FIRST_LINK, (route) =>
          route.fulfill({ status: 500, body: 'Internal Server Error' })
        );
        await open(page, file);
        await viewer(page).click({ position: CLICK });
        await expect(popups(page)).toHaveCount(1);
        await expect(dialog(page).locator('.mapml-feature-count')).toHaveText(
          '1/4',
          { useInnerText: true }
        );
        const table = popups(page)
          .locator('iframe')
          .contentFrame()
          .locator('table');
        await expect(table.locator('tbody td')).toHaveText(RESULTS[1].td);
      });

      // Added (moved from MapML-MapLibre tests/wms-query.spec.ts).
      test('No popup opens when every link answers with no features', async ({
        page
      }) => {
        await answerFirstLink(
          page,
          { type: 'FeatureCollection', features: [] },
          ALL_LINKS
        );
        await open(page, file);
        const requests = trackRequests(page, QUERIES);
        await viewer(page).click({ position: CLICK });
        await expect.poll(() => requests.urls.length).toBe(5);
        // a popup would have opened by now
        await page.waitForTimeout(1000);
        await expect(popups(page)).toHaveCount(0);
      });

      // Added (moved from MapML-MapLibre).
      test('An empty FeatureCollection adds no result', async ({ page }) => {
        await answerFirstLink(page, { type: 'FeatureCollection', features: [] });
        await open(page, file);
        await viewer(page).click({ position: CLICK });
        await expect(popups(page)).toHaveCount(1);
        await expect(dialog(page).locator('.mapml-feature-count')).toHaveText(
          '1/4',
          { useInnerText: true }
        );
        const table = popups(page)
          .locator('iframe')
          .contentFrame()
          .locator('table');
        await expect(table.locator('tbody td')).toHaveText(RESULTS[1].td);
      });

      // Added (moved from MapML-MapLibre).
      test("JSON that isn't GeoJSON is a result showing its text, at the click", async ({
        page
      }) => {
        const json = { error: 'bad request', code: 400 };
        await answerFirstLink(page, json);
        await open(page, file);
        await viewer(page).click({ position: CLICK });
        await expect(popups(page)).toHaveCount(1);
        await expect(dialog(page).locator('.mapml-feature-count')).toHaveText(
          '1/5',
          { useInnerText: true }
        );
        await expect(
          popups(page).locator('iframe').contentFrame().locator('body')
        ).toHaveText(JSON.stringify(json), { useInnerText: true });
        await followZoomToHere(page, places[3]);
      });
    }
  );
}
