// Converted for all implementations (mapml-test docs/PLAN.md). Upstream:
// MapML.js test/e2e/layers/layerLabel.test.js.
//
// A <map-layer> named by neither a <map-title> nor a label attribute is
// named with its viewer's locale's dfLayer ("Layer"), through its label and
// in the layer control.
//
// Upstream opened one persistent context, slept before reading the label
// and read the name from the layer control's .mapml-layer-item-toggle.
// Here each test loads its own page and waits for the layers (D4), in
// CBMTILE on upstream's fixture and again in OSMTILE on a counterpart,
// layerLabelOSMTILE.html (D3), and finds the layer in the control by role
// and name (CONTRACT.md, "Layer control"). Each fixture now also has a
// viewer with lang="fr", whose unnamed layer is named in French ("Couche").
//
// Moved in: MapML-MapLibre tests/smoke.spec.ts 'Unnamed <map-layer>
// defaults its label to "Layer" and renders that in the control'.
import { test, expect } from '@playwright/test';
import { requires } from '../../helpers/capabilities.js';

const PROJECTIONS = {
  CBMTILE: 'layerLabel.html',
  OSMTILE: 'layerLabelOSMTILE.html'
};
// The viewers' locales' dfLayer.
const LOCALES = {
  English: { viewer: 'mapml-viewer:not([lang])', name: 'Layer' },
  French: { viewer: 'mapml-viewer[lang="fr"]', name: 'Couche' }
};

const group = (scope, name) =>
  scope.getByRole('group', { name, exact: true });
const checkbox = (scope, name) =>
  group(scope, name).getByRole('checkbox', { name, exact: true });

for (const [projection, file] of Object.entries(PROJECTIONS)) {
  test.describe(
    `Layer Label Tests (${projection})`,
    { tag: `@${projection}` },
    () => {
      requires(test, projection);

      test.beforeEach(async ({ page }) => {
        await page.goto(file, { waitUntil: 'networkidle' });
        await page.waitForLoadState('load');
        for (const v of await page.locator('mapml-viewer').all()) {
          await v.evaluate((v) => v.whenLayersReady());
        }
      });

      for (const [language, l] of Object.entries(LOCALES)) {
        test.describe(`${language} viewer`, () => {
          const viewer = (page) => page.locator(l.viewer);

          test(`Name of unnamed layer is ${l.name}`, async ({ page }) => {
            const label = await viewer(page)
              .locator('map-layer')
              .evaluate((layer) => layer.label);
            expect(label).toEqual(l.name);
          });

          test(`Unnamed layer shows up as ${l.name} in layer control`, async ({
            page
          }) => {
            const layerControl = viewer(page).getByTestId('layer-control');
            await layerControl.hover();
            await expect(group(layerControl, l.name)).toBeVisible();
            await expect(checkbox(layerControl, l.name)).toBeChecked();
          });
        });
      }
    }
  );
}
