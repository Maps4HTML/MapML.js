// Port-specific, kept (test/docs/PLAN.md, D1): a link's _layerRegistry
// (internals), and the tile grid level a fractional view zoom draws, which no
// public API reaches. The rest of what it tested is in the cross-port suite,
// test/e2e.
import { expect, test } from '@playwright/test';

/**
 * Phase 11 `<map-tile>` — the real GeoServer "Spearfish" composite (use case 1)
 * in its full form: a REMOTE `<map-layer src>` whose fetched document holds a
 * `<map-extent>` with a `<map-link rel="features">`, whose response INTERLEAVES
 * a `<map-tile>` run (the sfdem raster mosaic) with `<map-feature>`s (streams,
 * archsites — pcrs coordinates).
 *
 * What the response draws, and in what order, is tested in the cross-port
 * suite (mapml-test layers/templatedFeaturesOrTilesLayer,
 * elements/map-feature/map-feature-rendering). These keep the port's own
 * tests: the position-keyed registry, and the tile grid level a fractional
 * view zoom draws (which no public API reaches: MapML.js's `zoomTo` keeps the
 * map's zoom for a fractional one).
 */

// Resolve the rel=features link, which lives in the remote layer's shadow root.
function featuresLinkReady() {
  const layer = document.querySelector('map-layer');
  const link = layer?.shadowRoot?.querySelector('map-link[rel=features]');
  return Boolean(
    link?.shadowRoot &&
      link.shadowRoot.querySelectorAll('map-tile').length > 0 &&
      link.shadowRoot.querySelectorAll('map-feature').length > 0
  );
}

test.beforeEach(async ({ page }) => {
  await page.goto('/test/fixtures/spearfish.html', { waitUntil: 'load' });
  await page.waitForFunction(featuresLinkReady);
});

test('the link registry has one entry per run position', async ({ page }) => {
  const positions = await page.evaluate(() => {
    const link = document
      .querySelector('map-layer')
      .shadowRoot.querySelector('map-link[rel=features]');
    return [...link._layerRegistry.keys()].sort((a, b) => a - b);
  });
  expect(positions).toEqual([1, 2]);
});

test('the mosaic is drawn at the level the rounded map zoom names', async ({
  page
}) => {
  // As in MapML.js, a <map-tile> is drawn only at the map zoom equal to its
  // own (cross-port layers/staticTileLayer). OL's view zoom is continuous, so
  // the source's grid level must be Math.round(zoom), the zoom the rel=features
  // request carries, else between about x.41 and x.5 the response's tiles
  // would be looked for one level up and not drawn.
  const info = await page.evaluate(() => {
    const crs = window.M.OSMTILE;
    const viewer = document.querySelector('mapml-viewer');
    const view = viewer._map.getView();
    const link = document
      .querySelector('map-layer')
      .shadowRoot.querySelector('map-link[rel=features]');
    const src = link._featuresLayer
      .getLayer()
      .getLayers()
      .getArray()
      .find((l) => l._mapTiles)
      .getSource();
    const grid = src.getTileGrid();
    const levelAt = (zoom) =>
      grid.getZForResolution(view.getResolutionForZoom(zoom), src.zDirection);
    const url = src.getTileUrlFunction();
    return {
      resolutionCount: grid.getResolutions().length,
      expectedResolutionCount: crs.options.resolutions.length,
      levels: [12.45, 12.55, 13.45].map(levelAt),
      atOwnZoom: typeof url([13, 1734, 2964]) === 'string',
      atOtherZooms: [url([12, 1734, 2964]), url([14, 1734, 2964])]
    };
  });
  expect(info.resolutionCount).toBe(info.expectedResolutionCount);
  expect(info.levels).toEqual([12, 13, 13]);
  expect(info.atOwnZoom).toBe(true);
  expect(info.atOtherZooms).toEqual([undefined, undefined]);
});
