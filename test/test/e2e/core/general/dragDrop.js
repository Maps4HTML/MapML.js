// The scenarios of core/dragDrop.test.js (<mapml-viewer>) and
// core/dragDropMap.test.js (<map is="web-map">), which upstream (MapML.js
// test/e2e/core/dragDrop.test.js and dragDropMap.test.js) duplicated.
//
// Upstream counted the layer control's Leaflet fieldsets after each drop,
// in one page that each test added to. Here each test loads its own page
// (D4), checks that the dropped layer is in the viewer's `layers`, with the
// content dropped, and listed in the layer control by name, as a user meets
// it; in CBMTILE on upstream's fixtures and again in OSMTILE on counterparts
// (D3). The dropped <map-layer> markup and URL are in the map's projection.
// From MapML-OpenLayers' test/drag-drop.test.js and MapML-MapLibre's
// tests/drag-drop.spec.ts: the dropped content is checked, and dragover is
// cancelled, without which a real drop never reaches the map.
import { test, expect } from '@playwright/test';
import { requires, viewerNeeds } from '../../../helpers/capabilities.js';
import { VIEWERS } from '../../../helpers/viewer.js';

const GEOJSON =
  '{ "type": "FeatureCollection", "features": [ { "type": "Feature", "properties": {}, "geometry": { "coordinates": [ [ -79.81317924469873, 43.57621615843999 ], [ -80.67304547572238, 43.287051102433196 ] ], "type": "LineString" } } ] }';

const mapLayer = (projection) =>
  `<map-layer label="Ottawa" checked> <map-meta name="projection" content="${projection}"></map-meta> <map-meta name="cs" content="gcrs"></map-meta> <map-feature> <map-featurecaption>Ottawa</map-featurecaption> <map-geometry> <map-point class="ottawa"> <map-coordinates>-75.697193 45.421530</map-coordinates> </map-point> </map-geometry> </map-feature> </map-layer>`;

// What each projection's fixture starts with, and the MapML document dropped
// on it.
const PROJECTIONS = {
  CBMTILE: {
    base: 'Canada Base Map - Transportation (CBMT)',
    url: 'data/query/DouglasFir',
    title:
      'Natural Resources Canada - Douglas Fir (Genus Pseudotsuga) 250m resolution'
  },
  OSMTILE: {
    base: 'OpenStreetMap (test tiles)',
    url: 'data/osmtile/us_pop_density_osmtile.mapml',
    title: 'US Population Density'
  }
};

/**
 * `fixtures`: the fixture file for each projection, e.g.
 * `{ CBMTILE: 'dragDrop.html', OSMTILE: 'dragDropOSMTILE.html' }`.
 */
export default function dragDrop(viewerKind, fixtures) {
  const VIEWER = VIEWERS[viewerKind].selector;

  const labels = (page) =>
    page
      .locator(VIEWER)
      .evaluate((viewer) => [...viewer.layers].map((l) => l.label));
  const layerControl = (page) => page.getByTestId('layer-control');
  // The named layer's group in the (opened) layer control.
  const listed = async (page, name) => {
    await layerControl(page).hover();
    return layerControl(page).getByRole('group', { name, exact: true });
  };

  async function drop(page, text) {
    const dataTransfer = await page.evaluateHandle((text) => {
      const dt = new DataTransfer();
      dt.items.add(text, 'text/plain');
      return dt;
    }, text);
    await page.dispatchEvent(VIEWER, 'drop', { dataTransfer });
  }

  for (const [projection, file] of Object.entries(fixtures)) {
    const { base, url, title } = PROJECTIONS[projection];

    test.describe(
      `Drag and Drop Layers (map-layer, GeoJSON, Link) to ${viewerKind} (${projection})`,
      { tag: [`@${projection}`, `@${viewerKind}`] },
      () => {
        requires(test, projection, ...viewerNeeds(viewerKind));

        test.beforeEach(async ({ page }) => {
          // The dropped Douglas Fir layer's images come from a remote WMS.
          await page.route(/^https?:\/\/nfi\.nfis\.org\//, (route) =>
            route.abort()
          );
          await page.goto(file, { waitUntil: 'networkidle' });
          await page.waitForLoadState('load');
          await page
            .locator(VIEWER)
            .evaluate((viewer) => viewer.whenLayersReady());
          expect(await labels(page)).toEqual([base]);
        });

        test('Drag and drop of valid mapml URL', async ({ page }) => {
          const href = new URL(url, page.url()).href;
          await drop(page, href);

          // The document is fetched before the layer is added.
          await expect.poll(() => labels(page)).toEqual([base, title]);
          expect(
            await page
              .locator(VIEWER)
              .evaluate((viewer) => viewer.layers[1].src)
          ).toBe(href);
          await expect(await listed(page, title)).toBeVisible();
        });

        test('Drag and drop of valid geoJSON', async ({ page }) => {
          await drop(page, GEOJSON);

          await expect.poll(async () => (await labels(page)).length).toBe(2);
          const { label, geometries } = await page
            .locator(VIEWER)
            .evaluate((viewer) => ({
              label: viewer.layers[1].label,
              geometries: [
                ...viewer.layers[1].querySelectorAll(
                  'map-feature map-geometry > *'
                )
              ].map((g) => g.localName)
            }));
          expect(geometries).toEqual(['map-linestring']);
          await expect(await listed(page, label)).toBeVisible();
        });

        test('Drag and drop of valid map-layer', async ({ page }) => {
          await drop(page, mapLayer(projection));

          await expect.poll(() => labels(page)).toEqual([base, 'Ottawa']);
          expect(
            await page
              .locator(VIEWER)
              .evaluate((viewer) =>
                viewer.layers[1]
                  .querySelector('map-featurecaption')
                  .textContent.trim()
              )
          ).toBe('Ottawa');
          await expect(await listed(page, 'Ottawa')).toBeVisible();
        });

        test('Drag and drop of Invalid text', async ({ page }) => {
          // Text that is neither a URL nor markup nor JSON is rejected as
          // soon as it is dropped: there is nothing to wait for.
          await drop(page, 'This is an invalid layer yo!');

          expect(await labels(page)).toEqual([base]);
          await expect(await listed(page, base)).toBeVisible();
        });

        test('Dragging over the map lets a drop happen', async ({ page }) => {
          // A dragover that isn't cancelled makes the browser refuse the
          // drop.
          const cancelled = await page.locator(VIEWER).evaluate((viewer) => {
            const dt = new DataTransfer();
            dt.items.add('anything', 'text/plain');
            const event = new DragEvent('dragover', {
              bubbles: true,
              cancelable: true,
              dataTransfer: dt
            });
            viewer.dispatchEvent(event);
            return event.defaultPrevented;
          });
          expect(cancelled).toBe(true);
        });
      }
    );
  }
}
