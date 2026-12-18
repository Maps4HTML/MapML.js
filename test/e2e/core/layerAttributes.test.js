// Converted for all implementations (mapml-test docs/PLAN.md). Upstream:
// MapML.js test/e2e/core/layerAttributes.test.js. Upstream opened one page in a
// persistent context and let each test build on what the previous one left
// (the "added" test re-checked the layer the "removed" test had unchecked; the
// opacity getter read the value the setter test had set). It found the layer
// control's checkbox by Leaflet's DOM, judged the control hidden by its
// `hidden` attribute, and read the opacity slider through the private
// `_layerControlHTML`. Here each test loads its own page (D4), in CBMTILE on
// upstream's fixture and again in OSMTILE on its counterpart,
// historyOSMTILE.html (D3). The layer's checkbox and opacity slider are found
// by role in the layer control (`data-testid="layer-control"`), and the
// control is judged by visibility (CONTRACT.md, "Controls"). Upstream's move
// to the map's current view is a small pan: Leaflet fires moveend for a move
// to where the map already is, OpenLayers doesn't, so `disabled` wasn't
// re-validated.
import { test, expect } from '@playwright/test';
import { requires } from '../../helpers/capabilities.js';
import { expectControls } from '../../helpers/viewer.js';

const PROJECTIONS = {
  // `pan`: a small move from the fixture's initial view (lat, lon, zoom)
  // that keeps the layer in bounds.
  CBMTILE: {
    file: 'mapml-viewer.html',
    label: 'CBMT - INLINE',
    pan: [47, -90, 0]
  },
  OSMTILE: {
    file: 'historyOSMTILE.html',
    label: 'OSMTILE - INLINE',
    pan: [-30, 10, 2]
  }
};

const viewer = (page) => page.getByTestId('testviewer');
const layer = (page) => page.getByTestId('testlayer');

async function open(page, file) {
  await page.goto(file, { waitUntil: 'networkidle' });
  await page.waitForLoadState('load');
  await viewer(page).evaluate((v) => v.whenLayersReady());
}

for (const [projection, { file, label, pan }] of Object.entries(PROJECTIONS)) {
  test.describe(
    `Layer attribute tests (${projection})`,
    { tag: `@${projection}` },
    () => {
      requires(test, projection);

      test.beforeEach(async ({ page }) => {
        await open(page, file);
      });

      const layerControl = (page) => viewer(page).getByTestId('layer-control');
      const layerGroup = (page) =>
        layerControl(page).getByRole('group', { name: label, exact: true });
      const layerCheckbox = (page) =>
        layerGroup(page).getByRole('checkbox', { name: label, exact: true });

      test.describe('Checked attribute tests', () => {
        test('Check attribute removed', async ({ page }) => {
          await layer(page).evaluate((l) => l.removeAttribute('checked'));
          await layerControl(page).hover();
          await expect(layerCheckbox(page)).not.toBeChecked();
        });

        test('Check attribute added', async ({ page }) => {
          await layer(page).evaluate((l) => l.removeAttribute('checked'));
          await layerControl(page).hover();
          await expect(layerCheckbox(page)).not.toBeChecked();
          await layer(page).evaluate((l) => l.setAttribute('checked', ''));
          await expect(layerCheckbox(page)).toBeChecked();
        });
      });

      test.describe('Hidden attribute tests', () => {
        // The fixture has a single layer, so hiding it leaves the layer
        // control with nothing to list.
        test('Control panel hidden when no layers/all layers hidden', async ({
          page
        }) => {
          await expectControls(page, { layer: 'shown' });
          await layer(page).evaluate((l) => l.setAttribute('hidden', ''));
          await expectControls(page, { layer: 'hidden' });
        });

        test('Control panel unhidden when at least one layer with no hidden attribute', async ({
          page
        }) => {
          await layer(page).evaluate((l) => l.setAttribute('hidden', ''));
          await expectControls(page, { layer: 'hidden' });
          await layer(page).evaluate((l) => l.removeAttribute('hidden'));
          await expectControls(page, { layer: 'shown' });
        });
      });

      test.describe('Disabled attributes test', () => {
        test('Setting disabled, attribute reset on update/move', async ({
          page
        }) => {
          await layer(page).evaluate((l) => l.setAttribute('disabled', ''));
          // Upstream zoomed to the map's current view, which still fires a
          // moveend in Leaflet; elsewhere nothing moves, so nothing is
          // re-validated. A real move tests what upstream meant.
          await viewer(page).evaluate(
            (map, [lat, lon, zoom]) => map.zoomTo(lat, lon, zoom),
            pan
          );
          await expect(layer(page)).not.toHaveAttribute('disabled');
        });
      });

      test.describe('Opacity setters & getters test', () => {
        test.beforeEach(async ({ page }) => {
          await layer(page).evaluate((l) => (l.opacity = 0.4));
        });

        test('Setting opacity', async ({ page }) => {
          // The slider is in the layer's settings, which start closed; the
          // settings button is found by its aria-expanded, not its
          // (localized) title. The layer's own slider comes before any of
          // its extents'.
          await layerControl(page).hover();
          await layerGroup(page).getByRole('button', { expanded: false }).click();
          await layerGroup(page).getByText('Opacity', { exact: true }).click();
          await expect(
            layerGroup(page).getByRole('slider', { name: 'Opacity' }).first()
          ).toHaveValue('0.4');
        });

        test('Getting appropriate opacity', async ({ page }) => {
          expect(await layer(page).evaluate((l) => l.opacity)).toEqual(0.4);
        });
      });
    }
  );
}
