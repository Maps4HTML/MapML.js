// Port-specific, kept (test/docs/PLAN.md, D1): a MapLibre moveend that doesn't
// change the view adds no history (MapLibre fires one for a no-op jump):
// renderer internals. The rest of what it tested is in the cross-port suite,
// test/e2e.
import { expect, test } from './hermetic-test';

/**
 * What stays of MapML-MapLibre's smoke tests: a MapLibre `moveend` that
 * doesn't change the view adds no history (MapLibre fires one for a no-op
 * jump; MapML.js's `_addToHistory` has no such check). The rest moved to
 * mapml-test (port tests batch 10, and earlier); its viewer-level
 * `<map-meta>` tests went with the feature, which MapML.js doesn't have
 * (test/docs/history/FINISHING.md, 1d).
 */

test.describe('history + reload', () => {
  test('moveend that does not change the view is not recorded as a new history entry', async ({ page }) => {
    // Regression target: MapLibre fires `moveend` even when a programmatic
    // jump is a no-op (e.g. clamped at min zoom). Without dedup, every
    // such no-op would enable the reload button spuriously.
    await page.goto('/demo/', { waitUntil: 'networkidle' });
    const viewer = page.locator('mapml-viewer');
    await viewer.locator('canvas.maplibregl-canvas').waitFor();

    const initialLength = await viewer.evaluate(
      (el) => (el as unknown as { historyLength: number }).historyLength
    );
    expect(initialLength).toBe(1);

    // Issue a jumpTo to the *current* center/zoom. moveend fires but no
    // movement happened.
    await viewer.evaluate(async (el) => {
      const v = el as unknown as {
        renderer: {
          map: {
            getCenter(): { lng: number; lat: number };
            getZoom(): number;
            jumpTo(opts: { center: [number, number]; zoom: number }): void;
            once(name: string, cb: () => void): void;
          };
        };
      };
      const c = v.renderer.map.getCenter();
      const z = v.renderer.map.getZoom();
      await new Promise<void>((resolve) => {
        v.renderer.map.once('moveend', () => resolve());
        v.renderer.map.jumpTo({ center: [c.lng, c.lat], zoom: z });
      });
    });

    const afterLength = await viewer.evaluate(
      (el) => (el as unknown as { historyLength: number }).historyLength
    );
    expect(afterLength).toBe(1);

    await expect(viewer.locator('.mapml-reload-button button')).toBeDisabled();
  });
});
