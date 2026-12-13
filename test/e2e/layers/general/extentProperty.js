// The `<map-layer>.extent` checks upstream's layers/ specs share (MapML.js
// test/e2e/layers/general/extentProperty.js). Upstream opened the fixture
// once, in a persistent context, and slept before reading; each test now
// loads it itself and waits for the layers (docs/PLAN.md, D4), and pcrs is
// compared to a micrometre rather than exactly.
import { test, expect } from '@playwright/test';
import { open, viewer } from './open.js';

const runTests = (path, expectedPCRS, expectedGCRS) => {
  test.describe(`<Layer>.extent Property Tests for ${
    path.split('.')[0]
  }`, () => {
    const layer = (page, n) => viewer(page).locator(':scope > map-layer').nth(n);

    test.beforeEach(async ({ page }) => {
      await open(page, path);
    });

    test('<map-layer>.extent test', async ({ page }) => {
      const extent = await layer(page, 0).evaluate((layer) => layer.extent);
      expect(extent.hasOwnProperty('zoom')).toBeTruthy();
      expect(extent.hasOwnProperty('topLeft')).toBeTruthy();
      expect(extent.hasOwnProperty('bottomRight')).toBeTruthy();
      expect(extent.hasOwnProperty('projection')).toBeTruthy();
      // pcrs values are compared to a micrometre: the implementations compute
      // a tile's corners in different orders of operations (MapML-OpenLayers
      // from its tile grid), which differ in the last few ulps. gcrs values go
      // through proj4's inverse projection, whose transcendental math varies
      // in the last ulp or two between browser/V8 versions.
      for (const [corner, cs, expected] of [
        ['topLeft', 'pcrs', expectedPCRS],
        ['bottomRight', 'pcrs', expectedPCRS],
        ['topLeft', 'gcrs', expectedGCRS],
        ['bottomRight', 'gcrs', expectedGCRS]
      ]) {
        for (const axis of ['horizontal', 'vertical']) {
          expect(extent[corner][cs][axis], `${corner} ${cs} ${axis}`).toBeCloseTo(
            expected[corner][axis],
            6
          );
        }
      }
    });
    test('2nd <map-layer>.extent test', async ({ page }) => {
      const extent = await layer(page, 1).evaluate((layer) => layer.extent);
      expect(extent.hasOwnProperty('zoom')).toBeTruthy();
      expect(extent.hasOwnProperty('topLeft')).toBeTruthy();
      expect(extent.hasOwnProperty('bottomRight')).toBeTruthy();
      expect(extent.hasOwnProperty('projection')).toBeTruthy();
    });
  });
};

// `test` is already bound to the Playwright import, so the suite factory is
// exported as a property, keeping call sites (`helper.test(...)`) unchanged.
export default { test: runTests };
