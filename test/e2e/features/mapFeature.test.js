// Converted for all implementations (mapml-test docs/PLAN.md). Upstream:
// MapML.js test/e2e/features/mapFeature.test.js.
//
// Clicking a linked feature follows its link to a place; clicking a feature
// opens its popup, whose "Zoom to here" link calls the feature's zoomTo()
// (docs/CONTRACT.md, "Feature popups", "Feature elements"). Upstream clicked
// MapML.js's SVG paths, in one persistent context, and only created (never
// awaited) the locator of the popup's heading. Here the test loads its own
// page (D4), in OSMTILE on upstream's fixture and in CBMTILE on a
// counterpart (D3); the pointer clicks a feature at its focus stop, which is
// located on it (CONTRACT.md, "Feature focus stops"; force, since on the
// canvas renderers the map, not the stop, takes the click), and the popup is
// checked to open and close.
import { test, expect } from '@playwright/test';
import { requires } from '../../helpers/capabilities.js';

// The fixture, the zoom of the polygon's link, and the min zoom of the
// points' layer (deeper in CBMTILE, where the points are otherwise drawn on
// top of each other).
const PROJECTIONS = {
  OSMTILE: { file: 'features/mapFeature.html', link: 15, pointsMin: 14 },
  CBMTILE: { file: 'features/mapFeatureCBMTILE.html', link: 18, pointsMin: 17 }
};

// Point 1's coordinates.
const POINT_1 = { lon: -75.6978285, lat: 45.4202251 };

const popups = (page) =>
  page.locator('.mapml-popup-content').filter({ visible: true });

// The viewer's centre and zoom, once it is at `zoom` with its centre within
// 5e-6 degrees of `lat`, `lon`.
const expectView = (viewer, { lat, lon, zoom }) =>
  expect
    .poll(() =>
      viewer.evaluate((v) => ({ lat: +v.lat, lon: +v.lon, zoom: +v.zoom }))
    )
    .toEqual({
      lat: expect.closeTo(lat, 5),
      lon: expect.closeTo(lon, 5),
      zoom
    });

for (const [projection, { file, link, pointsMin }] of Object.entries(
  PROJECTIONS
)) {
  test.describe(
    `Playwright map-feature tests (${projection})`,
    { tag: `@${projection}` },
    () => {
      test.beforeEach(async ({ page }) => {
        requires(test, projection);
        await page.goto(file, { waitUntil: 'networkidle' });
        await page.waitForLoadState('load');
        await page.getByTestId('viewer').evaluate((v) => v.whenLayersReady());
      });

      test('test', async ({ page }) => {
        const viewer = page.getByTestId('viewer');
        // expect the map to start at initial lat/lon/zoom
        await expect(viewer).toHaveJSProperty('lat', 45.4);
        await expect(viewer).toHaveJSProperty('lon', -75.7);
        await expect(viewer).toHaveJSProperty('zoom', 10);

        // click the polygon link to zoom
        await page.getByLabel('Click me!').click({ force: true });

        // traversing the link, expect the new map location to be centered
        // #15, -75.699, 45.420 (#18 in CBMTILE)
        await expectView(viewer, { lat: 45.42, lon: -75.699, zoom: link });

        // click the first point on the map
        await page
          .getByRole('button', { name: 'Point 1' })
          .click({ force: true });
        // expect the popup for Point 1 to have specific content
        await expect(popups(page)).toHaveCount(1);
        await expect(
          popups(page).getByRole('heading', { name: 'Point 1' })
        ).toBeVisible();
        // expect the popup to have a Zoom to here link
        await page.getByRole('link', { name: 'Zoom to here' }).click();

        // following it zooms to the map-feature: it has no zoom attribute,
        // so to the greatest zoom at which its extent (a tile centred on the
        // point) fits, kept within its layer's map-meta zoom min=14 (17 in
        // CBMTILE). Upstream asserted MapML.js's rounding of the point
        // (45.42022684737822, -75.6978309903406), the same place to within
        // 3e-6 degrees.
        await expectView(viewer, { ...POINT_1, zoom: pointsMin });
        await expect(popups(page)).toHaveCount(0);

        // click the first point on the map
        await page
          .getByRole('button', { name: 'Point 1' })
          .click({ force: true });
        // expect the popup for Point 1 to have specific content
        await expect(
          popups(page).getByRole('heading', { name: 'Point 1' })
        ).toBeVisible();
        // expect the popup to have a Zoom to here link
        await expect(
          page.getByRole('link', { name: 'Zoom to here' })
        ).toBeVisible();
        // close the popup
        await page.getByRole('button', { name: 'Close popup' }).click();
        await expect(popups(page)).toHaveCount(0);
      });
    }
  );
}
