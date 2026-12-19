// Converted for all implementations (mapml-test docs/PLAN.md). Upstream:
// MapML.js test/e2e/core/layerContextMenuKeyboard.test.js. Upstream ran in
// one persistent context where each test went on from the state the previous
// one left, reached the layer control through Leaflet's markup (its controls
// by label, then the fourth `a[role="button"]`, then the layer by its
// `CBMT - INLINE✕` row text), pressed each key on a locator (which focuses
// the element first, so the Tab and Shift+Tab steps never had to move focus
// themselves), pasted the clipboard into a <textarea> to read it, and judged
// Zoom To by the map's exact lat/lon.
//
// Here each test loads its own page (D4), in CBMTILE on upstream's fixture
// and again in OSMTILE on layerContextMenu.test.js's counterpart (D3). The
// keyboard walk is the same: Tab from the map to the layer control, Enter
// to open it, Shift+F10 on the layer's checkbox; then the keys go to
// whichever menu item has focus, which is checked at each step, so Tab and
// Shift+Tab are seen to move between the items. The clipboard is read
// directly. Where the map goes is the map's extent in TCRS at its zoom, read
// from the public extent, as in layerContextMenu.test.js: the implementations
// agree on it, where their lat/lon differ by a fraction of a pixel.
import { test, expect } from '@playwright/test';
import { requires } from '../../helpers/capabilities.js';

// Per projection: the fixture, where it starts, its inline layer (the first
// in the layer control) and where Zoom To Layer takes the map, as the map's
// TCRS bounds at its zoom (the same as for the layer's one extent in
// layerContextMenu.test.js).
const PROJECTIONS = {
  CBMTILE: {
    file: 'layerContextMenu.html',
    start: { lat: 47, lon: -92, zoom: 0 },
    inline: 'CBMT - INLINE',
    // upstream's: the map centred on 78.35553458202789, -151.71482148855017
    zoomTo: { zoom: 0, min: { x: 374, y: 677 }, max: { x: 1374, y: 1177 } }
  },
  OSMTILE: {
    file: 'layerContextMenuOSMTILE.html',
    start: { lat: 45, lon: -90, zoom: 2 },
    inline: 'OSMTILE - INLINE',
    zoomTo: {
      zoom: 2,
      min: { x: 448 - 500, y: 448 - 250 },
      max: { x: 448 + 500, y: 448 + 250 }
    }
  }
};

const MENU = '.mapml-layer-menu';
const menu = (page) => page.locator(MENU);
const item = (page, id) => page.locator(`${MENU} [data-id="${id}"]`);

const viewer = (page) => page.locator('mapml-viewer');
const layerControl = (page) => page.getByTestId('layer-control');
const layerCheckbox = (page, name) =>
  layerControl(page)
    .getByRole('group', { name, exact: true })
    .getByRole('checkbox', { name, exact: true });

// Load the page and wait for its layers.
async function open(page, file) {
  await page.goto(file, { waitUntil: 'networkidle' });
  await page.waitForLoadState('load');
  await viewer(page).evaluate((v) => v.whenLayersReady());
}

// Open the layer menu of `name` with the keyboard alone, as upstream does:
// Tab from the map until focus reaches the layer control (however many
// controls precede it), Enter to open it, then Shift+F10 on the layer's
// checkbox. The menu opens with its first item focused.
async function openLayerMenu(page, name) {
  await viewer(page).focus();
  const inLayerControl = () =>
    layerControl(page).evaluate((c) => c.matches(':focus-within'));
  for (let i = 0; i < 20 && !(await inLayerControl()); i++) {
    await page.keyboard.press('Tab');
  }
  expect(await inLayerControl(), 'Tab reaches the layer control').toBe(true);
  await page.keyboard.press('Enter');
  await expect(layerCheckbox(page, name)).toBeVisible();
  await layerCheckbox(page, name).press('Shift+F10');
  await expect(menu(page)).toBeVisible();
  await expect(item(page, 'zoom-to-layer')).toBeFocused();
}

// Press `key`, then expect item `id` to have focus.
async function expectFocus(page, key, id) {
  await page.keyboard.press(key);
  await expect(item(page, id), `${key} -> ${id}`).toBeFocused();
}

// The map's bounds in TCRS at its zoom (Leaflet's pixel bounds), rounded.
const bounds = (page) =>
  viewer(page).evaluate((v) => {
    const zoom = +v.zoom;
    const { topLeft, bottomRight } = v.extent;
    const tl = topLeft.tcrs[zoom];
    const br = bottomRight.tcrs[zoom];
    return {
      zoom,
      min: { x: Math.round(tl.horizontal), y: Math.round(tl.vertical) },
      max: { x: Math.round(br.horizontal), y: Math.round(br.vertical) }
    };
  });

// Empty the clipboard, so a copy is seen to happen (it is asynchronous).
const clearClipboard = (page) =>
  page.evaluate(() => navigator.clipboard.writeText(''));

// The label of the <map-layer> on the clipboard, once there is one.
const expectCopiedLayer = (page, label) =>
  expect
    .poll(() =>
      page.evaluate(async () => {
        const text = await navigator.clipboard.readText();
        return new DOMParser()
          .parseFromString(text, 'text/html')
          .querySelector('map-layer')
          ?.getAttribute('label');
      })
    )
    .toBe(label);

for (const [projection, p] of Object.entries(PROJECTIONS)) {
  test.describe(
    `Layer Context Menu Keyboard Tests (${projection})`,
    { tag: `@${projection}` },
    () => {
      requires(test, projection);
      test.use({ permissions: ['clipboard-read', 'clipboard-write'] });

      test.beforeEach(async ({ page }) => {
        await open(page, p.file);
      });

      test('Enter activates layer context menu item', async ({ page }) => {
        const start = await viewer(page).evaluate((v) => ({
          lat: +v.lat,
          lon: +v.lon,
          zoom: +v.zoom
        }));
        // Close, not equal: an implementation may round-trip its centre
        // through a projection (46.99999999999995).
        expect(start.lat).toBeCloseTo(p.start.lat, 6);
        expect(start.lon).toBeCloseTo(p.start.lon, 6);
        expect(start.zoom).toBe(p.start.zoom);

        await openLayerMenu(page, p.inline);
        await page.keyboard.press('Enter');
        await expect(menu(page)).toBeHidden();
        await expect.poll(() => bounds(page)).toEqual(p.zoomTo);
      });

      test('Space bar activates layer context menu item', async ({ page }) => {
        await clearClipboard(page);
        await openLayerMenu(page, p.inline);
        await expectFocus(page, 'ArrowDown', 'copy-layer');
        await page.keyboard.press(' ');
        await expect(menu(page)).toBeHidden();
        await expectCopiedLayer(page, p.inline);
      });

      test('Tab can be used to move between layer context menu items', async ({
        page
      }) => {
        await clearClipboard(page);
        await openLayerMenu(page, p.inline);
        await expectFocus(page, 'Tab', 'copy-layer');
        // from the last item, Tab goes back to the first
        await expectFocus(page, 'Tab', 'zoom-to-layer');
        await expectFocus(page, 'Tab', 'copy-layer');
        await page.keyboard.press('Enter');
        await expect(menu(page)).toBeHidden();
        await expectCopiedLayer(page, p.inline);
      });

      test('Shift+Tab can be used to move between layer context menu items', async ({
        page
      }) => {
        await clearClipboard(page);
        await openLayerMenu(page, p.inline);
        await expectFocus(page, 'Tab', 'copy-layer');
        await expectFocus(page, 'Shift+Tab', 'zoom-to-layer');
        // from the first item, Shift+Tab goes on to the last
        await expectFocus(page, 'Shift+Tab', 'copy-layer');
        await page.keyboard.press('Enter');
        await expect(menu(page)).toBeHidden();
        await expectCopiedLayer(page, p.inline);
      });
    }
  );
}
