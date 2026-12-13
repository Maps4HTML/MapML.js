// Converted for all implementations (mapml-test docs/PLAN.md). Upstream:
// MapML.js test/e2e/layers/multipleExtentsOpacity.test.js.
//
// A <map-layer opacity="0.5"> with three hidden <map-extent>s, each with its
// own opacity attribute: each extent's `opacity` is its attribute, it is drawn
// at that opacity within its layer's, the hidden extents are not listed in the
// layer control, and once they are shown each one's opacity slider shows its
// opacity.
//
// Upstream ran in one persistent context, read each extent's Leaflet
// container's `style.opacity` and the sliders through Leaflet's control DOM
// (both tests quarantined as Leaflet-only), and its extents' links had no
// tref, so they drew nothing. Here each test loads its own page (D4), in
// OSMTILE on upstream's fixture, whose extents now draw the local
// whole-world tiles on a 500x500 map, and again in CBMTILE (D3) on a
// counterpart, multipleExtentsOpacityCBMTILE.html. The layer control is used
// by role and name (CONTRACT.md, "Layer control", "Extent elements"), and the
// drawing is judged by pixels against captures of the same map in the same
// run: each extent, drawn alone, is its opaque drawing blended over the
// unchecked layer at its opacity times its layer's (countUnblendedPixels).
//
// Moved in: MapML-OpenLayers test/extent-opacity.test.js (no attribute means
// opacity 1; changing the attribute or the property later; the slider moving
// the extent's opacity, here by ArrowLeft on the focused slider) and the
// <map-extent> tests of MapML-MapLibre tests/opacity-attribute.spec.ts (the
// extent's opacity composed with its layer's in the drawing, also after a
// later setAttribute; a later setAttribute reaching the slider).
import { test, expect } from '@playwright/test';
import { requires } from '../../helpers/capabilities.js';
import {
  countDifferingPixels,
  countUnblendedPixels,
  settledMapPixels
} from '../../helpers/render.js';

const PROJECTIONS = {
  OSMTILE: 'multipleExtentsOpacity.html',
  CBMTILE: 'multipleExtentsOpacityCBMTILE.html'
};

const LAYER = 'National Geographic';
const LAYER_OPACITY = 0.5;
// The extents, in DOM order, with their opacity attributes. The first has its
// layer's name.
const EXTENTS = [
  ['National Geographic', 0.9],
  ['Labelled Imagery', 0.3],
  ['Imagery', 0.2]
];
// How far (per channel) a pixel may be from an exact blend: the renderers
// round each blended layer to whole levels.
const BLEND_TOLERANCE = 3;

const viewer = (page) => page.locator('mapml-viewer');
const layer = (page) => page.locator('mapml-viewer > map-layer');
const extent = (page, i) => page.locator('map-layer > map-extent').nth(i);
const layerControl = (page) => viewer(page).getByTestId('layer-control');
const layerGroup = (page) =>
  layerControl(page).getByRole('group', { name: LAYER, exact: true }).first();
// (.last(): the first extent shares its layer's name.)
const extentGroup = (page, name) =>
  layerGroup(page).getByRole('group', { name, exact: true }).last();

// Open the layer control and the layer's settings, where its extents are.
// The settings button is found by its aria-expanded, not its (localized)
// title; the layer's comes before its extents'.
async function openSettings(page) {
  await layerControl(page).hover();
  await expect(layerGroup(page)).toBeVisible();
  const settings = layerGroup(page).getByRole('button', { expanded: false });
  const opacity = layerGroup(page).getByText('Opacity', { exact: true });
  if (!(await opacity.first().isVisible())) await settings.first().click();
  await expect(opacity.first()).toBeVisible();
}

// The opacity slider of the named extent, opening its settings and the
// slider's details as a user would.
async function slider(page, name) {
  await openSettings(page);
  const group = extentGroup(page, name);
  await group.getByRole('button', { expanded: false }).click();
  // (getByRole skips hidden elements, and the slider is until its details
  // are open.)
  const s = group.getByRole('slider', { name: 'Opacity', includeHidden: true });
  if (!(await s.isVisible())) {
    await group.getByText('Opacity', { exact: true }).click();
  }
  await expect(s).toBeVisible();
  return s;
}

// Take the `hidden` attribute off every extent, so the layer control lists
// them.
async function showExtents(page) {
  await layer(page).evaluate((l) => {
    for (const e of l.querySelectorAll('map-extent')) e.hidden = false;
  });
  await openSettings(page);
  for (const [name] of EXTENTS) {
    await expect(extentGroup(page, name)).toBeVisible();
  }
}

// The middle of the map, once it has stopped changing.
const drawn = (page) => settledMapPixels(page, 'mapml-viewer', 200);

// Draw only extent `i`, uncheck the others.
async function drawAlone(page, i) {
  await layer(page).evaluate((l, i) => {
    l.querySelectorAll('map-extent').forEach((e, j) => {
      if (j !== i) e.checked = false;
    });
  }, i);
}

// Captures of extent `i` drawn opaque in an opaque layer and of the map
// with the layer unchecked.
async function opaqueAndNone(page, i) {
  await extent(page, i).evaluate((e) => e.setAttribute('opacity', '1'));
  await layer(page).evaluate((l) => (l.opacity = 1));
  const opaque = await drawn(page);
  await layer(page).evaluate((l) => (l.checked = false));
  const none = await drawn(page);
  expect(await countDifferingPixels(page, opaque, none)).toBeGreaterThan(0);
  return { opaque, none };
}

for (const [projection, file] of Object.entries(PROJECTIONS)) {
  test.describe(
    `Adding Opacity Attribute to the <map-extent> Element (${projection})`,
    { tag: `@${projection}` },
    () => {
      requires(test, projection);

      test.beforeEach(async ({ page }) => {
        await page.goto(file, { waitUntil: 'networkidle' });
        await page.waitForLoadState('load');
        await viewer(page).evaluate((v) => v.whenLayersReady());
      });

      test('Setting Opacity Attibute Value to map-extent Element', async ({
        page
      }) => {
        for (const [i, [, opacity]] of EXTENTS.entries()) {
          await expect(extent(page, i)).toHaveAttribute(
            'opacity',
            String(opacity)
          );
          expect(await extent(page, i).evaluate((e) => e.opacity)).toEqual(
            opacity
          );
        }
      });

      for (const [i, [name, opacity]] of EXTENTS.entries()) {
        test(`The ${name} extent is drawn at its opacity within its layer's`, async ({
          page
        }) => {
          await drawAlone(page, i);
          const translucent = await drawn(page);
          const { opaque, none } = await opaqueAndNone(page, i);
          expect(
            await countUnblendedPixels(
              page,
              translucent,
              opaque,
              none,
              opacity * LAYER_OPACITY,
              BLEND_TOLERANCE
            )
          ).toBe(0);
        });
      }

      test('Changing the opacity attribute or property redraws the extent', async ({
        page
      }) => {
        await drawAlone(page, 0);
        await extent(page, 0).evaluate((e) => e.setAttribute('opacity', '0.6'));
        const byAttribute = await drawn(page);
        await extent(page, 0).evaluate((e) => (e.opacity = 0.4));
        const byProperty = await drawn(page);
        const { opaque, none } = await opaqueAndNone(page, 0);
        for (const [blended, opacity] of [
          [byAttribute, 0.6],
          [byProperty, 0.4]
        ]) {
          expect(
            await countUnblendedPixels(
              page,
              blended,
              opaque,
              none,
              opacity * LAYER_OPACITY,
              BLEND_TOLERANCE
            )
          ).toBe(0);
        }
      });

      test('All map-extent layerControl are hidden because of the map-extent hidden attribute', async ({
        page
      }) => {
        await openSettings(page);
        // The layer's own checkbox and slider, none of its extents'.
        await expect(layerGroup(page).getByRole('checkbox')).toHaveCount(1);
        await expect(
          layerGroup(page).getByRole('slider', { includeHidden: true })
        ).toHaveCount(1);
        for (const [name] of EXTENTS.slice(1)) {
          await expect(
            layerGroup(page).getByRole('group', { name, exact: true })
          ).toHaveCount(0);
        }
      });

      test('Opacity Slider Value Matches the Extent Opacity after map-extent are unhidden', async ({
        page
      }) => {
        await showExtents(page);
        for (const [i, [name, opacity]] of EXTENTS.entries()) {
          await expect(await slider(page, name)).toHaveValue(String(opacity));
          expect(await extent(page, i).evaluate((e) => e.opacity)).toEqual(
            opacity
          );
        }
      });

      test('An extent without an opacity attribute has opacity 1', async ({
        page
      }) => {
        await layer(page).evaluate((l) => {
          const e = l.querySelector('map-extent').cloneNode(true);
          e.removeAttribute('opacity');
          e.setAttribute('label', 'No opacity');
          l.appendChild(e);
        });
        const added = page.locator('map-layer > map-extent').last();
        await expect.poll(() => added.evaluate((e) => e.opacity)).toEqual(1);
        await showExtents(page);
        await expect(await slider(page, 'No opacity')).toHaveValue('1');
      });

      test('Changing the opacity attribute changes opacity and the slider', async ({
        page
      }) => {
        await showExtents(page);
        const s = await slider(page, 'Labelled Imagery');
        await extent(page, 1).evaluate((e) => e.setAttribute('opacity', '0.5'));
        expect(await extent(page, 1).evaluate((e) => e.opacity)).toEqual(0.5);
        await expect(s).toHaveValue('0.5');
        await expect(s).toBeVisible();
      });

      test('Setting opacity sets the attribute and the slider', async ({
        page
      }) => {
        await showExtents(page);
        const s = await slider(page, 'Labelled Imagery');
        await extent(page, 1).evaluate((e) => (e.opacity = 0.7));
        await expect(extent(page, 1)).toHaveAttribute('opacity', '0.7');
        await expect(s).toHaveValue('0.7');
        await expect(s).toBeVisible();
      });

      test('Setting opacity outside 0 to 1 is ignored', async ({ page }) => {
        for (const value of [1.5, -0.5]) {
          await extent(page, 1).evaluate((e, value) => (e.opacity = value), value);
          await expect(extent(page, 1)).toHaveAttribute('opacity', '0.3');
          expect(await extent(page, 1).evaluate((e) => e.opacity)).toEqual(0.3);
        }
      });

      test('Moving the slider changes opacity', async ({ page }) => {
        await showExtents(page);
        const s = await slider(page, 'Labelled Imagery');
        await s.focus();
        await page.keyboard.press('ArrowLeft');
        await expect(s).toHaveValue('0.2');
        await expect
          .poll(() => extent(page, 1).evaluate((e) => e.opacity))
          .toEqual(0.2);
      });
    }
  );
}
