// Converted for all implementations (mapml-test docs/PLAN.md). Upstream:
// MapML.js test/e2e/core/mismatchedLayerWithMap.test.js.
//
// A layer whose content is in another projection than its map's is disabled
// and isn't drawn (MapML.js d3f84193, "Doesn't add leaflet layer if
// projection isnt a match"). Upstream put a CBMTILE layer and an OSMTILE
// layer in a CBMTILE <map is="web-map"> and in an OSMTILE <mapml-viewer>,
// found the layer control by Leaflet's classes and read each layer's
// `disabled` attribute, in one persistent context.
//
// Here each test loads its own page (D4), with both viewer elements in both
// projections. Besides upstream's `disabled` check: the mismatched layer
// fetches nothing (D5), a layer with an extent in each projection stays
// enabled with only its other extent disabled, an author can't set or clear
// an extent's `disabled`, and the layer control marks what is disabled.
//
// Upstream also right-clicked the mismatched layer's name and expected the
// layer menu's `style.display` to be '': written when MapML.js didn't open
// the layer menu for such a layer (492c967d). It has since opened it (as for
// any disabled layer, see core/layerContextMenu) and shows menus with
// `hidden`, so the check had become vacuous. It is dropped.
import { test, expect } from '@playwright/test';
import { requires, viewerNeeds } from '../../helpers/capabilities.js';
import { settledMapPixels, trackRequests } from '../../helpers/render.js';
import { VIEWERS } from '../../helpers/viewer.js';

// Upstream's two layers, then one with an extent in each projection, whose
// tiles are the same but reached through /data, so its requests can be told
// apart.
const LAYERS = `
  <map-layer label="CBMT" checked>
    <map-extent units="CBMTILE" checked="checked" hidden="hidden">
      <map-input name="z" type="zoom" value="17" min="0" max="17"></map-input>
      <map-input name="y" type="location" units="tilematrix" axis="row" min="29750" max="34475"></map-input>
      <map-input name="x" type="location" units="tilematrix" axis="column" min="26484" max="32463"></map-input>
      <map-link rel="tile" tref="tiles/cbmt/{z}/c{x}_r{y}.png"></map-link>
    </map-extent>
  </map-layer>
  <map-layer label="OpenStreetMap" checked>
    <map-extent units="OSMTILE" checked="checked" hidden="hidden">
      <map-input name="z" type="zoom" value="18" min="0" max="18"></map-input>
      <map-input name="x" type="location" units="tilematrix" axis="column" min="0" max="262144"></map-input>
      <map-input name="y" type="location" units="tilematrix" axis="row" min="0" max="262144"></map-input>
      <map-link rel="tile" tref="tiles/osmtile/{z}/{x}/{y}.png"></map-link>
    </map-extent>
  </map-layer>
  <map-layer label="Both projections" checked>
    <map-extent label="Lambert tiles" units="CBMTILE" checked>
      <map-input name="z" type="zoom" value="17" min="0" max="17"></map-input>
      <map-input name="y" type="location" units="tilematrix" axis="row" min="29750" max="34475"></map-input>
      <map-input name="x" type="location" units="tilematrix" axis="column" min="26484" max="32463"></map-input>
      <map-link rel="tile" tref="data/cbmt/{z}/c{x}_r{y}.png"></map-link>
    </map-extent>
    <map-extent label="Web Mercator tiles" units="OSMTILE" checked>
      <map-input name="z" type="zoom" value="18" min="0" max="18"></map-input>
      <map-input name="x" type="location" units="tilematrix" axis="column" min="0" max="262144"></map-input>
      <map-input name="y" type="location" units="tilematrix" axis="row" min="0" max="262144"></map-input>
      <map-link rel="tile" tref="data/osmtile/{z}/{x}/{y}.png"></map-link>
    </map-extent>
  </map-layer>`;

// Per map projection: the layer and extent in it, the ones in the other
// projection, and the tile folder of each.
const PROJECTIONS = {
  CBMTILE: {
    layer: 'CBMT',
    otherLayer: 'OpenStreetMap',
    extent: 'Lambert tiles',
    otherExtent: 'Web Mercator tiles',
    tiles: 'cbmt',
    otherTiles: 'osmtile'
  },
  OSMTILE: {
    layer: 'OpenStreetMap',
    otherLayer: 'CBMT',
    extent: 'Web Mercator tiles',
    otherExtent: 'Lambert tiles',
    tiles: 'osmtile',
    otherTiles: 'cbmt'
  }
};

const BOTH = 'Both projections';

const mapLayer = (page, label) => page.locator(`map-layer[label="${label}"]`);
const mapExtent = (page, label) =>
  page.locator(`map-extent[label="${label}"]`);
const layerControl = (page) => page.getByTestId('layer-control');
const group = (scope, name) =>
  scope.getByRole('group', { name, exact: true });
const checkbox = (scope, name) =>
  scope.getByRole('checkbox', { name, exact: true });

// Tile requests from a layer's own extents (tiles/) or from BOTH's (data/).
const requested = (requests, prefix, folder) =>
  requests.count(new RegExp(`/${prefix}/${folder}/`));

for (const [projection, p] of Object.entries(PROJECTIONS)) {
  for (const [is, { selector }] of Object.entries(VIEWERS)) {
    test.describe(
      `Layers in another projection than the map's (${projection}, ${is})`,
      { tag: [`@${projection}`, `@${is}`] },
      () => {
        requires(test, projection, ...viewerNeeds(is));

        let requests;
        test.beforeEach(async ({ page }) => {
          requests = trackRequests(page, /\/(tiles|data)\/(cbmt|osmtile)\//);
          await page.goto('empty.html', { waitUntil: 'networkidle' });
          const open = is === 'web-map' ? 'map is="web-map"' : is;
          const close = is === 'web-map' ? 'map' : is;
          await page.setContent(
            `<!doctype html>
            <html>
            <head>
              <meta charset="UTF-8">
              <script type="module" src="mapml.js"></script>
              <style>* {margin: 0; padding: 0;}</style>
            </head>
            <body>
              <${open} style="width:500px;height:500px" projection="${projection}" zoom="2" lat="45" lon="-90" controls>${LAYERS}
              </${close}>
            </body>
            </html>`,
            { waitUntil: 'networkidle' }
          );
          await page.locator(selector).evaluate((v) => v.whenLayersReady());
        });

        test("The layer in the map's projection is enabled, the other is disabled", async ({
          page
        }) => {
          await expect(mapLayer(page, p.otherLayer)).toHaveAttribute(
            'disabled'
          );
          await expect(mapLayer(page, p.layer)).not.toHaveAttribute(
            'disabled'
          );
          await expect(
            mapLayer(page, p.otherLayer).locator('map-extent')
          ).toHaveAttribute('disabled');
          await expect(
            mapLayer(page, p.layer).locator('map-extent')
          ).not.toHaveAttribute('disabled');
        });

        test('A layer with an extent in each projection stays enabled', async ({
          page
        }) => {
          await expect(mapExtent(page, p.otherExtent)).toHaveAttribute(
            'disabled'
          );
          await expect(mapExtent(page, p.extent)).not.toHaveAttribute(
            'disabled'
          );
          await expect(mapLayer(page, BOTH)).not.toHaveAttribute('disabled');
        });

        test("An extent's disabled is its own, not the author's", async ({
          page
        }) => {
          await expect(mapExtent(page, p.otherExtent)).toHaveAttribute(
            'disabled'
          );
          await mapExtent(page, p.otherExtent).evaluate((e) =>
            e.removeAttribute('disabled')
          );
          await mapExtent(page, p.extent).evaluate((e) =>
            e.setAttribute('disabled', '')
          );
          // re-validated when the map moves (as for a layer, see
          // core/layerAttributes)
          await page.locator(selector).evaluate((v) => v.zoomTo(46, -80, 3));
          await expect(mapExtent(page, p.otherExtent)).toHaveAttribute(
            'disabled'
          );
          await expect(mapExtent(page, p.extent)).not.toHaveAttribute(
            'disabled'
          );
        });

        test("Only content in the map's projection is fetched", async ({
          page
        }) => {
          const expectFetched = async () => {
            await settledMapPixels(page, selector);
            expect(requested(requests, 'tiles', p.tiles)).toBeGreaterThan(0);
            expect(requested(requests, 'data', p.tiles)).toBeGreaterThan(0);
            expect(requested(requests, 'tiles', p.otherTiles)).toBe(0);
            expect(requested(requests, 'data', p.otherTiles)).toBe(0);
          };
          await expectFetched();

          requests.clear();
          await page.locator(selector).evaluate(
            (v) =>
              new Promise((resolve) => {
                v.addEventListener('map-moveend', resolve, { once: true });
                v.zoomTo(46, -80, 3);
              })
          );
          await expect
            .poll(() => requested(requests, 'tiles', p.tiles))
            .toBeGreaterThan(0);
          await expectFetched();
        });

        test('The layer control marks what is disabled', async ({ page }) => {
          await layerControl(page).hover();

          const other = group(layerControl(page), p.otherLayer);
          await expect(checkbox(other, p.otherLayer)).toBeDisabled();
          await expect(
            other.getByText(p.otherLayer, { exact: true })
          ).toHaveCSS('font-style', 'italic');
          // its settings stay reachable
          await expect(
            other.getByRole('button', { expanded: false })
          ).toBeEnabled();

          const layer = group(layerControl(page), p.layer);
          await expect(checkbox(layer, p.layer)).toBeEnabled();
          await expect(layer.getByText(p.layer, { exact: true })).toHaveCSS(
            'font-style',
            'normal'
          );

          const both = group(layerControl(page), BOTH);
          await expect(checkbox(both, BOTH)).toBeEnabled();
          await both.getByRole('button', { expanded: false }).click();
          await expect(checkbox(both, p.otherExtent)).toBeDisabled();
          await expect(
            both.getByText(p.otherExtent, { exact: true })
          ).toHaveCSS('font-style', 'italic');
          await expect(checkbox(both, p.extent)).toBeEnabled();
        });
      }
    );
  }
}
