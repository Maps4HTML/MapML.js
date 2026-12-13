// Converted for all implementations (mapml-test docs/PLAN.md). Upstream:
// MapML.js test/e2e/layers/multipleQueryExtents.test.js.
//
// A <map-layer> with a tile extent and three query extents, each answered
// with the same six features: two identical ones, and a third beside them
// that doesn't overlap them. A click queries only the query links whose
// extent contains it (CONTRACT.md, "Queries"): where the two overlap, both,
// giving twelve results, in their DOM order; inside the third, only it;
// outside all three, none, and no popup opens, wherever the extents are in
// view.
//
// Upstream opened one page in a persistent context (slowMo 250) where each
// test went on from the previous one's state, and read Leaflet's DOM: the
// SVG path of the result drawn, and the popup pane's children (three tests
// were quarantined as Leaflet-only). Here each test loads its own page (D4),
// in CBMTILE on upstream's fixture, at upstream's places, and again in
// OSMTILE (D3) on a counterpart, multipleQueryExtentsOSMTILE.html, at places
// chosen the same way. The results are read from the popup's iframe
// (CONTRACT.md, "Feature popups"); which links were queried is told by the
// requests made, each query link's tref carrying an extent=... marker, and
// that nothing was queried also by the popup not opening. How a result's
// geometry is drawn (including the point drawn at the click for a result
// without one) is layers/queryLink's subject.
import { test, expect } from '@playwright/test';
import { requires } from '../../helpers/capabilities.js';
import { clickWhenStill } from '../../helpers/viewer.js';
import { trackRequests } from '../../helpers/render.js';

const LAYER = 'Multiple Query Extents';
const QUERIES = /us_map_query/;
// Each query link's marker, as its tref has it.
const LINKS = ['col3row3-1', 'col3row3-2', 'col4row3'];

// The results of each query link, as the popup shows them.
const RESULTS = [
  'Alabama',
  'Arizona',
  'PCRS Test',
  'TCRS Test',
  'TILEMATRIX Test',
  'No Geometry'
];

// Where each test clicks: `zoomTo` the map there first unless it's the
// fixture's own view, then click `at` (the map's centre by default).
// `overlap` is inside both col3row3 extents, `inside` (off centre) and
// `centred` inside col4row3 only, and `outside` beyond every extent, on
// each side.
const PROJECTIONS = {
  CBMTILE: {
    file: 'multipleQueryExtents.html',
    overlap: { lat: 85, lon: 147, zoom: 0 },
    inside: { at: { x: 450, y: 150 } },
    centred: { lat: 10, lon: 5, zoom: 0 },
    outside: {
      right: { lat: -18, lon: 5, zoom: 0, at: { x: 400, y: 250 } },
      below: { lat: -16, lon: -40, zoom: 0, at: { x: 250, y: 400 } },
      left: { lat: 33, lon: -170, zoom: 0, at: { x: 50, y: 250 } },
      // upstream clicked at (250, 50), which is off the Earth (CBMTILE's
      // cone leaves a wedge above the pole unmapped), so where a click
      // there is depends on the implementation; the centre is a place,
      // above the extents
      above: { lat: 30, lon: 98, zoom: 0 }
    }
  },
  OSMTILE: {
    file: 'multipleQueryExtentsOSMTILE.html',
    overlap: { lat: 35, lon: -100, zoom: 2 },
    inside: { at: { x: 400, y: 200 } },
    centred: { lat: 35, lon: -10, zoom: 2 },
    outside: {
      right: { lat: 35, lon: 60, zoom: 2, at: { x: 400, y: 250 } },
      below: { lat: 0, lon: -100, zoom: 2, at: { x: 250, y: 400 } },
      left: { lat: 35, lon: -150, zoom: 3, at: { x: 100, y: 250 } },
      above: { lat: 55, lon: -100, zoom: 3, at: { x: 250, y: 50 } }
    }
  }
};

const viewer = (page) => page.locator('mapml-viewer');
const popups = (page) =>
  viewer(page).locator('.mapml-popup-content').filter({ visible: true });
const dialog = (page) => viewer(page).getByRole('dialog');

async function open(page, file) {
  await page.goto(file, { waitUntil: 'networkidle' });
  await page.waitForLoadState('load');
  await viewer(page).evaluate((v) => v.whenLayersReady());
}

// Go to `place` (unless it is the current view) and click there.
async function query(page, { lat, lon, zoom, at }) {
  if (lat !== undefined) {
    await viewer(page).evaluate(
      (v, { lat, lon, zoom }) =>
        new Promise((resolve) => {
          v.addEventListener('map-moveend', () => resolve(), { once: true });
          v.zoomTo(lat, lon, zoom);
        }),
      { lat, lon, zoom }
    );
  }
  await viewer(page).click(at ? { position: at } : {});
}

// Wait for the popup to show result `n` of `total`, reading `text`.
async function expectResult(page, n, total, text) {
  const count = dialog(page).locator('.mapml-feature-count');
  const body = popups(page).locator('iframe').contentFrame().locator('body');
  await expect(count).toHaveText(`${n}/${total}`, { useInnerText: true });
  await expect(body).toHaveText(text, { useInnerText: true });
}

// Wait for the popup to show `expected`, one result per page, paging through
// them with Next Feature.
async function expectResults(page, expected) {
  for (let i = 0; i < expected.length; i++) {
    if (i > 0) await clickWhenStill(dialog(page).getByTitle('Next Feature'));
    await expectResult(page, i + 1, expected.length, expected[i]);
  }
}

// The query links fetched, by their markers.
const fetched = (requests) =>
  LINKS.filter((link) => requests.count(new RegExp(`extent=${link}&`)) > 0);

for (const [projection, places] of Object.entries(PROJECTIONS)) {
  test.describe(
    `Multiple Extent Query Tests (${projection})`,
    { tag: `@${projection}` },
    () => {
      requires(test, projection);

      test.beforeEach(async ({ page }) => {
        await open(page, places.file);
      });

      test('Query on overlapping extents returns features from both extents', async ({
        page
      }) => {
        const requests = trackRequests(page, QUERIES);
        await query(page, places.overlap);
        await expectResults(page, [...RESULTS, ...RESULTS]);
        expect(fetched(requests)).toEqual(['col3row3-1', 'col3row3-2']);
      });

      test('Querying overlapping extents, user is able to navigate into second set of query results and back using popup controls', async ({
        page
      }) => {
        await query(page, places.overlap);
        await expectResult(page, 1, 12, RESULTS[0]);
        for (let i = 0; i < 6; i++) {
          await clickWhenStill(dialog(page).getByTitle('Next Feature'));
        }
        await expectResult(page, 7, 12, 'Alabama');
        await clickWhenStill(dialog(page).getByTitle('Previous Feature'));
        await expectResult(page, 6, 12, 'No Geometry');
      });

      test('Turning layer off then on restores query links', async ({
        page
      }) => {
        const requests = trackRequests(page, QUERIES);
        const layerBox = viewer(page)
          .getByTestId('layer-control')
          .getByRole('checkbox', { name: LAYER, exact: true });
        await viewer(page).getByTestId('layer-control').hover();
        await layerBox.click();
        await expect(layerBox).not.toBeChecked();

        await query(page, places.overlap);
        // a query would have been fetched by now
        await page.waitForTimeout(1000);
        expect(requests.urls).toEqual([]);
        await expect(popups(page)).toHaveCount(0);

        await viewer(page).getByTestId('layer-control').hover();
        await layerBox.click();
        await expect(layerBox).toBeChecked();
        await query(page, {});
        await expectResults(page, [...RESULTS, ...RESULTS]);
      });

      test('Only features from one extent are returned for queries inside its (non overlapping) bounds', async ({
        page
      }) => {
        const requests = trackRequests(page, QUERIES);
        await query(page, places.inside);
        await expectResults(page, RESULTS);
        expect(fetched(requests)).toEqual(['col4row3']);
      });

      test('Popup comes up when non overlapping bounds clicked', async ({
        page
      }) => {
        const requests = trackRequests(page, QUERIES);
        await query(page, places.centred);
        await expectResults(page, RESULTS);
        expect(fetched(requests)).toEqual(['col4row3']);
      });

      for (const [side, place] of Object.entries(places.outside)) {
        test(`No features returned when queried outside of bounds of all extents (${side})`, async ({
          page
        }) => {
          const requests = trackRequests(page, QUERIES);
          await query(page, place);
          // a query would have been fetched by now
          await page.waitForTimeout(1000);
          expect(requests.urls).toEqual([]);
          await expect(popups(page)).toHaveCount(0);
        });
      }
    }
  );
}
