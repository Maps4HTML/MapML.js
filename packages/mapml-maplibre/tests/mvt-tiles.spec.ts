// Port-specific, kept (test/docs/PLAN.md, D1): a variable-free XYZ MVT tref is
// refused with a warning, and a stylesheet disabled by its media while a tile
// link waits for it is passed over: MapML-Leaflet has neither, so there is no
// reference. The rest of what it tested is in the cross-port suite, test/e2e.
import { expect, test, type Page } from './hermetic-test';

/**
 * XYZ MVT (Mapbox Vector Tile) tests that are MapML-MapLibre's own.
 *
 * Fixture: [demo/mvt-tiles.html](../demo/mvt-tiles.html).
 *
 * The XYZ MVT pipeline (drawing with the stylesheet, the tiles asked for
 * under the author's variable names, a tref whose variables no
 * `<map-input>` gives, zooming to a layer's input-bound extent) is tested
 * for every implementation by mapml-test
 * test/e2e/layers/templatedPMTilesMVTLayer.test.js. What stays here goes
 * beyond MapML.js: a variable-free tref is refused (MapML.js would fetch the
 * one URL for every tile), and a stylesheet disabled by its media while a
 * tile link waits for it is passed over for the next one.
 */

const FIXTURE = '/demo/mvt-tiles.html';

interface StyleLayerInfo {
  id: string;
  type: string;
  source?: string | undefined;
  sourceLayer?: string | undefined;
}

async function mvtLayers(page: Page): Promise<StyleLayerInfo[]> {
  return page.evaluate(() => {
    const v = document.querySelector('mapml-viewer') as unknown as {
      renderer: {
        map: {
          getStyle(): {
            layers: Array<{
              id: string;
              type: string;
              source?: string;
              'source-layer'?: string;
            }>;
          };
        };
      };
    };
    return v.renderer.map
      .getStyle()
      .layers.filter((l) => l.id.includes('::'))
      .map((l) => ({
        id: l.id,
        type: l.type,
        source: l.source,
        sourceLayer: l['source-layer']
      }));
  });
}

test.describe('XYZ MVT vector-tile pipeline', () => {
  test('a variable-free MVT tref warns and skips', async ({ page }) => {
    const warnings: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'warning') warnings.push(msg.text());
    });

    await page.goto(FIXTURE, { waitUntil: 'networkidle' });
    await page.locator('mapml-viewer canvas.maplibregl-canvas').waitFor();
    await expect.poll(() => mvtLayers(page).then((l) => l.length)).toBe(8);

    // Clone the bad template. A tref without `{z}`/`{x}`/`{y}` (or
    // author-named substitutes) would fetch the same tile URL for
    // every viewport, so `<map-link>` warns rather than installing
    // the source.
    await page.evaluate(() => {
      const tpl = document.querySelector(
        'template[data-testid="tpl-bad-varless"]'
      ) as HTMLTemplateElement;
      const viewer = document.querySelector('mapml-viewer') as HTMLElement;
      viewer.appendChild(tpl.content.cloneNode(true));
    });

    await expect
      .poll(() =>
        warnings.some((w) =>
          /XYZ MVT tref must include.*\{z\}.*\{x\}.*\{y\}/i.test(w)
        )
      )
      .toBe(true);

    // No renderer layer installed for the bad link (the initial
    // fixture still has 8 layers; the orphan link adds none).
    const layers = await mvtLayers(page);
    expect(layers.length).toBe(8);
  });

  test('a stylesheet disabled by its media while the tiles wait for it is passed over silently', async ({
    page
  }) => {
    // The first stylesheet in scope wins, but its media doesn't match
    // (the page is en-US): it is disabled just after connecting, while
    // the tile link is already waiting for it. The tile link re-picks
    // the second; the abandoned wait is not a failure to report.
    const warnings: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'warning') warnings.push(msg.text());
    });
    await page.goto(FIXTURE, { waitUntil: 'networkidle' });
    await page.waitForLoadState('load');
    await page.evaluate(() => {
      const viewer = document.querySelector('mapml-viewer')!;
      const layer = viewer.querySelector('map-layer')!.cloneNode(true) as HTMLElement;
      for (const l of viewer.querySelectorAll('map-layer')) l.remove();
      const light = layer.querySelector('map-link[rel="stylesheet"]')!;
      const french = light.cloneNode() as HTMLElement;
      french.setAttribute('href', './data/pmtiles-style-dark.json');
      french.setAttribute('media', '(prefers-lang: fr)');
      light.before(french);
      viewer.append(layer);
    });
    // pmtiles-style.json has 8 layers, pmtiles-style-dark.json 4.
    await expect.poll(async () => (await mvtLayers(page)).length).toBe(8);
    expect(warnings.filter((w) => /stylesheet failed to load/.test(w))).toEqual([]);
  });
});
