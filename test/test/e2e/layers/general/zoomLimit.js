// The "map zoom stops at its layers' zoom range" checks upstream's layers/
// specs share (MapML.js test/e2e/layers/general/zoomLimit.js). Upstream
// removed the fixture's second layer (the one reaching furthest), so the
// map's zoom range became the remaining layers', then in one page clicked
// Leaflet's zoom buttons: in `zoomIn` times to the maximum zoom, where zoom
// in is disabled; out once, which enables it; out `zoomOut + zoomIn - 2`
// times to the minimum zoom, where zoom out is disabled; in once, which
// enables it. Each test now loads the fixture itself (docs/PLAN.md, D4) and
// replays the clicks that lead to its state; the zoom buttons are found by
// data-testid and judged disabled or not, natively or by aria-disabled
// (docs/CONTRACT.md, "Zoom limits").
import { test, expect } from '@playwright/test';
import { clickZoom, open, viewer } from './open.js';

const runTests = (path, zoomIn, zoomOut) => {
  test.describe(`Map Zoom Limit Tests for ${path.split('.')[0]}`, () => {
    const button = (page, direction) =>
      viewer(page).getByTestId(`zoom-${direction}-button`);

    test.beforeEach(async ({ page }) => {
      await open(page, path);
      await viewer(page).evaluate((v) =>
        v.querySelectorAll(':scope > map-layer')[1].remove()
      );
    });

    test('Limit map zooming (zooming in)', async ({ page }) => {
      await clickZoom(page, 'in', zoomIn);
      await expect(button(page, 'in')).toBeDisabled();
    });

    test('Allow zooming before reaching limit (zooming in)', async ({
      page
    }) => {
      await clickZoom(page, 'in', zoomIn);
      await expect(button(page, 'in')).toBeDisabled();
      await clickZoom(page, 'out', 1);
      await expect(button(page, 'in')).toBeEnabled();
    });

    test('Limit map zooming (zooming out)', async ({ page }) => {
      await clickZoom(page, 'out', zoomOut - 1);
      await expect(button(page, 'out')).toBeDisabled();
    });

    test('Allow zooming before reaching limit (zooming out)', async ({
      page
    }) => {
      await clickZoom(page, 'out', zoomOut - 1);
      await expect(button(page, 'out')).toBeDisabled();
      await clickZoom(page, 'in', 1);
      await expect(button(page, 'out')).toBeEnabled();
    });
  });
};

// `test` is already bound to the Playwright import, so the suite factory is
// exported as a property, keeping call sites (`helper.test(...)`) unchanged.
export default { test: runTests };
