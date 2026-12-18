// Converted for all implementations (mapml-test docs/PLAN.md). Upstream:
// MapML.js test/e2e/elements/map-link/map-link.test.js.
//
// How a template <map-link>'s extent (bounds and zoom) comes from its
// <map-input>s and the <map-meta>s in scope, for inline links and links in
// a <map-layer src>'s shadow root, and a queryable layer disabled out of its
// bounds or zoom range (CONTRACT.md, "Link elements" and "Layer extents").
//
// Upstream read the projection's bounds and zoom range from Leaflet's
// _map.options.crs, which isn't public; they are given here, as in
// elements/map-extent/map-extent.test.js. It parsed <map-meta> content with
// M.Util._metaContentToObject, which only MapML.js has; the spec parses it
// itself. Projection bounds are compared to the centimetre (implementations
// carry OSMTILE's edge to different decimals). Each move of the map waits for
// it to take (MapML.js drops a setView made while a zoom animation is
// finishing).
//
// Moved in from MapML-MapLibre's tests/extent-derivation.spec.ts
// "<map-link>.extent" describe: the bounds and zoom of a link whose
// <map-extent> has no <map-meta> come from its layer's (link4, added to the
// fixtures with its layers inline-layer-meta and remote-layer-meta), and with
// no <map-meta> in scope the zoom comes from the zoom <map-input> (link5,
// added). Its other cases are covered here or in map-link-api.test.js,
// except a template link outside a <map-extent>, for which it expects a null
// extent where MapML.js throws.
//
// Upstream's tests built on each other's page; here each test loads its own
// page (D4), in OSMTILE on upstream's fixture and in CBMTILE on a
// counterpart, map-linkCBMTILE.html and its remote documents (D3).
import { test, expect } from '@playwright/test';
import { requires } from '../../../helpers/capabilities.js';
import {
  countDifferingPixels,
  settledMapPixels,
  trackRequests
} from '../../../helpers/render.js';

const PROJECTIONS = {
  OSMTILE: {
    file: 'map-link.html',
    // the projection's bounds (pcrs) and greatest zoom
    bounds: {
      xmin: -20037508.342787,
      ymin: -20037508.342787,
      xmax: 20037508.342787,
      ymax: 20037508.342787
    },
    maxZoom: 24
  },
  CBMTILE: {
    file: 'map-linkCBMTILE.html',
    bounds: {
      xmin: -34655800,
      ymin: -39000000,
      xmax: 10000000,
      ymax: 39310000
    },
    maxZoom: 25
  }
};

// A link's extent as a pcrs box and its zoom, once it has one.
const linkExtent = async (link) => {
  let extent;
  await expect
    .poll(async () => {
      extent = await link.evaluate((l) => {
        const e = l.extent;
        return e
          ? {
              xmin: e.topLeft.pcrs.horizontal,
              ymin: e.bottomRight.pcrs.vertical,
              xmax: e.bottomRight.pcrs.horizontal,
              ymax: e.topLeft.pcrs.vertical,
              zoom: e.zoom
            }
          : null;
      });
      return extent;
    })
    .not.toBeNull();
  return extent;
};

// A <map-meta>'s content as an object of numbers.
const metaContent = (meta) =>
  meta.evaluate((m) =>
    Object.fromEntries(
      m
        .getAttribute('content')
        .split(',')
        .map((pair) => pair.split('=').map((s) => s.trim()))
        .map(([key, value]) => [key, +value])
    )
  );

// A <map-meta name="extent">'s box.
const metaBox = async (meta) => {
  const content = await metaContent(meta);
  return {
    xmin: content['top-left-easting'],
    ymin: content['bottom-right-northing'],
    xmax: content['bottom-right-easting'],
    ymax: content['top-left-northing']
  };
};

// A <map-input>'s min and max.
const minMax = (input) =>
  input.evaluate((i) => ({
    min: +i.getAttribute('min'),
    max: +i.getAttribute('max')
  }));

const expectBox = (received, expected, digits) => {
  for (const edge of ['xmin', 'ymin', 'xmax', 'ymax']) {
    expect(received[edge], edge).toBeCloseTo(expected[edge], digits);
  }
};

for (const [projection, config] of Object.entries(PROJECTIONS)) {
  test.describe(
    `map-link extent tests (${projection})`,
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

      // Call zoomTo() on the element `locator` finds (a layer's takes no
      // arguments, the viewer's its lat, lon and zoom), and wait for the
      // map-moveend it causes.
      const zoomTo = (locator, ...args) =>
        locator.evaluate(
          (el, args) =>
            new Promise((resolve) => {
              const map = el.closest('mapml-viewer');
              map.addEventListener('map-moveend', resolve, { once: true });
              setTimeout(resolve, 2000);
              el.zoomTo(...args);
            }),
          args
        );

      // Move the map to `zoom` and `lon` (by default, where it is), repeating
      // zoomTo() until it takes.
      const moveMap = async ({ zoom, lon }) => {
        await expect
          .poll(async () => {
            const { lat, lon: here } = await viewer.evaluate((map) => ({
              lat: +map.lat,
              lon: +map.lon
            }));
            await zoomTo(viewer, lat, lon ?? here, zoom);
            return viewer.evaluate(
              (map, { zoom, lon }) =>
                +map.zoom === zoom &&
                (lon === undefined || Math.abs(+map.lon - lon) < 1e-3),
              { zoom, lon }
            );
          })
          .toBe(true);
      };

      // From MapML-MapLibre tests/map-extent.spec.ts (port tests, batch 9):
      // a tile link outside any <map-extent> has no inputs to fill; as in
      // MapML.js (map-link._createTemplatedLink), it fetches and draws
      // nothing.
      test('A tile link outside a map-extent fetches and draws nothing', async ({
        page
      }) => {
        const requests = trackRequests(page, /\/no-extent\//);
        const before = await settledMapPixels(page, undefined, 200);
        await viewer.evaluate(async (v, projection) => {
          const l = document.createElement('map-layer');
          l.setAttribute('checked', '');
          l.innerHTML = `<map-meta name="projection" content="${projection}"></map-meta>
            <map-link rel="tile" tref="no-extent/{z}/{x}/{y}.png"></map-link>`;
          v.appendChild(l);
          await l.whenReady();
        }, projection);
        await page.waitForTimeout(500);
        const after = await settledMapPixels(page, undefined, 200);
        expect(await countDifferingPixels(page, before, after, 2)).toBe(0);
        expect(requests.urls).toEqual([]);
      });

      for (const inlineOrRemote of ['inline', 'remote']) {
        test(`${inlineOrRemote} map-link extent bounds set by associated map-inputs min/max`, async ({
          page
        }) => {
          // the bounds of link1 are those of the identified inputs
          const link1 = await linkExtent(
            page.getByTestId(`${inlineOrRemote}-link1`)
          );
          const horizontal = await minMax(
            page.getByTestId(`${inlineOrRemote}-image-horizontal1`)
          );
          const vertical = await minMax(
            page.getByTestId(`${inlineOrRemote}-image-vertical1`)
          );
          expect(link1.xmin).toEqual(horizontal.min);
          expect(link1.ymin).toEqual(vertical.min);
          expect(link1.xmax).toEqual(horizontal.max);
          expect(link1.ymax).toEqual(vertical.max);
        });

        test(`${inlineOrRemote} map-link zoom bounds set by associated map-inputs min/max`, async ({
          page
        }) => {
          // the extent's map-meta gives link1's minZoom and maxZoom, the
          // first zoom input (which the tref doesn't name) its native zooms
          const link1 = await linkExtent(
            page.getByTestId(`${inlineOrRemote}-link1`)
          );
          const native = await minMax(
            page.getByTestId(`${inlineOrRemote}-image-z1`)
          );
          const meta = await metaContent(
            page.getByTestId(`${inlineOrRemote}-image-mmz1`)
          );
          expect(link1.zoom).toEqual({
            minZoom: meta.min,
            maxZoom: meta.max,
            minNativeZoom: native.min,
            maxNativeZoom: native.max
          });
        });

        test(`${inlineOrRemote} map-link bounds should default to projection bounds`, async ({
          page
        }) => {
          // link2's location inputs have no min/max and nothing gives a
          // fallback, so its bounds are the projection's
          const link2 = await linkExtent(
            page.getByTestId(`${inlineOrRemote}-link2`)
          );
          expectBox(link2, config.bounds, 2);
        });

        test(`${inlineOrRemote} map-link zoom bounds set by map-meta, native zoom bounds by map-input`, async ({
          page
        }) => {
          // link2's tref names the second zoom input, which gives its native
          // zooms; the extent's map-meta gives its minZoom and maxZoom
          const link2 = await linkExtent(
            page.getByTestId(`${inlineOrRemote}-link2`)
          );
          const meta = await metaContent(
            page.getByTestId(`${inlineOrRemote}-image-mmz1`)
          );
          const native = await minMax(
            page.getByTestId(`${inlineOrRemote}-image-z2`)
          );
          expect(link2.zoom).toEqual({
            minZoom: meta.min,
            maxZoom: meta.max,
            minNativeZoom: native.min,
            maxNativeZoom: native.max
          });
        });

        test(`${inlineOrRemote} link extent bounds set by map-meta, zoom bounds default to projection`, async ({
          page
        }) => {
          // link3 has the bounds of its extent's map-meta, and the zoom
          // range of the projection
          const link3 = await linkExtent(
            page.getByTestId(`${inlineOrRemote}-link3`)
          );
          expectBox(
            link3,
            await metaBox(
              page.getByTestId(`${inlineOrRemote}-image-mm-bounds`)
            ),
            6
          );
          expect(link3.zoom).toEqual({
            minZoom: 0,
            maxZoom: config.maxZoom,
            minNativeZoom: 0,
            maxNativeZoom: config.maxZoom
          });
        });

        test(`${inlineOrRemote} link extent and zoom bounds fall back to the layer's map-meta`, async ({
          page
        }) => {
          // link4's extent has no map-meta: its bounds and zoom range are
          // its layer's, its native zooms those of its zoom input
          const link4 = await linkExtent(
            page.getByTestId(`${inlineOrRemote}-link4`)
          );
          expectBox(
            link4,
            await metaBox(
              page.getByTestId(`${inlineOrRemote}-layer-mm-bounds`)
            ),
            6
          );
          const meta = await metaContent(
            page.getByTestId(`${inlineOrRemote}-layer-mmz`)
          );
          const native = await minMax(
            page.getByTestId(`${inlineOrRemote}-layer-z`)
          );
          expect(link4.zoom).toEqual({
            minZoom: meta.min,
            maxZoom: meta.max,
            minNativeZoom: native.min,
            maxNativeZoom: native.max
          });
        });

        test(`${inlineOrRemote} link zoom bounds set by map-input alone`, async ({
          page
        }) => {
          // no map-meta is in scope for link5: its zoom input gives both
          // its zoom range and its native zooms, and its bounds are the
          // projection's
          const link5 = await linkExtent(
            page.getByTestId(`${inlineOrRemote}-link5`)
          );
          expectBox(link5, config.bounds, 2);
          const input = await minMax(
            page.getByTestId(`${inlineOrRemote}-image-z5`)
          );
          expect(link5.zoom).toEqual({
            minZoom: input.min,
            maxZoom: input.max,
            minNativeZoom: input.min,
            maxNativeZoom: input.max
          });
        });

        test(`${inlineOrRemote} queryable layer should be disabled when extent is out of bounds in any way`, async ({
          page
        }) => {
          const layer = page.getByTestId(`${inlineOrRemote}-image-queryable`);
          // the map starts below the layer's zoom range
          await expect(layer).toHaveAttribute('disabled');

          await zoomTo(layer);
          await expect(layer).not.toHaveAttribute('disabled');

          const outOfZoomBounds = await layer.evaluate(
            (l) => l.extent.zoom.minZoom - 1
          );
          await moveMap({ zoom: outOfZoomBounds });
          await expect(layer).toHaveAttribute('disabled');

          await zoomTo(layer);
          await expect(layer).not.toHaveAttribute('disabled');

          // move the map twice its width east: the layer is out of view
          const { zoom, lon } = await viewer.evaluate((map) => {
            const e = map.extent;
            const w = e.bottomRight.gcrs.horizontal - e.topLeft.gcrs.horizontal;
            return { zoom: +map.zoom, lon: +map.lon + 2 * w };
          });
          await moveMap({ zoom, lon });
          await expect(layer).toHaveAttribute('disabled');
        });
      }
    }
  );
}
