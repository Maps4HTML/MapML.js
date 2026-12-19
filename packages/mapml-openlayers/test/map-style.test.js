// Port-specific, kept (test/docs/PLAN.md, D1): the shape of MapFeatureLayer's
// style probe, which mirrors the SVG MapML-Leaflet renders (a g[data-fid] >
// path selector styles a feature, a point is selectable as a path): OpenLayers
// internals. The rest of what it tested is in the cross-port suite, test/e2e.
import { expect, test } from '@playwright/test';

/**
 * The shape of MapFeatureLayer's style probe. OpenLayers renders features to
 * a canvas (no per-feature DOM for CSS to select), so author CSS is resolved
 * via hidden per-feature "probe" elements and mapped onto each `ol/Feature`'s
 * style (see MapFeatureLayer/resolveStyle). <map-style> itself (classes on
 * features and geometries, edits, adding and removing styles) is tested in
 * mapml-test test/e2e/elements/map-style/map-style.test.js.
 */

test.beforeEach(async ({ page }) => {
  await page.goto('/test/fixtures/map-style.html', { waitUntil: 'load' });
  await page.waitForFunction(() => {
    const layer = document.querySelector('#styled-layer');
    return layer?._mapmlvectors?.getSource().getFeatures().length === 2;
  });
});

// Read an ol/Feature's resolved stroke colour (rgba string) by feature id.
// For point features the stroke lives on the CircleStyle image.
async function strokeColor(page, id) {
  return page.evaluate((fid) => {
    const layer = document.querySelector('#styled-layer');
    const feat = layer._mapmlvectors
      .getSource()
      .getFeatures()
      .find((f) => f._featureEl.id === fid);
    const style = feat.getStyle();
    const stroke =
      (style.getStroke && style.getStroke()) ||
      (style.getImage && style.getImage()?.getStroke());
    return stroke ? stroke.getColor() : null;
  }, id);
}

// The next two assert the SHAPE of the hidden probe DOM, which must stay
// isomorphic to the SVG MapML.js renders — author CSS (e.g. MapML.js
// test/e2e/data/tiles/vector-tile.css) is written against that shape.
test('a g[data-fid] selector styles the feature', async ({ page }) => {
  // Requires the per-feature `<g data-fid="{id}">` wrapper around the probe.
  expect(await strokeColor(page, 'fid-poly')).toBe('rgb(4, 5, 6)');
});

test('a point is selectable as a path', async ({ page }) => {
  // Leaflet draws circle markers as a <path> with an arc `d`, so upstream CSS
  // uses `path` selectors for points too; a <circle> probe would not match.
  expect(await strokeColor(page, 'fid-point')).toBe('rgb(7, 8, 9)');
});
