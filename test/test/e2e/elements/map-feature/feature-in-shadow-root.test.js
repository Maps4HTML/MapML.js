// Converted for all implementations (mapml-test docs/PLAN.md). Upstream:
// MapML.js test/e2e/elements/map-feature/feature-in-shadow-root.test.js.
//
// A viewer can be inside another element's shadow root: getMapEl() and
// getLayerEl() of its <map-feature>s still return their viewer and
// <map-layer>, for a feature in a <map-layer src>'s shadow root (two shadow
// boundaries away from the document) and for an inline one.
//
// Upstream's tests built on each other's page, tried only the remote feature
// in a <mapml-viewer> and compared data-testids; here each test loads its
// own page (D4), runs in <mapml-viewer> and <map is="web-map">, in CBMTILE on
// upstream's fixture and in OSMTILE on counterparts (D3), and compares the
// elements themselves. The inline feature comes from MapML-MapLibre's
// tests/in-shadow-root.spec.ts.
import { test, expect } from '@playwright/test';
import { requires, viewerNeeds } from '../../../helpers/capabilities.js';

const PROJECTIONS = {
  CBMTILE: {
    'mapml-viewer': 'feature-in-shadow-root.html',
    'web-map': 'feature-in-shadow-root-web-map.html'
  },
  OSMTILE: {
    'mapml-viewer': 'feature-in-shadow-rootOSMTILE.html',
    'web-map': 'feature-in-shadow-root-web-mapOSMTILE.html'
  }
};

for (const [projection, files] of Object.entries(PROJECTIONS)) {
  for (const [viewerName, file] of Object.entries(files)) {
    test.describe(
      `map-feature can be inside a shadow root or other custom element (${projection}, ${viewerName})`,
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

        // The remote layer's feature is in the layer's shadow root.
        const features = (page) => ({
          remote: {
            feature: page.getByTestId('test-layer').getByTestId('hareg'),
            layer: page.getByTestId('test-layer')
          },
          inline: {
            feature: page.getByTestId('inline-feature'),
            layer: page.getByTestId('inline-layer')
          }
        });

        test('map-feature getMapEl() works in shadow root', async ({
          page
        }) => {
          const map = await viewer.elementHandle();
          for (const [where, { feature }] of Object.entries(features(page))) {
            expect(
              await feature.evaluate((f, map) => f.getMapEl() === map, map),
              `${where} feature`
            ).toBe(true);
          }
        });

        test('map-feature getLayerEl() works in shadow root', async ({
          page
        }) => {
          for (const [where, { feature, layer }] of Object.entries(
            features(page)
          )) {
            const layerEl = await layer.elementHandle();
            expect(
              await feature.evaluate(
                (f, layerEl) => f.getLayerEl() === layerEl,
                layerEl
              ),
              `${where} feature`
            ).toBe(true);
          }
        });
      }
    );
  }
}
