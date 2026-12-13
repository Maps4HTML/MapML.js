// Converted for all implementations (mapml-test docs/PLAN.md). Upstream:
// MapML.js test/e2e/core/layerContextMenu.test.js. Upstream ran in one
// persistent context where each test went on from the state the previous one
// left, read the menus' display through the viewer's shadow root, pasted the
// clipboard into a <textarea> to read it, and judged Zoom To by Leaflet's
// pixel bounds (those tests were quarantined as Leaflet-only).
//
// Here each test loads its own page (D4), in CBMTILE on upstream's fixture
// and again in OSMTILE on a counterpart, layerContextMenuOSMTILE.html (D3).
// Menus are found by their contract classes and judged by visibility; the
// clipboard is read directly. Where the map goes is the map's extent in TCRS
// at its zoom, read from the public extent: the same numbers as Leaflet's
// pixel bounds, so upstream's values are checked as they were.
//
// Added (moved in from the ports' own tests): Escape closes the menu, the
// menu items' labels, an extent's menu replaces its layer's, the Zoom To
// item does with a click what Z does, Zoom To acts on the layer clicked when
// a hidden layer precedes it, and a right-click on the map opens neither menu.
// Also added: a menu opened with the mouse doesn't take focus until the
// first ArrowDown, as in MapML.js.
import { test, expect } from '@playwright/test';
import { requires } from '../../helpers/capabilities.js';

// Per projection: the fixture; its inline layer (with one extent) and the
// copy of it MapML.js makes, with its URLs resolved against the page; its
// remote layer and the copy of that; and where Zoom To takes the map, for
// each layer and the extent, as the map's TCRS bounds at its zoom (Leaflet's
// pixel bounds).
const PROJECTIONS = {
  CBMTILE: {
    file: 'layerContextMenu.html',
    inline: 'CBMT - INLINE',
    extentHTML: `<map-extent units="CBMTILE" checked="">
        <map-input name="zoomLevel" type="zoom" value="3" min="0" max="3"></map-input>
        <map-input name="row" type="location" axis="row" units="tilematrix" min="14" max="21"></map-input>
        <map-input name="col" type="location" axis="column" units="tilematrix" min="14" max="19"></map-input>
        <map-link rel="tile" tref="http://localhost:30001/data/cbmt/{zoomLevel}/c{col}_r{row}.png"></map-link>
      </map-extent>`,
    remote: 'Genus Pseudotsuga',
    remoteHTML:
      '<map-layer src="http://localhost:30001/data/query/DouglasFir" label="Natural Resources Canada - Douglas Fir (Genus Pseudotsuga) 250m resolution"></map-layer>',
    // upstream's
    zoomTo: {
      'Layer 2': {
        zoom: 11,
        min: { x: 42380, y: 42630 },
        max: { x: 43380, y: 43130 }
      },
      'Layer 3': {
        zoom: 11,
        min: { x: 42380, y: 43057 },
        max: { x: 43380, y: 43557 }
      },
      'Layer 4': {
        zoom: 5,
        min: { x: 7334, y: 7584 },
        max: { x: 8334, y: 8084 }
      },
      extent: { zoom: 0, min: { x: 374, y: 677 }, max: { x: 1374, y: 1177 } }
    }
  },
  OSMTILE: {
    file: 'layerContextMenuOSMTILE.html',
    inline: 'OSMTILE - INLINE',
    extentHTML: `<map-extent units="OSMTILE" checked="">
        <map-input name="zoomLevel" type="zoom" value="3" min="0" max="3"></map-input>
        <map-input name="row" type="location" axis="row" units="tilematrix" min="2" max="5"></map-input>
        <map-input name="col" type="location" axis="column" units="tilematrix" min="1" max="6"></map-input>
        <map-link rel="tile" tref="http://localhost:30001/data/osmtile/{zoomLevel}/{col}/{row}.png"></map-link>
      </map-extent>`,
    remote: 'OpenStreetMap (test tiles',
    remoteHTML:
      '<map-layer src="http://localhost:30001/tiles/osmtile/osmtile-z18.mapml" label="OpenStreetMap (test tiles, zoom 0-18)"></map-layer>',
    // Measured on MapML.js: each layer's tiles centred in the map, at the
    // zoom that fits them. A z10 tile fits at z10 here (at z11 it would be
    // taller than the map), where upstream's CBMTILE one comes out at z11.
    zoomTo: {
      'Layer 2': {
        zoom: 10,
        min: { x: 65664 - 500, y: 94336 - 250 },
        max: { x: 65664 + 500, y: 94336 + 250 }
      },
      'Layer 3': {
        zoom: 10,
        min: { x: 65664 - 500, y: 94592 - 250 },
        max: { x: 65664 + 500, y: 94592 + 250 }
      },
      'Layer 4': {
        zoom: 5,
        min: { x: 2176 - 500, y: 3072 - 250 },
        max: { x: 2176 + 500, y: 3072 + 250 }
      },
      extent: {
        zoom: 2,
        min: { x: 448 - 500, y: 448 - 250 },
        max: { x: 448 + 500, y: 448 + 250 }
      }
    }
  }
};

const MENUS = {
  map: '.mapml-contextmenu:not(.mapml-layer-menu):not(.mapml-extent-menu):not(#mapml-copy-submenu)',
  layer: '.mapml-layer-menu',
  extent: '.mapml-extent-menu'
};
const menu = (page, name) => page.locator(MENUS[name]);
const item = (page, name, id) =>
  page.locator(`${MENUS[name]} [data-id="${id}"]`);

const viewer = (page) => page.locator('mapml-viewer');
const layerControl = (page) => page.getByTestId('layer-control');
const layerGroup = (page, name) =>
  layerControl(page).getByRole('group', { name, exact: true });

// Load the page and wait for its layers.
async function open(page, file) {
  await page.goto(file, { waitUntil: 'networkidle' });
  await page.waitForLoadState('load');
  await viewer(page).evaluate((v) => v.whenLayersReady());
}

// Open the menu of the layer whose name (in the layer control) contains
// `name`, with a right-click on it, as upstream does. Layers 2 to 4 may be
// out of view, hence disabled, as upstream's force: true allowed for.
async function openLayerMenu(page, name) {
  await layerControl(page).hover();
  await layerControl(page)
    .getByText(name)
    .click({ button: 'right', force: true });
  await expect(menu(page, 'layer')).toBeVisible();
}

// Open the inline layer's settings, to reveal its extent, and open the
// extent's menu. The extent is found as the checkbox in a group nested in
// its layer's: implementations name unlabelled extents differently.
async function openExtentMenu(page, inline) {
  await layerControl(page).hover();
  await layerGroup(page, inline)
    .getByRole('button', { expanded: false })
    .click();
  await layerGroup(page, inline)
    .getByRole('group')
    .getByRole('checkbox')
    .click({ button: 'right' });
  await expect(menu(page, 'extent')).toBeVisible();
}

// The map's bounds in TCRS at its zoom (Leaflet's pixel bounds).
const bounds = (page) =>
  viewer(page).evaluate((v) => {
    const zoom = +v.zoom;
    const { topLeft, bottomRight } = v.extent;
    const tl = topLeft.tcrs[zoom];
    const br = bottomRight.tcrs[zoom];
    return {
      zoom,
      min: { x: tl.horizontal, y: tl.vertical },
      max: { x: br.horizontal, y: br.vertical }
    };
  });

async function expectBounds(page, expected) {
  const actual = await bounds(page);
  expect(actual.zoom).toBe(expected.zoom);
  for (const corner of ['min', 'max']) {
    for (const axis of ['x', 'y']) {
      expect(actual[corner][axis], `${corner}.${axis}`).toBeCloseTo(
        expected[corner][axis],
        0
      );
    }
  }
}

// Run `action` and wait for the map to come to rest at `zoom`.
async function zoomTo(page, action, zoom) {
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

// The clipboard's text, once it is `expected` (copying is asynchronous).
const expectClipboard = (page, expected) =>
  expect
    .poll(() => page.evaluate(() => navigator.clipboard.readText()))
    .toEqual(expected);

for (const [projection, p] of Object.entries(PROJECTIONS)) {
  test.describe(
    `Layer Context Menu Tests (${projection})`,
    { tag: `@${projection}` },
    () => {
      requires(test, projection);
      test.use({ permissions: ['clipboard-read', 'clipboard-write'] });

      test.beforeEach(async ({ page }) => {
        await open(page, p.file);
      });

      test('Layer context menu shows when layer is clicked', async ({
        page
      }) => {
        await openLayerMenu(page, p.inline);
        await expect(item(page, 'layer', 'zoom-to-layer')).toContainText(
          'Zoom To Layer'
        );
        await expect(item(page, 'layer', 'copy-layer')).toContainText(
          'Copy Layer'
        );
        await page.keyboard.press('Escape');
        await expect(menu(page, 'layer')).toBeHidden();
      });

      test('Layer context menu copy layer', async ({ page }) => {
        await openLayerMenu(page, p.inline);
        await page.keyboard.press('l');
        await expect(menu(page, 'layer')).toBeHidden();
        await expectClipboard(
          page,
          `<map-layer label="${p.inline}" checked="">
      <map-link rel="license" title="Testing Inc."></map-link>
      ${p.extentHTML}
    </map-layer>`
        );
      });

      for (const layer of ['Layer 2', 'Layer 3', 'Layer 4']) {
        test(`Map zooms to ${layer}`, async ({ page }) => {
          await openLayerMenu(page, layer);
          const expected = p.zoomTo[layer];
          await zoomTo(page, () => page.keyboard.press('z'), expected.zoom);
          await expect(menu(page, 'layer')).toBeHidden();
          await expectBounds(page, expected);
        });
      }

      test('Clicking Zoom To Layer zooms to the layer', async ({ page }) => {
        await openLayerMenu(page, 'Layer 3');
        const expected = p.zoomTo['Layer 3'];
        await zoomTo(
          page,
          () => item(page, 'layer', 'zoom-to-layer').click(),
          expected.zoom
        );
        await expect(menu(page, 'layer')).toBeHidden();
        await expectBounds(page, expected);
      });

      test('Zoom To Layer acts on the layer clicked when a hidden layer precedes it', async ({
        page
      }) => {
        // A hidden layer isn't listed in the layer control, so the rows and
        // the viewer's layers no longer line up one to one.
        await viewer(page).evaluate(async (v) => {
          const hidden = v
            .querySelector('map-layer[label="Layer 4"]')
            .cloneNode(true);
          hidden.setAttribute('label', 'Hidden');
          hidden.setAttribute('hidden', '');
          v.prepend(hidden);
          await hidden.whenReady();
        });
        await openLayerMenu(page, 'Layer 2');
        const expected = p.zoomTo['Layer 2'];
        await zoomTo(page, () => page.keyboard.press('z'), expected.zoom);
        await expectBounds(page, expected);
      });

      test('Copy layer with relative src attribute', async ({ page }) => {
        await openLayerMenu(page, p.remote);
        await page.keyboard.press('l');
        await expectClipboard(page, p.remoteHTML);
      });

      test('Map Extent context menu shows when extent layer is right clicked', async ({
        page
      }) => {
        await openExtentMenu(page, p.inline);
        // It replaces its layer's menu.
        await expect(menu(page, 'layer')).toBeHidden();
        await expect(item(page, 'extent', 'zoom-to-extent')).toContainText(
          'Zoom To Sub-layer'
        );
        await expect(item(page, 'extent', 'copy-extent')).toContainText(
          'Copy Sub-layer'
        );
        await page.keyboard.press('Escape');
        await expect(menu(page, 'extent')).toBeHidden();
      });

      test('Layer context menu - copy extent layer', async ({ page }) => {
        await openExtentMenu(page, p.inline);
        await page.keyboard.press('l');
        await expect(menu(page, 'extent')).toBeHidden();
        await expectClipboard(page, p.extentHTML);
      });

      test('Map zooms to extent layer', async ({ page }) => {
        await openExtentMenu(page, p.inline);
        const expected = p.zoomTo.extent;
        await zoomTo(page, () => page.keyboard.press('z'), expected.zoom);
        await expect(menu(page, 'extent')).toBeHidden();
        await expectBounds(page, expected);
      });

      // As in MapML.js (ContextMenu _show focuses the first item only on a
      // keyboard open), and as the map menu does: the arrow keys then
      // move into the menu, without moving the map.
      test('A menu opened with the mouse takes focus at the first ArrowDown', async ({
        page
      }) => {
        const start = await bounds(page);
        await openLayerMenu(page, p.inline);
        await expect(item(page, 'layer', 'zoom-to-layer')).not.toBeFocused();
        await page.keyboard.press('ArrowDown');
        await expect(item(page, 'layer', 'zoom-to-layer')).toBeFocused();
        await page.keyboard.press('ArrowDown');
        await expect(item(page, 'layer', 'copy-layer')).toBeFocused();
        await page.keyboard.press('Escape');

        await openExtentMenu(page, p.inline);
        await expect(item(page, 'extent', 'zoom-to-extent')).not.toBeFocused();
        await page.keyboard.press('ArrowDown');
        await expect(item(page, 'extent', 'zoom-to-extent')).toBeFocused();
        await page.keyboard.press('ArrowDown');
        await expect(item(page, 'extent', 'copy-extent')).toBeFocused();
        expect(await bounds(page)).toEqual(start);
      });

      test('A right-click on the map opens neither menu', async ({ page }) => {
        await viewer(page).click({ button: 'right' });
        await expect(menu(page, 'map')).toBeVisible();
        await expect(menu(page, 'layer')).toBeHidden();
        await expect(menu(page, 'extent')).toBeHidden();
      });
    }
  );
}
