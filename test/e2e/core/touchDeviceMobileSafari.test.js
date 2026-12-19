// New (not from upstream). Mobile Safari fires no `contextmenu` on a long
// press, as Chrome does, so an implementation must recognize one itself:
// MapML.js has Leaflet's TapHold for it, MapML-OpenLayers a port of it,
// MapML-MapLibre its own long-press handler on the map and TapHold on the
// layer control. core/touchDevice.test.js runs in Chromium, where the
// browser's `contextmenu` hides whether it does; this runs in WebKit, as an
// iPhone (helpers/mobileSafari.js), where nothing else opens the menus.
import { test, expect } from '@playwright/test';
import { mobileSafari } from '../../helpers/mobileSafari.js';

test.use(mobileSafari);

const MENU =
  '.mapml-contextmenu:not(.mapml-layer-menu):not(.mapml-extent-menu):not(#mapml-copy-submenu)';
const viewer = (page) => page.locator('mapml-viewer');
const menu = (page) => viewer(page).locator(MENU);
const layerMenu = (page) => viewer(page).locator('.mapml-layer-menu');
const extentMenu = (page) => viewer(page).locator('.mapml-extent-menu');
const layerControl = (page) => page.getByTestId('layer-control');
const layerGroup = (page, name = 'CBMT - INLINE') =>
  layerControl(page).getByRole('group', { name, exact: true });

// The middle of a locator's box, in page coordinates.
async function middle(locator) {
  const box = await locator.boundingBox();
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

// A touch, as mobile Safari gives it to the page: touchstart on the element
// under the finger, touchmoves, and touchend, with no contextmenu however
// long it is held. Made in the page, as Playwright has no touch to hold in
// WebKit. With `move`, the finger moves that many pixels to the right before
// it is held.
async function touch(page, { x, y }, { move = 0, hold = 800 } = {}) {
  await page.evaluate(
    async ({ x, y, move, hold }) => {
      let target = document.elementFromPoint(x, y);
      while (target?.shadowRoot) {
        const inner = target.shadowRoot.elementFromPoint(x, y);
        if (!inner || inner === target) break;
        target = inner;
      }
      const at = (dx) =>
        document.createTouch(window, target, 1, x + dx + scrollX, y + scrollY, x + dx, y);
      const fire = (type, touches, changed) =>
        target.dispatchEvent(
          new TouchEvent(type, {
            bubbles: true,
            cancelable: true,
            composed: true,
            touches,
            targetTouches: touches,
            changedTouches: changed
          })
        );
      let finger = at(0);
      fire('touchstart', document.createTouchList(finger), document.createTouchList(finger));
      for (let i = 1; move && i <= 6; i++) {
        finger = at((move * i) / 6);
        fire('touchmove', document.createTouchList(finger), document.createTouchList(finger));
        await new Promise((r) => setTimeout(r, 16));
      }
      await new Promise((r) => setTimeout(r, hold));
      fire('touchend', document.createTouchList(), document.createTouchList(finger));
    },
    { x, y, move, hold }
  );
}

test.describe('Touch devices, in mobile Safari', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('layerContextMenu.html', { waitUntil: 'networkidle' });
    await page.waitForLoadState('load');
    await viewer(page).evaluate((v) => v.whenLayersReady());
  });

  test('A long press on the map opens the map menu, which stays open when the finger lifts', async ({
    page
  }) => {
    await touch(page, await middle(viewer(page)));
    await expect(menu(page)).toBeVisible();
  });

  test('A touch lifted before a long press opens no menu', async ({ page }) => {
    await touch(page, await middle(viewer(page)), { hold: 100 });
    // Longer than any implementation's long-press delay.
    await page.waitForTimeout(800);
    await expect(menu(page)).toBeHidden();
  });

  test('A touch that moves, then is held, opens no menu', async ({ page }) => {
    await touch(page, await middle(viewer(page)), { move: 80 });
    await expect(menu(page)).toBeHidden();
  });

  test('A long press on the closed layer control opens it, and no menu', async ({
    page
  }) => {
    await expect(layerGroup(page)).toBeHidden();
    await touch(page, await middle(layerControl(page)));
    await expect(layerGroup(page)).toBeVisible();
    for (const m of [menu, layerMenu, extentMenu]) {
      await expect(m(page)).toBeHidden();
    }
  });

  test('A long press on a layer in the open layer control opens its layer menu, and leaves the control open', async ({
    page
  }) => {
    await layerControl(page).tap();
    await expect(layerGroup(page)).toBeVisible();
    const name = layerGroup(page).getByText('CBMT - INLINE', { exact: true });
    await touch(page, await middle(name));
    await expect(layerMenu(page)).toBeVisible();
    await expect(menu(page)).toBeHidden();
    await expect(layerGroup(page)).toBeVisible();
  });
});
