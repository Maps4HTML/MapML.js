// Converted for all implementations (mapml-test docs/PLAN.md). Upstream:
// MapML.js test/e2e/elements/map-link/map-link-api.test.js.
//
// The <map-link> API: extent and zoomTo(). Upstream imported Leaflet from
// the test server to unproject the link's centre (M.OSMTILE.unproject with
// L.point) and compare it with the viewer's lat/lon; the centres are now
// compared in pcrs, the map's from its own extent, to within a pixel.
// Upstream compared the two links' extents with each other; the values they
// share (tilematrix corners 3,3 to 5,5 at zoom 3, display zooms 0 to 3) and
// those they don't (native zooms from the zoom <map-input>: 0 to 3, 0 to 17)
// are now asserted. extent is awaited rather than read as soon as the
// <map-extent> is appended. Upstream didn't test the zoom zoomTo() goes to;
// it's now MapML.js's Util.getMaxZoom, as for <map-extent>.zoomTo(): the
// deepest zoom showing the whole link, even below the link's zoom range
// (inline-link2, added). The tests of MapML-MapLibre's
// tests/extent-derivation.spec.ts "<map-link>.zoomTo()" are moved in: a
// link without an extent (rel=license) doesn't move the map. Added with the
// port tests, batch 5: a features link without a tref draws nothing, its
// <map-feature> children included (MapML-MapLibre drew them). Added with
// the port tests, batch 6, from MapML-MapLibre tests/raster-tiles.spec.ts:
// type is the type attribute, else image/* (a tile link without one draws
// image tiles: layers/templatedTileLayer).
//
// Upstream's tests built on each other's page; here each test loads its own
// page (D4), in OSMTILE on upstream's fixture and in CBMTILE on a
// counterpart (D3).
import { test, expect } from '@playwright/test';
import { requires } from '../../../helpers/capabilities.js';
import {
  countPixelsOfColour,
  settledMapPixels
} from '../../../helpers/render.js';

const PROJECTIONS = {
  OSMTILE: { file: 'map-link-api.html', zoomToZoom: 5 },
  CBMTILE: { file: 'map-link-apiCBMTILE.html', zoomToZoom: 5 }
};

// The map's zoom and extent as a pcrs box.
const mapView = (viewer) =>
  viewer.evaluate((map) => ({
    zoom: +map.zoom,
    xmin: map.extent.topLeft.pcrs.horizontal,
    ymin: map.extent.bottomRight.pcrs.vertical,
    xmax: map.extent.bottomRight.pcrs.horizontal,
    ymax: map.extent.topLeft.pcrs.vertical
  }));

// Append a copy of the template's `selector` element to the element with
// data-testid `parent`.
const appendFromTemplate = (page, parent, selector) =>
  page.getByTestId(parent).evaluate((el, selector) => {
    el.appendChild(
      document
        .querySelector('template')
        .content.querySelector(selector)
        .cloneNode(true)
    );
  }, selector);

// The extent of a link, once it has one.
const linkExtent = async (link) => {
  let extent;
  await expect
    .poll(async () => {
      extent = await link.evaluate((l) => {
        const e = l.extent;
        return e
          ? {
              projection: e.projection,
              xmin: e.topLeft.tilematrix[3].horizontal,
              ymin: e.topLeft.tilematrix[3].vertical,
              xmax: e.bottomRight.tilematrix[3].horizontal,
              ymax: e.bottomRight.tilematrix[3].vertical,
              pcrs: {
                xmin: e.topLeft.pcrs.horizontal,
                ymin: e.bottomRight.pcrs.vertical,
                xmax: e.bottomRight.pcrs.horizontal,
                ymax: e.topLeft.pcrs.vertical
              },
              zoom: e.zoom
            }
          : null;
      });
      return extent;
    })
    .not.toBeNull();
  return extent;
};

for (const [projection, config] of Object.entries(PROJECTIONS)) {
  test.describe(
    `map-link API tests (${projection})`,
    { tag: `@${projection}` },
    () => {
      requires(test, projection);

      let viewer;
      test.beforeEach(async ({ page }) => {
        await page.goto(config.file, { waitUntil: 'networkidle' });
        await page.waitForLoadState('load');
        viewer = page.getByTestId('viewer');
        await viewer.evaluate((map) => map.whenLayersReady());
      });

      test('extent of map-link established via map-meta vs map-inputs', async ({
        page
      }) => {
        // a map-link whose min/maxZoom and min/maxNativeZoom are established
        // via the map-input type=zoom's min/max attributes
        await appendFromTemplate(page, 'initially-empty', '#extent-via-map-input');
        const viaMapInputs = await linkExtent(
          page.locator('#extent-via-map-input map-link')
        );
        // a map-link whose min/maxZoom are established via map-meta name=zoom,
        // but whose min/maxNativeZoom are established via a map-input bound
        // into the map-link's tref
        await appendFromTemplate(page, 'initially-empty', '#extent-via-map-meta');
        const viaMapMeta = await linkExtent(
          page.locator('#extent-via-map-meta map-link')
        );

        // the bounds are the same, but note that the tilematrix coordinate
        // system has some difficulty coercing very very small real numbers
        // to 0, so the fixture uses a non-zero upper left corner
        for (const extent of [viaMapInputs, viaMapMeta]) {
          expect(extent.projection).toBe(projection);
          expect(extent.xmin).toBeCloseTo(3, 6);
          expect(extent.ymin).toBeCloseTo(3, 6);
          expect(extent.xmax).toBeCloseTo(5, 6);
          expect(extent.ymax).toBeCloseTo(5, 6);
        }
        // min/maxZoom are the same, but min/maxNativeZoom correspond to the
        // min/max attribute values of the map-input type=zoom
        expect(viaMapInputs.zoom).toEqual({
          minZoom: 0,
          maxZoom: 3,
          minNativeZoom: 0,
          maxNativeZoom: 3
        });
        expect(viaMapMeta.zoom).toEqual({
          minZoom: 0,
          maxZoom: 3,
          minNativeZoom: 0,
          maxNativeZoom: 17
        });
      });

      test("map-links that shouldn't have an extent behave accordingly", async ({
        page
      }) => {
        // a layer containing a <map-link rel=license>
        await appendFromTemplate(page, 'viewer', '[data-testid=inline-tiles]');
        await page.getByTestId('inline-tiles').evaluate((l) => l.whenReady());
        const licenseLink = page.locator(
          '[data-testid=inline-tiles] > map-link[rel=license]'
        );
        expect(await licenseLink.evaluate((l) => l.extent)).toBeNull();

        // and zoomTo() leaves the map where it is
        const before = await mapView(viewer);
        await licenseLink.evaluate((l) => l.zoomTo());
        expect(await mapView(viewer)).toEqual(before);
      });

      test('type is the type attribute, else image/*', async ({ page }) => {
        await appendFromTemplate(page, 'viewer', '[data-testid=inline-tiles]');
        await page.getByTestId('inline-tiles').evaluate((l) => l.whenReady());
        const tileLink = page.locator('#extent-via-map-input > map-link');
        expect(await tileLink.evaluate((l) => l.type)).toBe('image/*');
        expect(
          await page.evaluate(() => {
            const link = document.createElement('map-link');
            link.setAttribute('type', 'text/mapml');
            return link.type;
          })
        ).toBe('text/mapml');
      });

      // Added, from MapML-MapLibre tests/link-features.spec.ts, which drew
      // them (MapML-MapLibre now doesn't): a features link without a tref
      // draws nothing, its <map-feature> children included (MapML.js gives
      // it a blank template, which fetches nothing). The same feature as
      // the layer's own is drawn, so the style would show it.
      test('A features link without a tref draws nothing, its <map-feature> children included', async ({
        page
      }) => {
        await viewer.evaluate(async (v) => {
          const square = `<map-feature class="red"><map-geometry cs="gcrs">
            <map-polygon><map-coordinates>${v.lon - 5} ${v.lat - 5}
              ${v.lon + 5} ${v.lat - 5} ${v.lon + 5} ${v.lat + 5}
              ${v.lon - 5} ${v.lat + 5} ${v.lon - 5} ${v.lat - 5}
            </map-coordinates></map-polygon></map-geometry></map-feature>`;
          v.insertAdjacentHTML(
            'beforeend',
            `<map-layer data-testid="tref-less" label="No tref" checked>
              <map-style>.red { fill: #ff0000; fill-opacity: 1;
                stroke: #ff0000; stroke-opacity: 1; }</map-style>
              ${square}
              <map-extent units="${v.projection}" checked>
                <map-input name="z" type="zoom" min="0" max="18"></map-input>
                <map-link rel="features">${square}</map-link>
              </map-extent>
            </map-layer>`
          );
          await v.lastElementChild.whenReady();
        });
        const layer = page.getByTestId('tref-less');
        const red = async () =>
          countPixelsOfColour(
            page,
            await settledMapPixels(page, '[data-testid=viewer]', 100),
            [255, 0, 0],
            8
          );
        await expect.poll(red).toBeGreaterThan(100);
        await layer.evaluate((l) =>
          l.querySelector(':scope > map-feature').remove()
        );
        await expect.poll(red).toBe(0);
        // it is still a template, as MapML.js's blank one: in view
        expect(
          await layer.locator('map-link').evaluate((l) => l.extent !== null)
        ).toBe(true);
        await expect(layer).not.toHaveAttribute('disabled');
      });

      // zoomTo() centres the map on the link's extent at the deepest zoom
      // that shows all of it (config.zoomToZoom)
      const expectZoomedTo = async (page, layer, linkId, initial) => {
        await appendFromTemplate(page, 'viewer', `[data-testid=${layer}]`);
        const link = page.getByTestId(linkId);
        const extent = await linkExtent(link);
        await link.evaluate((l) => l.zoomTo());
        await expect
          .poll(() => viewer.evaluate((map) => +map.zoom))
          .toBe(config.zoomToZoom);

        const final = await mapView(viewer);
        // the map should have moved...
        for (const edge of ['xmin', 'ymin', 'xmax', 'ymax']) {
          expect(final[edge]).not.toEqual(initial[edge]);
        }
        // ...to be centred on the map-link
        const pixel = (final.xmax - final.xmin) / 500;
        const centre = (box) => [
          (box.xmin + box.xmax) / 2,
          (box.ymin + box.ymax) / 2
        ];
        const [linkX, linkY] = centre(extent.pcrs);
        const [mapX, mapY] = centre(final);
        expect(Math.abs(mapX - linkX)).toBeLessThanOrEqual(pixel);
        expect(Math.abs(mapY - linkY)).toBeLessThanOrEqual(pixel);
      };

      test('map-link.zoomTo() function works', async ({ page }) => {
        const initial = await mapView(viewer);
        await expectZoomedTo(page, 'inline-image', 'inline-link1', initial);
      });

      test('map-link.zoomTo() shows the whole link, even below its zoom range', async ({
        page
      }) => {
        const initial = await mapView(viewer);
        await expectZoomedTo(
          page,
          'inline-image-min-zoom',
          'inline-link2',
          initial
        );
        expect(
          await page.getByTestId('inline-link2').evaluate((l) => l.extent.zoom.minZoom)
        ).toBeGreaterThan(config.zoomToZoom);
      });
    }
  );
}

test.describe('map-link API (future work)', () => {
  test.skip('map-link.extent changes dynamically with map-input, map-meta changes', async () => {
    // future work. Requires behaviour to be programmed into map-input, map-meta
    // custom elements
    test.fail();
  });

  test.skip('map-link constructed programmatically works', async () => {
    // future work.
    test.fail();
  });
});
