// Port-specific, kept (test/docs/PLAN.md, D1): the _layerRegistry of a layer's
// runs and the tile grid its tiles are on (internals). The rest of what it
// tested is in the cross-port suite, test/e2e.
import { expect, test } from '@playwright/test';

/**
 * Phase 11 `<map-tile>` — static inline content directly under `<map-layer>`.
 * A single layer may interleave `<map-tile>`, `<map-feature>` and `<map-extent>`
 * runs in any order; each contiguous run becomes one sub-layer of the layer's
 * `ol/layer/Group`, z-ordered by document position (calculatePosition), so tiles
 * and features render in author order. This is the OL port's own case (MapML.js
 * does not yet render inline `<map-tile>` under `<map-layer>`); it proves the
 * position-keyed registry interleaves tile runs with feature/extent runs.
 *
 * Fixture order: tile,tile | feature,feature | extent | tile
 *                position 1 | position 2      | pos 3  | pos 4
 *
 * Only the registry test is the port's own. What the inline tiles draw, the
 * layer's extent and `<map-tile>.extent` are tested in mapml-test
 * (layers/staticTileLayer, layers/mixedLayer-zindex-rendering,
 * elements/map-tile/map-tile).
 */

test.beforeEach(async ({ page }) => {
  await page.goto('/test/fixtures/static-tiles.html', { waitUntil: 'load' });
  // Ready once the layer's group holds all four runs' sub-layers.
  await page.waitForFunction(() => {
    const layer = document.querySelector('#mix');
    return layer?._layerGroup?.getLayers().getLength() === 4;
  });
});

test('the layer registry has one entry per <map-tile> run position', async ({
  page
}) => {
  const positions = await page.evaluate(() => {
    const layer = document.querySelector('#mix');
    return [...layer._layerRegistry.keys()].sort((a, b) => a - b);
  });
  // The <map-tile> runs (positions 1 and 4) and the <map-feature> run (2) are
  // registered; the extent (3) is its own group.
  expect(positions).toEqual([1, 2, 4]);
});
