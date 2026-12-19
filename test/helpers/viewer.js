// Build viewers and layers the way an author's script does, and read control
// state through the contract (docs/CONTRACT.md), for specs that give each test
// its own setup (docs/PLAN.md, D4).
import { expect } from '@playwright/test';

// The viewer elements a spec can build: how to create each one, and how to
// find it again. `<map is="web-map">` is a customized built-in, so it is
// created with `{ is }` and also given the `is` attribute, as upstream does,
// which is what its selector matches.
export const VIEWERS = {
  'mapml-viewer': { selector: 'mapml-viewer', nodeName: 'MAPML-VIEWER' },
  'web-map': { selector: 'map[is="web-map"]', nodeName: 'MAP' }
};
// Matches whichever viewer the page has.
export const ANY_VIEWER = Object.values(VIEWERS)
  .map((v) => v.selector)
  .join(', ');

/**
 * Create a viewer (`<mapml-viewer>`, or `<map is="web-map">` when `is` is
 * 'web-map') with document.createElement, set `attrs` in order, append it to
 * <body> and wait until it is ready. Returns its locator.
 */
export async function createViewer(
  page,
  attrs = {},
  { is = 'mapml-viewer' } = {}
) {
  await page.evaluate(
    async ({ attrs, is }) => {
      let viewer;
      if (is === 'web-map') {
        viewer = document.createElement('map', { is });
        viewer.setAttribute('is', is);
      } else {
        viewer = document.createElement(is);
      }
      for (const [name, value] of Object.entries(attrs)) {
        viewer.setAttribute(name, value);
      }
      document.body.appendChild(viewer);
      await viewer.whenReady();
    },
    { attrs, is }
  );
  return page.locator(VIEWERS[is].selector);
}

/**
 * Create a <map-layer> with document.createElement, set `attrs` in order and
 * append it to the (only) viewer. Waits for it to be ready unless
 * `wait` is false.
 */
export async function addLayer(page, attrs = {}, { wait = true } = {}) {
  await page.evaluate(
    async ({ attrs, wait, viewer }) => {
      const layer = document.createElement('map-layer');
      for (const [name, value] of Object.entries(attrs)) {
        layer.setAttribute(name, value);
      }
      document.querySelector(viewer).appendChild(layer);
      if (wait) await layer.whenReady();
    },
    { attrs, wait, viewer: ANY_VIEWER }
  );
  return page.locator('map-layer');
}

// Contract data-testids, by the short names specs use.
export const CONTROLS = {
  zoom: 'zoom-control',
  reload: 'reload-control',
  fullscreen: 'fullscreen-control',
  search: 'search-control',
  layer: 'layer-control',
  scale: 'scale-control',
  locate: 'locate-control',
  static: 'static-control',
  attribution: 'attribution-control'
};

/**
 * The state of the named controls, as a user would see them: 'shown' (visible),
 * 'hidden' (present but not visible) or 'absent' (no element, e.g. no room for
 * it). Visibility is Playwright's: a non-empty box and not `visibility:hidden`,
 * the same check as upstream's `toBeHidden()`. It is deliberately not any one
 * attribute: MapML.js, for one, hides a control by setting `hidden` on it and
 * on its children, and can leave the container without `hidden` while the
 * control is still invisible (docs/PLAN.md, D9). Pass a viewer's locator as
 * `scope` on a page with more than one viewer.
 */
export async function controlState(page, names, scope = page) {
  const state = {};
  for (const name of names) {
    const control = scope.locator(`[data-testid="${CONTROLS[name]}"]`);
    const count = await control.count();
    if (count > 1) state[name] = `duplicated (${count})`;
    else if (count === 0) state[name] = 'absent';
    else state[name] = (await control.isVisible()) ? 'shown' : 'hidden';
  }
  return state;
}

/**
 * Wait (up to the expect timeout) for the named controls to reach `expected`,
 * e.g. `{ zoom: 'shown', layer: 'hidden' }`. A mismatch reports every named
 * control at once. `scope` as for controlState.
 */
export async function expectControls(page, expected, scope = page) {
  await expect
    .poll(() => controlState(page, Object.keys(expected), scope))
    .toEqual(expected);
}

/**
 * Click `target` once it has stopped moving (two reads of its box a beat
 * apart agree). For what is in a popup: it opens while the map pans to fit
 * it, and Playwright retries a click on a moving element, scrolling the map's
 * overflow:hidden container to bring it into view; MapML.js (Leaflet) scrolls
 * that container straight back, and on a slow machine the click then lands
 * where the element was, missing it.
 */
export async function clickWhenStill(target, options) {
  let previous = null;
  await expect
    .poll(async () => {
      const box = JSON.stringify(await target.boundingBox());
      const still = box !== 'null' && box === previous;
      previous = box;
      return still;
    })
    .toBe(true);
  await target.click(options);
}

/**
 * Move `viewer` to `place` ({ lat, lon, zoom }) with its zoomTo(), unless it
 * is there, and wait until it is still there: its extent the same two reads a
 * beat apart, and its lat, lon and zoom those of `place`. A pan that is still
 * going (a popup's, to fit it in the map) has not written lat and lon yet,
 * which change when a move ends: read in the meantime, they say the map is
 * where the pan started, and it would be left where the pan ends. The longer
 * the pan, the likelier on a slow machine (MapML-OpenLayers's takes 1s).
 */
export async function moveTo(viewer, place) {
  const state = () =>
    viewer.evaluate((v, { lat, lon, zoom }) => {
      const near = (a, b) => Math.abs(+a - b) < 1e-4;
      return {
        there: near(v.lat, lat) && near(v.lon, lon) && +v.zoom === zoom,
        view: JSON.stringify(v.extent.topLeft.pcrs)
      };
    }, place);
  await expect
    .poll(async () => {
      if (!(await state()).there) {
        await viewer.evaluate(
          (v, { lat, lon, zoom }) =>
            new Promise((resolve) => {
              v.addEventListener('map-moveend', () => resolve(), {
                once: true
              });
              v.zoomTo(lat, lon, zoom);
            }),
          place
        );
      }
      const before = await state();
      await viewer.page().waitForTimeout(200);
      const after = await state();
      return before.view === after.view && after.there;
    })
    .toBe(true);
}

// Move the pointer off `viewer`, to its right.
async function pointerOff(viewer) {
  const box = await viewer.boundingBox();
  await viewer
    .page()
    .mouse.move(box.x + box.width + 100, box.y + box.height / 2);
}

/**
 * Open the `<select>` of the `<map-select>` named `name` in `viewer`'s layer
 * control as a user does (docs/CONTRACT.md, "Select elements"): hover the
 * control, open the settings of the layer named `layer` and of its extent
 * named `extent`, then the select's details. Settings buttons are found by
 * their aria-expanded, not their (localized) titles. Returns the select.
 */
export async function openSelect(viewer, { layer, extent, name }) {
  const control = viewer.getByTestId('layer-control');
  const layerGroup = control.getByRole('group', { name: layer, exact: true });
  const extentGroup = layerGroup.getByRole('group', {
    name: extent,
    exact: true
  });
  const select = extentGroup.getByRole('combobox', { name, exact: true });
  if (!(await layerGroup.isVisible())) {
    await pointerOff(viewer);
    await control.hover();
  }
  await expect(layerGroup).toBeVisible();
  if (!(await extentGroup.isVisible())) {
    await layerGroup.getByRole('button', { expanded: false }).first().click();
  }
  await expect(extentGroup).toBeVisible();
  if (!(await select.isVisible())) {
    const settings = extentGroup.getByRole('button', { expanded: false });
    if (await settings.count()) await settings.click();
    await extentGroup.locator('summary').filter({ hasText: name }).click();
  }
  await expect(select).toBeVisible();
  return select;
}

/**
 * Close `viewer`'s layer control, which covers part of the map when open:
 * move focus off it and the pointer off the map.
 */
export async function closeLayerControl(viewer) {
  await viewer.page().evaluate(() => document.activeElement?.blur());
  await pointerOff(viewer);
  await expect(
    viewer.getByTestId('layer-control').getByRole('group').first()
  ).toBeHidden();
}
