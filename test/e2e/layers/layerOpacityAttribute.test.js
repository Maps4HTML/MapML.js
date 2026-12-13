// Converted for all implementations (mapml-test docs/PLAN.md). Upstream:
// MapML.js test/e2e/layers/layerOpacityAttribute.test.js.
//
// A <map-layer>'s opacity attribute sets its `opacity`, the value of its
// opacity slider in the layer control, and how opaque it is drawn.
//
// Upstream opened one persistent context and read the slider through
// Leaflet's control DOM (quarantined as Leaflet-only). Here each test loads
// its own page (D4), in CBMTILE on upstream's fixture and again in OSMTILE on
// a counterpart, layerOpacityAttributeOSMTILE.html (D3). The slider is found
// by role in the layer's settings in the layer control (CONTRACT.md, "Layer
// control"), and the drawing is judged by pixels, against captures of the
// same map in the same run.
//
// Moved in: MapML-OpenLayers test/layer-opacity.test.js (no attribute means
// opacity 1; changing the attribute, or the property, later; the slider
// moving the layer's opacity) and MapML-MapLibre tests/opacity-attribute.spec.ts
// (the <map-layer> tests: the attribute reflected on the element and in its
// slider, and a later setAttribute reaching the slider).
import { test, expect } from '@playwright/test';
import { requires } from '../../helpers/capabilities.js';
import {
  countDifferingPixels,
  countUnblendedPixels,
  settledMapPixels
} from '../../helpers/render.js';

const PROJECTIONS = {
  CBMTILE: 'layerOpacityAttribute.html',
  OSMTILE: 'layerOpacityAttributeOSMTILE.html'
};

const viewer = (page) => page.locator('mapml-viewer');
const layer = (page) => page.locator('mapml-viewer > map-layer').first();
const layerControl = (page) => viewer(page).getByTestId('layer-control');

// The opacity slider of the layer `l` (a locator), opening the control and
// the layer's settings. A layer's own slider comes before its extents'. With
// `last`, the last of the layers sharing that layer's name.
async function slider(page, l, { last = false } = {}) {
  const name = await l.evaluate((l) => l.label);
  const groups = layerControl(page).getByRole('group', { name, exact: true });
  const group = last ? groups.last() : groups.first();
  await layerControl(page).hover();
  await group.getByRole('button', { expanded: false }).first().click();
  await group.getByText('Opacity', { exact: true }).first().click();
  return group.getByRole('slider', { name: 'Opacity' }).first();
}

// The middle of the map, once it has stopped changing.
const drawn = (page) => settledMapPixels(page, 'mapml-viewer', 200);

for (const [projection, file] of Object.entries(PROJECTIONS)) {
  test.describe(
    `Adding Opacity Attribute to the map-layer Element (${projection})`,
    { tag: `@${projection}` },
    () => {
      requires(test, projection);

      test.beforeEach(async ({ page }) => {
        await page.goto(file, { waitUntil: 'networkidle' });
        await page.waitForLoadState('load');
        await viewer(page).evaluate((v) => v.whenLayersReady());
      });

      test('Setting Opacity Attibute to map-layer Element', async ({
        page
      }) => {
        const attribute = await layer(page).getAttribute('opacity');
        expect(attribute).toEqual('0.8');
        expect(await layer(page).evaluate((l) => l.opacity)).toEqual(
          +attribute
        );
      });

      test('Opacity Slider Value Test', async ({ page }) => {
        const opacity = await layer(page).evaluate((l) => l.opacity);
        await expect(await slider(page, layer(page))).toHaveValue(
          String(opacity)
        );
      });

      test('A layer without an opacity attribute has opacity 1', async ({
        page
      }) => {
        const src = await layer(page).getAttribute('src');
        await viewer(page).evaluate(async (v, src) => {
          const l = document.createElement('map-layer');
          l.setAttribute('src', src);
          l.setAttribute('checked', '');
          v.appendChild(l);
          await l.whenReady();
        }, src);
        const added = page.locator('mapml-viewer > map-layer').last();
        expect(await added.evaluate((l) => l.opacity)).toEqual(1);
        await expect(await slider(page, added, { last: true })).toHaveValue(
          '1'
        );
      });

      test('Changing the opacity attribute changes opacity and the slider', async ({
        page
      }) => {
        const s = await slider(page, layer(page));
        await layer(page).evaluate((l) => l.setAttribute('opacity', '0.5'));
        expect(await layer(page).evaluate((l) => l.opacity)).toEqual(0.5);
        await expect(s).toHaveValue('0.5');
      });

      test('Setting opacity sets the attribute and the slider', async ({
        page
      }) => {
        const s = await slider(page, layer(page));
        await layer(page).evaluate((l) => (l.opacity = 0.2));
        await expect(layer(page)).toHaveAttribute('opacity', '0.2');
        await expect(s).toHaveValue('0.2');
      });

      test('Setting opacity outside 0 to 1 is ignored', async ({ page }) => {
        for (const value of [1.5, -0.5]) {
          await layer(page).evaluate((l, value) => (l.opacity = value), value);
          await expect(layer(page)).toHaveAttribute('opacity', '0.8');
          expect(await layer(page).evaluate((l) => l.opacity)).toEqual(0.8);
        }
      });

      test('Moving the slider changes opacity', async ({ page }) => {
        const s = await slider(page, layer(page));
        await s.focus();
        await page.keyboard.press('ArrowLeft');
        await expect(s).toHaveValue('0.7');
        await expect
          .poll(() => layer(page).evaluate((l) => l.opacity))
          .toEqual(0.7);
      });

      test('The layer is drawn as opaque as its opacity', async ({ page }) => {
        const translucent = await drawn(page);
        await layer(page).evaluate((l) => (l.opacity = 1));
        const opaque = await drawn(page);
        await layer(page).evaluate((l) => (l.opacity = 0));
        const transparent = await drawn(page);
        await layer(page).evaluate((l) => {
          l.opacity = 1;
          l.checked = false;
        });
        const none = await drawn(page);

        // Opacity 0 draws nothing; 1 draws the layer, which 0.8 blends
        // with what is under it, as CSS opacity does.
        expect(await countDifferingPixels(page, opaque, none)).toBeGreaterThan(
          0
        );
        expect(await countDifferingPixels(page, transparent, none, 2)).toBe(0);
        expect(
          await countUnblendedPixels(page, translucent, opaque, none, 0.8, 3)
        ).toBe(0);
      });
    }
  );
}
