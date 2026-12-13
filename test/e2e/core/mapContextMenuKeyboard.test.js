// Converted for all implementations (mapml-test docs/PLAN.md). Upstream:
// MapML.js test/e2e/core/mapContextMenuKeyboard.test.js. Upstream ran in one
// persistent context where each test went on from the state the previous one
// left, found menu items by their text, and pressed each key on a locator,
// which focuses the element first, so its Tab, Shift+Tab and ArrowDown steps
// never had to move focus themselves. It reached the feature the same way
// (pressing Shift+F10 on its aria-label), and judged scrolling by the map's
// position on the page.
//
// Here each test loads its own page (D4), in CBMTILE on upstream's fixtures
// and again in OSMTILE on counterparts (D3): historyOSMTILE.html for
// mapml-viewer.html, and mapContextMenuOSMTILE.html for mapContextMenu.html.
// The menu is opened as upstream opens it (a click on the map, then
// Shift+F10) and the keys go to whichever item has focus, which is checked
// at every step by contract data-id, so Tab and Shift+Tab are seen to move
// and wrap. The feature is reached by Tab from the map, as a keyboard user
// reaches it.
//
// Added (moved in from MapML-OpenLayers test/context-menu.test.js and
// MapML-MapLibre tests/context-menu.spec.ts): Alt+Left Arrow and Alt+Right
// Arrow go back and forward with the menu closed (and the reload control
// follows), Ctrl+R reloads the map, not the page, and Shift+F10 and the
// ContextMenu key open the menu on its first enabled item and close it again.
import { test, expect } from '@playwright/test';
import { requires } from '../../helpers/capabilities.js';

// Per projection: a map with one layer (where the history tests run) and a
// map with a feature on a page long enough to scroll.
const PROJECTIONS = {
  CBMTILE: {
    file: 'mapml-viewer.html',
    featureFile: 'mapContextMenu.html'
  },
  OSMTILE: {
    file: 'historyOSMTILE.html',
    featureFile: 'mapContextMenuOSMTILE.html'
  }
};

const MENU =
  '.mapml-contextmenu:not(.mapml-layer-menu):not(.mapml-extent-menu):not(#mapml-copy-submenu)';
const viewer = (page) => page.locator('mapml-viewer');
const menu = (page) => viewer(page).locator(MENU);
const item = (page, id) => viewer(page).locator(`${MENU} [data-id="${id}"]`);
const reload = (page) =>
  viewer(page).getByTestId('reload-control').getByRole('button');

// Load the page and wait for its layers.
async function open(page, file) {
  await page.goto(file, { waitUntil: 'networkidle' });
  await page.waitForLoadState('load');
  await viewer(page).evaluate((v) => v.whenLayersReady());
}

// Open the map menu as upstream does: a click on the map, then Shift+F10. The
// menu opens on its first enabled item (Back, Forward and Reload are
// disabled on a map that hasn't moved).
async function openMenuByKeyboard(page) {
  await viewer(page).click();
  await page.keyboard.press('Shift+F10');
  await expect(menu(page)).toBeVisible();
  await expect(item(page, 'fullscreen')).toBeFocused();
}

// Press `key`, then expect item `id` to have focus.
async function expectFocus(page, key, id) {
  await page.keyboard.press(key);
  await expect(item(page, id), `${key} -> ${id}`).toBeFocused();
}

// The map centre in TCRS at the map's zoom, rounded to the pixel.
const position = (page) =>
  viewer(page).evaluate((v) => {
    const zoom = +v.zoom;
    const { topLeft, bottomRight } = v.extent;
    const tl = topLeft.tcrs[zoom];
    const br = bottomRight.tcrs[zoom];
    return {
      zoom,
      x: Math.round((tl.horizontal + br.horizontal) / 2),
      y: Math.round((tl.vertical + br.vertical) / 2)
    };
  });

// Press `key` and wait for the map to come to rest; returns where it is.
async function press(page, key) {
  await viewer(page).evaluate((v) => {
    window.moved = new Promise((resolve) =>
      v.addEventListener('map-moveend', resolve, { once: true })
    );
  });
  await page.keyboard.press(key);
  await page.evaluate(() => window.moved);
  return position(page);
}

// Focus the map with the keyboard, and pan it once, so there is history.
async function focusAndPan(page) {
  await page.keyboard.press('Tab');
  const start = await position(page);
  const panned = await press(page, 'ArrowRight');
  expect(panned).not.toEqual(start);
  return { start, panned };
}

for (const [projection, p] of Object.entries(PROJECTIONS)) {
  test.describe(
    `Map Context Menu Keyboard Tests (${projection})`,
    { tag: `@${projection}` },
    () => {
      requires(test, projection);

      test.describe('on a map', () => {
        test.beforeEach(async ({ page }) => {
          await open(page, p.file);
        });

        test('Tab forward works like ArrowDown to navigate map context menu items', async ({
          page
        }) => {
          await openMenuByKeyboard(page);
          await expectFocus(page, 'Tab', 'copy');
          await expectFocus(page, 'Tab', 'paste');
          await expectFocus(page, 'Tab', 'toggle-controls');
          await expectFocus(page, 'Tab', 'toggle-debug');
          await expectFocus(page, 'Tab', 'view-source');
          // from the last item, Tab goes back to the first enabled one
          await expectFocus(page, 'Tab', 'fullscreen');
          await expectFocus(page, 'Tab', 'copy');
          await expectFocus(page, 'Tab', 'paste');
          await expectFocus(page, 'Tab', 'toggle-controls');
          await page.keyboard.press('Enter');
          await expect(menu(page)).toBeHidden();
          expect(await viewer(page).evaluate((v) => v.controls)).toBe(false);
        });

        test('Shift+Tab works like ArrowUp to navigate map context menu items', async ({
          page
        }) => {
          await openMenuByKeyboard(page);
          for (const id of [
            'copy',
            'paste',
            'toggle-controls',
            'toggle-debug',
            'view-source',
            'fullscreen',
            'copy',
            'paste',
            'toggle-controls'
          ]) {
            await expectFocus(page, 'Tab', id);
          }
          await expectFocus(page, 'Shift+Tab', 'paste');
          await expectFocus(page, 'Shift+Tab', 'copy');
          await expectFocus(page, 'Shift+Tab', 'fullscreen');
          // from the first enabled item, Shift+Tab goes on to the last
          await expectFocus(page, 'Shift+Tab', 'view-source');
          await expectFocus(page, 'Tab', 'fullscreen');
          await expectFocus(page, 'Tab', 'copy');
          await expectFocus(page, 'Tab', 'paste');
          await expectFocus(page, 'Tab', 'toggle-controls');
          await page.keyboard.press('Enter');
          await expect(menu(page)).toBeHidden();
          expect(await viewer(page).evaluate((v) => v.controls)).toBe(false);
        });

        // Added (moved in from MapML-OpenLayers test/context-menu.test.js
        // and MapML-MapLibre tests/context-menu.spec.ts, which also checked
        // that the reload control follows the history).
        test('Alt+Left Arrow and Alt+Right Arrow go back and forward with the menu closed', async ({
          page
        }) => {
          const { start, panned } = await focusAndPan(page);
          await expect(reload(page)).toBeEnabled();

          expect(await press(page, 'Alt+ArrowLeft')).toEqual(start);
          await expect(menu(page)).toBeHidden();
          await expect(reload(page)).toBeDisabled();

          expect(await press(page, 'Alt+ArrowRight')).toEqual(panned);
          await expect(menu(page)).toBeHidden();
          await expect(reload(page)).toBeEnabled();
        });

        test('Ctrl+R reloads the map, not the page', async ({ page }) => {
          const { start } = await focusAndPan(page);
          await page.evaluate(() => (window.notReloaded = true));
          expect(await press(page, 'Control+r')).toEqual(start);
          await expect(reload(page)).toBeDisabled();
          expect(await page.evaluate(() => window.notReloaded)).toBe(true);
        });

        // Added (moved in from MapML-MapLibre tests/context-menu.spec.ts).
        for (const key of ['Shift+F10', 'ContextMenu']) {
          test(`${key} opens the menu on its first enabled item, and closes it`, async ({
            page
          }) => {
            // with history, the first enabled item is Back
            await focusAndPan(page);
            await page.keyboard.press(key);
            await expect(menu(page)).toBeVisible();
            await expect(item(page, 'back')).toBeFocused();
            await page.keyboard.press(key);
            await expect(menu(page)).toBeHidden();
          });
        }
      });

      test.describe('on a page with a feature', () => {
        test.beforeEach(async ({ page }) => {
          await open(page, p.featureFile);
        });

        test('Shift+F10 on feature does not throw', async ({ page }) => {
          const errors = [];
          page.on('pageerror', (err) => errors.push(err.message));
          const feature = viewer(page).getByRole('button', {
            name: 'The Man With Two Hats'
          });
          await viewer(page).focus();
          const onFeature = () =>
            feature.evaluate((f) => f.matches(':focus'));
          for (let i = 0; i < 5 && !(await onFeature()); i++) {
            await page.keyboard.press('Tab');
          }
          await expect(feature).toBeFocused();
          await page.keyboard.press('Shift+F10');
          // let anything the key set off run
          await page.evaluate(
            () => new Promise((r) => requestAnimationFrame(() => r()))
          );
          expect(errors).toEqual([]);
        });

        test('Arrow key navigation of context menu does not scroll document', async ({
          page
        }) => {
          const where = () =>
            page.evaluate(() => ({
              scrollY: window.scrollY,
              mapY: document
                .querySelector('mapml-viewer')
                .getBoundingClientRect().y
            }));
          const before = await where();
          await openMenuByKeyboard(page);
          await expectFocus(page, 'ArrowDown', 'copy');
          await expectFocus(page, 'ArrowDown', 'paste');
          await expectFocus(page, 'ArrowDown', 'toggle-controls');
          await expectFocus(page, 'ArrowDown', 'toggle-debug');
          expect(await where()).toEqual(before);
        });
      });
    }
  );
}
