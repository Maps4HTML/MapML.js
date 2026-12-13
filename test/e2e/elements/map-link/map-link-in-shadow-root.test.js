// Converted for all implementations (mapml-test docs/PLAN.md). Upstream:
// MapML.js test/e2e/elements/map-link/map-link-in-shadow-root.test.js.
//
// A viewer can be inside another element's shadow root: getMapEl() and
// getLayerEl() of its <map-link>s still return their viewer and
// <map-layer>, for links in a <map-layer src>'s shadow root (two shadow
// boundaries away from the document) and for inline ones, whether in a
// <map-extent> (rel="tile") or a child of the layer or its <map-head>
// (rel="license").
//
// Upstream's tests built on each other's page, tried only the remote tile
// link of a <mapml-viewer> and compared data-testids; here each test loads
// its own page (D4), runs in <mapml-viewer> and <map is="web-map">, in
// CBMTILE on upstream's fixture and in OSMTILE on counterparts (D3), and
// compares the elements themselves, for every link of each layer. The inline
// links come from MapML-MapLibre's tests/in-shadow-root.spec.ts.
import { test, expect } from '@playwright/test';
import { requires, viewerNeeds } from '../../../helpers/capabilities.js';

const PROJECTIONS = {
  CBMTILE: {
    'mapml-viewer': 'map-link-in-shadow-root.html',
    'web-map': 'map-link-in-shadow-root-web-map.html'
  },
  OSMTILE: {
    'mapml-viewer': 'map-link-in-shadow-rootOSMTILE.html',
    'web-map': 'map-link-in-shadow-root-web-mapOSMTILE.html'
  }
};

// For each layer: rel -> whether every link with that rel resolved to the
// expected element. Both layers have at least a license and a tile link.
const resolvesTo = (layer, method, target) =>
  layer.locator('map-link').evaluateAll(
    (links, [method, target]) => {
      const result = {};
      for (const l of links) {
        const rel = l.getAttribute('rel');
        result[rel] = (result[rel] ?? true) && l[method]() === target;
      }
      return result;
    },
    [method, target]
  );

const expectAll = (result, where) => {
  expect(Object.keys(result), `${where} links`).toEqual(
    expect.arrayContaining(['license', 'tile'])
  );
  expect(result, `${where} links`).toEqual(
    Object.fromEntries(Object.keys(result).map((rel) => [rel, true]))
  );
};

for (const [projection, files] of Object.entries(PROJECTIONS)) {
  for (const [viewerName, file] of Object.entries(files)) {
    test.describe(
      `map-link can be inside a shadow root or other custom element (${projection}, ${viewerName})`,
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

        // The remote layer's links are in the layer's shadow root.
        const layers = (page) => ({
          remote: page.getByTestId('test-layer'),
          inline: page.getByTestId('inline-layer')
        });

        test('map-link getMapEl() works in shadow root', async ({ page }) => {
          const map = await viewer.elementHandle();
          for (const [where, layer] of Object.entries(layers(page))) {
            expectAll(await resolvesTo(layer, 'getMapEl', map), where);
          }
        });

        test('map-link getLayerEl() works in shadow root', async ({
          page
        }) => {
          for (const [where, layer] of Object.entries(layers(page))) {
            const layerEl = await layer.elementHandle();
            expectAll(await resolvesTo(layer, 'getLayerEl', layerEl), where);
          }
        });
      }
    );
  }
}
