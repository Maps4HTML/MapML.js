// Converted for all implementations (mapml-test docs/PLAN.md). Upstream:
// MapML.js test/e2e/mapml-viewer/viewerContextMenu.test.js, the
// <mapml-viewer> twin of core/mapContextMenu.test.js. Upstream ran in one
// persistent context where each test went on from the state the previous one
// left, found menu items by position, read focus through the viewer's shadow
// root, slept after moves, compared the extent exactly, pasted the clipboard
// into a <textarea> to read it, and set the copy coordinate systems through
// the private `_map.contextMenu` (those tests, and one that found the opacity
// slider in Leaflet's layer control, were quarantined as Leaflet-only).
//
// Here each test loads its own page (D4), in CBMTILE on upstream's fixture
// and again in OSMTILE on its counterpart, ../core/historyOSMTILE.html (D3).
// Items are found by contract data-id, menus by contract class and judged by
// visibility; the clipboard is read and written directly; moves are awaited
// on map-moveend. The extent is checked as in mapml-viewer.test.js, to within
// a pixel at the map's zoom: upstream's values in CBMTILE, MapML.js's in
// OSMTILE, and gcrs in OSMTILE only (in CBMTILE, MapML.js's top-left gcrs
// isn't the top-left corner; see core/mapElement.test.js). The copy
// coordinate systems are set through M.options, which the map menu reads
// each time it opens, as upstream's tilematrix test noted. The layer menu is
// reached by Tab until the layer control has focus, not a fixed five Tabs.
import { test, expect } from '@playwright/test';
import { requires } from '../../helpers/capabilities.js';
import { expectControls } from '../../helpers/viewer.js';

// Per projection: the fixture and its inline layer; the zoom range of its
// extent; where the map starts and where `zoomTo(...to)` takes it (as in
// mapml-viewer.test.js: its zoom, one pixel there in metres, and in degrees
// at the extent's top-left, rounded up, and the top-left of its extent in
// pcrs, gcrs, and tilematrix and tcrs at zoom 0; `zero` is one pixel at zoom
// 0 in metres); two moves that leave history both ways once Back is chosen;
// Copy Map's text; Copy Extent's PCRS corners at the start and one zoom in,
// and Copy Location's one zoom in, from the map centre.
const PROJECTIONS = {
  CBMTILE: {
    file: 'mapml-viewer.html',
    inline: 'CBMT - INLINE',
    zooms: { minZoom: 0, maxZoom: 25 },
    zero: 38364.660062653464,
    // upstream's
    start: {
      zoom: 0,
      pixel: 38364.660062653464,
      pcrs: { horizontal: -9373489.01871137, vertical: 11303798.154262971 },
      tilematrix: { horizontal: 2.57421875, vertical: 2.8515625 },
      tcrs: { horizontal: 659, vertical: 730 }
    },
    moved: {
      to: [81, -63, 1],
      zoom: 1,
      pixel: 22489.62831258996,
      pcrs: { horizontal: -5059449.140631609, vertical: 10388337.990009308 },
      tilematrix: {
        horizontal: 3.0134698275862073,
        vertical: 2.944773706896552
      },
      tcrs: { horizontal: 771.4482758620691, vertical: 753.8620689655173 }
    },
    history: [
      [81, -63, 3],
      [81, -63, 5]
    ],
    copyMap: `<mapml-viewer data-testid="testviewer" style="height: 600px;width:500px;" projection="CBMTILE" zoom="0" lat="47" lon="-92" controls="" role="application">
    <map-layer data-testid="testlayer" label="CBMT - INLINE" checked="">
      <map-meta name="zoom" content="min=0,max=25"></map-meta>
      <map-extent units="CBMTILE" checked="" hidden="">
        <map-input name="zoomLevel" type="zoom" value="3" min="0" max="3"></map-input>
        <map-input name="row" type="location" axis="row" units="tilematrix" min="14" max="21"></map-input>
        <map-input name="col" type="location" axis="column" units="tilematrix" min="14" max="19"></map-input>
        <map-link rel="tile" tref="/data/cbmt/{zoomLevel}/c{col}_r{row}.png"></map-link>
      </map-extent>
    </map-layer>
  </mapml-viewer>`,
    // upstream's
    extent: {
      0: [-9373489, 11303798, 9808841, -11714998],
      1: [-5396794, 6520122, 5848021, -6973655]
    },
    location: {
      zoom: 1,
      lon: -92.062002,
      lat: 46.922393,
      tilematrix: '6 6'
    }
  },
  OSMTILE: {
    file: 'historyOSMTILE.html',
    inline: 'OSMTILE - INLINE',
    zooms: { minZoom: 2, maxZoom: 3 },
    zero: 156543.0339,
    // measured on MapML.js
    start: {
      zoom: 2,
      pixel: 39135.758475,
      degrees: { horizontal: 0.352, vertical: 0.181 },
      pcrs: { horizontal: -9783939.620502561, vertical: 8218509.281222152 },
      gcrs: { horizontal: -87.89062500000001, vertical: 59.17592824927138 },
      tilematrix: { horizontal: 0.255859375, vertical: 0.294921875 },
      tcrs: { horizontal: 65.5, vertical: 75.5 }
    },
    moved: {
      to: [60, -63, 3],
      zoom: 3,
      pixel: 19567.8792375,
      degrees: { horizontal: 0.176, vertical: 0.0373 },
      pcrs: { horizontal: -11897270.578531114, vertical: 14264983.966692735 },
      gcrs: { horizontal: -106.875, vertical: 77.80477074199557 },
      tilematrix: { horizontal: 0.203125, vertical: 0.14404296875 },
      tcrs: { horizontal: 52, vertical: 36.875 }
    },
    history: [
      [60, -63, 3],
      [50, -80, 2]
    ],
    copyMap: `<mapml-viewer data-testid="testviewer" style="height: 600px;width:500px;" projection="OSMTILE" zoom="2" lat="-30" lon="0" controls="" role="application">
    <map-layer data-testid="testlayer" label="OSMTILE - INLINE" checked="">
      <map-extent units="OSMTILE" checked="" hidden="">
        <map-input name="z" type="zoom" value="3" min="2" max="3"></map-input>
        <map-input name="y" type="location" axis="row" units="tilematrix" min="0" max="7"></map-input>
        <map-input name="x" type="location" axis="column" units="tilematrix" min="0" max="7"></map-input>
        <map-link rel="tile" tref="/data/osmtile/{z}/{x}/{y}.png"></map-link>
      </map-extent>
    </map-layer>
  </mapml-viewer>`,
    // measured on MapML.js
    extent: {
      2: [-9783940, 8218509, 9783940, -15262946],
      3: [-4891970, 2367713, 4891970, -9373014]
    },
    location: { zoom: 3, lon: 0, lat: -29.993002, tilematrix: '4 4' }
  }
};

const MENU =
  '.mapml-contextmenu:not(.mapml-layer-menu):not(.mapml-extent-menu):not(#mapml-copy-submenu)';
const SUBMENU = '#mapml-copy-submenu';
const menu = (page) => viewer(page).locator(MENU);
const submenu = (page) => viewer(page).locator(SUBMENU);
const item = (page, id) => viewer(page).locator(`${MENU} [data-id="${id}"]`);
const subItem = (page, id) =>
  viewer(page).locator(`${SUBMENU} [data-id="${id}"]`);

const viewer = (page) => page.getByTestId('testviewer');
const layerControl = (page) => viewer(page).getByTestId('layer-control');
const layerGroup = (page, name) =>
  layerControl(page).getByRole('group', { name, exact: true });
const layerCheckbox = (page, name) =>
  layerGroup(page, name).getByRole('checkbox', { name, exact: true });

// Load the page and wait for its layers.
async function open(page, file) {
  await page.goto(file, { waitUntil: 'networkidle' });
  await page.waitForLoadState('load');
  await viewer(page).evaluate((v) => v.whenLayersReady());
}

// Open the map menu with a right-click on the map.
async function openMenu(page, options = {}) {
  await viewer(page).click({ button: 'right', ...options });
  await expect(menu(page)).toBeVisible();
}

// Open the map menu with the keyboard, as upstream does: a click on the map,
// then Shift+F10. Its location is then the map centre.
async function openMenuByKeyboard(page) {
  await viewer(page).click();
  await page.keyboard.press('Shift+F10');
  await expect(menu(page)).toBeVisible();
}

// Run `action` and wait for the map to come to rest at `zoom` (MapML.js's
// back() and forward() pan, then zoom: two moves).
async function moved(page, action, zoom) {
  await viewer(page).evaluate((v, zoom) => {
    window.moved = new Promise((resolve) => {
      const done = () => {
        if (+v.zoom !== zoom) return;
        v.removeEventListener('map-moveend', done);
        resolve();
      };
      v.addEventListener('map-moveend', done);
    });
  }, zoom);
  await action();
  await page.evaluate(() => window.moved);
}

const moveTo = (page, [lat, lon, zoom]) =>
  moved(
    page,
    () => viewer(page).evaluate((v, a) => v.zoomTo(...a), [lat, lon, zoom]),
    zoom
  );

// Choose a map menu item with the mouse, waiting for the map to arrive at
// `zoom`.
async function choose(page, id, zoom) {
  await openMenu(page);
  await moved(page, () => item(page, id).click(), zoom);
  await expect(menu(page)).toBeHidden();
}

// Zoom in one level with the zoom control.
const zoomIn = async (page) =>
  moved(
    page,
    () => viewer(page).getByTestId('zoom-in-button').click(),
    +(await viewer(page).evaluate((v) => v.zoom)) + 1
  );

// The map's extent is `projection`'s, with its layer's zoom range, and its
// top-left is `expected`'s to within a pixel in each coordinate system it
// gives.
async function expectExtent(page, projection, expected) {
  const { zooms, zero } = PROJECTIONS[projection];
  const extent = await viewer(page).evaluate((v) => ({
    zoom: +v.zoom,
    projection: v.extent.projection,
    zooms: v.extent.zoom,
    topLeft: v.extent.topLeft
  }));
  expect(extent.zoom).toBe(expected.zoom);
  expect(extent.projection).toBe(projection);
  expect(extent.zooms).toEqual(zooms);
  // one pixel at the map's zoom, in each coordinate system (MapML.js's
  // history replays whole-pixel positions, so Forward can land a whole pixel
  // off: allow for floating-point error on top)
  const tcrsPixel = expected.pixel / zero;
  const epsilon = 1 + 1e-6;
  const tolerance = {
    pcrs: { horizontal: expected.pixel, vertical: expected.pixel },
    gcrs: expected.degrees,
    tilematrix: { horizontal: tcrsPixel / 256, vertical: tcrsPixel / 256 },
    tcrs: { horizontal: tcrsPixel, vertical: tcrsPixel }
  };
  for (const cs of Object.keys(tolerance)) {
    if (!expected[cs]) continue;
    let actual = extent.topLeft[cs];
    // tilematrix and tcrs are given for every zoom: upstream checked zoom 0
    if (Array.isArray(actual)) actual = actual[0];
    for (const axis of ['horizontal', 'vertical']) {
      expect(
        Math.abs(actual[axis] - expected[cs][axis]),
        `${cs} ${axis} ${actual[axis]}`
      ).toBeLessThanOrEqual(tolerance[cs][axis] * epsilon);
    }
  }
}

// Each item's enabled state, by data-id.
const enabled = (page, ids) =>
  Promise.all(ids.map((id) => item(page, id).isEnabled()));

const clipboard = (page) =>
  page.evaluate(() => navigator.clipboard.readText());
const setClipboard = (page, text) =>
  page.evaluate((text) => navigator.clipboard.writeText(text), text);

// Copy with the copy submenu item `id`, reached with the keyboard as upstream
// does (C opens the submenu on its first item, then Tab), and return what
// was copied (copying is asynchronous).
async function copy(page, id) {
  await setClipboard(page, '');
  await openMenuByKeyboard(page);
  await page.keyboard.press('c');
  await expect(subItem(page, 'copy-map')).toBeFocused();
  const tabs = { 'copy-map': 0, 'copy-extent': 1, 'copy-location': 2 }[id];
  for (let i = 0; i < tabs; i++) await page.keyboard.press('Tab');
  await expect(subItem(page, id)).toBeFocused();
  await page.keyboard.press('Enter');
  await expect.poll(() => clipboard(page)).not.toBe('');
  return clipboard(page);
}

// Copy Extent's corners, checked to within half a pixel of `expected`.
function expectCopiedExtent(copied, expected) {
  const match = copied.match(
    /^<map-meta name="extent" content="top-left-easting=(-?\d+), top-left-northing=(-?\d+), bottom-right-easting=(-?\d+), bottom-right-northing=(-?\d+)"><\/map-meta>$/
  );
  expect(match, copied).not.toBeNull();
  const halfPixel = (expected[2] - expected[0]) / 500 / 2;
  match.slice(1).forEach((n, i) => {
    expect(Math.abs(+n - expected[i]), `corner ${i}: ${n}`).toBeLessThan(
      halfPixel
    );
  });
}

// Copy Location's <map-feature>: MapML.js's markup, at `location` to within
// about half a pixel, with `cs`'s label, and `div` in its properties.
function expectLocation(copied, { projection, location, cs, div }) {
  const coords = copied.match(/<map-coordinates>(\S+) (\S+)<\/map-coordinates>/);
  expect(coords, copied).not.toBeNull();
  const [lon, lat] = [coords[1], coords[2]];
  expect(Math.abs(+lon - location.lon), `lon ${lon}`).toBeLessThan(0.1);
  expect(Math.abs(+lat - location.lat), `lat ${lat}`).toBeLessThan(0.1);
  expect(lon).toMatch(/^-?\d+\.\d{6}$/);
  expect(lat).toMatch(/^-?\d+\.\d{6}$/);
  const label =
    cs === 'tilematrix'
      ? `Copied ${projection} tilematrix location (not implemented yet)`
      : `Copied ${projection} gcrs location`;
  expect(copied).toEqual(`<map-feature zoom="${location.zoom}">
        <map-featurecaption>${label}</map-featurecaption>
        <map-properties>
            <h2>${label}</h2>
            <div style="text-align:center">${div ?? `${lon} ${lat}`}</div>
        </map-properties>
        <map-geometry cs="gcrs">
          <map-point>
            <map-coordinates>${lon} ${lat}</map-coordinates>
          </map-point>
        </map-geometry>
      </map-feature>`);
}

// The Tab walk to the layer control, then Enter, as upstream's five Tabs did
// (however many controls precede it): focus lands on the first layer's
// checkbox.
async function toLayerCheckbox(page, name) {
  await viewer(page).click();
  const inLayerControl = () =>
    layerControl(page).evaluate((c) => c.matches(':focus-within'));
  for (let i = 0; i < 20 && !(await inLayerControl()); i++) {
    await page.keyboard.press('Tab');
  }
  expect(await inLayerControl(), 'Tab reaches the layer control').toBe(true);
  await page.keyboard.press('Enter');
  await expect(layerCheckbox(page, name)).toBeFocused();
}

for (const [projection, p] of Object.entries(PROJECTIONS)) {
  test.describe(
    `Playwright mapml-viewer Context Menu (and api) Tests (${projection})`,
    { tag: `@${projection}` },
    () => {
      requires(test, projection);
      test.use({ permissions: ['clipboard-read', 'clipboard-write'] });

      test.beforeEach(async ({ page }) => {
        await open(page, p.file);
      });

      test('Context menu focus on keyboard shortcut', async ({ page }) => {
        await openMenuByKeyboard(page);
        // Back, Forward and Reload are disabled at the start.
        await expect(item(page, 'fullscreen')).toBeFocused();
        await expect(item(page, 'fullscreen')).toHaveText(
          'View fullscreen (F)'
        );
      });

      test('Context menu tab goes to next item', async ({ page }) => {
        await openMenuByKeyboard(page);
        await page.keyboard.press('Tab');
        await expect(item(page, 'copy')).toBeFocused();
        await expect(item(page, 'copy')).toHaveText('Copy (C)');
      });

      test('Context menu shift + tab goes to previous item', async ({
        page
      }) => {
        await openMenuByKeyboard(page);
        await page.keyboard.press('Tab');
        await expect(item(page, 'copy')).toBeFocused();
        await page.keyboard.press('Shift+Tab');
        await expect(item(page, 'fullscreen')).toBeFocused();
      });

      test('Submenu opens on C with focus on first item', async ({ page }) => {
        await openMenuByKeyboard(page);
        await page.keyboard.press('c');
        await expect(submenu(page)).toBeVisible();
        await expect(subItem(page, 'copy-map')).toBeFocused();
        await expect(subItem(page, 'copy-map')).toHaveText('Map');
      });

      test('Context menu displaying on map', async ({ page }) => {
        await openMenu(page);
      });

      test('Context menu, back item', async ({ page }) => {
        await moveTo(page, p.moved.to);
        await choose(page, 'back', p.start.zoom);
        await expectExtent(page, projection, p.start);
      });

      test('Context menu, back and reload item at initial location disabled', async ({
        page
      }) => {
        await moveTo(page, p.moved.to);
        await choose(page, 'back', p.start.zoom);
        await openMenu(page);
        expect(await enabled(page, ['back', 'forward', 'reload'])).toEqual([
          false,
          true,
          false
        ]);
      });

      test('Context menu, forward item', async ({ page }) => {
        await moveTo(page, p.moved.to);
        await choose(page, 'back', p.start.zoom);
        await choose(page, 'forward', p.moved.zoom);
        await expectExtent(page, projection, p.moved);
      });

      test('Context menu, forward item at most recent location disabled', async ({
        page
      }) => {
        await moveTo(page, p.moved.to);
        await choose(page, 'back', p.start.zoom);
        await choose(page, 'forward', p.moved.zoom);
        await openMenu(page);
        expect(await enabled(page, ['back', 'forward', 'reload'])).toEqual([
          true,
          false,
          true
        ]);
      });

      test.describe('Context Menu, Toggle Controls ', () => {
        const shown = {
          zoom: 'shown',
          reload: 'shown',
          fullscreen: 'shown',
          layer: 'shown'
        };
        const hidden = {
          zoom: 'hidden',
          reload: 'hidden',
          fullscreen: 'hidden',
          layer: 'hidden'
        };
        const toggleControls = async (page) => {
          await openMenu(page);
          await item(page, 'toggle-controls').click();
          await expect(menu(page)).toBeHidden();
        };

        test('Context menu, toggle controls off', async ({ page }) => {
          await expectControls(page, shown, viewer(page));
          await toggleControls(page);
          await expectControls(page, hidden, viewer(page));
        });

        test('Context menu, toggle controls on', async ({ page }) => {
          await toggleControls(page);
          await expectControls(page, hidden, viewer(page));
          await toggleControls(page);
          await expectControls(page, shown, viewer(page));
        });

        test('Context menu, toggle controls after changing opacity', async ({
          page
        }) => {
          await layerControl(page).hover();
          await layerGroup(page, p.inline)
            .getByRole('button', { expanded: false })
            .click();
          await layerGroup(page, p.inline).getByText('Opacity').click();
          const slider = layerGroup(page, p.inline).getByRole('slider');
          await slider.fill('0.5');
          await expect(slider).toHaveValue('0.5');
          // The same element, once the layer control has collapsed.
          const sliderEl = await slider.elementHandle();

          await toggleControls(page);
          await toggleControls(page);

          expect(await sliderEl.evaluate((s) => s.value)).toBe('0.5');
          expect(
            await viewer(page).evaluate((v) => v.layers[0].opacity)
          ).toBe(0.5);
        });
      });

      test('Submenu, copy map (MapML)', async ({ page }) => {
        expect(await copy(page, 'copy-map')).toEqual(p.copyMap);
      });

      test(`Submenu, copy extent with zoom level = ${p.start.zoom}`, async ({
        page
      }) => {
        expectCopiedExtent(
          await copy(page, 'copy-extent'),
          p.extent[p.start.zoom]
        );
      });

      test(`Submenu, copy extent with zoom level = ${p.start.zoom + 1}`, async ({
        page
      }) => {
        await zoomIn(page);
        expectCopiedExtent(
          await copy(page, 'copy-extent'),
          p.extent[p.start.zoom + 1]
        );
      });

      test('Submenu, copy mapml-viewer location in gcrs (default) coordinates', async ({
        page
      }) => {
        await zoomIn(page);
        expectLocation(await copy(page, 'copy-location'), {
          projection,
          location: p.location,
          cs: 'gcrs'
        });
      });

      test('Paste map-feature to mapml-viewer', async ({ page }) => {
        await zoomIn(page);
        await copy(page, 'copy-location');
        await openMenuByKeyboard(page);
        await page.keyboard.press('p');
        // pasting is asynchronous
        await expect
          .poll(() => viewer(page).evaluate((v) => v.layers[1]?.label))
          .toEqual('Pasted Layer');
      });

      test('Submenu, copy location in tilematrix coordinates, which is not implemented, so faked with gcrs', async ({
        page
      }) => {
        await zoomIn(page);
        // The menu reads M.options.defaultLocCoor each time it opens.
        await page.evaluate(() => (M.options.defaultLocCoor = 'tilematrix'));
        expectLocation(await copy(page, 'copy-location'), {
          projection,
          location: p.location,
          cs: 'tilematrix',
          div: p.location.tilematrix
        });
      });

      test('Context menu, All buttons enabled when fwd and back history present', async ({
        page
      }) => {
        const [first, second] = p.history;
        await moveTo(page, first);
        await moveTo(page, second);
        await choose(page, 'back', first[2]);
        await openMenu(page);
        expect(await enabled(page, ['back', 'forward', 'reload'])).toEqual([
          true,
          true,
          true
        ]);
      });

      test('Context menu, click at margin and move mouse out when submenu is visible', async ({
        page
      }) => {
        await page.evaluate(() => window.scrollBy(0, 200));
        // click at the right-bottom margin of the map
        await openMenu(page, { position: { x: 495, y: 550 } });
        const map = await viewer(page).boundingBox();
        const box = await menu(page).boundingBox();
        expect(box.x).toBeGreaterThanOrEqual(map.x);
        expect(box.y).toBeGreaterThanOrEqual(map.y);
        expect(box.x + box.width).toBeLessThanOrEqual(map.x + map.width);
        expect(box.y + box.height).toBeLessThanOrEqual(map.y + map.height);

        // move the mouse from "copy" to another item in the menu
        await item(page, 'copy').hover();
        await expect(submenu(page)).toBeVisible();
        await item(page, 'paste').hover();
        await expect(submenu(page)).toBeHidden();
      });

      test('Layer Context menu, Pressing enter on contextmenu focuses on checkbox element', async ({
        page
      }) => {
        await toLayerCheckbox(page, p.inline);
      });

      test('Layer Context menu, Opening contextmenu focuses on first layer contextmenu', async ({
        page
      }) => {
        await toLayerCheckbox(page, p.inline);
        await page.keyboard.press('Shift+F10');
        const zoomTo = viewer(page).locator(
          '.mapml-layer-menu [data-id="zoom-to-layer"]'
        );
        await expect(zoomTo).toBeFocused();
        await expect(zoomTo).toHaveText('Zoom To Layer (Z)');
      });

      test('Layer Context menu, escaping from the contextmenu takes you back to the checkbox element', async ({
        page
      }) => {
        await toLayerCheckbox(page, p.inline);
        await page.keyboard.press('Shift+F10');
        await page.keyboard.press('Tab');
        await page.keyboard.press('Escape');
        await expect(viewer(page).locator('.mapml-layer-menu')).toBeHidden();
        await expect(layerCheckbox(page, p.inline)).toBeFocused();
      });

      test('Layer Context menu, Pressing space on checkbox button toggles layer', async ({
        page
      }) => {
        await toLayerCheckbox(page, p.inline);
        await page.keyboard.press('Space');
        await expect
          .poll(() => viewer(page).evaluate((v) => v.layers[0].checked))
          .toBe(false);
      });

      test('Checking Context Menu Items Names In Order', async ({ page }) => {
        const buttons = (selector) =>
          viewer(page)
            .locator(`${selector} > button`)
            .evaluateAll((items) =>
              items.map((b) => [b.dataset.id, b.textContent])
            );
        expect(await buttons(MENU)).toEqual([
          ['back', 'Back (Alt+Left Arrow)'],
          ['forward', 'Forward (Alt+Right Arrow)'],
          ['reload', 'Reload (Ctrl+R)'],
          ['fullscreen', 'View fullscreen (F)'],
          ['copy', 'Copy (C)'],
          ['paste', 'Paste (P)'],
          ['toggle-controls', 'Toggle Controls (T)'],
          ['toggle-debug', 'Toggle Debug Mode (D)'],
          ['view-source', 'View Map Source (V)']
        ]);
        expect(await buttons(SUBMENU)).toEqual([
          ['copy-map', 'Map'],
          ['copy-extent', 'Extent'],
          ['copy-location', 'Location']
        ]);
      });
    }
  );
}
