// Converted for all implementations (mapml-test docs/PLAN.md). Upstream:
// MapML.js test/e2e/layers/queryableMapExtent.test.js.
//
// A remote <map-layer src> whose fetched document holds the layer's only
// <map-extent>, with a <map-link rel="query"> in it: a click on the map
// queries it (CONTRACT.md, "Queries") and opens the popup, with its "Zoom to
// here" link (CONTRACT.md, "Feature popups"), without errors.
//
// Upstream (quarantined here as queryableMapExtent-leaflet.test.js) counted
// the children of Leaflet's popup pane and found the zoom link by MapML.js's
// class, in one page of a persistent context. Here each test loads its own
// page (D4) and counts the visible popups; it also reads the first result
// and the number of results from the popup, so the popup is known to hold
// the response of the remote document's query link. It runs in OSMTILE on
// upstream's fixture and in CBMTILE (D3) on a counterpart,
// queryableMapExtentCBMTILE.html, whose document differs only in projection.
import { test, expect } from '@playwright/test';
import { requires } from '../../helpers/capabilities.js';
import { trackRequests } from '../../helpers/render.js';

const PROJECTIONS = {
  OSMTILE: 'queryableMapExtent.html',
  CBMTILE: 'queryableMapExtentCBMTILE.html'
};

const viewer = (page) => page.locator('mapml-viewer');
const popups = (page) =>
  viewer(page).locator('.mapml-popup-content').filter({ visible: true });
const dialog = (page) => viewer(page).getByRole('dialog');

for (const [projection, file] of Object.entries(PROJECTIONS)) {
  test.describe(
    `Playwright Remote MapML with <map-extent> Tests (${projection})`,
    { tag: `@${projection}` },
    () => {
      requires(test, projection);

      test.beforeEach(async ({ page }) => {
        await page.goto(file, { waitUntil: 'networkidle' });
        await page.waitForLoadState('load');
        await viewer(page).evaluate((v) => v.whenLayersReady());
      });

      test('Query remote MapML document', async ({ page }) => {
        const errors = [];
        page.on('pageerror', (err) => errors.push(err.message));
        const requests = trackRequests(page, /\/data\/query\/us_map_query/);

        await viewer(page).click();

        await expect(popups(page)).toHaveCount(1);
        await expect(dialog(page).locator('.mapml-feature-count')).toHaveText(
          '1/6',
          { useInnerText: true }
        );
        await expect(
          popups(page).locator('iframe').contentFrame().locator('body')
        ).toHaveText('Alabama', { useInnerText: true });
        await expect(
          dialog(page).getByRole('link', { name: 'Zoom to here' })
        ).toBeVisible();
        expect(requests.count(/us_map_query/)).toBe(1);
        expect(errors).toEqual([]);
      });
    }
  );
}
