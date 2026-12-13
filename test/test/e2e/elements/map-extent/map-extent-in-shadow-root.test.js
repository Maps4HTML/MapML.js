// Converted for all implementations (mapml-test docs/PLAN.md). Upstream:
// MapML.js test/e2e/elements/map-extent/map-extent-in-shadow-root.test.js.
//
// A viewer can be inside another element's shadow root: getMapEl() and
// getLayerEl() of its <map-extent>s still return their viewer and
// <map-layer>, for an extent in a <map-layer src>'s shadow root (two shadow
// boundaries away from the document) and for an inline one.
//
// Upstream's tests built on each other's page, tried only the remote extent
// in a <mapml-viewer> and compared data-testids; here each test loads its
// own page (D4), runs in <mapml-viewer> and <map is="web-map">, in CBMTILE on
// upstream's fixture and in OSMTILE on counterparts (D3), and compares the
// elements themselves. The inline extent comes from MapML-MapLibre's
// tests/in-shadow-root.spec.ts.
import { test, expect } from '@playwright/test';
import { requires, viewerNeeds } from '../../../helpers/capabilities.js';

const PROJECTIONS = {
  CBMTILE: {
    'mapml-viewer': 'map-extent-in-shadow-root.html',
    'web-map': 'map-extent-in-shadow-root-web-map.html'
  },
  OSMTILE: {
    'mapml-viewer': 'map-extent-in-shadow-rootOSMTILE.html',
    'web-map': 'map-extent-in-shadow-root-web-mapOSMTILE.html'
  }
};

for (const [projection, files] of Object.entries(PROJECTIONS)) {
  for (const [viewerName, file] of Object.entries(files)) {
    test.describe(
      `map-extent can be inside a shadow root or other custom element (${projection}, ${viewerName})`,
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

        // The remote layer's extent is in the layer's shadow root.
        const extents = (page) => ({
          remote: {
            extent: page.getByTestId('test-layer').locator('map-extent'),
            layer: page.getByTestId('test-layer')
          },
          inline: {
            extent: page.getByTestId('inline-extent'),
            layer: page.getByTestId('inline-layer')
          }
        });

        test('map-extent getMapEl() works in shadow root', async ({ page }) => {
          const map = await viewer.elementHandle();
          for (const [where, { extent }] of Object.entries(extents(page))) {
            expect(
              await extent.evaluate((me, map) => me.getMapEl() === map, map),
              `${where} extent`
            ).toBe(true);
          }
        });

        test('map-extent getLayerEl() works in shadow root', async ({
          page
        }) => {
          for (const [where, { extent, layer }] of Object.entries(
            extents(page)
          )) {
            const layerEl = await layer.elementHandle();
            expect(
              await extent.evaluate(
                (me, layerEl) => me.getLayerEl() === layerEl,
                layerEl
              ),
              `${where} extent`
            ).toBe(true);
          }
        });
      }
    );
  }
}
