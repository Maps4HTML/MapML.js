// New for all implementations (mapml-test docs/PLAN.md); MapML.js has no
// spec of its own for it.
//
// A layer whose document has more than one `<map-link rel="style">` (or
// `"self style"`) offers them in its settings, under "Style", one radio per
// link named with its title, the document's own `self style` checked.
// Choosing another loads that style's document in the layer (its `src`), and
// the new document's radios replace them (docs/CONTRACT.md, "Layer control").
// What the layer draws is checked by its colour, which each style's
// `<map-style>` gives and nothing else on the map has (D5).
//
// Moved in from MapML-OpenLayers test/map-link-style.test.js and
// MapML-MapLibre tests/map-link-style.spec.ts. Both checked that the radios
// share one `name`; MapML.js gives each its own, so only their checked state
// is checked here. Run in OSMTILE and CBMTILE (D3).
import { test, expect } from '@playwright/test';
import { requires } from '../../../helpers/capabilities.js';
import { addLayer, closeLayerControl } from '../../../helpers/viewer.js';
import { countPixelsOfColour, mapPixels } from '../../../helpers/render.js';

const PROJECTIONS = {
  OSMTILE: { file: 'map-link-style.html', suffix: '' },
  CBMTILE: { file: 'map-link-styleCBMTILE.html', suffix: 'CBMTILE' }
};

const VIEWER = '[data-testid="viewer"]';
// The middle of the map, clear of the controls, all of it in the area.
const SIZE = 200;
const SAME = 2;
const RED = [255, 0, 0];
const GREEN = [0, 128, 0];
const BLUE = [0, 0, 255];

const viewer = (page) => page.locator(VIEWER);
const styled = (page) => page.getByTestId('styled');

async function open(page, file) {
  await page.goto(file, { waitUntil: 'networkidle' });
  await page.waitForLoadState('load');
  await viewer(page).evaluate((v) => v.whenLayersReady());
}

// The layer control's group for the layer named `name`.
const layerGroup = (page, name) =>
  viewer(page)
    .getByTestId('layer-control')
    .getByRole('group', { name, exact: true });

// Open the settings of the layer named `name` as a user does, and its
// "Style" choices if it has them. Returns the layer's group. Settings buttons
// are found by their aria-expanded, not their (localized) titles.
async function openSettings(page, name) {
  const group = layerGroup(page, name);
  if (!(await group.isVisible())) {
    await viewer(page).getByTestId('layer-control').hover();
  }
  await expect(group).toBeVisible();
  const settings = group.getByRole('button', { expanded: false });
  if (await settings.count()) await settings.first().click();
  await expect(group.getByRole('button', { expanded: true })).toBeVisible();
  const style = group.locator('summary').filter({ hasText: /^Style$/ });
  if ((await style.count()) && !(await radio(group, 0).isVisible())) {
    await style.click();
  }
  return group;
}

const radio = (group, nth) => group.getByRole('radio').nth(nth);

const colourOnMap = async (page, colour) =>
  countPixelsOfColour(page, await mapPixels(page, VIEWER, SIZE), colour, SAME);

// Wait until the whole middle of the map is `colour`.
async function expectArea(page, colour) {
  await expect.poll(() => colourOnMap(page, colour)).toBe(SIZE * SIZE);
}

for (const [projection, { file, suffix }] of Object.entries(PROJECTIONS)) {
  test.describe(
    `<map-link rel="style"> (${projection})`,
    { tag: `@${projection}` },
    () => {
      requires(test, projection);

      test.beforeEach(async ({ page }) => {
        await open(page, file);
      });

      test('A layer with two style links offers them under Style, named with their titles', async ({
        page
      }) => {
        const group = await openSettings(page, 'Red area');
        await expect(
          group.locator('summary').filter({ hasText: /^Style$/ })
        ).toBeVisible();
        await expect(group.getByRole('radio')).toHaveCount(2);
        await expect(
          group.getByRole('radio', { name: 'Red', exact: true })
        ).toBeVisible();
        await expect(
          group.getByRole('radio', { name: 'Green', exact: true })
        ).toBeVisible();
      });

      test('The self style is the checked one', async ({ page }) => {
        await expectArea(page, RED);
        const group = await openSettings(page, 'Red area');
        await expect(
          group.getByRole('radio', { name: 'Red', exact: true })
        ).toBeChecked();
        await expect(
          group.getByRole('radio', { name: 'Green', exact: true })
        ).not.toBeChecked();
      });

      test('Choosing another style loads its document in the layer', async ({
        page
      }) => {
        await expectArea(page, RED);
        let group = await openSettings(page, 'Red area');
        await group.getByRole('radio', { name: 'Green', exact: true }).click();
        await closeLayerControl(viewer(page));

        await expect(styled(page)).toHaveAttribute(
          'src',
          new RegExp(`/map-link-style-green${suffix}\\.mapml$`)
        );
        await expect(styled(page)).toHaveJSProperty('label', 'Green area');
        await expectArea(page, GREEN);
        expect(await colourOnMap(page, RED)).toBe(0);

        // Its own self style is now the checked one.
        group = await openSettings(page, 'Green area');
        await expect(
          group.getByRole('radio', { name: 'Green', exact: true })
        ).toBeChecked();
        await expect(
          group.getByRole('radio', { name: 'Red', exact: true })
        ).not.toBeChecked();
      });

      test('Choosing a style again goes back', async ({ page }) => {
        let group = await openSettings(page, 'Red area');
        await group.getByRole('radio', { name: 'Green', exact: true }).click();
        await closeLayerControl(viewer(page));
        await expect(styled(page)).toHaveJSProperty('label', 'Green area');
        await expectArea(page, GREEN);

        group = await openSettings(page, 'Green area');
        await group.getByRole('radio', { name: 'Red', exact: true }).click();
        await closeLayerControl(viewer(page));
        await expect(styled(page)).toHaveAttribute(
          'src',
          new RegExp(`/map-link-style-red${suffix}\\.mapml$`)
        );
        await expect(styled(page)).toHaveJSProperty('label', 'Red area');
        await expectArea(page, RED);
      });

      test('A layer with one style link offers no Style choice', async ({
        page
      }) => {
        await styled(page).evaluate((l) => l.remove());
        await addLayer(page, {
          src: `map-link-style-single${suffix}.mapml`,
          checked: ''
        });
        await expectArea(page, BLUE);
        const group = await openSettings(page, 'One style');
        await expect(
          group.locator('summary').filter({ hasText: /^Style$/ })
        ).toHaveCount(0);
        await expect(group.getByRole('radio')).toHaveCount(0);
      });
    }
  );
}
