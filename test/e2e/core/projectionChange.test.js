// Converted for all implementations (mapml-test docs/PLAN.md). Upstream:
// MapML.js test/e2e/core/projectionChange.test.js.
//
// Following a <map-a> link to a layer in another projection, when that layer
// is left alone on the map (_self from the map's only layer, or _parent),
// switches the map to the layer's projection and then zooms to the layer
// (docs/CONTRACT.md, "Projection change"). Upstream ran in one persistent
// context, reached the _parent feature with Tabs counted from where its first
// test left focus (its assertions then read the first map again), slept after
// every key, linked to a layer drawn from a remote tile server, and judged
// debug mode by Leaflet's tile grid DOM. Here each test loads its own page
// (D4) and Tabs into its own map, the link goes to a layer of the local
// OSMTILE test tiles (D8), and each test waits for map-projectionchange.
// Upstream's fixture is a <map is="web-map">; projectionChangeMapmlViewer.html
// is the same in <mapml-viewer>s, since MapML.js keeps a projection change
// for each.
//
// Besides upstream's "the new layer is checked and enabled": the map is in
// the layer's projection, has fetched its tiles and is zoomed to it, and the
// other map is untouched. Upstream's debug test expected the viewer's lat and
// lon to be unchanged and the grid's first tile at zoom 0: MapML.js had in
// fact zoomed to the (whole world) layer but left lat and lon stale. Its
// intent, that debug mode is redrawn in the new projection, is judged by
// pixels (D5): the overlay after the change is the one debug mode draws when
// turned off and on again.
//
// The second describe covers setting `projection` (moved in from
// MapML-OpenLayers test/projection-switch.test.js): the centre and the scale
// are kept, the layers' disabled state follows, and a map's only layer in
// another projection switches the map to it, but not one with an extent in
// the map's projection (from MapML-MapLibre
// tests/projection-sibling-extent.spec.ts, port tests batch 8), and APSTILE
// is switched to and back without a warning (from MapML-MapLibre
// tests/smoke.spec.ts, port tests batch 10).
import { test, expect } from '@playwright/test';
import { requires, viewerNeeds } from '../../helpers/capabilities.js';
import {
  boxOfDifference,
  differingPixels,
  trackRequests
} from '../../helpers/render.js';
import { VIEWERS } from '../../helpers/viewer.js';

// The layer the fixtures' features link to (data/osmtile/osmtile-nw.mapml),
// which the map shows whole at zoom 1.
const LINKED = 'OpenStreetMap (test tiles, north-west)';

const FIXTURES = {
  'web-map': 'projectionChange.html',
  'mapml-viewer': 'projectionChangeMapmlViewer.html'
};

// Tab from the page until focus is in `viewer`, then onto its feature nearest
// the map centre, then ArrowDown `n` times.
async function focusStop(page, viewer, n = 0) {
  for (let i = 0; i < 40; i++) {
    await page.keyboard.press('Tab');
    const inside = await viewer.evaluate(
      (v) => v === document.activeElement || v.contains(document.activeElement)
    );
    if (inside) break;
  }
  await page.keyboard.press('Tab');
  for (let i = 0; i < n; i++) await page.keyboard.press('ArrowDown');
}

// The role of the element that has focus, inside any shadow roots.
const focusedRole = (page) =>
  page.evaluate(() => {
    let focused = document.activeElement;
    while (focused?.shadowRoot?.activeElement) {
      focused = focused.shadowRoot.activeElement;
    }
    return focused?.getAttribute('role');
  });

// Press Enter on the focused link; resolves when `viewer` has dispatched
// map-projectionchange.
async function followLink(page, viewer) {
  await viewer.evaluate((v) => {
    window.projectionChanged = new Promise((resolve) =>
      v.addEventListener('map-projectionchange', resolve, { once: true })
    );
  });
  await page.keyboard.press('Enter');
  await page.evaluate(() => window.projectionChanged);
}

const layers = (viewer) =>
  viewer.evaluate((v) =>
    [...v.layers].map((l) => ({
      label: l.label,
      checked: l.checked,
      disabled: l.disabled
    }))
  );

// The map's zoom, and whether its centre is within a pixel of the centre of
// its (only) layer's extent.
const zoomedTo = (viewer) =>
  viewer.evaluate((v) => {
    const centre = ({ topLeft, bottomRight }) => [
      (topLeft.pcrs.horizontal + bottomRight.pcrs.horizontal) / 2,
      (topLeft.pcrs.vertical + bottomRight.pcrs.vertical) / 2
    ];
    const [mx, my] = centre(v.extent);
    const [lx, ly] = centre(v.layers[0].extent);
    const pixel =
      (v.extent.bottomRight.pcrs.horizontal - v.extent.topLeft.pcrs.horizontal) /
      v.getBoundingClientRect().width;
    return {
      zoom: v.zoom,
      centredOnLayer: Math.hypot(mx - lx, my - ly) < pixel
    };
  });

// The map in OSMTILE showing the linked layer, alone, whose tiles it fetched.
async function expectLinkedLayerShown(viewer, requests) {
  expect(await viewer.evaluate((v) => v.projection)).toBe('OSMTILE');
  expect(await layers(viewer)).toEqual([
    { label: LINKED, checked: true, disabled: false }
  ]);
  await expect
    .poll(() => zoomedTo(viewer))
    .toEqual({ zoom: 1, centredOnLayer: true });
  await expect.poll(() => requests.count(/\.png$/)).toBeGreaterThan(0);
}

// The upper middle of the map: clear of the controls in its corners and of
// the debug panel at its bottom left (as in core/debugMode).
const overlayPixels = async (page, viewer) => {
  const box = await viewer.boundingBox();
  return page.screenshot({
    clip: { x: box.x + 60, y: box.y + 10, width: box.width - 120, height: 320 }
  });
};
async function settledOverlayPixels(page, viewer) {
  let previous = null;
  await expect
    .poll(async () => {
      const current = await overlayPixels(page, viewer);
      const settled = previous !== null && current.equals(previous);
      previous = current;
      return settled;
    })
    .toBe(true);
  return previous;
}

for (const [is, file] of Object.entries(FIXTURES)) {
  test.describe(
    `Linked Feature Projection Change Tests (${is})`,
    { tag: ['@CBMTILE', `@${is}`] },
    () => {
      requires(test, 'OSMTILE', 'CBMTILE', ...viewerNeeds(is));

      let requests;
      test.beforeEach(async ({ page }) => {
        requests = trackRequests(page, /\/data\/osmtile\//);
        await page.goto(file, { waitUntil: 'networkidle' });
        await page.evaluate(() =>
          Promise.all(
            [...document.querySelectorAll('[data-testid^="viewer-"]')].map(
              (v) => v.whenLayersReady()
            )
          )
        );
      });

      test('_self Linked Feature Change To OSMTILE', async ({ page }) => {
        const viewer = page.getByTestId('viewer-one');
        await focusStop(page, viewer);
        expect(await focusedRole(page)).toBe('link');
        await followLink(page, viewer);
        await expectLinkedLayerShown(viewer, requests);
        // the other map is untouched
        const other = page.getByTestId('viewer-two');
        expect(await other.evaluate((v) => v.projection)).toBe('CBMTILE');
        expect((await layers(other)).length).toBe(2);
      });

      test('_parent Linked Feature Change To OSMTILE', async ({ page }) => {
        const viewer = page.getByTestId('viewer-two');
        // its unlinked feature is nearer the map centre
        await focusStop(page, viewer, 1);
        expect(await focusedRole(page)).toBe('link');
        await followLink(page, viewer);
        // both its layers were replaced
        await expectLinkedLayerShown(viewer, requests);
        const other = page.getByTestId('viewer-one');
        expect(await other.evaluate((v) => v.projection)).toBe('CBMTILE');
        expect(await layers(other)).toEqual([
          { label: 'Change Proj', checked: true, disabled: false }
        ]);
      });

      test('Debug components update with projection changes', async ({
        page
      }) => {
        const viewer = page.getByTestId('viewer-one');
        const toggleDebug = () => viewer.evaluate((v) => v.toggleDebug());
        await toggleDebug();
        await expect(viewer.locator('table.mapml-debug')).toBeVisible();
        await focusStop(page, viewer);
        await followLink(page, viewer);
        await expectLinkedLayerShown(viewer, requests);
        await expect(viewer.locator('table.mapml-debug')).toBeVisible();
        const redrawn = await settledOverlayPixels(page, viewer);

        await toggleDebug();
        const off = await settledOverlayPixels(page, viewer);
        await toggleDebug();
        const on = await settledOverlayPixels(page, viewer);
        // debug mode draws something here...
        expect(
          (await differingPixels(page, off, on, 2)).length
        ).toBeGreaterThan(0);
        // ...and drew the same after the change (its box, if not: the
        // differing pixels themselves would fill the log)
        expect(await boxOfDifference(page, redrawn, on, 2)).toBeNull();
      });
    }
  );
}

// One layer per projection, from the local test tiles, and one of styled
// features in gcrs (re-attaching a <map-style> during a projection change
// once threw in MapML-OpenLayers).
const OSMTILE_LAYER = `
  <map-layer label="OpenStreetMap" checked>
    <map-extent units="OSMTILE" checked="checked" hidden="hidden">
      <map-input name="z" type="zoom" value="18" min="0" max="18"></map-input>
      <map-input name="x" type="location" units="tilematrix" axis="column" min="0" max="262144"></map-input>
      <map-input name="y" type="location" units="tilematrix" axis="row" min="0" max="262144"></map-input>
      <map-link rel="tile" tref="tiles/osmtile/{z}/{x}/{y}.png"></map-link>
    </map-extent>
  </map-layer>`;
const CBMTILE_LAYER = `
  <map-layer label="CBMT" checked>
    <map-extent units="CBMTILE" checked="checked" hidden="hidden">
      <map-input name="z" type="zoom" value="17" min="0" max="17"></map-input>
      <map-input name="y" type="location" units="tilematrix" axis="row" min="29750" max="34475"></map-input>
      <map-input name="x" type="location" units="tilematrix" axis="column" min="26484" max="32463"></map-input>
      <map-link rel="tile" tref="tiles/cbmt/{z}/c{x}_r{y}.png"></map-link>
    </map-extent>
  </map-layer>`;
const FEATURES_LAYER = `
  <map-layer label="Features" checked>
    <map-meta name="cs" content="gcrs"></map-meta>
    <map-style>.ottawa { stroke: red; }</map-style>
    <map-feature class="ottawa">
      <map-featurecaption>Ottawa</map-featurecaption>
      <map-geometry>
        <map-polygon>
          <map-coordinates>-76 45 -75.4 45 -75.4 45.6 -76 45.6 -76 45</map-coordinates>
        </map-polygon>
      </map-geometry>
    </map-feature>
  </map-layer>`;

for (const [is, { selector }] of Object.entries(VIEWERS)) {
  test.describe(
    `Changing the projection (${is})`,
    { tag: ['@CBMTILE', `@${is}`] },
    () => {
      requires(test, 'OSMTILE', 'CBMTILE', ...viewerNeeds(is));

      // A 500x500 map of `layers` in `projection` at zoom 3, over Ottawa.
      async function open(page, projection, layers) {
        const start = is === 'web-map' ? 'map is="web-map"' : is;
        const end = is === 'web-map' ? 'map' : is;
        await page.goto('empty.html', { waitUntil: 'networkidle' });
        await page.setContent(
          `<!doctype html>
          <html>
          <head>
            <meta charset="UTF-8">
            <script type="module" src="mapml.js"></script>
          </head>
          <body>
            <${start} style="width:500px;height:500px" projection="${projection}" zoom="3" lat="45.4215" lon="-75.6972" controls>${layers}
            </${end}>
          </body>
          </html>`,
          { waitUntil: 'networkidle' }
        );
        const viewer = page.locator(selector);
        await viewer.evaluate((v) => v.whenLayersReady());
        return viewer;
      }

      // Set the viewer's projection; resolves on map-projectionchange.
      const changeProjection = (viewer, projection) =>
        viewer.evaluate(
          (v, projection) =>
            new Promise((resolve) => {
              v.addEventListener('map-projectionchange', resolve, {
                once: true
              });
              v.projection = projection;
            }),
          projection
        );

      // Where the map is: its centre, zoom, and metres per pixel.
      const view = (viewer) =>
        viewer.evaluate((v) => {
          const { topLeft, bottomRight } = v.extent;
          const width =
            bottomRight.pcrs.horizontal - topLeft.pcrs.horizontal;
          const degrees = v.projection === 'WGS84';
          return {
            lat: v.lat,
            lon: v.lon,
            zoom: v.zoom,
            resolution:
              ((degrees ? (2 * Math.PI * 6378137) / 360 : 1) * width) /
              v.getBoundingClientRect().width
          };
        });

      test('The centre and the scale are kept', async ({ page }) => {
        const viewer = await open(
          page,
          'OSMTILE',
          OSMTILE_LAYER + CBMTILE_LAYER
        );
        const before = await view(viewer);
        await changeProjection(viewer, 'CBMTILE');
        const after = await view(viewer);
        expect(after.lat).toBeCloseTo(before.lat, 6);
        expect(after.lon).toBeCloseTo(before.lon, 6);
        // OSMTILE zoom 3 is 19568 m/px; CBMTILE zoom 1 (22490 m/px) is the
        // nearest, CBMTILE zoom 3 (7938 m/px) would be 2.5 times closer in
        expect(after.zoom).toBe(1);
        const ratio = after.resolution / before.resolution;
        expect(ratio).toBeGreaterThan(Math.SQRT1_2);
        expect(ratio).toBeLessThan(Math.SQRT2);
      });

      test('A round trip through WGS84 comes back to the same zoom', async ({
        page
      }) => {
        requires(test, 'WGS84');
        const viewer = await open(
          page,
          'OSMTILE',
          OSMTILE_LAYER + CBMTILE_LAYER
        );
        const before = await view(viewer);
        await changeProjection(viewer, 'WGS84');
        // degrees per pixel are compared as metres: 0.17578 deg/px at zoom 2
        const wgs84 = await view(viewer);
        expect(wgs84.zoom).toBe(2);
        const ratio = wgs84.resolution / before.resolution;
        expect(ratio).toBeGreaterThan(Math.SQRT1_2);
        expect(ratio).toBeLessThan(Math.SQRT2);
        await changeProjection(viewer, 'OSMTILE');
        expect((await view(viewer)).zoom).toBe(3);
      });

      // From MapML-MapLibre tests/smoke.spec.ts (port tests, batch 10).
      test('APSTILE is switched to and back without a warning', async ({
        page
      }) => {
        requires(test, 'APSTILE');
        const warnings = [];
        page.on('console', (msg) => {
          if (msg.type() === 'warning' && !msg.text().startsWith('[.WebGL-'))
            warnings.push(msg.text());
        });
        const errors = [];
        page.on('pageerror', (e) => errors.push(e.message));
        const viewer = await open(
          page,
          'OSMTILE',
          OSMTILE_LAYER + CBMTILE_LAYER
        );
        const before = await view(viewer);
        await changeProjection(viewer, 'APSTILE');
        expect(
          await viewer.evaluate((v) => [v.projection, v.extent.projection])
        ).toEqual(['APSTILE', 'APSTILE']);
        const apstile = await view(viewer);
        expect(apstile.lat).toBeCloseTo(before.lat, 6);
        expect(apstile.lon).toBeCloseTo(before.lon, 6);
        await changeProjection(viewer, 'OSMTILE');
        expect((await view(viewer)).zoom).toBe(3);
        expect(warnings).toEqual([]);
        expect(errors).toEqual([]);
      });

      test('Layers are enabled in their projection, and again after switching back', async ({
        page
      }) => {
        const errors = [];
        page.on('pageerror', (e) => errors.push(e.message));
        const viewer = await open(
          page,
          'OSMTILE',
          OSMTILE_LAYER + CBMTILE_LAYER + FEATURES_LAYER
        );
        const disabled = () =>
          layers(viewer).then((all) => all.map((l) => [l.label, l.disabled]));
        await expect.poll(disabled).toEqual([
          ['OpenStreetMap', false],
          ['CBMT', true],
          ['Features', false]
        ]);
        await changeProjection(viewer, 'CBMTILE');
        expect(await disabled()).toEqual([
          ['OpenStreetMap', true],
          ['CBMT', false],
          ['Features', false]
        ]);
        await changeProjection(viewer, 'OSMTILE');
        expect(await disabled()).toEqual([
          ['OpenStreetMap', false],
          ['CBMT', true],
          ['Features', false]
        ]);
        expect(errors).toEqual([]);
      });

      test("A map's only layer, in another projection, switches the map to it", async ({
        page
      }) => {
        const viewer = await open(page, 'CBMTILE', OSMTILE_LAYER);
        await expect.poll(() => viewer.evaluate((v) => v.projection)).toBe(
          'OSMTILE'
        );
        await expect
          .poll(() => layers(viewer))
          .toEqual([{ label: 'OpenStreetMap', checked: true, disabled: false }]);
      });

      // Added with the port tests, batch 8, from MapML-MapLibre
      // tests/projection-sibling-extent.spec.ts: a map's only layer with an
      // extent in the map's projection doesn't switch it, whatever its
      // other extents are in.
      test("A map's only layer with an extent in the map's projection keeps it", async ({
        page
      }) => {
        const both = CBMTILE_LAYER.replace(
          '</map-layer>',
          OSMTILE_LAYER.match(/<map-extent[\s\S]*<\/map-extent>/)[0] +
            '</map-layer>'
        );
        const viewer = await open(page, 'CBMTILE', both);
        await expect
          .poll(() =>
            viewer.evaluate((v) =>
              [...v.querySelectorAll('map-extent')].map((e) => [
                e.getAttribute('units'),
                e.disabled
              ])
            )
          )
          .toEqual([
            ['CBMTILE', false],
            ['OSMTILE', true]
          ]);
        expect(await viewer.evaluate((v) => v.projection)).toBe('CBMTILE');
        expect(await layers(viewer)).toEqual([
          { label: 'CBMT', checked: true, disabled: false }
        ]);
      });
    }
  );
}
