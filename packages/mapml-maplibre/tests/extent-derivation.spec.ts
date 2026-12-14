// Port-specific, kept (test/docs/PLAN.md, D1): a <map-link> outside a <map-
// extent> has a null extent (MapML-Leaflet throws): this port's own handling of
// input the contract doesn't cover. The rest of what it tested is in the cross-
// port suite, test/e2e.
import { test, expect, type Page } from './hermetic-test';

/**
 * MapML-MapLibre's own extent behaviour, where it differs from MapML.js
 * (port-only, kept: test/docs/history/FINISHING.md 1d). The rest of this
 * file moved to the cross-port suite (mapml-test port tests, batch 9:
 * elements/map-extent/map-extent, map-extent-api, map-layer/layer-extent,
 * mapml-viewer/general/mapml-viewer) or was superseded there.
 *
 * Fixtures are built in-page to keep the test surface self-contained.
 */

const START_FIXTURE = '/demo/';

async function build(page: Page, viewerHtml: string): Promise<void> {
  await page.goto(START_FIXTURE, { waitUntil: 'networkidle' });
  await page.locator('mapml-viewer canvas.maplibregl-canvas').waitFor();
  await page.evaluate((html) => {
    document.querySelector('mapml-viewer')?.remove();
    const host = document.createElement('div');
    host.innerHTML = html;
    while (host.firstChild) document.body.appendChild(host.firstChild);
  }, viewerHtml);
  await page.locator('mapml-viewer canvas.maplibregl-canvas').waitFor();
}

test.describe('<map-link>.extent', () => {
  test('returns null when the link isn\u2019t inside a <map-extent>', async ({ page }) => {
    // A tref-bearing <map-link> outside a <map-extent> has no CRS
    // context. MapML.js's `getBounds` returns undefined in that case;
    // our port returns null.
    await build(
      page,
      `
      <mapml-viewer controls lat="0" lon="0" zoom="2"
                    style="width:400px;height:300px">
        <map-layer label="L" checked>
          <map-link data-testid="orphan" rel="tile"
                    tref="https://example.org/{z}/{x}/{y}.png"></map-link>
        </map-layer>
      </mapml-viewer>
      `
    );
    const ext = await page
      .locator('[data-testid="orphan"]')
      .evaluate((el) => (el as unknown as { extent: unknown }).extent);
    expect(ext).toBeNull();
  });
});
