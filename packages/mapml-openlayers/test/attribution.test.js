// Port-specific, kept (test/docs/PLAN.md, D1): OpenLayers' own credit in the
// attribution (MapML-Leaflet credits Leaflet); a renderer's credit isn't in the
// contract. The rest of what it tested is in the cross-port suite, test/e2e.
import { expect, test } from '@playwright/test';

/**
 * The attribution's OpenLayers credit, this port's own (MapML.js credits
 * Leaflet in the same place). The rest of the attribution (the license
 * links, the Maps for HTML Community Group link before them, starting
 * collapsed) is tested for every implementation by mapml-test's
 * mapml-viewer/general/mapml-viewer.js and
 * elements/map-link/map-link-security.test.js.
 */

// 1×1 transparent PNG so tile requests never hit the network.
const TILE_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64'
);

test.beforeEach(async ({ page }) => {
  await page.route('**/tiles/**', (route) =>
    route.fulfill({ status: 200, contentType: 'image/png', body: TILE_PNG })
  );
  await page.goto('/test/fixtures/attribution.html', { waitUntil: 'load' });
  await page.waitForFunction(() =>
    Boolean(
      document
        .querySelector('mapml-viewer')
        ?.shadowRoot?.querySelector('.ol-attribution')
    )
  );
});

test('includes the permanent OpenLayers link with its logo', async ({
  page
}) => {
  const olLink = page.locator(
    '.ol-attribution a[href="https://openlayers.org/"]'
  );
  await expect(olLink).toHaveText('OpenLayers');
  await expect(olLink).toHaveAttribute('target', '_blank');
  await expect(olLink.locator('img.mapml-ol-logo')).toHaveCount(1);
  // OpenLayers comes right after the Community Group, before the licenses.
  const items = page.locator('.ol-attribution ul li a');
  await expect(items.nth(1)).toHaveAttribute('href', 'https://openlayers.org/');
});
