// Converted for all implementations (mapml-test docs/PLAN.md). Upstream:
// MapML.js test/e2e/core/mapContextMenu.test.js. Upstream ran in one
// persistent context where each test went on from the state the previous one
// left, found menu items by position, pasted the clipboard into a <textarea>
// to read it, read focus through the web-map's shadow root, and set the copy
// coordinate systems through the private `_map.contextMenu` (those tests, and
// one that found the opacity slider in Leaflet's layer control, were
// quarantined as Leaflet-only).
//
// Here each test loads its own page (D4), in CBMTILE on upstream's fixture and
// again in OSMTILE on a counterpart, mapElementOSMTILE.html (D3). Upstream's
// fixtures are <map is="web-map">s; the tests run again on <mapml-viewer>
// counterparts (mapElementMapmlViewer*.html), since the context menu isn't
// the viewer element's own (D3). Items are
// found by contract data-id, menus by contract class and judged by visibility;
// the clipboard is read and written directly. Where the map is, is the
// top-left of the map's extent in TCRS at its zoom, read from the public
// extent (Leaflet's pixel origin): upstream's values in CBMTILE, MapML.js's in
// OSMTILE. The copy coordinate systems are set through M.options, which the
// map menu reads each time it opens, as upstream's tilematrix test noted.
//
// Added (moved in from the ports' own tests): an item closes the menu, Back
// and Reload disabled with Forward enabled after going back to the start,
// Reload empties the history, Toggle Controls hides the scale bar but leaves
// the attribution, T toggles controls only while the menu is open, the
// menu's items enabled and Copy's aria-haspopup, Copy Extent in gcrs, a
// pasted layer enabled in the layer control, pasting a GeoJSON Feature, a
// GeoJSON URL or a MapML URL, and View Map Source.
import { test, expect } from '@playwright/test';
import { requires, viewerNeeds } from '../../helpers/capabilities.js';
import { expectControls } from '../../helpers/viewer.js';
import { markup } from '../../helpers/markup.js';

// Per projection: the fixture and its inline layer; where the map starts and
// where upstream's moves take it, as the top-left of the map's extent in TCRS
// at its zoom; Copy Map's text; Copy Extent's PCRS corners at the start and
// one zoom in, and Copy Location's after zooming in, from the map centre.
const PROJECTIONS = {
  CBMTILE: {
    files: {
      'web-map': 'mapElement.html',
      'mapml-viewer': 'mapElementMapmlViewer.html'
    },
    inline: 'CBMT - INLINE',
    zooms: { min: 0, max: 3 },
    // upstream's
    start: { zoom: 0, x: 659, y: 730 },
    moveA: { to: [81, -63, 1], zoom: 1, x: 1316, y: 1286 },
    moveB: { to: [81, -63, 3], zoom: 3 },
    copyMap: `<map data-testid="firstmap" style="height: 600px;width:500px;" is="web-map" projection="CBMTILE" zoom="0" lat="47" lon="-92" controls="" role="application">
    <map-layer label="CBMT - INLINE" checked="">
      <map-extent units="CBMTILE" checked="" hidden="">
        <map-input name="zoomLevel" type="zoom" value="3" min="0" max="3"></map-input>
        <map-input name="row" type="location" axis="row" units="tilematrix" min="14" max="21"></map-input>
        <map-input name="col" type="location" axis="column" units="tilematrix" min="14" max="19"></map-input>
        <map-link rel="tile" tref="/data/cbmt/{zoomLevel}/c{col}_r{row}.png"></map-link>
      </map-extent>
    </map-layer>
  </map>`,
    extent: {
      0: [-9373489, 11303798, 9808841, -11714998],
      1: [-5396794, 6520122, 5848021, -6973655]
    },
    location: {
      zoom: 1,
      lon: -92.062002,
      lat: 46.922393,
      tilematrix: '6 6'
    },
    geojsonUrl: 'http://localhost:30001/data/query/geojsonFeature',
    mapmlUrl: 'http://localhost:30001/data/cbmt.mapml'
  },
  OSMTILE: {
    files: {
      'web-map': 'mapElementOSMTILE.html',
      'mapml-viewer': 'mapElementMapmlViewerOSMTILE.html'
    },
    inline: 'OSMTILE - INLINE',
    zooms: { min: 2, max: 3 },
    // measured on MapML.js
    start: { zoom: 2, x: 0, y: 60 },
    moveA: { to: [60, -63, 3], zoom: 3, x: 416, y: 295 },
    moveB: { to: [50, -80, 2], zoom: 2 },
    copyMap: `<map data-testid="firstmap" style="height: 600px;width:500px;" is="web-map" projection="OSMTILE" zoom="2" lat="47" lon="-92" controls="" role="application">
    <map-layer label="OSMTILE - INLINE" checked="">
      <map-extent units="OSMTILE" checked="" hidden="">
        <map-input name="z" type="zoom" value="3" min="2" max="3"></map-input>
        <map-input name="y" type="location" axis="row" units="tilematrix" min="0" max="7"></map-input>
        <map-input name="x" type="location" axis="column" units="tilematrix" min="0" max="7"></map-input>
        <map-link rel="tile" tref="/data/osmtile/{z}/{x}/{y}.png"></map-link>
      </map-extent>
    </map-layer>
  </map>`,
    extent: {
      2: [-20037508, 17689363, -469629, -5792092],
      3: [-15125971, 11818999, -5342031, 78272]
    },
    location: { zoom: 3, lon: -92, lat: 47, tilematrix: '1 2' },
    geojsonUrl: 'http://localhost:30001/data/query/geojsonFeature',
    mapmlUrl: 'http://localhost:30001/data/osmtile.mapml'
  }
};

// Copy Map's text on viewer element `is`: the web-map's, as a <mapml-viewer>.
const copyMapOf = (copyMap, is) =>
  is === 'web-map'
    ? copyMap
    : copyMap
        .replace(/^<map (.*) is="web-map"/, '<mapml-viewer $1')
        .replace(/<\/map>$/, '</mapml-viewer>');

const MENU =
  '.mapml-contextmenu:not(.mapml-layer-menu):not(.mapml-extent-menu):not(#mapml-copy-submenu)';
const SUBMENU = '#mapml-copy-submenu';
const menu = (page) => viewer(page).locator(MENU);
const submenu = (page) => viewer(page).locator(SUBMENU);
const item = (page, id) => viewer(page).locator(`${MENU} [data-id="${id}"]`);
const subItem = (page, id) =>
  viewer(page).locator(`${SUBMENU} [data-id="${id}"]`);

const viewer = (page) => page.getByTestId('firstmap');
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

// Where the map is: the top-left of its extent in TCRS at its zoom, to within
// a pixel (MapML.js's history replays pixel positions scaled between zooms,
// which can land half a pixel either way).
async function expectAt(page, { zoom, x, y }) {
  const at = await viewer(page).evaluate((v) => {
    const zoom = +v.zoom;
    const tl = v.extent.topLeft.tcrs[zoom];
    return { zoom, x: tl.horizontal, y: tl.vertical };
  });
  expect(at.zoom).toBe(zoom);
  expect(Math.abs(at.x - x), `x ${at.x}`).toBeLessThanOrEqual(1);
  expect(Math.abs(at.y - y), `y ${at.y}`).toBeLessThanOrEqual(1);
}

// Each item's enabled state, by data-id.
const enabled = (page, ids) =>
  Promise.all(ids.map((id) => item(page, id).isEnabled()));

const clipboard = (page) => page.evaluate(() => navigator.clipboard.readText());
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

// Paste what is on the clipboard with the map menu's P.
async function paste(page) {
  await openMenuByKeyboard(page);
  await page.keyboard.press('p');
}

const textarea = (page, id) => page.locator(`textarea#${id}`).inputValue();

// The viewer's children, by tag name.
const children = (page) =>
  viewer(page).evaluate((v) => [...v.children].map((c) => c.localName));

// Paste upstream's valid layer, which adds a layer, and wait for it.
async function pasteTestLayer(page) {
  await setClipboard(page, await textarea(page, 'layer'));
  await paste(page);
  await expect
    .poll(() =>
      viewer(page).evaluate((v) => v.layers[v.layers.length - 1]?.label)
    )
    .toBe('Test Layer');
}

// What was pasted adds nothing: paste a valid layer after it, and only that
// layer is added (pasting is asynchronous, and in order).
async function expectNothingPasted(page, before) {
  await pasteTestLayer(page);
  expect(await children(page)).toEqual([...before, 'map-layer']);
}

// Copy Extent's corners, checked to within half a pixel of `expected`.
function expectExtent(copied, expected) {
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
// about half a pixel, with `cs` and `label`, and `div` in its properties.
function expectLocation(copied, { projection, location, cs, div }) {
  const coords = copied.match(
    /<map-coordinates>(\S+) (\S+)<\/map-coordinates>/
  );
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
  for (const [is, file] of Object.entries(p.files)) {
    test.describe(
      `Playwright Map Context Menu Tests (${projection}, ${is})`,
      { tag: [`@${projection}`, `@${is}`] },
      () => {
        requires(test, projection, ...viewerNeeds(is));
        test.use({ permissions: ['clipboard-read', 'clipboard-write'] });

        test.beforeEach(async ({ page }) => {
          await open(page, file);
        });

        test('Context menu dismissed by Escape key', async ({ page }) => {
          await openMenuByKeyboard(page);
          await page.keyboard.press('Escape');
          await expect(menu(page)).toBeHidden();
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

        test('Submenu opens on C with focus on first item', async ({
          page
        }) => {
          await openMenuByKeyboard(page);
          await page.keyboard.press('Tab');
          await page.keyboard.press('c');
          await expect(submenu(page)).toBeVisible();
          await expect(subItem(page, 'copy-map')).toBeFocused();
          await expect(subItem(page, 'copy-map')).toHaveText('Map');
        });

        test('Context menu displaying on map', async ({ page }) => {
          await openMenu(page);
        });

        test('Context menu, back item', async ({ page }) => {
          await moveTo(page, p.moveA.to);
          await choose(page, 'back', p.start.zoom);
          await expectAt(page, p.start);
          const extent = await viewer(page).evaluate((v) => ({
            projection: v.extent.projection,
            minZoom: v.extent.zoom.minZoom,
            maxZoom: v.extent.zoom.maxZoom
          }));
          expect(extent).toEqual({
            projection,
            minZoom: p.zooms.min,
            maxZoom: p.zooms.max
          });
        });

        test('Context menu, back and reload item at initial location disabled', async ({
          page
        }) => {
          await openMenu(page);
          expect(await enabled(page, ['back', 'forward', 'reload'])).toEqual([
            false,
            false,
            false
          ]);
        });

        test('Context menu, forward item', async ({ page }) => {
          await moveTo(page, p.moveA.to);
          await choose(page, 'back', p.start.zoom);
          // Back at the start: nothing to go back to, something to go forward to.
          await openMenu(page);
          expect(await enabled(page, ['back', 'forward', 'reload'])).toEqual([
            false,
            true,
            false
          ]);
          await page.keyboard.press('Escape');
          await choose(page, 'forward', p.moveA.zoom);
          await expectAt(page, p.moveA);
          const zoom = await viewer(page).evaluate((v) => v.extent.zoom);
          expect([zoom.minZoom, zoom.maxZoom]).toEqual([
            p.zooms.min,
            p.zooms.max
          ]);
        });

        test('Context menu, forward item at most recent location disabled', async ({
          page
        }) => {
          await moveTo(page, p.moveA.to);
          await choose(page, 'back', p.start.zoom);
          await choose(page, 'forward', p.moveA.zoom);
          await openMenu(page);
          expect(await enabled(page, ['back', 'forward', 'reload'])).toEqual([
            true,
            false,
            true
          ]);
        });

        test('Context menu, reload item empties the history', async ({
          page
        }) => {
          await moveTo(page, p.moveA.to);
          await moveTo(page, p.moveB.to);
          await choose(page, 'back', p.moveA.zoom);
          await choose(page, 'reload', p.start.zoom);
          await expectAt(page, p.start);
          await openMenu(page);
          expect(await enabled(page, ['back', 'forward', 'reload'])).toEqual([
            false,
            false,
            false
          ]);
        });

        test.describe('Context Menu, Toggle Controls ', () => {
          const shown = {
            zoom: 'shown',
            reload: 'shown',
            fullscreen: 'shown',
            layer: 'shown',
            scale: 'shown',
            attribution: 'shown'
          };
          const hidden = {
            zoom: 'hidden',
            reload: 'hidden',
            fullscreen: 'hidden',
            layer: 'hidden',
            scale: 'hidden',
            // MapML.js leaves the attribution
            attribution: 'shown'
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

          test('T toggles controls while the menu is open, and only then', async ({
            page
          }) => {
            await viewer(page).click();
            await page.keyboard.press('t');
            await expectControls(page, shown, viewer(page));
            for (const expected of [hidden, shown]) {
              await openMenu(page);
              await page.keyboard.press('t');
              await expect(menu(page)).toBeHidden();
              await expectControls(page, expected, viewer(page));
            }
          });

          // As MapML.js's _toggleControls, which sets the item when the map
          // is created (and when controlslist changes), not when controls does.
          test('Toggle Controls is disabled on a map created without controls', async ({
            page
          }) => {
            await page.evaluate(
              async ({ projection, zoom, is }) => {
                let map;
                if (is === 'web-map') {
                  map = document.createElement('map', { is });
                  map.setAttribute('is', is);
                } else {
                  map = document.createElement(is);
                }
                map.setAttribute('data-testid', 'nocontrols');
                map.setAttribute('projection', projection);
                map.setAttribute('lat', '47');
                map.setAttribute('lon', '-92');
                map.setAttribute('zoom', zoom);
                document.body.appendChild(map);
                await map.whenReady();
              },
              { projection, zoom: p.start.zoom, is }
            );
            const other = page.getByTestId('nocontrols');
            await other.click({ button: 'right' });
            await expect(other.locator(MENU)).toBeVisible();
            await expect(
              other.locator(`${MENU} [data-id="toggle-controls"]`)
            ).toBeDisabled();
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
          expect(await copy(page, 'copy-map')).toEqual(
            copyMapOf(p.copyMap, is)
          );
        });

        test(`Submenu, copy extent with zoom level = ${p.start.zoom}`, async ({
          page
        }) => {
          expectExtent(await copy(page, 'copy-extent'), p.extent[p.start.zoom]);
        });

        test(`Submenu, copy extent with zoom level = ${p.start.zoom + 1}`, async ({
          page
        }) => {
          await zoomIn(page);
          expectExtent(
            await copy(page, 'copy-extent'),
            p.extent[p.start.zoom + 1]
          );
        });

        test('Submenu, copy extent in gcrs', async ({ page }) => {
          await page.evaluate(() => (M.options.defaultExtCoor = 'gcrs'));
          const copied = await copy(page, 'copy-extent');
          const expected = await viewer(page).evaluate((v) => {
            const tL = v.extent.topLeft.gcrs;
            const bR = v.extent.bottomRight.gcrs;
            return `<map-meta name="extent" content="top-left-longitude=${tL.horizontal}, top-left-latitude=${tL.vertical}, bottom-right-longitude=${bR.horizontal}, bottom-right-latitude=${bR.vertical}"></map-meta>`;
          });
          expect(copied).toEqual(expected);
        });

        test('Submenu, copy map location in gcrs (default) coordinates', async ({
          page
        }) => {
          await zoomIn(page);
          expectLocation(await copy(page, 'copy-location'), {
            projection,
            location: p.location,
            cs: 'gcrs'
          });
        });

        test('Paste map-feature to map', async ({ page }) => {
          await zoomIn(page);
          await copy(page, 'copy-location');
          await paste(page);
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

        test('Paste valid Layer to map', async ({ page }) => {
          await pasteTestLayer(page);
          expect(
            await viewer(page).evaluate((v) =>
              [...v.layers].map((l) => l.label)
            )
          ).toEqual([p.inline, 'Test Layer']);
          await layerControl(page).hover();
          await expect(layerCheckbox(page, 'Test Layer')).toBeEnabled();
        });

        test('Paste invalid element to map', async ({ page }) => {
          const before = await children(page);
          await setClipboard(page, await textarea(page, 'invalidLayer'));
          await paste(page);
          await expectNothingPasted(page, before);
        });

        test('Paste geojson to map', async ({ page }) => {
          await setClipboard(page, await textarea(page, 'geojson'));
          await paste(page);
          const expected = await textarea(page, 'geojsonExpected');
          // (helpers/markup.js: without a component framework's additions)
          await expect
            .poll(async () =>
              (await viewer(page).evaluateHandle((v) => v.layers[1])).evaluate(
                markup
              )
            )
            .toEqual(expected);
        });

        test('Paste a geojson Feature to map', async ({ page }) => {
          await setClipboard(
            page,
            JSON.stringify({
              type: 'Feature',
              geometry: {
                type: 'Point',
                coordinates: [-75.6916809, 45.4186964]
              },
              properties: { name: 'Ottawa', pop: 934243 }
            })
          );
          await paste(page);
          await expect
            .poll(() => viewer(page).evaluate((v) => v.layers.length))
            .toBe(2);
          const layer = await viewer(page).evaluate((v) => {
            const l = v.layers[1];
            return {
              metas: [...l.querySelectorAll(':scope > map-meta')].map((m) =>
                m.getAttribute('name')
              ),
              features: l.querySelectorAll('map-feature').length,
              coords: l
                .querySelector('map-geometry > map-point > map-coordinates')
                ?.textContent.trim(),
              properties: [
                ...l.querySelectorAll('map-properties tbody th')
              ].map((th) => th.textContent)
            };
          });
          expect(layer).toEqual({
            metas: ['extent', 'projection', 'cs'],
            features: 1,
            coords: '-75.6916809 45.4186964',
            properties: ['name', 'pop']
          });
        });

        test('Paste invalid geojson to map', async ({ page }) => {
          const before = await children(page);
          await setClipboard(page, await textarea(page, 'geojsonInvalid'));
          await paste(page);
          await expectNothingPasted(page, before);
        });

        test('Paste a GeoJSON URL to map', async ({ page }) => {
          const features = await page.evaluate(
            async (url) => (await (await fetch(url)).json()).features.length,
            p.geojsonUrl
          );
          await setClipboard(page, p.geojsonUrl);
          await paste(page);
          await expect
            .poll(() =>
              viewer(page).evaluate(
                (v) => v.layers[1]?.querySelectorAll('map-feature').length
              )
            )
            .toBe(features);
          expect(
            await viewer(page).evaluate((v) =>
              v.layers[1]
                .querySelector('map-meta[name="projection"]')
                .getAttribute('content')
            )
          ).toBe(projection);
        });

        test('Paste a MapML URL to map', async ({ page }) => {
          await setClipboard(page, p.mapmlUrl);
          await paste(page);
          await expect
            .poll(() =>
              viewer(page).evaluate((v) => v.layers[1]?.getAttribute('src'))
            )
            .toBe(p.mapmlUrl);
        });

        test('Context menu, click at margin and move mouse out when submenu is visible', async ({
          page
        }) => {
          await page.evaluate(() => window.scrollBy(0, 200));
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

        test('Context menu, All buttons enabled when fwd and back history present', async ({
          page
        }) => {
          await moveTo(page, p.moveA.to);
          await moveTo(page, p.moveB.to);
          await choose(page, 'back', p.moveA.zoom);
          await openMenu(page);
          expect(await enabled(page, ['back', 'forward', 'reload'])).toEqual([
            true,
            true,
            true
          ]);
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
          await expect(item(page, 'copy')).toHaveAttribute(
            'aria-haspopup',
            'true'
          );
          await openMenu(page);
          expect(
            await enabled(page, [
              'fullscreen',
              'copy',
              'paste',
              'toggle-controls',
              'toggle-debug',
              'view-source'
            ])
          ).toEqual([true, true, true, true, true, true]);
        });

        test('View Map Source shows the map as it was loaded', async ({
          page,
          context
        }) => {
          // Something added after loading isn't in the source.
          await pasteTestLayer(page);
          for (const how of ['click', 'V']) {
            await openMenu(page);
            const [source] = await Promise.all([
              context.waitForEvent('page'),
              how === 'click'
                ? item(page, 'view-source').click()
                : page.keyboard.press('v')
            ]);
            await expect(menu(page)).toBeHidden();
            await source.waitForLoadState();
            const text = await source.locator('body').innerText();
            expect(text, how).toContain(`<map-layer label="${p.inline}"`);
            expect(text, how).not.toContain('Test Layer');
            await source.close();
          }
        });
      }
    );
  }
}
