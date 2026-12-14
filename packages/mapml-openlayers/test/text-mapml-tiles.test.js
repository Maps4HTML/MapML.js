// Port-specific, kept (test/docs/PLAN.md, D1): text/mapml tile documents
// grafted into their link's shadow root and removed when the view leaves the
// extent: how this port draws them (MapML-Leaflet draws each document into its
// tile's SVG). The rest of what it tested is in the cross-port suite, test/e2e.
import { expect, test } from '@playwright/test';

/**
 * `<map-link rel="tile" type="text/mapml">` — the templated link whose tile
 * URLs resolve to per-tile MapML DOCUMENTS rather than images. The port
 * grafts the documents' content into the link's shadow root (MapML.js draws
 * each into its tile's SVG instead), which these tests check. What the tiles
 * draw is tested in the cross-port suite (mapml-test
 * layers/templatedMapMLTileLayer, layers/templatedFeaturesOrTilesLayer,
 * layers/templatedTileLayer, core/styleParsing).
 *
 * The fixture data is a trimmed capture of GeoServer's
 * `mapmlusetiles:true;mapmlusefeatures:true` output for the Spearfish layer
 * group: each tile document carries one raster `<map-tile>` plus the
 * `<map-feature>`s clipped to that tile.
 */

const TRANSPARENT_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64'
);

test.beforeEach(async ({ page }) => {
  await page.route('**/tiles/**/*.png', (route) =>
    route.fulfill({ contentType: 'image/png', body: TRANSPARENT_PNG })
  );
  await page.goto('/test/fixtures/text-mapml-tiles.html', {
    waitUntil: 'load'
  });
  // Ready once the link has grafted at least one tile document.
  await page.waitForFunction(() => {
    const link = document.querySelector('map-link[rel=tile]');
    return Boolean(
      link?.shadowRoot &&
        link.shadowRoot.querySelectorAll('map-feature').length > 0
    );
  });
});

test('the visible tile documents are fetched and grafted into the link shadow root', async ({
  page
}) => {
  const state = await page.evaluate(() => {
    const link = document.querySelector('map-link[rel=tile]');
    return {
      hasShadow: link.shadowRoot !== null,
      tiles: link.shadowRoot.querySelectorAll('map-tile').length,
      features: link.shadowRoot.querySelectorAll('map-feature').length,
      lightDOMFeatures: link.querySelectorAll('map-feature').length
    };
  });
  expect(state.hasShadow).toBe(true);
  // One <map-tile> per grafted tile document, several features each.
  expect(state.tiles).toBeGreaterThan(1);
  expect(state.features).toBeGreaterThan(1);
  expect(state.lightDOMFeatures).toBe(0);
});

test('panning away from the extent removes the tiled content', async ({
  page
}) => {
  await page.evaluate(() => {
    const viewer = document.querySelector('mapml-viewer');
    viewer.zoomTo(0, 0, 12);
  });
  await page.waitForFunction(() => {
    const link = document.querySelector('map-link[rel=tile]');
    return link.shadowRoot.querySelectorAll('map-feature').length === 0;
  });
  const layers = await page.evaluate(
    () =>
      document.querySelector('map-link[rel=tile]')._featuresLayer.getLayer()
        .getLayers().getLength()
  );
  expect(layers).toBe(0);
});
