// Converted for all implementations (mapml-test docs/PLAN.md). Upstream:
// MapML.js test/e2e/elements/map-extent/map-extent.test.js.
//
// <map-extent>'s hidden, label and checked, the layer control's list of a
// layer's extents, an extent whose units name no projection, and the extent
// of a layer as extents come and go.
//
// Upstream read the Leaflet layer control's private elements
// (_layerControlHTML, _layerControlLabel, _layerControlCheckbox,
// _propertiesGroupAnatomy) and Leaflet's _extentLayer._container (its checked
// test was quarantined as Leaflet-only). Here the layer control is used by
// role and name, as a user meets it, and whether an extent draws is judged
// from the map's pixels (D5): the two layers draw the same tiles, so with the
// first layer unchecked the map shows whether the second layer's extents draw.
// Upstream compared layer extents with the projection's bounds from
// M[projection].options, which isn't public; the bounds are given here
// (CONTRACT.md, "Layer extents").
//
// Upstream expected the undefined projection error to be the page's only
// error, which held only because it looked 5.5 s in: MapML.js throws a
// TypeError once the extent's whenReady() times out, at 10 s. The error is
// now required to be reported, and the extent to draw nothing.
//
// Upstream's tests built on each other's page in a persistent slowMo
// context; each test now loads its own page (D4), in CBMTILE on upstream's
// fixture and in OSMTILE on a counterpart, map-extentOSMTILE.html (D3).
// MapML-MapLibre's tests/map-extent.spec.ts cases are moved in: hidden
// extents draw, and an extent stops drawing when removed and draws when
// added. MapML-OpenLayers' test/hidden-toggle.test.js extent case (hidden
// extents aren't listed until unhidden) was already covered.
import { test, expect } from '@playwright/test';
import { requires } from '../../../helpers/capabilities.js';
import {
  differingPixels,
  mapPixels,
  settledMapPixels
} from '../../../helpers/render.js';

const PROJECTIONS = {
  CBMTILE: {
    file: 'map-extent.html',
    layers: ['CBMT - INLINE', 'CBMT - INLINE - 2'],
    // the projection's bounds (pcrs) and zoom range
    bounds: {
      xmin: -34655800,
      ymin: -39000000,
      xmax: 10000000,
      ymax: 39310000,
      zmin: 0,
      zmax: 25
    },
    // ext5's box, moved one zoom-3 tile to the northwest, in pcrs, and the
    // zoom-3 tilematrix box it should give
    metaExtent:
      'top-left-easting=-2143735, top-left-northing=2741864, bottom-right-easting=1928211, bottom-right-northing=-1314206',
    metaTilematrix: { xmin: 16, ymin: 18, xmax: 18, ymax: 20 }
  },
  OSMTILE: {
    file: 'map-extentOSMTILE.html',
    layers: ['OSMTILE - INLINE', 'OSMTILE - INLINE - 2'],
    bounds: {
      xmin: -20037508.342787,
      ymin: -20037508.342787,
      xmax: 20037508.342787,
      ymax: 20037508.342787,
      zmin: 0,
      zmax: 24
    },
    metaExtent:
      'top-left-easting=-15028131, top-left-northing=15028131, bottom-right-easting=-5009377, bottom-right-northing=5009377',
    metaTilematrix: { xmin: 1, ymin: 1, xmax: 3, ymax: 3 }
  }
};

const VIEWER = 'mapml-viewer';
const SIZE = 200;
// MapML-MapLibre's GPU may round a channel one level differently between
// two renders of the same thing.
const TOLERANCE = 2;

// An element's extent as a pcrs box and zoom range.
const boxOf = (locator) =>
  locator.evaluate(({ extent }) => ({
    xmin: extent.topLeft.pcrs.horizontal,
    ymin: extent.bottomRight.pcrs.vertical,
    xmax: extent.bottomRight.pcrs.horizontal,
    ymax: extent.topLeft.pcrs.vertical,
    zmin: extent.zoom.minZoom,
    zmax: extent.zoom.maxZoom
  }));

// The projection's bounds, to the centimetre (implementations carry
// OSMTILE's edge to different decimals).
const expectProjectionBounds = (received, bounds) => {
  for (const [key, value] of Object.entries(bounds)) {
    expect(received[key], key).toBeCloseTo(value, 2);
  }
};

// Append a <map-layer> with no content but its projection and wait for it.
const addEmptyLayer = (page, projection) =>
  page.locator(VIEWER).evaluate(async (viewer, projection) => {
    const l = document.createElement('map-layer');
    l.label = 'An empty layer';
    l.setAttribute('data-testid', 'empty');
    const metaProjection = document.createElement('map-meta');
    metaProjection.setAttribute('name', 'projection');
    metaProjection.setAttribute('content', projection);
    l.appendChild(metaProjection);
    viewer.appendChild(l);
    await l.whenReady();
  }, projection);

// Append a clone of template2's ext5 to the empty layer, with `html`
// inserted at its start.
const addExt5 = (page, html = '') =>
  page.locator(VIEWER).evaluate((viewer, html) => {
    const ext = document
      .querySelector('[data-testid=template2]')
      .content.querySelector('[data-testid=ext5]')
      .cloneNode(true);
    ext.insertAdjacentHTML('afterbegin', html);
    viewer.querySelector('[data-testid=empty]').appendChild(ext);
  }, html);

// Set a property of the element with this data-testid.
const set = (page, testid, prop, value) =>
  page
    .getByTestId(testid)
    .evaluate((el, [prop, value]) => (el[prop] = value), [prop, value]);

// Open the layer control and the named layer's settings, where its extents
// are listed.
async function openLayerSettings(page, name) {
  const layerControl = page.getByTestId('layer-control');
  await layerControl.hover();
  const layer = layerControl.getByRole('group', { name, exact: true });
  // Found by its aria-expanded, not its (localized) title; the layer's
  // settings button comes before its extents'.
  await layer.getByRole('button', { expanded: false }).first().click();
  return layer;
}

// The named extents, top to bottom, as the layer control lists them.
async function listed(layer, names) {
  const tops = {};
  for (const name of names) {
    tops[name] = (
      await layer.getByRole('group', { name, exact: true }).boundingBox()
    ).y;
  }
  return [...names].sort((a, b) => tops[a] - tops[b]);
}

// Wait for the map to look like `ref`.
const expectMap = (page, ref) =>
  expect
    .poll(
      async () =>
        (
          await differingPixels(
            page,
            await mapPixels(page, VIEWER, SIZE),
            ref,
            TOLERANCE
          )
        ).length,
      { timeout: 15000 }
    )
    .toBe(0);

// What the map looks like with only the second layer's extents (ext2-1:
// checked; ext2-2: not) and with nothing. Leaves the first layer unchecked
// and the second checked.
async function references(page) {
  await set(page, 'cbmt1', 'checked', false);
  const drawn = await settledMapPixels(page, VIEWER, SIZE);
  await set(page, 'cbmt2', 'checked', false);
  const blank = await settledMapPixels(page, VIEWER, SIZE);
  expect(
    (await differingPixels(page, drawn, blank, TOLERANCE)).length
  ).toBeGreaterThan((SIZE * SIZE) / 20);
  await set(page, 'cbmt2', 'checked', true);
  await expectMap(page, drawn);
  return { drawn, blank };
}

for (const [projection, config] of Object.entries(PROJECTIONS)) {
  test.describe(
    `map-extent tests (${projection})`,
    { tag: `@${projection}` },
    () => {
      requires(test, projection);

      let errors;
      test.beforeEach(async ({ page }) => {
        errors = [];
        page.on('pageerror', (err) => errors.push(err.message));
        await page.goto(config.file, { waitUntil: 'networkidle' });
        await page.waitForLoadState('load');
        await page.locator(VIEWER).evaluate((v) => v.whenLayersReady());
      });

      test('Basic hidden functionality and API', async ({ page }) => {
        const layer = await openLayerSettings(page, config.layers[0]);
        const extent = page.getByTestId('ext1');
        // a hidden extent isn't listed
        await expect(
          layer.getByRole('group', { name: 'User-generated label', exact: true })
        ).toBeHidden();

        await set(page, 'ext1', 'hidden', false);
        expect(await extent.evaluate((e) => e.label)).toBe(
          'User-generated label'
        );
        // listed, by its label
        await expect(
          layer.getByRole('group', { name: 'User-generated label', exact: true })
        ).toBeVisible();

        // without a label, it is the locale's dfExtent
        await extent.evaluate((e) => e.removeAttribute('label'));
        expect(await extent.evaluate((e) => [e.label, e.hidden])).toEqual([
          'Sub-layer',
          false
        ]);
        await expect(
          layer.getByRole('group', { name: 'Sub-layer', exact: true })
        ).toBeVisible();
      });

      test('hidden DOM order maintained when unhiding', async ({ page }) => {
        const names = {
          ext1: 'User-generated label',
          ext2: 'User-generated label - 2',
          ext3: 'User-generated label - 3'
        };
        // append ext2 and ext3, both hidden, after ext1
        await page.getByTestId('cbmt1').evaluate((l) => {
          const t = document.querySelector('[data-testid=template]').content;
          for (const id of ['ext2', 'ext3']) {
            l.appendChild(t.querySelector(`[data-testid=${id}]`).cloneNode(true));
          }
        });
        const layer = await openLayerSettings(page, config.layers[0]);
        const group = (name) =>
          layer.getByRole('group', { name, exact: true });
        for (const name of Object.values(names)) {
          await expect(group(name)).toBeHidden();
        }

        // unhidden out of order, they're listed in the DOM's order
        for (const id of ['ext3', 'ext1', 'ext2']) {
          await set(page, id, 'hidden', false);
        }
        for (const name of Object.values(names)) {
          await expect(group(name)).toBeVisible();
        }
        expect(await listed(layer, Object.values(names))).toEqual([
          names.ext1,
          names.ext2,
          names.ext3
        ]);
      });

      test('Basic checked functionality and API', async ({ page }) => {
        // ext2-1 starts life checked and hidden, ext2-2 hidden and unchecked:
        // the map's second layer draws ext2-1 alone
        const { drawn, blank } = await references(page);
        expect(
          await page
            .getByTestId('cbmt2')
            .evaluate((l) =>
              [...l.querySelectorAll('map-extent')].map((e) => e.checked)
            )
        ).toEqual([true, false]);

        // unchecked while hidden, it stops drawing
        await set(page, 'ext2-1', 'checked', false);
        await expectMap(page, blank);

        // and shows as unchecked when unhidden, as does ext2-2
        await set(page, 'ext2-1', 'hidden', false);
        await set(page, 'ext2-2', 'hidden', false);
        const layer = await openLayerSettings(page, config.layers[1]);
        const checkbox = (name) =>
          layer.getByRole('checkbox', { name, exact: true });
        await expect(checkbox('User-generated label')).not.toBeChecked();
        await expect(checkbox('User-generated label - 2')).not.toBeChecked();

        // checking it in the layer control checks it, and it draws
        await checkbox('User-generated label').click();
        await expect(checkbox('User-generated label')).toBeChecked();
        expect(
          await page.getByTestId('ext2-1').evaluate((e) => e.checked)
        ).toBe(true);
        // move the pointer off the layer control, which then collapses
        await page.mouse.move(0, 0);
        await expectMap(page, drawn);
      });

      test('An extent stops drawing when removed, and draws when added', async ({
        page
      }) => {
        const { drawn, blank } = await references(page);
        await page.getByTestId('ext2-1').evaluate((e) => e.remove());
        await expectMap(page, blank);

        // template's ext2, checked and hidden, draws as ext2-1 did
        await page.getByTestId('cbmt2').evaluate((l) => {
          l.appendChild(
            document
              .querySelector('[data-testid=template]')
              .content.querySelector('[data-testid=ext2]')
              .cloneNode(true)
          );
        });
        await expectMap(page, drawn);
      });

      test('Ensure that undefined projection throws exception', async ({
        page
      }) => {
        await set(page, 'cbmt1', 'checked', false);
        await set(page, 'cbmt2', 'checked', false);
        const blank = await settledMapPixels(page, VIEWER, SIZE);
        await page.locator(VIEWER).evaluate((viewer) => {
          const l = document.createElement('map-layer');
          l.label = 'Layer';
          const e = document
            .querySelector('[data-testid=template]')
            .content.querySelector('[data-testid=ext4]')
            .cloneNode(true);
          l.checked = true;
          l.appendChild(e);
          viewer.appendChild(l);
        });
        // a custom projection may yet be defined: the extent waits for it
        // (MapML.js: 5 seconds) before reporting the error. (Other errors
        // may follow: MapML.js's layer goes on to read the bounds of
        // projection "foo" once the extent's whenReady() times out.)
        await expect
          .poll(() => errors, { timeout: 10000 })
          .toContain('Undefined projection:foo');
        // and it draws nothing (its tiles are the map's projection's)
        expect(
          (
            await differingPixels(
              page,
              await settledMapPixels(page, VIEWER, SIZE),
              blank,
              TOLERANCE
            )
          ).length
        ).toBe(0);
      });

      test("An empty layer's extent equals projection extent + it updates once content is added to the layer", async ({
        page
      }) => {
        const layer = page.getByTestId('empty');
        await addEmptyLayer(page, projection);
        expectProjectionBounds(await boxOf(layer), config.bounds);

        await addExt5(page);
        const content = page.getByTestId('ext5');
        await expect
          .poll(async () => (await boxOf(layer)).xmin)
          .not.toBeCloseTo(config.bounds.xmin, 2);
        const layerWithContentBounds = await boxOf(layer);
        for (const [key, value] of Object.entries(config.bounds)) {
          expect(layerWithContentBounds[key], key).not.toBeCloseTo(value, 2);
        }
        expect(layerWithContentBounds).toEqual(await boxOf(content));
      });

      // From MapML-MapLibre tests/extent-derivation.spec.ts (port tests,
      // batch 9): the envelope of an extent, and of its link, whose location
      // inputs are in gcrs. The tcrs and tilematrix corners are checked
      // against the pcrs ones at every zoom, with the resolution and origin
      // of each zoom read from the viewer's own extent.
      test('map-extent.extent and its map-link\'s from gcrs inputs: corners in every coordinate system, at every zoom', async ({
        page
      }) => {
        await addEmptyLayer(page, projection);
        await page.locator(VIEWER).evaluate((viewer, units) => {
          viewer.querySelector('[data-testid=empty]').insertAdjacentHTML(
            'beforeend',
            `<map-extent data-testid="gcrs-extent" units="${units}" checked>
              <map-input name="z" type="zoom" min="0" max="10"></map-input>
              <map-input name="lon" type="location" units="gcrs" axis="longitude" min="-75" max="-70"></map-input>
              <map-input name="lat" type="location" units="gcrs" axis="latitude" min="45" max="50"></map-input>
              <map-link rel="query" tref="query?z={z}&amp;lon={lon}&amp;lat={lat}"></map-link>
            </map-extent>`
          );
        }, projection);
        const check = await page.locator(VIEWER).evaluate(async (viewer) => {
          const extentEl = viewer.querySelector('[data-testid=gcrs-extent]');
          let tries = 0;
          for (;;) {
            try {
              if (extentEl.extent && extentEl.querySelector('map-link').extent)
                break;
            } catch {
              // not ready yet
            }
            if (++tries > 50) return null;
            await new Promise((r) => setTimeout(r, 100));
          }
          const v = viewer.extent;
          const zooms = v.topLeft.tcrs.length;
          // each zoom's resolution and origin, from the viewer's extent
          const frame = (z) => {
            const res =
              (v.bottomRight.pcrs.horizontal - v.topLeft.pcrs.horizontal) /
              (v.bottomRight.tcrs[z].horizontal - v.topLeft.tcrs[z].horizontal);
            return {
              res,
              x: v.topLeft.pcrs.horizontal - v.topLeft.tcrs[z].horizontal * res,
              y: v.topLeft.pcrs.vertical + v.topLeft.tcrs[z].vertical * res
            };
          };
          const worst = (e) => {
            let tcrs = 0,
              tilematrix = 0;
            for (let z = 0; z < zooms; z++) {
              const { res, x, y } = frame(z);
              for (const corner of [e.topLeft, e.bottomRight]) {
                const h = (corner.pcrs.horizontal - x) / res;
                const vert = (y - corner.pcrs.vertical) / res;
                tcrs = Math.max(
                  tcrs,
                  Math.abs(corner.tcrs[z].horizontal - h) /
                    Math.max(1, Math.abs(h)),
                  Math.abs(corner.tcrs[z].vertical - vert) /
                    Math.max(1, Math.abs(vert))
                );
                tilematrix = Math.max(
                  tilematrix,
                  Math.abs(corner.tilematrix[z].horizontal * 256 - corner.tcrs[z].horizontal),
                  Math.abs(corner.tilematrix[z].vertical * 256 - corner.tcrs[z].vertical)
                );
              }
            }
            return {
              projection: e.projection,
              zooms: [e.topLeft.tcrs.length, e.bottomRight.tilematrix.length],
              gcrs: [
                e.topLeft.gcrs.horizontal,
                e.topLeft.gcrs.vertical,
                e.bottomRight.gcrs.horizontal,
                e.bottomRight.gcrs.vertical
              ],
              tcrs,
              tilematrix
            };
          };
          return {
            zooms,
            extent: worst(extentEl.extent),
            link: worst(extentEl.querySelector('map-link').extent)
          };
        });
        expect(check).not.toBeNull();
        for (const e of [check.extent, check.link]) {
          expect(e.projection).toBe(projection);
          expect(e.zooms).toEqual([check.zooms, check.zooms]);
          // relative error, and pixels
          expect(e.tcrs).toBeLessThan(1e-6);
          expect(e.tilematrix).toBeLessThan(1e-6);
          if (projection === 'OSMTILE') {
            // Web Mercator keeps the lon/lat box a box
            const [west, north, east, south] = e.gcrs;
            expect(west).toBeCloseTo(-75, 6);
            expect(north).toBeCloseTo(50, 6);
            expect(east).toBeCloseTo(-70, 6);
            expect(south).toBeCloseTo(45, 6);
          }
        }
      });

      test('map-extent.extent set by map-meta and/or map-inputs', async ({
        page
      }) => {
        // an empty layer's extent is the projection's
        const layer = page.getByTestId('empty');
        await addEmptyLayer(page, projection);
        expectProjectionBounds(await boxOf(layer), config.bounds);

        // add a map-extent whose bounds and zoom range are set by its
        // map-inputs: the layer's extent becomes the map-extent's
        await addExt5(page);
        let mapExtent = page.getByTestId('ext5');
        const initialExtentBounds = await boxOf(mapExtent);
        await expect.poll(() => boxOf(layer)).toEqual(initialExtentBounds);

        // remove it: the layer's extent is the projection's again
        await mapExtent.evaluate((me) => me.remove());
        await expect
          .poll(async () => (await boxOf(layer)).xmin)
          .toBeCloseTo(config.bounds.xmin, 2);
        expectProjectionBounds(await boxOf(layer), config.bounds);

        // a map-extent identical to the first, but whose bounds and zoom
        // range are set by map-meta children: one tile to the northwest of
        // its inputs' box, and zoom 0 to 4 (its inputs say 1 to 3)
        // (setting the extent in tilematrix coordinates doesn't work yet:
        // https://github.com/Maps4HTML/MapML.js/issues/921)
        await addExt5(
          page,
          `<map-meta name="zoom" content="min=0,max=4"></map-meta>
           <map-meta name="extent" content="${config.metaExtent}"></map-meta>`
        );
        mapExtent = page.getByTestId('ext5');
        const finalExtentBounds = await mapExtent.evaluate(({ extent }) => ({
          xmin: extent.topLeft.tilematrix[3].horizontal,
          ymin: extent.topLeft.tilematrix[3].vertical,
          xmax: extent.bottomRight.tilematrix[3].horizontal,
          ymax: extent.bottomRight.tilematrix[3].vertical,
          zmin: extent.zoom.minZoom,
          zmax: extent.zoom.maxZoom
        }));
        for (const [key, value] of Object.entries(config.metaTilematrix)) {
          expect(finalExtentBounds[key], key).toBeCloseTo(value, 2);
        }
        expect(finalExtentBounds.zmin).toBe(0);
        expect(finalExtentBounds.zmax).toBe(4);
      });
    }
  );
}
