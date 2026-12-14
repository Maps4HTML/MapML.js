// Port-specific, kept (test/docs/PLAN.md, D1): each tile link's own MapLibre
// source and layer (internals), and this port's warnings for a tile type it
// can't draw (MapML-Leaflet fetches it as images) and for longitude/latitude
// inputs without a position on a tile link. The rest of what it tested is in
// the cross-port suite, test/e2e.
import { expect, test, type Page, type Request, type Route } from './hermetic-test';

/**
 * Raster-tile pipeline tests, MapML-MapLibre's own: each
 * `<map-link rel="tile">` installs its own MapLibre source/layer, and a tile
 * link of a `type` this port can't draw, or with location inputs that name
 * no corner of a tile (longitude/latitude inputs without a `position`, to
 * which MapML gives no value), warns and installs nothing.
 * What tile links fetch and draw (author-named variables, the `tms`
 * attribute, a tile link without a zoom input or a `tref`, `type`
 * defaulting to `image/*`) is tested for every implementation in mapml-test:
 * core/tms, layers/templatedTileLayer, layers/clientTemplatedTileLayer,
 * elements/map-link/map-link-api.
 *
 * Fixture: [demo/raster-tiles.html](../demo/raster-tiles.html).
 */

const FIXTURE = '/demo/raster-tiles.html';

// 1x1 transparent PNG. Returned from intercepted fake-host requests so
// MapLibre treats the tile as loaded and doesn't keep retrying.
const ONE_PIXEL_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
  'base64'
);

async function stubFakeHosts(page: Page): Promise<void> {
  const handler = (route: Route): Promise<void> =>
    route.fulfill({ status: 200, contentType: 'image/png', body: ONE_PIXEL_PNG });
  await page.route('**/xyz.example.test/**', handler);
  await page.route('**/tms.example.test/**', handler);
  await page.route('**/badtype.example.test/**', handler);
  await page.route('**/badaxis.example.test/**', handler);
}

async function rasterLayerCount(page: Page): Promise<number> {
  return page.evaluate(() => {
    const v = document.querySelector('mapml-viewer') as unknown as {
      renderer: { map: { getStyle(): { layers: Array<{ id: string }> } } };
    };
    return v.renderer.map.getStyle().layers.filter((l) => l.id.startsWith('map-link-')).length;
  });
}

test.describe('raster tile pipeline', () => {
  test('each <map-link rel="tile"> installs its own raster source/layer', async ({ page }) => {
    await stubFakeHosts(page);
    await page.goto(FIXTURE, { waitUntil: 'networkidle' });
    await page.locator('mapml-viewer canvas.maplibregl-canvas').waitFor();

    // Wait until the renderer has installed both layers.
    await page.waitForFunction(() => {
      const v = document.querySelector('mapml-viewer') as unknown as {
        renderer?: { map?: { getStyle(): { layers: Array<{ id: string }> } } };
      };
      const layers = v?.renderer?.map?.getStyle().layers ?? [];
      return layers.filter((l) => l.id.startsWith('map-link-')).length === 2;
    });

    // Each layer has its own source — count distinct sources, too.
    const distinctSources = await page.evaluate(() => {
      const v = document.querySelector('mapml-viewer') as unknown as {
        renderer: {
          map: { getStyle(): { layers: Array<{ id: string; source?: string }> } };
        };
      };
      const sources = new Set<string>();
      for (const l of v.renderer.map.getStyle().layers) {
        if (l.id.startsWith('map-link-') && l.source) sources.add(l.source);
      }
      return sources.size;
    });
    expect(distinctSources).toBe(2);
  });

  test('unsupported tile `type` (application/json) warns and installs no renderer layer', async ({ page }) => {
    await stubFakeHosts(page);

    const warnings: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'warning') warnings.push(msg.text());
    });

    await page.goto(FIXTURE, { waitUntil: 'networkidle' });
    await page.locator('mapml-viewer canvas.maplibregl-canvas').waitFor();
    await page.waitForFunction(() => {
      const v = document.querySelector('mapml-viewer') as unknown as {
        renderer?: { map?: { getStyle(): { layers: Array<{ id: string }> } } };
      };
      return (v?.renderer?.map?.getStyle().layers ?? []).filter((l) => l.id.startsWith('map-link-')).length === 2;
    });
    const before = await rasterLayerCount(page);

    await page.evaluate(() => {
      const tpl = document.querySelector(
        'template[data-testid="bad-type"]'
      ) as HTMLTemplateElement;
      const viewer = document.querySelector('mapml-viewer') as HTMLElement;
      viewer.appendChild(tpl.content.cloneNode(true));
    });

    await expect
      .poll(() => warnings.find((w) => /unsupported type/i.test(w) && /application\/json/.test(w)))
      .toBeTruthy();

    // Give the renderer a microtask to (not) install the layer.
    await page.waitForTimeout(50);
    expect(await rasterLayerCount(page)).toBe(before);

    // And: no badtype.example.test request should have fired.
    const badTypeReqs: string[] = [];
    page.on('request', (req: Request) => {
      if (/badtype\.example\.test/.test(req.url())) badTypeReqs.push(req.url());
    });
    await page.waitForTimeout(100);
    expect(badTypeReqs).toEqual([]);
  });

  test('unsupported axis/units (gcrs longitude/latitude) warns and installs no renderer layer', async ({ page }) => {
    await stubFakeHosts(page);

    const warnings: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'warning') warnings.push(msg.text());
    });

    await page.goto(FIXTURE, { waitUntil: 'networkidle' });
    await page.locator('mapml-viewer canvas.maplibregl-canvas').waitFor();
    await page.waitForFunction(() => {
      const v = document.querySelector('mapml-viewer') as unknown as {
        renderer?: { map?: { getStyle(): { layers: Array<{ id: string }> } } };
      };
      return (v?.renderer?.map?.getStyle().layers ?? []).filter((l) => l.id.startsWith('map-link-')).length === 2;
    });
    const before = await rasterLayerCount(page);

    await page.evaluate(() => {
      const tpl = document.querySelector(
        'template[data-testid="bad-axis"]'
      ) as HTMLTemplateElement;
      const viewer = document.querySelector('mapml-viewer') as HTMLElement;
      viewer.appendChild(tpl.content.cloneNode(true));
    });

    await expect
      .poll(() => warnings.find((w) => /not yet supported/i.test(w) && /gcrs|longitude|latitude/i.test(w)))
      .toBeTruthy();
    await page.waitForTimeout(50);
    expect(await rasterLayerCount(page)).toBe(before);
  });
});