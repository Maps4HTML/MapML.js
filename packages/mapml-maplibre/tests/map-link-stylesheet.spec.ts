// Port-specific, kept (test/docs/PLAN.md, D1): a stylesheet is fetched as
// text/css, so the port's own Vite dev server sends CSS, not a JavaScript
// module; the cross-port suite serves built bundles, where that can't happen.
// The rest of what it tested is in the cross-port suite, test/e2e.
import { expect, test, type Page } from './hermetic-test';

/**
 * `<map-link rel="stylesheet" href="…">` — MapML-MapLibre fetches the
 * stylesheet itself, as text/css, so that its own Vite dev server sends the
 * CSS rather than a JavaScript module. A stylesheet added, removed or failing
 * is in mapml-test test/e2e/elements/map-link/map-link-stylesheet.test.js,
 * which runs on built bundles served statically, where this can't happen.
 */

const FIXTURE = '/demo/map-style.html';

async function waitForComposite(page: Page): Promise<string> {
  return page.waitForFunction(() => {
    const v = document.querySelector('mapml-viewer') as unknown as {
      renderer?: { map?: { getStyle?(): { layers?: Array<{ id: string }> } } };
    };
    const layers = v?.renderer?.map?.getStyle?.()?.layers ?? [];
    for (const l of layers) {
      const m = /^(map-features-\d+):fill$/.exec(l.id);
      if (m) return m[1];
    }
    return null;
  }).then((h) => h.jsonValue() as Promise<string>);
}

test.describe('<map-link rel="stylesheet">', () => {
  test('a stylesheet the dev server would serve as a module is fetched as CSS', async ({
    page
  }) => {
    // Not mocked: Vite answers a plain fetch of a .css URL with a
    // JavaScript module that injects the CSS, and only sends the CSS to
    // a request that accepts text/css, as a stylesheet <link> does.
    await page.goto(FIXTURE, { waitUntil: 'networkidle' });
    await page.locator('mapml-viewer canvas.maplibregl-canvas').waitFor();
    const composite = await waitForComposite(page);
    await page.evaluate(() => {
      document.querySelector('map-style')?.remove();
      const layer = document.querySelector('map-layer')!;
      const link = document.createElement('map-link');
      link.setAttribute('rel', 'stylesheet');
      link.setAttribute('href', '/demo/data/map-link-stylesheet.css');
      layer.insertBefore(link, layer.firstChild);
    });
    await page.waitForFunction(
      (id) => {
        const v = document.querySelector('mapml-viewer') as unknown as {
          renderer: { map: { getPaintProperty(id: string, p: string): unknown } };
        };
        const fc = v.renderer.map.getPaintProperty(`${id}:fill`, 'fill-color');
        return JSON.stringify(fc).includes('#123abc');
      },
      composite,
      { timeout: 5000 }
    );
  });
});
