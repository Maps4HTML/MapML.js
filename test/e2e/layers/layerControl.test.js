// Converted for all implementations (mapml-test docs/PLAN.md). Upstream:
// MapML.js test/e2e/layers/layerControl.test.js.
//
// The layer control while its only layer is hidden, and keyboard toggling
// of a layer's and an extent's checkbox, which must leave focus on the
// checkbox.
//
// Upstream ran each describe in one persistent context (the second with
// slowMo: 250) where each test went on from the state the previous one
// left, judged the control hidden by the `hidden` attribute of a Leaflet
// container (quarantined as Leaflet-only), and pressed a fixed run of Tabs
// and Enters without checking where focus went. Here each test loads its
// own page (D4), in OSMTILE on upstream's fixture and again in CBMTILE on
// a counterpart, layerControlCBMTILE.html (D3); the fixture's tiles are now
// the local ones (D8), at a zoom they exist for. The control is judged by
// visibility (CONTRACT.md, "Controls"), and the keyboard walk is upstream's
// keys, from the layer control's toggle, with focus checked at each step
// (CONTRACT.md, "Layer control"). The slowMo hid that MapML.js moves focus
// to the first checkbox a task after Enter; the check waits for it.
//
// Moved in: from MapML-OpenLayers test/hidden-toggle.test.js, a hidden
// layer is listed only once unhidden, and unlisted when hidden again; from
// MapML-MapLibre tests/smoke.spec.ts, the layer's checkbox hides and
// re-shows what it draws (by pixels, D5), and toggling an extent's checkbox
// doesn't close the layer's settings; and (port tests, batch 10) a layer's
// remove button removes it, its group and its drawing.
import { test, expect } from '@playwright/test';
import { requires } from '../../helpers/capabilities.js';
import { expectControls } from '../../helpers/viewer.js';
import {
  countDifferingPixels,
  mapPixels,
  settledMapPixels
} from '../../helpers/render.js';

const PROJECTIONS = {
  OSMTILE: { file: 'layerControl.html', testid: 'osm-layer', label: 'OpenStreetMap' },
  CBMTILE: { file: 'layerControlCBMTILE.html', testid: 'cbmt-layer', label: 'CBMT' }
};
// The layer's one extent has no label: it's named with the locale's
// dfExtent.
const EXTENT = 'Sub-layer';

const VIEWER = 'mapml-viewer';
const SIZE = 200;
// MapML-MapLibre's GPU may round a channel one level differently between
// two renders of the same thing.
const TOLERANCE = 2;

const viewer = (page) => page.locator(VIEWER);
const layerControl = (page) => page.getByTestId('layer-control');
const group = (scope, name) =>
  scope.getByRole('group', { name, exact: true });
const checkbox = (scope, name) =>
  group(scope, name).getByRole('checkbox', { name, exact: true });

async function open(page, file) {
  await page.goto(file, { waitUntil: 'networkidle' });
  await page.waitForLoadState('load');
  await viewer(page).evaluate((v) => v.whenLayersReady());
}

// Tab from the map until focus reaches the layer control's toggle (however
// many controls precede it), then Enter to open it.
async function openWithKeyboard(page) {
  await viewer(page).focus();
  const inLayerControl = () =>
    layerControl(page).evaluate((c) => c.matches(':focus-within'));
  for (let i = 0; i < 20 && !(await inLayerControl()); i++) {
    await page.keyboard.press('Tab');
  }
  expect(await inLayerControl(), 'Tab reaches the layer control').toBe(true);
  await page.keyboard.press('Enter');
}

for (const [projection, p] of Object.entries(PROJECTIONS)) {
  test.describe(
    `Layer control tests (${projection})`,
    { tag: `@${projection}` },
    () => {
      requires(test, projection);

      const layer = (page) => page.getByTestId(p.testid);
      const unhide = async (page) => {
        await layer(page).evaluate((l) => l.removeAttribute('hidden'));
        await expectControls(page, { layer: 'shown' });
      };

      test.beforeEach(async ({ page }) => {
        await open(page, p.file);
      });

      test.describe('Control Layer Panel Tests', () => {
        test('Control panel hidden when no layers/all layers hidden', async ({
          page
        }) => {
          await expectControls(page, { layer: 'hidden' });
        });

        test('Control panel shown when layers are on map', async ({ page }) => {
          await unhide(page);
        });

        test('A hidden layer is listed only while it is not hidden', async ({
          page
        }) => {
          await viewer(page).evaluate(async (v, projection) => {
            const l = document.createElement('map-layer');
            l.label = 'Another layer';
            l.checked = true;
            l.innerHTML = `<map-meta name="projection" content="${projection}"></map-meta>`;
            v.appendChild(l);
            await l.whenReady();
          }, projection);
          await expectControls(page, { layer: 'shown' });
          await layerControl(page).hover();
          await expect(group(layerControl(page), 'Another layer')).toBeVisible();
          await expect(group(layerControl(page), p.label)).toHaveCount(0);

          await layer(page).evaluate((l) => l.removeAttribute('hidden'));
          await expect(group(layerControl(page), p.label)).toBeVisible();

          await layer(page).evaluate((l) => l.setAttribute('hidden', ''));
          await expect(group(layerControl(page), p.label)).toHaveCount(0);
          await expect(group(layerControl(page), 'Another layer')).toBeVisible();
        });

        // From MapML-MapLibre tests/smoke.spec.ts (port tests, batch 10).
        test("A layer's remove button removes the layer", async ({ page }) => {
          await unhide(page);
          const drawn = await settledMapPixels(page, VIEWER, SIZE);
          await layerControl(page).hover();
          await group(layerControl(page), p.label)
            .getByRole('button', { name: 'Remove Layer' })
            .click();
          await expect(viewer(page).locator('map-layer')).toHaveCount(0);
          // its only layer gone, the control has nothing to list
          await expectControls(page, { layer: 'hidden' });
          await expect(group(layerControl(page), p.label)).toHaveCount(0);
          await expect
            .poll(async () =>
              countDifferingPixels(
                page,
                drawn,
                await mapPixels(page, VIEWER, SIZE),
                TOLERANCE
              )
            )
            .toBeGreaterThan(0);
        });
      });

      test.describe('Focus stays on checkboxes when using keyboard navigation', () => {
        test.beforeEach(async ({ page }) => {
          await unhide(page);
        });

        test('Focus stays on checkbox after checking and unchecking layers in the layer menu', async ({
          page
        }) => {
          const layerCheckbox = checkbox(layerControl(page), p.label);
          const drawn = await settledMapPixels(page, VIEWER, SIZE);
          await expect(layer(page)).toHaveAttribute('checked');

          await openWithKeyboard(page);
          await expect(layerCheckbox).toBeFocused();

          // Space unchecks the layer, which stops drawing
          await page.keyboard.press('Space');
          await expect(layer(page)).not.toHaveAttribute('checked');
          await expect(layerCheckbox).not.toBeChecked();
          await expect(layerCheckbox).toBeFocused();
          await expect
            .poll(async () =>
              countDifferingPixels(
                page,
                drawn,
                await mapPixels(page, VIEWER, SIZE),
                TOLERANCE
              )
            )
            .toBeGreaterThan(0);

          // and Space again checks it, and it draws again
          await page.keyboard.press('Space');
          await expect(layer(page)).toHaveAttribute('checked');
          await expect(layerCheckbox).toBeChecked();
          await expect(layerCheckbox).toBeFocused();
          await expect
            .poll(async () =>
              countDifferingPixels(
                page,
                drawn,
                await mapPixels(page, VIEWER, SIZE),
                TOLERANCE
              )
            )
            .toBe(0);
        });

        test('Focus stays on checkbox after checking and unchecking extents in the layer menu', async ({
          page
        }) => {
          const extent = layer(page).locator('map-extent');
          const layerGroup = group(layerControl(page), p.label);
          const extentCheckbox = checkbox(layerGroup, EXTENT);
          // Found by aria-expanded, not by their (localized) titles: the
          // layer's settings button comes before its extent's, and is the
          // only one open once the layer's settings are.
          const settingsButton = layerGroup
            .getByRole('button', { expanded: false })
            .first();
          const openSettings = layerGroup.getByRole('button', {
            expanded: true
          });
          await expect(extent).toHaveAttribute('checked');

          await openWithKeyboard(page);
          await expect(checkbox(layerControl(page), p.label)).toBeFocused();
          // past the layer's remove button to its settings
          await page.keyboard.press('Tab');
          await page.keyboard.press('Tab');
          await expect(settingsButton).toBeFocused();
          await page.keyboard.press('Enter');
          await expect(openSettings).toBeFocused();
          // past the opacity setting to the extent's checkbox
          await page.keyboard.press('Tab');
          await page.keyboard.press('Tab');
          await expect(extentCheckbox).toBeFocused();

          // Space unchecks the extent, leaving the settings open
          await page.keyboard.press('Space');
          await expect(extent).not.toHaveAttribute('checked');
          await expect(extentCheckbox).not.toBeChecked();
          await expect(extentCheckbox).toBeFocused();
          await expect(openSettings).toHaveCount(1);

          // and Space again checks it
          await page.keyboard.press('Space');
          await expect(extent).toHaveAttribute('checked');
          await expect(extentCheckbox).toBeChecked();
          await expect(extentCheckbox).toBeFocused();
          await expect(openSettings).toHaveCount(1);
        });
      });
    }
  );
}
