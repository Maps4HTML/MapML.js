// Converted for all implementations (mapml-test docs/PLAN.md). Upstream:
// MapML.js test/e2e/core/touchDevice.test.js. Upstream ran in one persistent
// context launched with chromium.launchPersistentContext, read Leaflet's
// _isExpanded property and leaflet-control-layers-expanded class, found the
// settings button by its place in Leaflet's DOM, and read the layer menu's
// display through the viewer's shadow root. Its "long press" was
// tap({ delay: 800 }), but tap() has no delay option, so it was a plain tap,
// and its "no layer menu after a long press" could not fail.
//
// Here each test loads its own page (D4) with touch emulation (test.use);
// whether the layer control is open is judged by whether its layers are
// visible, and menus by their contract classes. A long press is a real
// touch: see longPress below. Upstream's fixture is kept; nothing here
// depends on the projection.
//
// Added: a long press on the closed layer control opens it and no menu
// (the intent of upstream's #771 fix), a long press on a layer opens the
// layer menu, and (moved in from MapML-MapLibre tests/context-menu.spec.ts)
// a long press on the map opens the map menu, a touch pan doesn't, and a
// tap on Copy opens its submenu.
import { test, expect } from '@playwright/test';

test.use({ hasTouch: true });

const MENU =
  '.mapml-contextmenu:not(.mapml-layer-menu):not(.mapml-extent-menu):not(#mapml-copy-submenu)';
const viewer = (page) => page.locator('mapml-viewer');
const layerControl = (page) => page.getByTestId('layer-control');
const layerGroup = (page, name = 'CBMT - INLINE') =>
  layerControl(page).getByRole('group', { name, exact: true });
const menu = (page) => viewer(page).locator(MENU);
const layerMenu = (page) => viewer(page).locator('.mapml-layer-menu');
const extentMenu = (page) => viewer(page).locator('.mapml-extent-menu');
const submenu = (page) => viewer(page).locator('#mapml-copy-submenu');
const item = (page, id) => viewer(page).locator(`${MENU} [data-id="${id}"]`);

async function expectNoMenu(page) {
  for (const m of [menu, layerMenu, extentMenu, submenu]) {
    await expect(m(page)).toBeHidden();
  }
}

// The middle of a locator's box, in page coordinates.
async function middle(locator) {
  const box = await locator.boundingBox();
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

// A long press, as Chrome on a touch screen gives it: touchstart, and once
// the finger has been held still for the long-press delay, a contextmenu
// event (a PointerEvent, pointerType "touch") on the element under it; the
// tap the touch would otherwise have been is swallowed, so touchend brings
// no emulated mouse events or click. Headless Chromium recognizes no long
// press, from either Input.dispatchTouchEvent or synthesizeTapGesture: it
// fires no contextmenu, and a touch held for any time ends in a tap. So the
// touches are real (CDP), the contextmenu is dispatched where the browser
// would dispatch it, and the touchend is cancelled, which stops the tap.
// Chrome starts no long press when touchstart is cancelled; no
// implementation cancels it on the map or on its controls.
//
// With `move`, the finger moves that many pixels to the right before it is
// held, and lifts with no contextmenu: a pan, not a long press.
async function longPress(page, { x, y }, { move = 0 } = {}) {
  const cdp = await page.context().newCDPSession(page);
  const touch = (type, points) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: points });
  await touch('touchStart', [{ x, y }]);
  for (let i = 1; move && i <= 6; i++) {
    await touch('touchMove', [{ x: x + (move * i) / 6, y }]);
  }
  // Longer than Chrome's long-press delay (500ms) and than an
  // implementation's own (MapML-MapLibre's is 600ms).
  await page.waitForTimeout(800);
  await page.evaluate(
    ({ x, y, move }) => {
      if (!move) {
        let target = document.elementFromPoint(x, y);
        while (target?.shadowRoot) {
          const inner = target.shadowRoot.elementFromPoint(x, y);
          if (!inner || inner === target) break;
          target = inner;
        }
        target.dispatchEvent(
          new PointerEvent('contextmenu', {
            bubbles: true,
            cancelable: true,
            composed: true,
            clientX: x,
            clientY: y,
            pointerType: 'touch'
          })
        );
      }
      window.addEventListener('touchend', (e) => e.preventDefault(), {
        capture: true,
        once: true,
        passive: false
      });
    },
    { x, y, move }
  );
  await touch('touchEnd', []);
  await cdp.detach();
}

test.describe('Touch devices', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('layerContextMenu.html', { waitUntil: 'networkidle' });
    await page.waitForLoadState('load');
    // The remote layer can still be loading after networkidle on a slow
    // machine; once it is ready, the layer control rebuilds its list,
    // replacing the elements a test may have just found.
    await viewer(page).evaluate((v) => v.whenLayersReady());
  });

  test("A tap opens the layer control with its layers' settings closed, and a tap on the map closes it", async ({
    page
  }) => {
    // Three cycles: tapping the closed control hides what was tapped, and
    // the browser used to retarget the tap's emulated click to the settings
    // button that took its place, toggling the settings on every cycle.
    // Each cycle taps the map somewhere else: two quick taps on the same
    // spot are a double tap, which zooms the map, and a zoom that starts
    // after the next tap opened the control closes it again.
    for (let i = 0; i < 3; i++) {
      await layerControl(page).tap();
      await expect(layerGroup(page)).toBeVisible();
      await expect(
        layerGroup(page).getByRole('button', { expanded: false })
      ).toBeVisible();
      await expect(
        layerGroup(page).getByRole('button', { expanded: true })
      ).toHaveCount(0);
      await expect(layerGroup(page).getByRole('slider')).toBeHidden();

      await viewer(page).tap({ position: { x: 150, y: 150 + 100 * i } });
      await expect(layerGroup(page)).toBeHidden();
    }
    await expectNoMenu(page);
  });

  test('A long press on the closed layer control opens it, and no menu', async ({
    page
  }) => {
    await expect(layerGroup(page)).toBeHidden();
    await longPress(page, await middle(layerControl(page)));
    await expect(layerGroup(page)).toBeVisible();
    await expectNoMenu(page);
  });

  test('A long press on a layer in the open layer control opens its layer menu, and leaves the control open', async ({
    page
  }) => {
    await layerControl(page).tap();
    await expect(layerGroup(page)).toBeVisible();
    const name = layerGroup(page).getByText('CBMT - INLINE', { exact: true });
    await longPress(page, await middle(name));
    await expect(layerMenu(page)).toBeVisible();
    await expect(menu(page)).toBeHidden();
    await expect(layerGroup(page)).toBeVisible();
  });

  test('A long press on the map opens the map menu', async ({ page }) => {
    await longPress(page, await middle(viewer(page)));
    await expect(menu(page)).toBeVisible();
    await expect(layerMenu(page)).toBeHidden();
  });

  test('A touch pan moves the map and opens no menu', async ({ page }) => {
    const lon = await viewer(page).evaluate((v) => v.lon);
    await longPress(page, await middle(viewer(page)), { move: 80 });
    await expect
      .poll(() => viewer(page).evaluate((v) => v.lon))
      .toBeLessThan(lon);
    await expectNoMenu(page);
  });

  test('A tap on Copy opens its submenu', async ({ page }) => {
    const point = await middle(viewer(page));
    await longPress(page, point);
    await expect(menu(page)).toBeVisible();
    // A touch screen has no mouse hovering anywhere. Playwright's stays at
    // (0, 0), and after a tap Chrome replays a mouse move there, which
    // leaves the map (MapML.js closes the menu on mouseleave). So it is
    // parked on the map beside the menu: a menu too tall to fit below the
    // press point is moved up over it, and a move from Copy onto another
    // item hides the submenu.
    const box = await menu(page).boundingBox();
    await page.mouse.move(Math.min(point.x, box.x) - 10, point.y);
    await expect(submenu(page)).toBeHidden();
    // A tap's pointerover/mouseover comes before its click: it must not
    // open the submenu early, or the click lands on the submenu's first
    // item instead of on Copy.
    await item(page, 'copy').tap();
    await expect(submenu(page)).toBeVisible();
    await expect(menu(page)).toBeVisible();
  });
});
