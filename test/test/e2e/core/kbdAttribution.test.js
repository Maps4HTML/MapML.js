// Converted for all implementations (mapml-test docs/PLAN.md). Upstream:
// MapML.js test/e2e/core/kbdAttribution.test.js. Upstream opened the page in a
// persistent context, reached the attribution control with a fixed eight Tab
// presses (MapML.js's control tab order), and the second test closed the
// dialog the first one had left open. Here each test loads its own page (D4)
// and tabs until focus reaches the attribution control, in CBMTILE on
// upstream's fixture and again in OSMTILE on its counterpart,
// historyOSMTILE.html (D3). The dialog is found through the contract
// (CONTRACT.md, "Keyboard shortcuts dialog").
//
// Added (moved in from MapML-OpenLayers test/attribution.test.js): the same
// dialog opened and closed with the mouse. Added with
// mapml-viewer/localization: Shift with + or - zooms three levels, as the
// dialog says (MapML.js handlers/keyboard.js). Added (moved in from
// MapML-OpenLayers test/keyboard.test.js and MapML-MapLibre
// tests/crosshair.spec.ts): Shift with an arrow pans three times as far, and
// Ctrl a fifth as far.
import { test, expect } from '@playwright/test';
import { requires } from '../../helpers/capabilities.js';
import { addLayer } from '../../helpers/viewer.js';

const PROJECTIONS = {
  CBMTILE: 'mapml-viewer.html',
  OSMTILE: 'historyOSMTILE.html'
};

// The map's zoom range is its layers': historyOSMTILE.html's layer stops at
// zoom 3, so the Shift zoom test adds one that reaches 18.
const WIDER_ZOOMS = { OSMTILE: '/data/osmtile/osmtile-z18.mapml' };

const viewer = (page) => page.getByTestId('testviewer');
const attribution = (page) =>
  viewer(page).getByTestId('attribution-control');
const shortcutsButton = (page) =>
  attribution(page).getByRole('button', { name: 'Keyboard shortcuts' });
const dialog = (page) => viewer(page).locator('dialog.shortcuts-dialog');

// zoomTo() and wait until the map has finished moving (MapML.js sets the
// zoom attribute as the move starts).
const zoomTo = (page, zoom) =>
  viewer(page).evaluate(
    (v, zoom) =>
      new Promise((resolve) => {
        v.addEventListener('map-moveend', resolve, { once: true });
        v.zoomTo(v.lat, v.lon, zoom);
      }),
    zoom
  );

// The map centre's x in TCRS at the map's zoom.
const centreX = (page) =>
  viewer(page).evaluate((v) => {
    const zoom = +v.zoom;
    const { topLeft, bottomRight } = v.extent;
    return (topLeft.tcrs[zoom].horizontal + bottomRight.tcrs[zoom].horizontal) / 2;
  });

// Press `key` on the map; how far right the map's centre moved, in px.
async function panBy(page, key) {
  const before = await centreX(page);
  await viewer(page).evaluate((v) => {
    window.moved = new Promise((resolve) =>
      v.addEventListener('map-moveend', resolve, { once: true })
    );
  });
  await page.keyboard.press(key);
  await page.evaluate(() => window.moved);
  return (await centreX(page)) - before;
}

async function open(page, file) {
  await page.goto(file, { waitUntil: 'networkidle' });
  await page.waitForLoadState('load');
  await viewer(page).evaluate((v) => v.whenLayersReady());
}

// Tab from the top of the page until focus is in the attribution control
// (its disclosure toggle), as a keyboard user would.
async function tabToAttribution(page) {
  for (let i = 0; i < 30; i++) {
    await page.keyboard.press('Tab');
    if (await attribution(page).evaluate((a) => a.matches(':focus-within')))
      return;
  }
  throw new Error('Tab never reached the attribution control');
}

// Upstream's key presses: open the attribution control, Tab to the keyboard
// shortcuts button, and press it.
async function openShortcutsWithKeyboard(page) {
  await tabToAttribution(page);
  await page.keyboard.press('Enter');
  await page.keyboard.press('Tab');
  await expect(shortcutsButton(page)).toBeFocused();
  await page.keyboard.press('Enter');
}

for (const [projection, file] of Object.entries(PROJECTIONS)) {
  test.describe(
    `Keyboard shortcut attribution test (${projection})`,
    { tag: `@${projection}` },
    () => {
      requires(test, projection);

      test.beforeEach(async ({ page }) => {
        await open(page, file);
      });

      test('Keyboard shortcuts attribution opens up dialog', async ({
        page
      }) => {
        await openShortcutsWithKeyboard(page);
        await expect(dialog(page)).toHaveAttribute('open');
      });

      test('X button closes dialog', async ({ page }) => {
        await openShortcutsWithKeyboard(page);
        await expect(dialog(page)).toHaveAttribute('open');
        await page.keyboard.press('Enter');
        await expect(dialog(page)).not.toHaveAttribute('open');
      });

      test('The dialog opens and closes with the mouse', async ({ page }) => {
        await attribution(page).click();
        await shortcutsButton(page).click();
        await expect(dialog(page)).toHaveAttribute('open');
        await dialog(page).getByRole('button', { name: 'Close' }).click();
        await expect(dialog(page)).not.toHaveAttribute('open');
      });

      test('Shift with + or - zooms three levels', async ({ page }) => {
        if (WIDER_ZOOMS[projection]) {
          await addLayer(page, { src: WIDER_ZOOMS[projection], checked: '' });
        }
        const start = +(await viewer(page).getAttribute('zoom'));
        // Wait until the map can zoom in from start + 1, once the new layer
        // has widened its zoom range (CONTRACT.md, "Zoom limits").
        await zoomTo(page, start + 1);
        await expect(
          viewer(page).getByTestId('zoom-in-button')
        ).not.toHaveAttribute('aria-disabled', 'true');
        await zoomTo(page, start);

        await page.keyboard.press('Tab');
        await expect(viewer(page)).toBeFocused();
        await page.keyboard.press('Shift+Equal');
        await expect(viewer(page)).toHaveAttribute('zoom', String(start + 3));
        await page.keyboard.press('Shift+Minus');
        await expect(viewer(page)).toHaveAttribute('zoom', String(start));
      });

      test('Shift with an arrow pans three times as far, Ctrl a fifth as far', async ({
        page
      }) => {
        await page.keyboard.press('Tab');
        await expect(viewer(page)).toBeFocused();
        // Implementations measure to different sub-pixel precision.
        expect(await panBy(page, 'ArrowRight')).toBeCloseTo(80, 0);
        expect(await panBy(page, 'Shift+ArrowRight')).toBeCloseTo(240, 0);
        expect(await panBy(page, 'Control+ArrowRight')).toBeCloseTo(16, 0);
      });
    }
  );
}
