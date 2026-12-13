// Converted for all implementations (mapml-test docs/PLAN.md). Upstream:
// MapML.js test/e2e/core/searchI18n.test.js. Upstream ran in one persistent
// context where each test went on from the panel state the previous one
// left, slept for the debounce and panel transitions, and read the map centre
// from Leaflet (viewer._map). Here each test loads its own page (D4) and
// waits for what it needs, finds the control through the contract
// (CONTRACT.md, "Search control"), and reads the map's view from the viewer's
// lat, lon and zoom. OSMTILE only, as upstream: Tokyo is far outside
// CBMTILE's area, and the other core/search* specs run in CBMTILE too.
// Added (moved in from MapML-MapLibre tests/search-control.spec.ts): an IME
// composition fetches no suggestions until it ends.
import { test, expect } from '@playwright/test';
import { requires } from '../../helpers/capabilities.js';
import {
  countRequests,
  expectFittedTo,
  openSearchPage,
  openSearchPanel,
  searchInput,
  searchResults
} from '../../helpers/search.js';

// test/server.js: /search/ja/suggestions and /search/ja/results.
const SUGGESTIONS = [
  '東京都, 日本',
  '東京タワー, 東京都, 日本',
  '東京駅, 東京都, 日本'
];
const TOKYO_BBOX = [138.9428, 35.5187, 139.9219, 35.8984];
const START_ZOOM = 5;

test.describe('Search i18n tests (Japanese)', { tag: '@OSMTILE' }, () => {
  requires(test, 'OSMTILE');

  test.beforeEach(async ({ page }) => {
    await openSearchPage(page, 'searchI18n.html');
    await openSearchPanel(page);
  });

  test('Japanese query in suggestions displays CJK results', async ({
    page
  }) => {
    // Type Japanese characters directly (simulates committed IME input)
    await searchInput(page).fill('東京');
    await expect(searchResults(page)).toHaveText(SUGGESTIONS);
  });

  test('Japanese query via Enter performs search', async ({ page }) => {
    await searchInput(page).fill('東京');
    await searchInput(page).press('Enter');
    await expect(searchResults(page)).toHaveText(['東京都, 日本']);
  });

  test('Clicking Japanese result moves map to correct location', async ({
    page
  }) => {
    const searches = countRequests(page, '/search/ja/results');
    await searchInput(page).fill('東京');
    await searchInput(page).press('Enter');
    await expect(searchResults(page)).toHaveText(['東京都, 日本']);
    await searchResults(page).first().click();
    // the result's name is searched for
    await expect(searchInput(page)).toHaveValue('東京都, 日本');
    await expect.poll(() => searches.length).toBe(2);
    expect(searches[1]).toContain('q=' + encodeURIComponent('東京都, 日本'));
    // Tokyo bbox center is roughly (35.7, 139.4)
    await expectFittedTo(page, TOKYO_BBOX, START_ZOOM);
  });

  test('Search query is properly URL-encoded for non-Latin characters', async ({
    page
  }) => {
    const suggestions = countRequests(page, '/search/ja/suggestions');
    await searchInput(page).fill('東京');
    await expect(searchResults(page)).toHaveCount(3);
    // The query should be percent-encoded
    expect(suggestions).toHaveLength(1);
    expect(suggestions[0]).toContain('q=' + encodeURIComponent('東京'));
  });

  test('An IME composition fetches no suggestions until it ends', async ({
    page
  }) => {
    const suggestions = countRequests(page, '/search/ja/suggestions');
    await searchInput(page).evaluate((input) => {
      input.dispatchEvent(new CompositionEvent('compositionstart'));
      input.value = 'とうきょう';
      input.dispatchEvent(
        new InputEvent('input', { data: 'とうきょう', isComposing: true })
      );
    });
    // Past the debounce: nothing fetched while composing
    await page.waitForTimeout(500);
    expect(suggestions).toHaveLength(0);
    await expect(searchResults(page)).toHaveCount(0);
    await searchInput(page).evaluate((input) => {
      input.value = '東京';
      input.dispatchEvent(
        new CompositionEvent('compositionend', { data: '東京' })
      );
    });
    await expect(searchResults(page)).toHaveText(SUGGESTIONS);
    expect(suggestions).toHaveLength(1);
    expect(suggestions[0]).toContain('q=' + encodeURIComponent('東京'));
  });
});
