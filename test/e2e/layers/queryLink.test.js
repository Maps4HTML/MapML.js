// Converted for all implementations (mapml-test docs/PLAN.md). Upstream:
// MapML.js test/e2e/layers/queryLink.test.js.
//
// A <map-layer> whose only content is a hidden <map-extent> with a
// <map-link rel="query">, answered with six results: Alabama and Arizona in
// gcrs, then one each in pcrs, tcrs and tilematrix (at their zoom
// attribute, 2), and one without geometry. A click inside the link's extent
// queries it and opens one popup paging through the results (CONTRACT.md,
// "Queries", "Feature popups"); a click outside fetches nothing and opens no
// popup; a hidden layer isn't queryable, a hidden extent doesn't matter.
//
// Was quarantined as queryLink-leaflet.test.js: upstream opened one page in
// a persistent context where each test went on from the previous one's
// state, counted the children of Leaflet's popup pane, read the popup's
// heading and its "Zoom to here" href through Leaflet's DOM, compared each
// result's SVG path (d) and the query link's shadow root, and checked
// "Zoom to here" against Leaflet's exact extent. Here each test loads its
// own page (D4); popups are counted by .mapml-popup-content, read through
// its iframe, and paged and followed by their buttons' titles and the "Zoom
// to here" link's name; whether a query was made is also told by the
// requests made. "Zoom to here" is checked by where the map goes (its
// zoom, and its centre to within the implementations' rounding).
//
// What a result's SVG path meant, that it is drawn, where its geometry is,
// in its cs, and alone, is judged by pixels (D5): the map draws nothing
// else, so with the controls off and the popup hidden for the capture, what
// differs from the map before the query is the result. Its box must be the
// one MapML.js draws (the reference, measured; in CBMTILE upstream's paths
// give or take the stroke), moved by however far opening the popup panned
// the map (the implementation's choice, CONTRACT.md, "Queries"). A result
// without geometry is a point where the map was clicked, whose marker the
// implementations draw differently, so it need only be drawn there.
//
// Added: paging stops at the first and last result; the result drawn goes
// when the popup closes (from MapML-OpenLayers test/query.test.js and
// MapML-MapLibre tests/wms-query.spec.ts); and a click outside the link's
// zoom range fetches nothing (from MapML-OpenLayers test/query.test.js).
// From MapML-MapLibre tests/wms-query.spec.ts: the popup closes with its
// layer unchecked or removed, a single result reads 1/1 with its buttons
// enabled, a text/mapml response without features opens no popup, the popup
// focuses its content, Enter on Next Feature pages with focus kept there,
// and the result without geometry's "Zoom to here" goes to the click at its
// zoom attribute. From it and its tests/wms-tile-query.spec.ts,
// link-tile-mapml.spec.ts, wms-tile-mapml.spec.ts and
// spearfish-wms-mapml-tile.spec.ts: what a query sends for each kind of
// input (queryLinkInputs.html), the map around the click, the clicked
// location and the clicked tile.
//
// It runs in CBMTILE on upstream's fixture, at upstream's places, and in
// OSMTILE (D3) on a counterpart, queryLinkOSMTILE.html, whose results are
// data/tiles/osmtile/us_map_query_osmtile.mapml.
import { test, expect } from '@playwright/test';
import { requires } from '../../helpers/capabilities.js';
import { clickWhenStill } from '../../helpers/viewer.js';
import {
  differingPixels,
  mapPixels,
  settledMapPixels,
  trackRequests
} from '../../helpers/render.js';

const VIEWER = 'mapml-viewer';
const QUERIES = /us_map_query/;
const RESULTS = [
  'Alabama',
  'Arizona',
  'PCRS Test',
  'TCRS Test',
  'TILEMATRIX Test',
  'No Geometry'
];
// The viewer is 500px square; the captures keep clear of its edges, where
// some implementations draw a focus ring once the map is clicked.
const MAP = 500;
const SIZE = 470;
const OFFSET = (MAP - SIZE) / 2;
// How far (px) an edge of a drawn result may be from MapML.js's.
const TOLERANCE = 3;

// For each projection: where each result is drawn at the fixture's view
// ([left, top, right, bottom], px from the map's top left; for the result
// without geometry, a box it must be drawn within, around the click at the
// centre); a place inside the link's extent far enough from the fixture's
// view that a popup opened at its centre is off the map, wherever an
// implementation puts it about its point (`again`); one beyond the extent
// on each side; where "Zoom to here" goes from a result (the centre to
// `digits` decimals); and a place in the extent beyond the link's zoom range
// (its layer's, 0 to 6), with a tile for a layer reaching further.
const PROJECTIONS = {
  CBMTILE: {
    file: 'queryLink.html',
    drawn: [
      { box: [255, 277, 268, 295] },
      { box: [185, 265, 206, 289] },
      { box: [136, 205, 247, 333] },
      { box: [290, 283, 356, 322] },
      { box: [305, 183, 396, 274] },
      { within: [220, 190, 280, 265] }
    ],
    again: { lat: 9, lon: -27, zoom: 0 },
    outside: {
      right: { lat: -37.07821, lon: -9.010487, zoom: 0 },
      below: { lat: -45.679787, lon: -93.041053, zoom: 0 },
      left: { lat: -37.399782, lon: 177.15222, zoom: 0 },
      above: { lat: -32.240953, lon: 94.969783, zoom: 0 }
    },
    zoomToHere: [
      { result: 1, lat: 32.625, lon: -86.759, zoom: 6, digits: 2 },
      // its zoom attribute; at zoom 0 the implementations' centres differ
      // by a fraction of a pixel, a tenth of a degree or so
      { result: 2, lat: 34.2, lon: -112.2, zoom: 0, digits: 0 },
      // without geometry: the click, at its zoom attribute (where a pixel
      // is about a tenth of a degree)
      { result: 6, lat: 45, lon: -90, zoom: 2, digits: 0 }
    ],
    tooClose: { lat: 45, lon: -90, zoom: 7 },
    tile: { zoom: 0, row: 3, col: 3, src: 'data/cbmt/0/c3_r3.png' }
  },
  OSMTILE: {
    file: 'queryLinkOSMTILE.html',
    drawn: [
      { box: [280, 248, 294, 267] },
      { box: [205, 241, 225, 263] },
      { box: [191, 210, 307, 267] },
      { box: [180, 202, 323, 265] },
      { box: [20, 98, 279, 357] },
      { within: [220, 190, 280, 265] }
    ],
    again: { lat: 10, lon: 40, zoom: 2 },
    outside: {
      right: { lat: 0, lon: 160, zoom: 2 },
      below: { lat: -70, lon: -100, zoom: 3 },
      left: { lat: 0, lon: -160, zoom: 2 },
      above: { lat: 70, lon: -100, zoom: 3 }
    },
    // not Arizona: at its zoom attribute, 0, the world (256px) is smaller
    // than the map, which MapML-MapLibre doesn't allow (it stops at 1)
    zoomToHere: [
      { result: 1, lat: 32.656, lon: -86.68, zoom: 6, digits: 2 },
      // without geometry: the click, at its zoom attribute
      { result: 6, lat: 35, lon: -100, zoom: 2, digits: 1 }
    ],
    tooClose: { lat: 35, lon: -100, zoom: 7 },
    tile: { zoom: 2, row: 1, col: 0, src: 'data/osmtile/2/0/1.png' }
  }
};

const viewer = (page) => page.locator(VIEWER);
const popups = (page) =>
  viewer(page).locator('.mapml-popup-content').filter({ visible: true });
const dialog = (page) => viewer(page).getByRole('dialog');

async function open(page, file) {
  await page.goto(file, { waitUntil: 'networkidle' });
  await page.waitForLoadState('load');
  await viewer(page).evaluate((v) => v.whenLayersReady());
}

// Move the map to `place` and wait for it to get there.
async function goTo(page, { lat, lon, zoom }) {
  await viewer(page).evaluate(
    (v, { lat, lon, zoom }) =>
      new Promise((resolve) => {
        v.addEventListener('map-moveend', () => resolve(), { once: true });
        v.zoomTo(lat, lon, zoom);
      }),
    { lat, lon, zoom }
  );
}

// The pointer off the map, where it hovers nothing.
const pointerOff = (page) => page.mouse.move(1200, 700);

// Click the map's centre, then take the pointer off it.
async function query(page) {
  await viewer(page).click();
  await pointerOff(page);
}

// Wait for the popup to show result `n` (1-based) of the six.
async function expectResult(page, n) {
  await expect(popups(page)).toHaveCount(1);
  await expect(dialog(page).locator('.mapml-feature-count')).toHaveText(
    `${n}/${RESULTS.length}`,
    { useInnerText: true }
  );
  await expect(
    popups(page).locator('iframe').contentFrame().locator('h1')
  ).toHaveText(RESULTS[n - 1], { useInnerText: true });
}

// Page from the first result to result `n`.
async function pageTo(page, n) {
  for (let i = 1; i < n; i++) {
    await clickWhenStill(dialog(page).getByTitle('Next Feature'));
    await pointerOff(page);
    await expectResult(page, i + 1);
  }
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

// The map with nothing drawn on it, controls off and the pointer away; and
// the view it was captured at, the fixture's.
async function blankMap(page) {
  await viewer(page).evaluate((v) => v.removeAttribute('controls'));
  await pointerOff(page);
  const pixels = await settledMapPixels(page, VIEWER, SIZE);
  return { pixels, view: await viewOf(page) };
}

// Wait for the map to draw the result shown in the popup as `expected` says
// (see PROJECTIONS), with the popup hidden. A box in px at the blank map's
// view is moved by how far the map has panned since, and cut to the capture.
async function expectDrawn(page, blank, expected) {
  const popup = await dialog(page).elementHandle();
  await popup.evaluate((el) => (el.style.visibility = 'hidden'));
  try {
    await expect
      .poll(
        async () => {
          const before = await viewOf(page);
          const capture = await mapPixels(page, VIEWER, SIZE);
          const after = await viewOf(page);
          if (before.left !== after.left || before.top !== after.top) {
            return 'the map is moving';
          }
          const { res } = blank.view;
          const dx = (after.left - blank.view.left) / res;
          const dy = (blank.view.top - after.top) / res;
          const changed = await differingPixels(page, blank.pixels, capture, 8);
          if (changed.length === 0) return 'nothing drawn';
          // in px at the blank map's view
          const xs = changed.map(([x]) => x + OFFSET + dx);
          const ys = changed.map(([, y]) => y + OFFSET + dy);
          const drawn = [
            Math.min(...xs),
            Math.min(...ys),
            Math.max(...xs),
            Math.max(...ys)
          ];
          if (expected.within) {
            // how far each edge is beyond the box allowed
            const [l, t, r, b] = expected.within;
            return [l - drawn[0], t - drawn[1], drawn[2] - r, drawn[3] - b].map(
              (excess) => Math.max(0, Math.round(excess))
            );
          }
          // the part of the box in the capture
          const [l, t, r, b] = expected.box;
          const box = [
            Math.max(l, OFFSET + dx),
            Math.max(t, OFFSET + dy),
            Math.min(r, OFFSET + dx + SIZE - 1),
            Math.min(b, OFFSET + dy + SIZE - 1)
          ];
          // how far each edge is from it, beyond the tolerance
          return drawn.map((edge, i) => {
            const off = Math.round(edge - box[i]);
            return Math.abs(off) <= TOLERANCE ? 0 : off;
          });
        },
        { timeout: 10000 }
      )
      .toEqual([0, 0, 0, 0]);
  } finally {
    await popup.evaluate((el) => (el.style.visibility = ''));
  }
}

for (const [projection, config] of Object.entries(PROJECTIONS)) {
  const { file } = config;
  test.describe(
    `Playwright Query Link Tests (${projection})`,
    { tag: `@${projection}` },
    () => {
      requires(test, projection);

      test.beforeEach(async ({ page }) => {
        await open(page, file);
      });

      test.describe('Query Popup Tests', () => {
        test('Query link shows when within bounds', async ({ page }) => {
          const requests = trackRequests(page, QUERIES);
          await query(page);
          await expectResult(page, 1);
          expect(requests.urls).toHaveLength(1);
        });

        test('Query link closes previous popup when new query made within bounds', async ({
          page
        }) => {
          const requests = trackRequests(page, QUERIES);
          await query(page);
          await expectResult(page, 1);
          await clickWhenStill(dialog(page).getByTitle('Next Feature'));
          await expectResult(page, 2);

          // the popup stays where it was opened, off the map
          await goTo(page, config.again);
          await query(page);
          await expect.poll(() => requests.urls.length).toBe(2);
          await expectResult(page, 1);
        });

        for (const [side, place] of Object.entries(config.outside)) {
          test(`Query link does not show when out of bounds (${side})`, async ({
            page
          }) => {
            const requests = trackRequests(page, QUERIES);
            await goTo(page, place);
            await query(page);
            // a query would have been fetched by now
            await page.waitForTimeout(1000);
            expect(requests.urls).toEqual([]);
            await expect(popups(page)).toHaveCount(0);
          });
        }

        // Added (from MapML-OpenLayers test/query.test.js).
        test('Query link does not show when out of its zoom range', async ({
          page
        }) => {
          // the map's zoom range is its layers': add one reaching further
          await viewer(page).evaluate(
            async (v, { projection, tile }) => {
              const layer = document.createElement('map-layer');
              layer.setAttribute('label', 'Static MapML with tiles');
              layer.setAttribute('checked', '');
              layer.innerHTML = `
                <map-meta name="projection" content="${projection}"></map-meta>
                <map-meta name="zoom" content="min=0,max=10"></map-meta>
                <map-tile zoom="${tile.zoom}" row="${tile.row}" col="${tile.col}" src="${tile.src}"></map-tile>`;
              v.appendChild(layer);
              await v.whenLayersReady();
            },
            { projection, tile: config.tile }
          );
          const requests = trackRequests(page, QUERIES);
          await expect
            .poll(async () => {
              await goTo(page, config.tooClose);
              return viewer(page).evaluate((v) => +v.zoom);
            })
            .toBe(config.tooClose.zoom);
          await query(page);
          // a query would have been fetched by now
          await page.waitForTimeout(1000);
          expect(requests.urls).toEqual([]);
          await expect(popups(page)).toHaveCount(0);
        });
        // Added (moved from MapML-MapLibre tests/wms-query.spec.ts): as
        // Leaflet's bindPopup does, taking the queried layer off the map
        // closes its popup.
        for (const [how, takeOff] of [
          ['unchecked', (l) => (l.checked = false)],
          ['removed', (l) => l.remove()]
        ]) {
          test(`The query popup closes when its layer is ${how}`, async ({
            page
          }) => {
            await query(page);
            await expectResult(page, 1);
            await page.locator('map-layer').evaluate(takeOff);
            await expect(popups(page)).toHaveCount(0);
          });
        }

        // Added (moved from MapML-MapLibre tests/wms-query.spec.ts).
        test('A single result reads 1/1, its buttons enabled', async ({
          page
        }) => {
          await page.route(QUERIES, (route) =>
            route.fulfill({
              status: 200,
              contentType: 'text/html',
              body: '<p>solo</p>'
            })
          );
          await query(page);
          await expect(popups(page)).toHaveCount(1);
          await expect(dialog(page).locator('.mapml-feature-count')).toHaveText(
            '1/1',
            { useInnerText: true }
          );
          for (const title of [
            'Focus Map',
            'Previous Feature',
            'Next Feature',
            'Focus Controls'
          ]) {
            await expect(dialog(page).getByTitle(title)).toBeEnabled();
          }
        });

        // Added (moved from MapML-MapLibre tests/wms-query.spec.ts): a MapML
        // response without features gives no result, so no popup.
        for (const [what, body] of [
          ['no features', '<mapml-><map-body></map-body></mapml->'],
          ['nothing', '']
        ]) {
          test(`A text/mapml response of ${what} opens no popup`, async ({
            page
          }) => {
            const requests = trackRequests(page, QUERIES);
            await page.route(QUERIES, (route) =>
              route.fulfill({ status: 200, contentType: 'text/mapml', body })
            );
            await query(page);
            await expect.poll(() => requests.urls.length).toBe(1);
            // a popup would have opened by now
            await page.waitForTimeout(1000);
            await expect(popups(page)).toHaveCount(0);
          });
        }

        // Added (moved from MapML-MapLibre tests/wms-query.spec.ts): the
        // popup takes focus, on its content, when a click opens it.
        test('The query popup focuses its content when it opens', async ({
          page
        }) => {
          await query(page);
          await expectResult(page, 1);
          await expect(popups(page)).toBeFocused();
        });
      });

      test.describe('Queried Feature Tests', () => {
        const titles = [
          'First feature added + popup content updated',
          'Next feature added + popup content updated',
          'PCRS feature added + popup content updated',
          'TCRS feature added + popup content updated',
          'Tilematrix feature added + popup content updated',
          'Synthesized point, valid location'
        ];
        for (const [i, title] of titles.entries()) {
          const n = i + 1;
          test(title, async ({ page }) => {
            const blank = await blankMap(page);
            await query(page);
            await expectResult(page, 1);
            await pageTo(page, n);
            await expectDrawn(page, blank, config.drawn[i]);
            await expect(
              dialog(page).getByRole('link', { name: 'Zoom to here' })
            ).toBeVisible();
          });
        }

        test('Previous feature added + popup content updated', async ({
          page
        }) => {
          const blank = await blankMap(page);
          await query(page);
          await pageTo(page, 2);
          await expectDrawn(page, blank, config.drawn[1]);
          await clickWhenStill(dialog(page).getByTitle('Previous Feature'));
          await pointerOff(page);
          await expectResult(page, 1);
          await expectDrawn(page, blank, config.drawn[0]);
        });

        // Added (MapML-MapLibre's wms-query.spec.ts checked the buttons stay
        // enabled at either end).
        test('Paging stops at the first and last feature', async ({ page }) => {
          await query(page);
          await expectResult(page, 1);
          await clickWhenStill(dialog(page).getByTitle('Previous Feature'));
          await expectResult(page, 1);
          await pageTo(page, RESULTS.length);
          await clickWhenStill(dialog(page).getByTitle('Next Feature'));
          await expectResult(page, RESULTS.length);
        });

        // Added (moved from MapML-MapLibre tests/wms-query.spec.ts): Enter on
        // Next Feature pages, and focus stays on it, at the last result too,
        // where it stays enabled and Enter does nothing.
        test('Paging with Enter keeps focus on Next Feature', async ({
          page
        }) => {
          await query(page);
          await expectResult(page, 1);
          const next = dialog(page).getByTitle('Next Feature');
          await next.focus();
          for (let n = 2; n <= RESULTS.length; n++) {
            await page.keyboard.press('Enter');
            await expectResult(page, n);
            await expect(next).toBeFocused();
          }
          await page.keyboard.press('Enter');
          await page.waitForTimeout(300);
          await expectResult(page, RESULTS.length);
          await expect(next).toBeFocused();
          await expect(next).toBeEnabled();
        });

        // Added (from MapML-OpenLayers test/query.test.js and MapML-MapLibre
        // tests/wms-query.spec.ts).
        test('The feature drawn is removed when the popup closes', async ({
          page
        }) => {
          const blank = await blankMap(page);
          await query(page);
          await expectResult(page, 1);
          await expectDrawn(page, blank, config.drawn[0]);
          await dialog(page)
            .getByRole('button', { name: 'Close popup' })
            .press('Enter');
          await expect(popups(page)).toHaveCount(0);
          // focus off the map, so that it shows no focus or crosshair
          await page.mouse.click(1200, 700);
          await expect
            .poll(async () => {
              const capture = await mapPixels(page, VIEWER, SIZE);
              return (await differingPixels(page, blank.pixels, capture, 8))
                .length;
            })
            .toBe(0);
        });

        for (const { result, lat, lon, zoom, digits } of config.zoomToHere) {
          test(`'Zoom to here' link test (${RESULTS[result - 1]})`, async ({
            page
          }) => {
            await query(page);
            await expectResult(page, 1);
            await pageTo(page, result);
            await clickWhenStill(
              dialog(page).getByRole('link', { name: 'Zoom to here' })
            );
            // zoom to here link closes popup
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
                lat: expect.closeTo(lat, digits),
                lon: expect.closeTo(lon, digits),
                zoom
              });
          });
        }

        test("hidden layer is not queryable, hidden map-extent doesn't matter", async ({
          page
        }) => {
          const requests = trackRequests(page, QUERIES);
          const layer = page.locator('map-layer');
          const extent = page.locator('map-extent');

          await layer.evaluate((layer) => (layer.hidden = true));
          await query(page);
          // a query would have been fetched by now
          await page.waitForTimeout(1000);
          expect(requests.urls).toEqual([]);
          await expect(popups(page)).toHaveCount(0);

          await layer.evaluate((layer) => (layer.hidden = false));
          // the fixture's extent is hidden
          expect(await extent.evaluate((e) => e.hidden)).toBe(true);
          await query(page);
          await expectResult(page, 1);
          await page.keyboard.press('Escape');
          await expect(popups(page)).toHaveCount(0);

          await extent.evaluate((e) => (e.hidden = false));
          await query(page);
          await expectResult(page, 1);
          expect(requests.urls).toHaveLength(2);
        });
      });
    }
  );
}

// Added (moved from MapML-MapLibre tests/wms-query.spec.ts,
// wms-tile-query.spec.ts, link-tile-mapml.spec.ts, wms-tile-mapml.spec.ts
// and spearfish-wms-mapml-tile.spec.ts): what a query sends, read from its
// request. One link names a variable of each kind (queryLinkInputs.html),
// and the map is clicked off its centre. As in MapML.js (QueryHandler), the
// map's i and j and its corners are a map-sized box in which (i, j) is the
// click (MapML.js centres the box on the click; another implementation may
// send the view and the click's pixel), the location inputs are the click's,
// and the tile inputs are the tile at the map's zoom holding the click, and
// where in it the click is. Each is compared with the click's pcrs location,
// from the view's extent, to within a pixel.
const INPUTS = {
  CBMTILE: { file: 'queryLinkInputs.html', origin: [-34655800, 39310000] },
  OSMTILE: {
    file: 'queryLinkInputsOSMTILE.html',
    origin: [-20037508.342787, 20037508.342787]
  }
};
const INPUT_CLICK = { x: 150, y: 300 };
const TILE = 256;

// Click the inputs fixture's map off its centre and return the variables
// its query sent (as numbers), the view before the click, its zoom, and the
// click's pcrs location.
async function queryInputs(page, file) {
  const sent = [];
  await page.route('**/data/query/inputs?*', (route) => {
    const params = new URL(route.request().url()).searchParams;
    sent.push(Object.fromEntries([...params].map(([k, v]) => [k, +v])));
    return route.fulfill({
      status: 200,
      contentType: 'text/html',
      body: '<p>inputs</p>'
    });
  });
  await open(page, file);
  const view = await viewOf(page);
  const zoom = await viewer(page).evaluate((v) => +v.zoom);
  await viewer(page).click({ position: INPUT_CLICK });
  await expect(popups(page)).toHaveCount(1);
  expect(sent).toHaveLength(1);
  const click = {
    x: view.left + INPUT_CLICK.x * view.res,
    y: view.top - INPUT_CLICK.y * view.res
  };
  return { sent: sent[0], view, zoom, click };
}

// `a` and `b`, pcrs, are within a pixel (`res` pcrs units) of each other.
function expectNear(a, b, res, what) {
  expect(Math.abs(a - b) / res, what).toBeLessThanOrEqual(1);
}

for (const [projection, { file, origin }] of Object.entries(INPUTS)) {
  test.describe(
    `Query link inputs (${projection})`,
    { tag: `@${projection}` },
    () => {
      requires(test, projection);

      test('A query sends the map around the click', async ({ page }) => {
        const { sent, view, click } = await queryInputs(page, file);
        expect(sent.w).toBe(600);
        expect(sent.h).toBe(400);
        const rx = (sent.xmax - sent.xmin) / sent.w;
        const ry = (sent.ymax - sent.ymin) / sent.h;
        expect(rx / view.res).toBeCloseTo(1, 3);
        expect(ry / view.res).toBeCloseTo(1, 3);
        // (i, j) in the box is where the map was clicked
        expectNear(sent.xmin + sent.i * rx, click.x, view.res, 'i');
        expectNear(sent.ymax - sent.j * ry, click.y, view.res, 'j');
      });

      test('A query sends the clicked location', async ({ page }) => {
        const { sent, view, zoom, click } = await queryInputs(page, file);
        expectNear(sent.e, click.x, view.res, 'easting');
        expectNear(sent.n, click.y, view.res, 'northing');

        // the longitude and latitude are where the map was clicked: centred
        // there, the map's centre is the click's pcrs location
        await page.keyboard.press('Escape');
        await expect(popups(page)).toHaveCount(0);
        await viewer(page).evaluate(
          (v, { lat, lon, zoom }) => v.zoomTo(lat, lon, zoom),
          { lat: sent.lat, lon: sent.lon, zoom }
        );
        await expect
          .poll(async () => {
            const { left, top, res } = await viewOf(page);
            return [
              Math.round((left + 300 * res - click.x) / view.res),
              Math.round((top - 200 * res - click.y) / view.res)
            ].map((px) => (Math.abs(px) <= 1 ? 0 : px));
          })
          .toEqual([0, 0]);
      });

      test('A query sends the clicked tile', async ({ page }) => {
        const { sent, view, zoom, click } = await queryInputs(page, file);
        expect(sent.z).toBe(zoom);
        const span = TILE * view.res;
        expect((sent.txmax - sent.txmin) / span).toBeCloseTo(1, 3);
        expect((sent.tymax - sent.tymin) / span).toBeCloseTo(1, 3);
        expect(sent.txmin).toBeLessThanOrEqual(click.x);
        expect(sent.txmax).toBeGreaterThan(click.x);
        expect(sent.tymin).toBeLessThan(click.y);
        expect(sent.tymax).toBeGreaterThanOrEqual(click.y);
        expect(sent.col).toBe(Math.round((sent.txmin - origin[0]) / span));
        expect(sent.row).toBe(Math.round((origin[1] - sent.tymax) / span));
        for (const [name, offset] of [
          ['ti', sent.ti],
          ['tj', sent.tj]
        ]) {
          expect(Number.isInteger(offset), name).toBe(true);
          expect(offset, name).toBeGreaterThanOrEqual(0);
          expect(offset, name).toBeLessThan(TILE);
        }
        expectNear(sent.txmin + sent.ti * view.res, click.x, view.res, 'ti');
        expectNear(sent.tymax - sent.tj * view.res, click.y, view.res, 'tj');
      });
    }
  );
}
