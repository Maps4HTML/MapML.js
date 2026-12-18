// Port-specific, kept (test/docs/PLAN.md, D1): a link's _layerRegistry, one
// entry per run position (internals). The rest of what it tested is in the
// cross-port suite, test/e2e.
import { expect, test } from '@playwright/test';

/**
 * Phase 11 `<map-tile>` — a `<map-link rel="features">` response that
 * INTERLEAVES `<map-tile>` and `<map-feature>` runs (the GeoServer
 * layer-group-with-raster case). Each run is one position-keyed sub-layer in
 * the link's `_layerRegistry`.
 *
 * What a response draws, and in what order, is tested in the cross-port
 * suite (mapml-test layers/templatedFeaturesOrTilesLayer). This keeps the
 * port's own registry test.
 */

test.beforeEach(async ({ page }) => {
  await page.goto('/test/fixtures/templated-tiles.html', {
    waitUntil: 'load'
  });
  // Ready once the link has grafted its response into its shadow root.
  await page.waitForFunction(() => {
    const link = document.querySelector('map-link[rel=features]');
    return Boolean(
      link?.shadowRoot &&
        link.shadowRoot.querySelectorAll('map-tile').length > 0 &&
        link.shadowRoot.querySelectorAll('map-feature').length > 0
    );
  });
});

test('the link registry has one entry per run position', async ({ page }) => {
  const positions = await page.evaluate(() => {
    const link = document.querySelector('map-link[rel=features]');
    return [...link._layerRegistry.keys()].sort((a, b) => a - b);
  });
  expect(positions).toEqual([1, 2, 3]);
});
