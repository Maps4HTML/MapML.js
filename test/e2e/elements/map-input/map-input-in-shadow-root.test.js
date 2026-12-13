// Converted for all implementations (mapml-test docs/PLAN.md). Upstream:
// MapML.js test/e2e/elements/map-input/map-input-in-shadow-root.test.js.
//
// A viewer can be inside another element's shadow root: getMapEl() and
// getLayerEl() of its <map-input>s still return their viewer and
// <map-layer>, for inputs in a <map-layer src>'s shadow root (two shadow
// boundaries away from the document) and for inline ones.
//
// Upstream's tests built on each other's page, tried only one remote input
// in a <mapml-viewer> and compared data-testids; here each test loads its
// own page (D4), runs in <mapml-viewer> and <map is="web-map">, in CBMTILE on
// upstream's fixture and in OSMTILE on counterparts (D3), and compares the
// elements themselves, for every input (zoom and location) of each layer.
// The inline inputs come from MapML-MapLibre's tests/in-shadow-root.spec.ts.
import { test, expect } from '@playwright/test';
import { requires, viewerNeeds } from '../../../helpers/capabilities.js';

const PROJECTIONS = {
  CBMTILE: {
    'mapml-viewer': 'map-input-in-shadow-root.html',
    'web-map': 'map-input-in-shadow-root-web-map.html'
  },
  OSMTILE: {
    'mapml-viewer': 'map-input-in-shadow-rootOSMTILE.html',
    'web-map': 'map-input-in-shadow-root-web-mapOSMTILE.html'
  }
};

for (const [projection, files] of Object.entries(PROJECTIONS)) {
  for (const [viewerName, file] of Object.entries(files)) {
    test.describe(
      `map-input can be inside a shadow root or other custom element (${projection}, ${viewerName})`,
      { tag: [`@${projection}`, `@${viewerName}`] },
      () => {
        requires(test, projection, ...viewerNeeds(viewerName));

        let viewer;
        test.beforeEach(async ({ page }) => {
          await page.goto(file, { waitUntil: 'networkidle' });
          await page.waitForLoadState('load');
          viewer = page.getByTestId('viewer');
          // the viewer is in <host-element>'s shadow root
          expect(
            await viewer.evaluate(
              (map) =>
                map.getRootNode() ===
                document.querySelector('host-element').shadowRoot
            )
          ).toBe(true);
          await viewer.evaluate((map) => map.whenLayersReady());
        });

        // The remote layer's inputs are in the layer's shadow root.
        const layers = (page) => ({
          remote: page.getByTestId('test-layer'),
          inline: page.getByTestId('inline-layer')
        });

        test('map-input getMapEl() works in shadow root', async ({ page }) => {
          const map = await viewer.elementHandle();
          for (const [where, layer] of Object.entries(layers(page))) {
            expect(
              await layer
                .locator('map-input')
                .evaluateAll(
                  (inputs, map) =>
                    Object.fromEntries(
                      inputs.map((i) => [
                        i.getAttribute('name'),
                        i.getMapEl() === map
                      ])
                    ),
                  map
                ),
              `${where} inputs`
            ).toEqual({ z: true, x: true, y: true });
          }
        });

        test('map-input getLayerEl() works in shadow root', async ({
          page
        }) => {
          for (const [where, layer] of Object.entries(layers(page))) {
            const layerEl = await layer.elementHandle();
            expect(
              await layer
                .locator('map-input')
                .evaluateAll(
                  (inputs, layerEl) =>
                    Object.fromEntries(
                      inputs.map((i) => [
                        i.getAttribute('name'),
                        i.getLayerEl() === layerEl
                      ])
                    ),
                  layerEl
                ),
              `${where} inputs`
            ).toEqual({ z: true, x: true, y: true });
          }
        });
      }
    );
  }
}
