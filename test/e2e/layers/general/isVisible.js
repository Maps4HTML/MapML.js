// The "layer out of its zoom range" checks upstream's layers/ specs share
// (MapML.js test/e2e/layers/general/isVisible.js), for the fixture's first
// layer. Upstream zoomed in `zoomIn` times, past the layer's maximum zoom,
// then out `zoomOut + zoomIn - 1` times, below its minimum, clicking Leaflet's
// zoom buttons in one page, and read the italic style of the layer's name in
// the layer control. Each test now loads the fixture itself (docs/PLAN.md,
// D4): the first clicks in `zoomIn` times, the second out `zoomOut - 1` times,
// where upstream's sequence ends; a third clicks in `zoomIn` times and back
// out as many, to the fixture's zoom, where the layer must be enabled again
// (from MapML-OpenLayers' test/helpers/isVisible.js). Not one click back:
// a layer within its zoom range stays disabled where none of its content is
// (staticTileLayer's tiles end a zoom before its range does). The zoom buttons are found by data-testid, and
// the layer by its label (the first group so named, as upstream read the
// first); it must be `disabled`, which the layer control shows with a
// disabled checkbox and opacity slider and an italic name (docs/CONTRACT.md,
// "Link elements").
import { test, expect } from '@playwright/test';
import { clickZoom, open, viewer } from './open.js';

const runTests = (path, zoomIn, zoomOut) => {
  test.describe(`isVisible Property Tests for ${path.split('.')[0]}`, () => {
    test.beforeEach(async ({ page }) => {
      await open(page, path);
    });

    async function expectInRange(page, inRange) {
      const layer = viewer(page).locator(':scope > map-layer').first();
      if (inRange) await expect(layer).not.toHaveAttribute('disabled');
      else await expect(layer).toHaveAttribute('disabled');
      const label = await layer.evaluate((l) => l.label);
      const layerControl = viewer(page).getByTestId('layer-control');
      await layerControl.hover();
      // The first group so named: layers can share a label (staticTileLayer's
      // do), and the control lists them in DOM order (core/drag).
      const group = layerControl
        .getByRole('group', { name: label, exact: true })
        .first();
      const checkbox = group.getByRole('checkbox', { name: label, exact: true });
      if (inRange) await expect(checkbox).toBeEnabled();
      else await expect(checkbox).toBeDisabled();
      // (moved in from MapML-OpenLayers test/helpers/isVisible.js: the
      // layer's opacity slider, its first, is disabled with it)
      const slider = group
        .getByRole('slider', { name: 'Opacity', includeHidden: true })
        .first();
      if (inRange) await expect(slider).toBeEnabled();
      else await expect(slider).toBeDisabled();
      await expect(group.getByText(label, { exact: true })).toHaveCSS(
        'font-style',
        inRange ? 'normal' : 'italic'
      );
    }
    const expectOutOfRange = (page) => expectInRange(page, false);

    test('isVisible property false when zoomed out of bounds (zooming in)', async ({
      page
    }) => {
      await clickZoom(page, 'in', zoomIn);
      await expectOutOfRange(page);
    });
    test('isVisible property true again when zoomed back in bounds', async ({
      page
    }) => {
      await clickZoom(page, 'in', zoomIn);
      await expectOutOfRange(page);
      await clickZoom(page, 'out', zoomIn);
      await expectInRange(page, true);
    });
    test('isVisible property false when zoomed out of bounds (zooming out)', async ({
      page
    }) => {
      await clickZoom(page, 'out', zoomOut - 1);
      await expectOutOfRange(page);
    });
  });
};

// `test` is already bound to the Playwright import, so the suite factory is
// exported as a property, keeping call sites (`helper.test(...)`) unchanged.
export default { test: runTests };
