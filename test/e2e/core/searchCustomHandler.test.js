// Converted for all implementations (mapml-test docs/PLAN.md). Upstream:
// MapML.js test/e2e/core/searchCustomHandler.test.js. Upstream ran in one
// persistent context where each test went on from the panel state the
// previous one left, slept for the debounce and panel transitions, and read
// the map centre from Leaflet (viewer._map). Here each test loads its own page
// (D4) and waits for what it needs, finds the control through the contract
// (CONTRACT.md, "Search control"), and reads the map's view from the viewer's
// lat, lon and zoom; in CBMTILE on upstream's fixture and again in OSMTILE
// (D3) on searchCustomHandlerOSMTILE.html. Added: a suggestion's value is
// searched for without moving the map, Escape from a result returns to the
// input, and (moved in from MapML-MapLibre tests/search-control.spec.ts) an
// item with a point and no bbox centres the map on it at zoom 14.
import { test, expect } from '@playwright/test';
import { requires } from '../../helpers/capabilities.js';
import {
  countRequests,
  expectCentredOn,
  expectFittedTo,
  expectSearchEnabled,
  openSearchPage,
  openSearchPanel,
  searchInput,
  searchResults,
  viewOf
} from '../../helpers/search.js';

const PROJECTIONS = {
  CBMTILE: 'searchCustomHandler.html',
  OSMTILE: 'searchCustomHandlerOSMTILE.html'
};

// test/server.js: /geonames/suggestions and /geonames/search.
const SUGGESTIONS = ['Ottawa', 'Arctic Ocean', 'Atlantic Ocean'];
const OTTAWA_BBOX = [-76.3631149, 44.9445516, -75.2324963, 45.544859];
const START_ZOOM = 5;

async function suggest(page) {
  await openSearchPanel(page);
  await searchInput(page).fill('Ottawa');
  await expect(searchResults(page)).toHaveText(SUGGESTIONS);
}

async function search(page) {
  await openSearchPanel(page);
  await searchInput(page).fill('Ottawa');
  await searchInput(page).press('Enter');
  await expect(searchResults(page)).toHaveText(['Ottawa']);
}

for (const [projection, file] of Object.entries(PROJECTIONS)) {
  test.describe(
    `Search custom handler tests (${projection})`,
    { tag: `@${projection}` },
    () => {
      requires(test, projection);

      test.beforeEach(async ({ page }) => {
        await openSearchPage(page, file);
      });

      test('Search button is enabled when layer has search link', async ({
        page
      }) => {
        await expectSearchEnabled(page);
      });

      test('Custom suggestions handler renders geonames item names', async ({
        page
      }) => {
        await suggest(page);
      });

      test('Default suggestions handler does NOT run', async ({ page }) => {
        await suggest(page);
        // The default handler can't read geonames items; had it run after
        // the custom one, the list would be empty.
        await page.waitForTimeout(300);
        await expect(searchResults(page)).toHaveText(SUGGESTIONS);
        // None should contain comma-separated address (default handler pattern)
        for (const text of await searchResults(page).allTextContents()) {
          expect(text).not.toContain(',');
        }
      });

      test('Clicking a suggestion triggers a search (not direct navigation)', async ({
        page
      }) => {
        const searches = countRequests(page, '/geonames/search');
        await suggest(page);
        const before = await viewOf(page);
        // Ottawa (first result) has a `value`, so it re-searches
        await searchResults(page).first().click();
        // The search handler renders results without `value`, so these are
        // navigable results (search endpoint returns 1 result: "Ottawa")
        await expect(searchResults(page)).toHaveText(['Ottawa']);
        await expect(searchInput(page)).toHaveValue('Ottawa');
        expect(searches).toHaveLength(1);
        expect(searches[0]).toContain('q=Ottawa');
        expect(await viewOf(page)).toEqual(before);
      });

      test('Custom search handler renders geonames items on Enter', async ({
        page
      }) => {
        await search(page);
      });

      test('Clicking a search result moves the map', async ({ page }) => {
        await search(page);
        await searchResults(page).first().click();
        // Ottawa bbox center is roughly (45.24, -75.8)
        await expectFittedTo(page, OTTAWA_BBOX, START_ZOOM);
      });

      test('Clicking an item with a point and no bbox centres the map on it at zoom 14', async ({
        page
      }) => {
        // Runs after the fixture's handler, so its items win.
        await page.evaluate(() =>
          document
            .querySelector('[data-testid=viewer]')
            .addEventListener('mapsearch', (e) =>
              e.detail.setResults([{ text: 'Point', lat: 45.5, lng: -75.5 }])
            )
        );
        await openSearchPanel(page);
        await searchInput(page).fill('Ottawa');
        await searchInput(page).press('Enter');
        await expect(searchResults(page)).toHaveText(['Point']);
        await searchResults(page).first().click();
        await expectCentredOn(page, { lat: 45.5, lon: -75.5 }, 14);
      });

      test('Arrow keys navigate between results in the dropdown', async ({
        page
      }) => {
        await suggest(page);
        const result = (i) => searchResults(page).nth(i);

        // ArrowDown from input → first result
        await searchInput(page).press('ArrowDown');
        await expect(result(0)).toBeFocused();

        // ArrowDown → second result
        await page.keyboard.press('ArrowDown');
        await expect(result(1)).toBeFocused();

        // ArrowDown → third result
        await page.keyboard.press('ArrowDown');
        await expect(result(2)).toBeFocused();

        // ArrowDown at end → stays on last result (no wrap)
        await page.keyboard.press('ArrowDown');
        await expect(result(2)).toBeFocused();

        // ArrowUp → back to second
        await page.keyboard.press('ArrowUp');
        await expect(result(1)).toBeFocused();

        // ArrowUp → back to first
        await page.keyboard.press('ArrowUp');
        await expect(result(0)).toBeFocused();

        // ArrowUp from first result → focus returns to input
        await page.keyboard.press('ArrowUp');
        await expect(searchInput(page)).toBeFocused();

        // Escape from a result → focus returns to input, results kept
        await searchInput(page).press('ArrowDown');
        await page.keyboard.press('ArrowDown');
        await expect(result(1)).toBeFocused();
        await page.keyboard.press('Escape');
        await expect(searchInput(page)).toBeFocused();
        await expect(searchResults(page)).toHaveText(SUGGESTIONS);
      });
    }
  );
}
