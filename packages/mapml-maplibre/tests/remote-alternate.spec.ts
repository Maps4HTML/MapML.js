// Port-specific, kept (test/docs/PLAN.md, D1): the limit on following
// alternates (MapML-Leaflet has none), this port's defence against malformed
// ones. The rest of what it tested is in the cross-port suite, test/e2e.
import { expect, test, type Page, type Route } from './hermetic-test';

/**
 * MapML-MapLibre's own guard on projection negotiation (Rm.10): a chain
 * of `<map-link rel="alternate">`s that loops is cut off with a warning
 * (MapML.js has no limit). Following an alternate, and relative `tref`s
 * in a remote document resolving against it (Rm.11, Rm.12), are tested
 * for every implementation in mapml-test
 * test/e2e/elements/map-layer/map-layer-alternate.test.js. See
 * [.github/BEHAVIOURS.md](../.github/BEHAVIOURS.md).
 */

const FIXTURE = '/demo/remote-layer.html';

async function waitForViewer(page: Page): Promise<void> {
  await page.locator('mapml-viewer canvas.maplibregl-canvas').waitFor();
}

// Reusable 1x1 PNG for stubbed tile hosts.
const ONE_PIXEL_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
  'base64'
);

test.describe('<map-layer src="…"> — Slice C (alternate + shadow-hosted trefs)', () => {
  test.beforeEach(async ({ page }) => {
    // Absorb any OSM tile requests so the demo fixture doesn't hit
    // the real network.
    await page.route('**/tile.openstreetmap.org/**', (route: Route) =>
      route.fulfill({ status: 200, contentType: 'image/png', body: ONE_PIXEL_PNG })
    );
  });

  test('Rm.10 alternate loop aborts after MAX_ALT_REDIRECTS with a console.warn', async ({
    page
  }) => {
    const warnings: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'warning') warnings.push(msg.text());
    });

    await page.goto(FIXTURE, { waitUntil: 'networkidle' });
    await waitForViewer(page);

    await page.evaluate(() => {
      const layer = document.querySelector(
        '[data-testid="remote-osm"]'
      ) as HTMLElement;
      layer.setAttribute('src', './data/remote-alt-loop-a.mapml');
    });

    // Wait for the abort warning to appear (or timeout).
    await expect
      .poll(
        () => warnings.some((w) => /alternate re-fetch loop aborted/.test(w)),
        { timeout: 5000 }
      )
      .toBe(true);
  });
});
