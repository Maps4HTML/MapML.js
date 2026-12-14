// Port-specific, kept (test/docs/PLAN.md, D1): the MapLibre image source
// (internals), and this port's warnings for an unsupported input and a missing
// tref. The rest of what it tested is in the cross-port suite, test/e2e.
import { expect, test, type Page, type Request, type Route } from './hermetic-test';

/**
 * `<map-link rel="image">` pipeline tests — the MapLibre-native
 * counterpart to MapML.js's `test/e2e/layers/templatedImageLayer.test.js`.
 *
 * The image of the view (its bbox, width and height, after every move) and
 * the layer's removal are tested for every implementation in mapml-test
 * test/e2e/layers/templatedImageLayer.test.js, and a layer's license in the
 * attribution in elements/map-link/map-link-security.test.js, and
 * longitude/latitude location inputs in layers/gcrsLocationInputs.test.js.
 * What stays: the MapLibre `type: "image"` source is what's installed, and
 * unsupported inputs warn-and-skip rather than installing a broken layer.
 *
 * Fixture: [demo/wms-image.html](../demo/wms-image.html).
 */

const FIXTURE = '/demo/wms-image.html';

// 1x1 transparent PNG. Returned from intercepted fake-host requests so
// MapLibre's image source loads without retrying against a real WMS.
const ONE_PIXEL_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
  'base64'
);

async function stubFakeHosts(page: Page): Promise<void> {
  const handler = (route: Route): Promise<void> =>
    route.fulfill({ status: 200, contentType: 'image/png', body: ONE_PIXEL_PNG });
  await page.route('**/wms-pcrs.example.test/**', handler);
  await page.route('**/wms-gcrs.example.test/**', handler);
  await page.route('**/bad-axis.example.test/**', handler);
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
        map: {
          getStyle(): { sources: Record<string, { type: string }> };
        };
      };
    };
    const out: Record<string, string> = {};
    for (const [id, spec] of Object.entries(v.renderer.map.getStyle().sources)) {
      if (id.startsWith('map-link-')) out[id] = spec.type;
    }
    return out;
  });
}

test.describe('<map-link rel="image"> (WMS-shaped)', () => {
  test('installs a MapLibre `type: "image"` source, not raster/geojson', async ({ page }) => {
    await stubFakeHosts(page);
    await page.goto(FIXTURE, { waitUntil: 'networkidle' });
    await page.locator('mapml-viewer canvas.maplibregl-canvas').waitFor();
    await expect.poll(() => layerIds(page).then((ids) => ids.length)).toBe(2);

    const types = await sourceTypes(page);
    const values = Object.values(types);
    expect(values).toHaveLength(2);
    for (const t of values) {
      expect(t).toBe('image');
    }
  });

  test('unsupported <map-input> shape (tilematrix column on rel="image") warns and installs no layer', async ({ page }) => {
    await stubFakeHosts(page);

    const warnings: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'warning') warnings.push(msg.text());
    });

    await page.goto(FIXTURE, { waitUntil: 'networkidle' });
    await page.locator('mapml-viewer canvas.maplibregl-canvas').waitFor();
    await expect.poll(() => layerIds(page).then((ids) => ids.length)).toBe(2);
    const before = (await layerIds(page)).length;

    await page.evaluate(() => {
      const tpl = document.querySelector(
        'template[data-testid="bad-axis"]'
      ) as HTMLTemplateElement;
      const viewer = document.querySelector('mapml-viewer') as HTMLElement;
      viewer.appendChild(tpl.content.cloneNode(true));
    });

    await expect
      .poll(() =>
        warnings.find(
          (w) => /rel="image"/i.test(w) && /not a recognised/i.test(w)
        )
      )
      .toBeTruthy();

    await page.waitForTimeout(100);
    expect((await layerIds(page)).length).toBe(before);

    // And no bad-axis request should ever fire.
    const badReqs: string[] = [];
    page.on('request', (req: Request) => {
      if (/bad-axis\.example\.test/.test(req.url())) badReqs.push(req.url());
    });
    await page.waitForTimeout(100);
    expect(badReqs).toEqual([]);
  });

  test('missing `tref` warns and installs no image layer', async ({ page }) => {
    await stubFakeHosts(page);

    const warnings: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'warning') warnings.push(msg.text());
    });

    await page.goto(FIXTURE, { waitUntil: 'networkidle' });
    await page.locator('mapml-viewer canvas.maplibregl-canvas').waitFor();
    await expect.poll(() => layerIds(page).then((ids) => ids.length)).toBe(2);
    const before = (await layerIds(page)).length;

    await page.evaluate(() => {
      const tpl = document.querySelector(
        'template[data-testid="no-tref"]'
      ) as HTMLTemplateElement;
      const viewer = document.querySelector('mapml-viewer') as HTMLElement;
      viewer.appendChild(tpl.content.cloneNode(true));
    });

    await expect
      .poll(() =>
        warnings.find((w) => /rel="image"/i.test(w) && /missing `tref`/i.test(w))
      )
      .toBeTruthy();

    await page.waitForTimeout(50);
    expect((await layerIds(page)).length).toBe(before);
  });
});
