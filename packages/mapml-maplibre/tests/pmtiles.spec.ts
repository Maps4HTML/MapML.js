// Port-specific, kept (test/docs/PLAN.md, D1): a tile link's stylesheet is
// picked again when a stylesheet's disabled or href changes (MapML-Leaflet
// picks it once), and no MapML console warnings on load (console output isn't
// in the contract). The rest of what it tested is in the cross-port suite,
// test/e2e.
import { expect, test, type Page } from './hermetic-test';

/**
 * PMTiles tests that are MapML-MapLibre's own.
 *
 * Fixture: [demo/pmtiles.html](../demo/pmtiles.html).
 *
 * The pmtiles pipeline (the archive drawn with its stylesheet, a link with no
 * stylesheet, unchecking the layer) is tested for every implementation by
 * mapml-test test/e2e/layers/templatedPMTilesMVTLayer.test.js and
 * test/e2e/elements/map-link/pmtiles/map-link-pmtiles-styles.test.js. What
 * stays here goes beyond MapML.js, which picks a tile link's stylesheet once:
 * re-picking it when a stylesheet's `disabled` or `href` changes; and that
 * loading logs no MapML warnings, which the contract doesn't cover.
 */

const FIXTURE = '/demo/pmtiles.html';

interface StyleLayerInfo {
  id: string;
  type: string;
  source?: string | undefined;
  sourceLayer?: string | undefined;
}

async function pmtilesLayers(page: Page): Promise<StyleLayerInfo[]> {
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
    const layers = v.renderer.map.getStyle().layers;
    // Composite ids are `map-link-N::<author-id>`; the `::` separator
    // is what disambiguates pmtiles style layers from raster / feature
    // ones.
    return layers
      .filter((l) => l.id.includes('::'))
      .map((l) => ({
        id: l.id,
        type: l.type,
        source: l.source,
        sourceLayer: l['source-layer']
      }));
  });
}

test.describe('pmtiles vector-tile pipeline', () => {
  test('no MapML console warnings on load', async ({ page }) => {
    const warnings: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'warning') warnings.push(msg.text());
    });
    await page.goto(FIXTURE, { waitUntil: 'networkidle' });
    await page.locator('mapml-viewer canvas.maplibregl-canvas').waitFor();
    // Give the async apply pipeline (`whenPmtilesStyleReady` + the
    // fetch) time to complete before we check for warnings.
    await expect.poll(() => pmtilesLayers(page).then((l) => l.length)).toBe(8);
    const mapmlWarnings = warnings.filter((w) => /<map-/.test(w));
    expect(mapmlWarnings, mapmlWarnings.join('\n')).toEqual([]);
  });

  test('flipping `disabled` on a stylesheet cascades \u2014 the tile link re-picks the next-in-scope enabled stylesheet', async ({
    page
  }) => {
    // Ports MapML.js's `map-link-pmtiles-styles.html` light/dark
    // fixture pattern. Two sibling stylesheets share a scope with
    // one pmtiles tile link; the tile link paints with whichever
    // stylesheet is first in document order and `:not([disabled])`.
    // Runtime `disabled` toggles must cascade through
    // `<map-link>`'s attributeChangedCallback so the tile link
    // switches without the author having to remove/re-append the
    // element.
    await page.goto(FIXTURE, { waitUntil: 'networkidle' });
    await page.locator('mapml-viewer canvas.maplibregl-canvas').waitFor();

    // Remove the default lyr-light so only the switching layer is
    // in play, then graft the two-stylesheets template into the
    // viewer.
    await page.evaluate(() => {
      document.querySelector('map-layer[data-testid="lyr-light"]')?.remove();
      const tpl = document.querySelector(
        'template[data-testid="tpl-two-stylesheets"]'
      ) as HTMLTemplateElement;
      const viewer = document.querySelector('mapml-viewer') as HTMLElement;
      viewer.appendChild(tpl.content.cloneNode(true));
    });

    // Initial: light stylesheet (first in DOM, enabled) wins \u2014 8 style layers.
    await expect
      .poll(() => pmtilesLayers(page).then((l) => l.length))
      .toBe(8);

    // Flip the light stylesheet to disabled. The tile link must
    // re-pick the dark stylesheet (4 layers) via the cascade.
    await page.evaluate(() => {
      document
        .querySelector('map-link[data-testid="ss-light"]')
        ?.setAttribute('disabled', '');
    });
    await expect
      .poll(() => pmtilesLayers(page).then((l) => l.length))
      .toBe(4);

    // Re-enable light \u2014 tile link should switch back (first in
    // document order wins again).
    await page.evaluate(() => {
      document
        .querySelector('map-link[data-testid="ss-light"]')
        ?.removeAttribute('disabled');
    });
    await expect
      .poll(() => pmtilesLayers(page).then((l) => l.length))
      .toBe(8);

    // Disabling dark while light is enabled should be a no-op for
    // the tile link (light was already the active pick).
    await page.evaluate(() => {
      document
        .querySelector('map-link[data-testid="ss-dark"]')
        ?.setAttribute('disabled', '');
    });
    // No churn expected: still 8 layers.
    const layersAfter = await pmtilesLayers(page);
    expect(layersAfter.length).toBe(8);
  });

  test('swapping `href` on an in-scope stylesheet live-reloads sibling tile links', async ({
    page
  }) => {
    // Regression: an `href` swap on an already-active
    // `<map-link rel="stylesheet"
    // type="application/vnd.maplibre-style+json">` must re-run the
    // sibling `rel="tile"` link's `#applyVectorTile` against the newly
    // fetched `layers[]`. Identity of the stylesheet element is
    // unchanged, so the pre-fix identity check in
    // `refreshIfStylesheetChanged` short-circuited and left the tile
    // link painting with the stale layers (light \u2014 8 style layers)
    // even after the JSON body changed (dark \u2014 4 style layers).
    //
    // The generation counter bumped inside `#applyPmtilesStylesheet`
    // is what turns the identity match into a mismatch; verify the
    // sibling actually re-picks up the new `layers[]`.
    await page.goto(FIXTURE, { waitUntil: 'networkidle' });
    await page.locator('mapml-viewer canvas.maplibregl-canvas').waitFor();

    // Initial fixture: light stylesheet backs the tile link \u2014 8 style
    // layers rendered.
    await expect
      .poll(() => pmtilesLayers(page).then((l) => l.length))
      .toBe(8);

    // Swap the stylesheet's `href` to the dark JSON (4 layers).
    await page.evaluate(() => {
      const link = document.querySelector(
        'map-layer[data-testid="lyr-light"] > map-link[rel="stylesheet"]'
      ) as HTMLElement;
      link.setAttribute('href', './data/pmtiles-style-dark.json');
    });

    // Sibling tile link should re-apply against the dark JSON's 4
    // `layers[]`. Poll rather than assert-once so the async fetch +
    // re-apply cascade has time to land.
    await expect
      .poll(() => pmtilesLayers(page).then((l) => l.length))
      .toBe(4);

    // Swap back to light (8 layers) to confirm the cascade isn't a
    // one-way trap.
    await page.evaluate(() => {
      const link = document.querySelector(
        'map-layer[data-testid="lyr-light"] > map-link[rel="stylesheet"]'
      ) as HTMLElement;
      link.setAttribute('href', './data/pmtiles-style.json');
    });
    await expect
      .poll(() => pmtilesLayers(page).then((l) => l.length))
      .toBe(8);
  });
});
