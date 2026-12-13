// Converted for all implementations (mapml-test docs/PLAN.md). Upstream:
// MapML.js test/e2e/core/searchDefault.test.js. Upstream ran in one
// persistent context where each test went on from the panel state the
// previous one left, slept for the debounce and panel transitions, and read
// the map centre from Leaflet (viewer._map). Here each test loads its own page
// (D4) and waits for what it needs, finds the control through the contract
// (CONTRACT.md, "Search control"), and reads the map's view from the viewer's
// lat, lon and zoom; in CBMTILE on upstream's fixture and again in OSMTILE
// (D3) on searchDefaultOSMTILE.html. Added (moved in from MapML-MapLibre
// tests/search-control.spec.ts and MapML-OpenLayers test/search.test.js): the
// control's names, opening and closing (button, Escape), suggestions'
// debounce and minimum length, Enter overriding pending suggestions, two
// layers' results in one list, a point result's zoom, listeners that don't
// cancel, and the control's place in the top-left column.
import { test, expect } from '@playwright/test';
import { requires } from '../../helpers/capabilities.js';
import {
  countRequests,
  expectCentredOn,
  expectFittedTo,
  expectPanelClosed,
  expectSearchEnabled,
  openSearchPage,
  openSearchPanel,
  searchButton,
  searchClose,
  searchInput,
  searchPanel,
  searchResults,
  viewOf
} from '../../helpers/search.js';

const PROJECTIONS = {
  CBMTILE: 'searchDefault.html',
  OSMTILE: 'searchDefaultOSMTILE.html'
};

// test/server.js: /search/suggestions and /search/results.
const SUGGESTIONS = [
  'Ottawa, Ontario, Canada',
  'Ottawa River, Canada',
  'Gatineau, Quebec, Canada'
];
const OTTAWA_BBOX = [-75.9, 45.2, -75.4, 45.6];
const START_ZOOM = 5;

// Type a query and wait for its suggestions.
async function suggest(page, query = 'Ottawa') {
  await searchInput(page).fill(query);
  await expect(searchResults(page)).toHaveText(SUGGESTIONS);
}

for (const [projection, file] of Object.entries(PROJECTIONS)) {
  test.describe(
    `Search default handler tests (${projection})`,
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

      test('The control is named Search, and its close button Close search', async ({
        page
      }) => {
        await expect(searchButton(page)).toHaveAttribute('title', 'Search');
        await expect(searchButton(page)).toHaveAccessibleName('Search');
        await openSearchPanel(page);
        await expect(searchInput(page)).toHaveAccessibleName('Search');
        await expect(searchInput(page)).toHaveAttribute(
          'placeholder',
          'Search\u2026'
        );
        await expect(searchClose(page)).toHaveAttribute(
          'title',
          'Close search'
        );
        await expect(searchClose(page)).toHaveAccessibleName('Close search');
      });

      test('The search control sits between zoom and reload in the top left', async ({
        page
      }) => {
        const top = async (testid) =>
          (await page.getByTestId(testid).boundingBox()).y;
        const bottom = async (testid) => {
          const box = await page.getByTestId(testid).boundingBox();
          return box.y + box.height;
        };
        const zoomTop = await top('zoom-control');
        expect(await top('search-control')).toBeGreaterThanOrEqual(
          await bottom('zoom-control')
        );
        expect(await top('reload-control')).toBeGreaterThanOrEqual(
          await bottom('search-control')
        );
        expect(await top('fullscreen-control')).toBeGreaterThanOrEqual(
          await bottom('reload-control')
        );
        // Without the zoom control, search takes its place at the top.
        await page.evaluate(() =>
          document
            .querySelector('mapml-viewer')
            .setAttribute('controlslist', 'search nozoom')
        );
        await expect(page.getByTestId('zoom-control')).toBeHidden();
        await expect.poll(() => top('search-control')).toBe(zoomTop);
        expect(await top('reload-control')).toBeGreaterThanOrEqual(
          await bottom('search-control')
        );
      });

      test('The button opens the panel; the close button closes it and refocuses the button', async ({
        page
      }) => {
        await expectPanelClosed(page);
        await openSearchPanel(page);
        await searchClose(page).click();
        await expectPanelClosed(page);
        await expect(searchButton(page)).toBeFocused();
      });

      test('Escape clears the input, then closes the panel', async ({
        page
      }) => {
        await openSearchPanel(page);
        await suggest(page);
        await searchInput(page).press('Escape');
        await expect(searchInput(page)).toHaveValue('');
        await expect(searchResults(page)).toHaveCount(0);
        await expect(searchPanel(page)).toHaveClass(/mapml-search-panel-open/);
        await searchInput(page).press('Escape');
        await expectPanelClosed(page);
        await expect(searchButton(page)).toBeFocused();
      });

      test('Typing in search input fetches suggestions after debounce', async ({
        page
      }) => {
        const suggestions = countRequests(page, '/search/suggestions');
        const searches = countRequests(page, '/search/results');
        const before = await viewOf(page);
        await openSearchPanel(page);
        // Six keystrokes, all inside the debounce
        await searchInput(page).evaluate((input) => {
          for (const c of 'Ottawa') {
            input.value += c;
            input.dispatchEvent(new Event('input', { bubbles: true }));
          }
        });
        await expect(searchResults(page)).toHaveCount(3);
        // One request for the whole word, from the suggestions link.
        expect(suggestions).toHaveLength(1);
        expect(suggestions[0]).toContain('q=Ottawa');
        expect(searches).toHaveLength(0);
        // Suggestions don't move the map.
        expect(await viewOf(page)).toEqual(before);
      });

      test('Suggestion results display correct text', async ({ page }) => {
        await openSearchPanel(page);
        await suggest(page);
      });

      test('A query shorter than two characters clears the results without fetching', async ({
        page
      }) => {
        const suggestions = countRequests(page, '/search/suggestions');
        await openSearchPanel(page);
        await suggest(page);
        await searchInput(page).fill('O');
        await expect(searchResults(page)).toHaveCount(0);
        // Past the debounce, still no new request.
        await page.waitForTimeout(500);
        expect(suggestions).toHaveLength(1);
      });

      test('Clicking a suggestion result triggers search and navigates', async ({
        page
      }) => {
        const searches = countRequests(page, '/search/results');
        await openSearchPanel(page);
        await suggest(page);
        // the first suggestion, Ottawa, has a bbox
        await searchResults(page).first().click();
        // Selecting a suggestion searches for it, keeping the panel open
        await expect(searchInput(page)).toHaveValue('Ottawa, Ontario, Canada');
        await expect(searchResults(page)).toHaveText([
          'Ottawa, Ontario, Canada'
        ]);
        await expect(searchPanel(page)).toHaveClass(/mapml-search-panel-open/);
        expect(searches).toHaveLength(1);
        expect(searches[0]).toContain(
          'q=' + encodeURIComponent('Ottawa, Ontario, Canada')
        );
        // and the map is fitted to the first result's bbox
        await expectFittedTo(page, OTTAWA_BBOX, START_ZOOM);
      });

      test('Pressing Enter in input performs search', async ({ page }) => {
        await openSearchPanel(page);
        await searchInput(page).fill('Ottawa');
        await searchInput(page).press('Enter');
        await expect(searchResults(page)).toHaveText([
          'Ottawa, Ontario, Canada'
        ]);
        await expectFittedTo(page, OTTAWA_BBOX, START_ZOOM);
        // focus stays in the input, to refine the search
        await expect(searchInput(page)).toBeFocused();
      });

      test('Enter right after typing searches instead of suggesting', async ({
        page
      }) => {
        // Hold any suggestions request until the search is done
        let release;
        const held = new Promise((resolve) => (release = resolve));
        await page.route('**/search/suggestions**', async (route) => {
          await held;
          await route.fallback();
        });
        await openSearchPanel(page);
        await searchInput(page).pressSequentially('Ottawa');
        await searchInput(page).press('Enter');
        await expect(searchResults(page)).toHaveText([
          'Ottawa, Ontario, Canada'
        ]);
        release();
        // The pending suggestions don't come in afterwards.
        await page.waitForTimeout(600);
        await expect(searchResults(page)).toHaveText([
          'Ottawa, Ontario, Canada'
        ]);
      });

      test("The default handler lists every checked layer's results, in layer order", async ({
        page
      }) => {
        // A second layer whose search link answers with Tokyo
        await page.evaluate(() => {
          const layer = document.createElement('map-layer');
          layer.setAttribute('label', 'Second search layer');
          layer.setAttribute('checked', '');
          const link = document.createElement('map-link');
          link.setAttribute('rel', 'search');
          link.setAttribute('tref', '/search/ja/results?q={searchTerms}');
          layer.appendChild(link);
          document.querySelector('[data-testid=viewer]').appendChild(layer);
        });
        await openSearchPanel(page);
        await searchInput(page).fill('Ottawa');
        await searchInput(page).press('Enter');
        await expect(searchResults(page)).toHaveText([
          'Ottawa, Ontario, Canada',
          '東京都, 日本'
        ]);
        // the map goes to the first
        await expectFittedTo(page, OTTAWA_BBOX, START_ZOOM);
      });

      test('A result without a bbox centres the map on its point at zoom 14', async ({
        page
      }) => {
        await page.route('**/search/results**', (route) =>
          route.fulfill({
            contentType: 'application/json',
            body: JSON.stringify({
              type: 'FeatureCollection',
              features: [
                {
                  type: 'Feature',
                  properties: { name: 'Ottawa River', country: 'Canada' },
                  geometry: { type: 'Point', coordinates: [-75.5, 45.5] }
                }
              ]
            })
          })
        );
        await openSearchPanel(page);
        await searchInput(page).fill('Ottawa River');
        await searchInput(page).press('Enter');
        // name and context, as MapML.js formats a result without display_name
        await expect(searchResults(page)).toHaveText(['Ottawa River, Canada']);
        await expectCentredOn(page, { lat: 45.5, lon: -75.5 }, 14);
      });

      test('mapsuggestions event is cancelable', async ({ page }) => {
        await page.evaluate(() => {
          const viewer = document.querySelector('[data-testid=viewer]');
          viewer.addEventListener('mapsuggestions', (e) => {
            e.preventDefault();
            window.suggestionsEvent = {
              query: e.detail.query,
              layers: e.detail.responses.map((r) => r.layer.dataset.testid),
              links: e.detail.responses.map((r) => r.link.getAttribute('rel')),
              features: e.detail.responses.map((r) => r.data.features.length)
            };
          });
        });
        await openSearchPanel(page);
        await searchInput(page).fill('test');
        await expect
          .poll(() => page.evaluate(() => window.suggestionsEvent))
          .toEqual({
            query: 'test',
            layers: ['search-layer'],
            links: ['suggestions'],
            features: [3]
          });
        // No results rendered (default was prevented, panel was freshly opened)
        await page.waitForTimeout(300);
        await expect(searchResults(page)).toHaveCount(0);
      });

      test('mapsearch event is cancelable', async ({ page }) => {
        await page.evaluate(() => {
          const viewer = document.querySelector('[data-testid=viewer]');
          viewer.addEventListener('mapsearch', (e) => {
            e.preventDefault();
            window.searchEvent = {
              query: e.detail.query,
              links: e.detail.responses.map((r) => r.link.getAttribute('rel'))
            };
          });
        });
        const before = await viewOf(page);
        await openSearchPanel(page);
        await searchInput(page).fill('Cancel me');
        await searchInput(page).press('Enter');
        await expect
          .poll(() => page.evaluate(() => window.searchEvent))
          .toEqual({ query: 'Cancel me', links: ['search'] });
        // No search results rendered, and no move (default was prevented)
        await page.waitForTimeout(300);
        await expect(searchResults(page)).toHaveCount(0);
        expect(await viewOf(page)).toEqual(before);
      });

      test('Listeners that do not cancel leave the default handler to run', async ({
        page
      }) => {
        await page.evaluate(() => {
          const viewer = document.querySelector('[data-testid=viewer]');
          window.heard = [];
          for (const type of ['mapsuggestions', 'mapsearch']) {
            viewer.addEventListener(type, (e) => window.heard.push(e.type));
          }
        });
        await openSearchPanel(page);
        await suggest(page);
        await searchInput(page).press('Enter');
        await expect(searchResults(page)).toHaveText([
          'Ottawa, Ontario, Canada'
        ]);
        await expectFittedTo(page, OTTAWA_BBOX, START_ZOOM);
        expect(await page.evaluate(() => window.heard)).toEqual([
          'mapsuggestions',
          'mapsearch'
        ]);
      });

      test('Closing panel clears pending operations', async ({ page }) => {
        const suggestions = countRequests(page, '/search/suggestions');
        await openSearchPanel(page);
        // Type and close at once, well inside the debounce
        await searchInput(page).evaluate((input) => {
          input.value = 'Ottawa';
          input.dispatchEvent(new Event('input', { bubbles: true }));
          input.getRootNode().querySelector('.mapml-search-close').click();
        });
        // Panel should be hidden after transition
        await expectPanelClosed(page);
        // and the debounced suggestions are never fetched
        await page.waitForTimeout(500);
        expect(suggestions).toHaveLength(0);
        // reopening starts empty
        await openSearchPanel(page);
        await expect(searchInput(page)).toHaveValue('');
        await expect(searchResults(page)).toHaveCount(0);
      });

      test('Closing the panel drops suggestions still in flight', async ({
        page
      }) => {
        let release;
        const held = new Promise((resolve) => (release = resolve));
        await page.route('**/search/suggestions**', async (route) => {
          await held;
          await route.fallback();
        });
        await page.evaluate(() => {
          window.heard = 0;
          document
            .querySelector('[data-testid=viewer]')
            .addEventListener('mapsuggestions', () => window.heard++);
        });
        const requested = page.waitForRequest('**/search/suggestions**');
        await openSearchPanel(page);
        await searchInput(page).fill('Ottawa');
        await requested;
        await searchClose(page).click();
        await expectPanelClosed(page);
        release();
        await page.waitForTimeout(500);
        expect(await page.evaluate(() => window.heard)).toBe(0);
      });
    }
  );
}
