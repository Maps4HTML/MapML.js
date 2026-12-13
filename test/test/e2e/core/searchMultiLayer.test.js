// Converted for all implementations (mapml-test docs/PLAN.md). Upstream:
// MapML.js test/e2e/core/searchMultiLayer.test.js. Upstream ran in one
// persistent context where each test went on from the panel state the
// previous one left (closing it by editing the panel's classes), slept for
// the debounce and panel transitions, and its fixture's handlers rendered
// into Leaflet's container and moved the map with Leaflet (viewer._map).
// Here each test loads its own page (D4) and waits for what it needs; the
// fixture's handlers render into the control's results list in the viewer's
// shadow root and move the map with the viewer's zoomTo() (CONTRACT.md,
// "Search control"). In CBMTILE on upstream's fixture and again in OSMTILE
// (D3) on searchMultiLayerOSMTILE.html.
import { test, expect } from '@playwright/test';
import { requires } from '../../helpers/capabilities.js';
import {
  openSearchPage,
  openSearchPanel,
  searchInput,
  searchResults
} from '../../helpers/search.js';

const PROJECTIONS = {
  CBMTILE: 'searchMultiLayer.html',
  OSMTILE: 'searchMultiLayerOSMTILE.html'
};

const layersOf = (page) =>
  searchResults(page).evaluateAll((btns) => btns.map((b) => b.dataset.layer));

for (const [projection, file] of Object.entries(PROJECTIONS)) {
  test.describe(
    `Search multi-layer tests (${projection})`,
    { tag: `@${projection}` },
    () => {
      requires(test, projection);

      test.beforeEach(async ({ page }) => {
        await openSearchPage(page, file);
        await openSearchPanel(page);
      });

      async function suggest(page) {
        await searchInput(page).fill('test');
        // Layer 1 returns 3 items (Ottawa, Arctic Ocean, Atlantic Ocean)
        // Layer 2 returns 2 items (Toronto, Montreal)
        await expect(searchResults(page)).toHaveText([
          'Ottawa',
          'Arctic Ocean',
          'Atlantic Ocean',
          'Toronto',
          'Montreal'
        ]);
      }

      async function search(page) {
        await searchInput(page).fill('search-multi');
        await searchInput(page).press('Enter');
        await expect(searchResults(page)).toHaveText(['Ottawa', 'Toronto']);
      }

      test('Suggestions aggregate results from both layers', async ({
        page
      }) => {
        await suggest(page);
      });

      test('Suggestion results carry correct layer attribution', async ({
        page
      }) => {
        await suggest(page);
        // First 3 from layer 1, last 2 from layer 2
        expect(await layersOf(page)).toEqual([
          'Geonames Layer 1',
          'Geonames Layer 1',
          'Geonames Layer 1',
          'Geonames Layer 2',
          'Geonames Layer 2'
        ]);
      });

      test('Event detail responses array has entries from each layer', async ({
        page
      }) => {
        await page.evaluate(() => {
          const viewer = document.querySelector('[data-testid=viewer]');
          viewer.addEventListener(
            'mapsuggestions',
            (e) => {
              window.responseLayers = e.detail.responses.map((r) =>
                r.layer.getAttribute('label')
              );
            },
            { once: true }
          );
        });
        await searchInput(page).fill('multi');
        await expect
          .poll(() => page.evaluate(() => window.responseLayers))
          .toEqual(['Geonames Layer 1', 'Geonames Layer 2']);
      });

      test('Search (Enter) aggregates results from both layers', async ({
        page
      }) => {
        await search(page);
      });

      test('Search results carry correct layer attribution', async ({
        page
      }) => {
        await search(page);
        expect(await layersOf(page)).toEqual([
          'Geonames Layer 1',
          'Geonames Layer 2'
        ]);
      });

      test('Unchecking a layer excludes it from results', async ({ page }) => {
        await suggest(page);
        // Uncheck layer 2
        await page.evaluate(() =>
          document
            .querySelector('[data-testid=layer2]')
            .removeAttribute('checked')
        );
        // Clear and re-type to trigger new suggestions
        await searchInput(page).fill('');
        await searchInput(page).fill('filtered');
        // Only layer 1 results (Ottawa, Arctic Ocean, Atlantic Ocean)
        await expect(searchResults(page)).toHaveText([
          'Ottawa',
          'Arctic Ocean',
          'Atlantic Ocean'
        ]);
        expect(await layersOf(page)).toEqual([
          'Geonames Layer 1',
          'Geonames Layer 1',
          'Geonames Layer 1'
        ]);
      });
    }
  );
}
