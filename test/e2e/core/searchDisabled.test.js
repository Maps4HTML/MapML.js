// Converted for all implementations (mapml-test docs/PLAN.md). Upstream:
// MapML.js test/e2e/core/searchDisabled.test.js. Upstream ran in one
// persistent context where each test went on from the links and layer states
// the previous one left, and slept after each change. Here each test loads
// its own page (D4) and makes the changes it needs, waiting for the button's
// aria-disabled (CONTRACT.md, "Search control"); in CBMTILE on upstream's
// fixture and again in OSMTILE (D3) on searchDisabledOSMTILE.html, whose
// remote layer documents are the OSMTILE ones in data/tiles/osmtile. Added
// (moved in from MapML-MapLibre tests/search-control.spec.ts): a new checked
// layer with a search link enables the button, and an open panel closes when
// the button is disabled; added: a disabled button doesn't open the panel.
import { test } from '@playwright/test';
import { requires } from '../../helpers/capabilities.js';
import {
  expectPanelClosed,
  expectSearchEnabled,
  openSearchPage,
  openSearchPanel,
  searchButton
} from '../../helpers/search.js';

const PROJECTIONS = {
  CBMTILE: { file: 'searchDisabled.html', data: '' },
  OSMTILE: { file: 'searchDisabledOSMTILE.html', data: '/data/osmtile/' }
};

const addLocalSearchLink = (page) =>
  page.evaluate(() => {
    const layer = document.querySelector('[data-testid=local-layer]');
    const link = document.createElement('map-link');
    link.setAttribute('rel', 'search');
    link.dataset.testid = 'local-search-link';
    layer.appendChild(link);
  });

const setLocalChecked = (page, checked) =>
  page.evaluate((checked) => {
    const layer = document.querySelector('[data-testid=local-layer]');
    if (checked) layer.setAttribute('checked', '');
    else layer.removeAttribute('checked');
  }, checked);

const setRemoteSrc = (page, src) =>
  page.evaluate(async (src) => {
    const layer = document.querySelector('[data-testid=remote-layer]');
    layer.src = src;
    await layer.whenReady();
  }, src);

for (const [projection, { file, data }] of Object.entries(PROJECTIONS)) {
  test.describe(
    `Search button disabled state tests (${projection})`,
    { tag: `@${projection}` },
    () => {
      requires(test, projection);

      test.beforeEach(async ({ page }) => {
        await openSearchPage(page, file);
      });

      test('search button disabled when no layer has map-link rel=search', async ({
        page
      }) => {
        await expectSearchEnabled(page, false);
      });

      test('a disabled search button does not open the panel', async ({
        page
      }) => {
        await expectSearchEnabled(page, false);
        // force: Playwright won't click a button that is aria-disabled
        await searchButton(page).click({ force: true });
        await page.waitForTimeout(300);
        await expectPanelClosed(page);
      });

      test.describe('Local layer — dynamic add/remove', () => {
        test('search button enabled after adding map-link rel=search to local layer', async ({
          page
        }) => {
          await addLocalSearchLink(page);
          await expectSearchEnabled(page);
        });

        test('search button disabled after removing map-link rel=search from local layer', async ({
          page
        }) => {
          await addLocalSearchLink(page);
          await expectSearchEnabled(page);
          await page.evaluate(() =>
            document.querySelector('[data-testid=local-search-link]').remove()
          );
          await expectSearchEnabled(page, false);
        });

        test('search button enabled after adding a checked layer with map-link rel=search', async ({
          page
        }) => {
          await page.evaluate(() => {
            const layer = document.createElement('map-layer');
            layer.setAttribute('label', 'Late Layer');
            layer.setAttribute('checked', '');
            const link = document.createElement('map-link');
            link.setAttribute('rel', 'search');
            layer.appendChild(link);
            document.querySelector('[data-testid=viewer]').appendChild(layer);
          });
          await expectSearchEnabled(page);
        });

        test('an open panel closes when its last search link is removed', async ({
          page
        }) => {
          await addLocalSearchLink(page);
          await expectSearchEnabled(page);
          await openSearchPanel(page);
          await page.evaluate(() =>
            document.querySelector('[data-testid=local-search-link]').remove()
          );
          await expectSearchEnabled(page, false);
          await expectPanelClosed(page);
        });
      });

      test.describe('Layer checked/unchecked', () => {
        test('search button disabled when layer with search link is unchecked', async ({
          page
        }) => {
          await addLocalSearchLink(page);
          await expectSearchEnabled(page);
          await setLocalChecked(page, false);
          await expectSearchEnabled(page, false);
        });

        test('search button re-enabled when layer with search link is re-checked', async ({
          page
        }) => {
          await addLocalSearchLink(page);
          await setLocalChecked(page, false);
          await expectSearchEnabled(page, false);
          await setLocalChecked(page, true);
          await expectSearchEnabled(page);
        });
      });

      test.describe('Remote (src) layer', () => {
        test('search button enabled when remote layer has map-link rel=search', async ({
          page
        }) => {
          await setRemoteSrc(page, data + 'search-layer.mapml');
          await expectSearchEnabled(page);
        });

        test('search button disabled when remote layer without search link', async ({
          page
        }) => {
          await setRemoteSrc(page, data + 'search-layer.mapml');
          await expectSearchEnabled(page);
          await setRemoteSrc(page, data + 'no-search-layer.mapml');
          await expectSearchEnabled(page, false);
        });
      });

      test.describe('Multiple layers', () => {
        test('search button stays enabled if one of two layers has search link', async ({
          page
        }) => {
          // The remote layer has no search link (no-search-layer.mapml),
          // but the local layer does.
          await addLocalSearchLink(page);
          await expectSearchEnabled(page);
        });

        test('search button disabled only when all search-capable layers are unchecked', async ({
          page
        }) => {
          await setRemoteSrc(page, data + 'search-layer.mapml');
          await addLocalSearchLink(page);
          await expectSearchEnabled(page);
          // Uncheck the local layer: the remote one still has a link
          await setLocalChecked(page, false);
          // give the button time to (wrongly) change before checking it didn't
          await page.waitForTimeout(300);
          await expectSearchEnabled(page);
          // Uncheck the remote one too
          await page.evaluate(() =>
            document
              .querySelector('[data-testid=remote-layer]')
              .removeAttribute('checked')
          );
          await expectSearchEnabled(page, false);
          // Re-check the local one — enabled again
          await setLocalChecked(page, true);
          await expectSearchEnabled(page);
        });
      });
    }
  );
}
