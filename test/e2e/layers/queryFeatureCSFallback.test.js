// Converted for all implementations (mapml-test docs/PLAN.md). Upstream:
// MapML.js test/e2e/layers/queryFeatureCSFallback.test.js.
//
// A remote <map-layer src> whose document says its cs is pcrs, with two
// query extents whose links answer with one feature each, in pcrs, the
// response saying so with its own <map-meta name="cs">. A click queries both
// links (CONTRACT.md, "Queries"). Each result is read in its geometry's cs,
// else its response's, else its query link's extent's or layer's, else gcrs
// (MapML.js <map-feature>._getFallbackCS; #958/#961: a result read in the
// wrong cs is put in the wrong place, or nowhere).
//
// Upstream opened one page in a persistent context and checked only that
// paging to the second result raised no page error and left the zoom link
// (found by MapML.js's class) visible. Here each test loads its own page
// (D4); the first also checks that both links were fetched and that the
// popup pages through their two results. Both results' popups read alike,
// so where a result is is told by where its "Zoom to here" goes (CONTRACT.md,
// "Feature popups": its feature's zoomTo()): its geometry's centre, at its
// zoom attribute or else the greatest zoom showing it whole.
//
// Added: upstream's second extent is labelled "query response w/o meta
// name=cs", but its response has one, so the fallback to the layer's cs was
// never exercised. Three tests edit the responses in flight (page.route) to
// try each step of the fallback: a response without a cs, a geometry's cs
// attribute against its response's, and no cs anywhere. They replace
// MapML-MapLibre's wms-query.spec.ts cs tests.
//
// It runs in CBMTILE on upstream's fixture and in OSMTILE (D3) on a
// counterpart, queryFeatureCSFallbackOSMTILE.html, whose responses carry the
// same features reprojected.
import { test, expect } from '@playwright/test';
import { requires } from '../../helpers/capabilities.js';
import { clickWhenStill } from '../../helpers/viewer.js';
import { trackRequests } from '../../helpers/render.js';

const QUERIES = /\/data\/query-response-fallback-cs-/;
const LAYER_DOCUMENT = '**/queryFeatureCSFallback*.mapml';
const WITH_META = '**/query-response-fallback-cs-meta*.mapml';
const WITHOUT_META = '**/query-response-fallback-cs-no-meta*.mapml';

// A cs meta, as the layer document (self-closed) and the responses have it.
const CS_META = /\s*<map-meta name="cs" content="pcrs"\s*\/?>(<\/map-meta>)?/;
// A square of a degree, as gcrs coordinates: what the tests that read a
// result in gcrs put in place of its geometry.
const SQUARE = '-90 32 -89 32 -89 33 -90 33 -90 32';
const inGcrs = (response, csAttribute) =>
  response
    .replace(
      '<map-geometry>',
      csAttribute ? '<map-geometry cs="gcrs">' : '<map-geometry>'
    )
    .replace(
      /<map-coordinates>[^<]*<\/map-coordinates>/,
      `<map-coordinates>${SQUARE}</map-coordinates>`
    );

// Where "Zoom to here" goes, as MapML.js measured it: for each result (the
// first, Mississippi, has no zoom attribute, the second has one), and for
// the square, without a zoom attribute (in the first result) and at the
// second's.
const PROJECTIONS = {
  CBMTILE: {
    file: 'queryFeatureCSFallback.html',
    results: [
      { lat: 32.651, lon: -89.837, zoom: 6 },
      { lat: 34.488, lon: -106.244, zoom: 0 }
    ],
    square: { lat: 32.501, lon: -89.505, zoom: 9 },
    squareAtZoom: 0
  },
  OSMTILE: {
    file: 'queryFeatureCSFallbackOSMTILE.html',
    results: [
      { lat: 32.632, lon: -89.867, zoom: 6 },
      { lat: 34.219, lon: -106.024, zoom: 3 }
    ],
    square: { lat: 32.501, lon: -89.5, zoom: 9 },
    squareAtZoom: 3
  }
};

const viewer = (page) => page.locator('mapml-viewer');
const popups = (page) =>
  viewer(page).locator('.mapml-popup-content').filter({ visible: true });
const dialog = (page) => viewer(page).getByRole('dialog');

// Answer the requests matching `glob` with their response, edited.
// route.fetch() requests from Node, not the browser, and Node resolves
// `localhost` for both IPv4 and IPv6: where `localhost` has no IPv6 entry in
// /etc/hosts (WSL's generated one), the AAAA lookup goes to DNS and takes ~10s,
// longer than the expect that waits on the popup. 127.0.0.1 skips the lookup.
async function edit(page, glob, change) {
  await page.route(glob, async (route) => {
    const response = await route.fetch({
      url: route.request().url().replace('//localhost:', '//127.0.0.1:')
    });
    const body = await response.text();
    const edited = change(body);
    if (edited === body) throw new Error(`${glob}: nothing was edited`);
    await route.fulfill({ response, body: edited });
  });
}

async function open(page, file) {
  await page.goto(file, { waitUntil: 'networkidle' });
  await page.waitForLoadState('load');
  await viewer(page).evaluate((v) => v.whenLayersReady());
}

// Wait for the popup to show result `n` of 2.
async function expectResult(page, n) {
  await expect(popups(page)).toHaveCount(1);
  await expect(dialog(page).locator('.mapml-feature-count')).toHaveText(
    `${n}/2`,
    { useInnerText: true }
  );
  await expect(
    popups(page).locator('iframe').contentFrame().locator('body')
  ).toHaveText(
    'PCRS geometry cs not specified by map-geometry cs attribute, but by map-meta',
    { useInnerText: true }
  );
}

// Query the map's centre, follow result `n`'s "Zoom to here", and wait for
// the map to be centred on `place` at its zoom.
async function zoomToResult(page, n, place) {
  await viewer(page).click();
  await expectResult(page, 1);
  if (n > 1) {
    await clickWhenStill(dialog(page).getByTitle('Next Feature'));
    await expectResult(page, n);
  }
  await clickWhenStill(
    dialog(page).getByRole('link', { name: 'Zoom to here' })
  );
  await expect
    .poll(() =>
      viewer(page).evaluate((v) => ({ lat: +v.lat, lon: +v.lon, zoom: +v.zoom }))
    )
    .toEqual({
      lat: expect.closeTo(place.lat, 2),
      lon: expect.closeTo(place.lon, 2),
      zoom: place.zoom
    });
}

for (const [projection, config] of Object.entries(PROJECTIONS)) {
  const { file, results, square, squareAtZoom } = config;
  test.describe(
    `Playwright Remote Queryable layer with multiple <map-extent> (${projection})`,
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

      test('Query remote MapML document with multiple extents with map-meta[name=cs]', async ({
        page
      }) => {
        await open(page, file);
        const requests = trackRequests(page, QUERIES);

        await viewer(page).click();
        await expectResult(page, 1);
        await clickWhenStill(dialog(page).getByTitle('Next Feature'));
        await expectResult(page, 2);

        await expect(
          dialog(page).getByRole('link', { name: 'Zoom to here' })
        ).toBeVisible();
        expect(requests.count(/-cs-meta/)).toBe(1);
        expect(requests.count(/-cs-no-meta/)).toBe(1);
      });

      // Added: each result is where its response's cs puts it.
      for (const [i, place] of results.entries()) {
        test(`Zoom to here goes to result ${i + 1}, read in its response's cs`, async ({
          page
        }) => {
          await open(page, file);
          await zoomToResult(page, i + 1, place);
        });
      }

      // Added: as the second extent's label says, its response has no cs.
      test("A result whose response has no cs is read in its layer's", async ({
        page
      }) => {
        await edit(page, WITHOUT_META, (doc) => doc.replace(CS_META, ''));
        await open(page, file);
        await zoomToResult(page, 2, results[1]);
      });

      // Added (from MapML-MapLibre): a cs attribute on the geometry wins.
      test("A result's map-geometry cs is read before its response's", async ({
        page
      }) => {
        await edit(page, WITH_META, (doc) => inGcrs(doc, true));
        await open(page, file);
        await zoomToResult(page, 1, square);
      });

      // Added (from MapML-MapLibre): gcrs when nothing says.
      test('A result with no cs in its response nor its layer is read in gcrs', async ({
        page
      }) => {
        await edit(page, LAYER_DOCUMENT, (doc) => doc.replace(CS_META, ''));
        await edit(page, WITHOUT_META, (doc) =>
          inGcrs(doc.replace(CS_META, ''), false)
        );
        await open(page, file);
        await zoomToResult(page, 2, { ...square, zoom: squareAtZoom });
      });
    }
  );
}
