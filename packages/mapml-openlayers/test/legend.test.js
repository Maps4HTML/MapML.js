import { expect, test } from '@playwright/test';

/**
 * `<map-link rel="legend">`: the `<map-layer>`'s `legendLinks` (ported from
 * MapML.js layer.js). What the layer control does with a legend link is
 * tested in mapml-test layers/layerLegend.test.js and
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
  await page.goto('/test/fixtures/legend.html', { waitUntil: 'load' });
  await page.waitForFunction(() =>
    Boolean(
      document
        .querySelector('mapml-viewer')
        ?.shadowRoot?.querySelector('.mapml-layer-control')
    )
  );
});

test('legendLinks exposes the parsed link on the element', async ({ page }) => {
  const legendLinks = await page.evaluate(
    () =>
      document.querySelector('map-layer[data-testid="legend"]').legendLinks[0]
  );
  expect(legendLinks).toEqual({
    type: 'application/octet-stream',
    href: 'https://example.test/legend.png',
    rel: 'legend',
    lang: null,
    hreflang: null,
    sizes: null
  });
});
