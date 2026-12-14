// Port-specific, kept (test/docs/PLAN.md, D1): the MapLibre raster source
// (internals), and this port's warning for an unsupported input. The rest of
// what it tested is in the cross-port suite, test/e2e.
import { expect, test, type Page, type Route } from './hermetic-test';

/**
 * `<map-link rel="tile">` WMS-per-tile pipeline tests. Covers the
 * shape where each tile URL is a WMS `GetMap` parameterised by a
 * PCRS (or GCRS) bbox, driven by four viewport-corner `<map-input>`s
 * with `position="…"`. The renderer wraps this behind a
 * `mapmlwmstile://` protocol handler that substitutes each tile's
 * bbox at request time.
 *
 * Companion to `wms-image.spec.ts` (single-image variant). The
 * per-tile PCRS BBOX of each tile in view, and the new tiles after a
 * move, are tested in mapml-test layers/templatedTileLayer.test.js, and
 * its longitude/latitude BBOX in layers/gcrsLocationInputs.test.js.
 */

const FIXTURE = '/demo/wms-tile.html';

// 1x1 transparent PNG. Returned from intercepted fake-host requests so
// MapLibre's raster source decodes without retrying against a real WMS.
const ONE_PIXEL_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
  'base64'
);

async function stubFakeHosts(page: Page): Promise<void> {
  const handler = (route: Route): Promise<void> =>
    route.fulfill({ status: 200, contentType: 'image/png', body: ONE_PIXEL_PNG });
  await page.route('**/wmstile-pcrs.example.test/**', handler);
  await page.route('**/wmstile-gcrs.example.test/**', handler);
  await page.route('**/wmstile-bad.example.test/**', handler);
}

async function layerIds(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const v = document.querySelector('mapml-viewer') as unknown as {
      renderer: { map: { getStyle(): { layers: Array<{ id: string }> } } };
    };
    return v.renderer.map
      .getStyle()
      .layers.map((l) => l.id)
      .filter((id) => id.startsWith('map-link-'));
  });
}

async function sourceTypes(page: Page): Promise<Record<string, string>> {
  return page.evaluate(() => {
    const v = document.querySelector('mapml-viewer') as unknown as {
      renderer: {
        map: { getStyle(): { sources: Record<string, { type: string }> } };
      };
    };
    const out: Record<string, string> = {};
    for (const [id, spec] of Object.entries(v.renderer.map.getStyle().sources)) {
      if (id.startsWith('map-link-')) out[id] = spec.type;
    }
    return out;
  });
}

test.describe('<map-link rel="tile"> (WMS-per-tile)', () => {
  test('installs a raster tile layer (not image / geojson)', async ({ page }) => {
    await stubFakeHosts(page);

    await page.goto(FIXTURE, { waitUntil: 'networkidle' });
    await page.locator('mapml-viewer canvas.maplibregl-canvas').waitFor();

    await expect.poll(() => layerIds(page).then((ids) => ids.length)).toBeGreaterThanOrEqual(2);

    const types = await sourceTypes(page);
    for (const [id, type] of Object.entries(types)) {
      expect(id).toMatch(/^map-link-/);
      expect(type).toBe('raster');
    }
  });

  test('unsupported input axis/units warn and skip', async ({ page }) => {
    await stubFakeHosts(page);

    const warnings: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'warning') warnings.push(msg.text());
    });

    await page.goto(FIXTURE, { waitUntil: 'networkidle' });
    await page.locator('mapml-viewer canvas.maplibregl-canvas').waitFor();

    // Inject a bad-axis extent at runtime and wait for the warning
    // to surface. `axis="northing" units="pcrs"` without a `position`
    // attribute (viewport corner) and without a `value` attribute
    // (static) is neither a tile-index token, nor a bbox corner,
    // nor a static substitution — the evaluator rejects it.
    await page.evaluate(() => {
      const viewer = document.querySelector('mapml-viewer')!;
      const layer = document.createElement('map-layer');
      layer.setAttribute('label', 'Bad');
      layer.setAttribute('checked', '');
      layer.innerHTML = `
        <map-extent units="OSMTILE" checked>
          <map-input name="z" type="zoom" min="0" max="18"></map-input>
          <map-input name="bad" type="location" units="pcrs" axis="northing"></map-input>
          <map-link rel="tile" tref="https://wmstile-bad.example.test/wms?N={bad}"></map-link>
        </map-extent>
      `;
      viewer.appendChild(layer);
    });

    await expect
      .poll(() => warnings.find((w) => /rel="tile"/i.test(w)), { timeout: 3000 })
      .toBeTruthy();
  });
});
