// Converted for all implementations (mapml-test docs/PLAN.md). Upstream:
// MapML.js test/e2e/elements/map-layer/layer-extent.test.js.
//
// The extent of a <map-layer> in a CBMTILE viewer (layer-extent.html): from
// its <map-extent>'s <map-input>s, from <map-meta>s added to that extent or to
// the layer, and from <map-feature>s added and removed. Its <layer-> twin,
// elements/layer-/layer-dash-extent, tests the same behaviour for MapML.js's
// legacy element name.
//
// Upstream compared bounds with Leaflet's L.bounds, imported from the test
// server, and its tests built on each other's page; here bounds are plain
// numbers and each test loads its own page (D4).
//
// Added (from MapML-MapLibre tests/smoke.spec.ts, port tests batch 10), in
// OSMTILE: a layer whose only content is its <map-meta>s, and an empty one.
import { test, expect } from '@playwright/test';
import { requires } from '../../../helpers/capabilities.js';

// A layer's or feature's extent as a pcrs box.
const pcrsBox = (el) => {
  const { topLeft, bottomRight, zoom } = el.extent;
  return {
    xmin: topLeft.pcrs.horizontal,
    ymin: bottomRight.pcrs.vertical,
    xmax: bottomRight.pcrs.horizontal,
    ymax: topLeft.pcrs.vertical,
    zmin: zoom.minZoom,
    zmax: zoom.maxZoom,
    zminNative: zoom.minNativeZoom,
    zmaxNative: zoom.maxNativeZoom
  };
};
const contains = (outer, inner) =>
  outer.xmin <= inner.xmin &&
  outer.ymin <= inner.ymin &&
  outer.xmax >= inner.xmax &&
  outer.ymax >= inner.ymax;

// The inline layer's extent before anything is added: its <map-extent>'s
// <map-input>s. The <map-meta>s inside its <map-link> are ignored.
const expectInputExtent = (bounds) => {
  expect(bounds.xmin).toBeCloseTo(-2651735.99, 1);
  expect(bounds.ymin).toBeCloseTo(-991413.9, 1);
  expect(bounds.xmax).toBeCloseTo(904271.1, 1);
  expect(bounds.ymax).toBeCloseTo(2564593.2, 1);
  expect(bounds.zmin).toEqual(3);
  expect(bounds.zmax).toEqual(17);
  expect(bounds.zmaxNative).toEqual(17);
  expect(bounds.zminNative).toEqual(3);
};

test.describe(
  'map-layer local/inline extent source tests',
  { tag: '@CBMTILE' },
  () => {
    requires(test, 'CBMTILE');

    test.beforeEach(async ({ page }) => {
      await page.goto('layer-extent.html', { waitUntil: 'networkidle' });
      await page.waitForLoadState('load');
      await page.getByTestId('viewer').evaluate((v) => v.whenLayersReady());
    });

    test('map-layer.extent min/maxZoom from map-inputs', async ({ page }) => {
      const inline = page.getByTestId('inline-layer');
      let zoomBounds = await inline.evaluate((l) => l.extent.zoom);
      expect(zoomBounds.minZoom).toEqual(3);
      expect(zoomBounds.maxZoom).toEqual(17);

      const remote = page.getByTestId('remote-layer');
      zoomBounds = await remote.evaluate((l) => l.extent.zoom);
      expect(zoomBounds.minZoom).toEqual(0);
      expect(zoomBounds.maxZoom).toEqual(17);
      // The remote document's <map-extent> is in CBMTILE.
      expect(await remote.evaluate((l) => l.extent.projection)).toEqual(
        'CBMTILE'
      );
    });

    test('a remote map-head extent and zoom map-meta give map-layer.extent', async ({
      page
    }) => {
      // The document's <map-extent> has the inline layer's inputs; its
      // <map-head> metas are larger than them.
      const layer = await page.evaluateHandle(async () => {
        const l = document.createElement('map-layer');
        l.setAttribute('src', 'remote-meta-layer-extent.mapml');
        l.setAttribute('checked', '');
        document.querySelector('mapml-viewer').appendChild(l);
        await l.whenReady();
        return l;
      });
      const bounds = await layer.evaluate(pcrsBox);
      expect(bounds.xmin).toBeCloseTo(-5329325, 0);
      expect(bounds.ymin).toBeCloseTo(-5601788, 0);
      expect(bounds.xmax).toBeCloseTo(5915489, 0);
      expect(bounds.ymax).toBeCloseTo(5643026, 0);
      expect(bounds.zmin).toEqual(5);
      expect(bounds.zmax).toEqual(21);
      expect(bounds.zminNative).toEqual(3);
      expect(bounds.zmaxNative).toEqual(17);
    });

    test('map-layer.extent is the union of its map-extents', async ({
      page
    }) => {
      const inline = page.getByTestId('inline-layer');
      await inline.evaluate((l) =>
        l.insertAdjacentHTML(
          'beforeend',
          `<map-extent data-testid="second-extent" units="CBMTILE" checked>
            <map-input name="z" type="zoom" value="10" min="0" max="10"></map-input>
            <map-input name="y" type="location" units="tilematrix" axis="row" min="100" max="150"></map-input>
            <map-input name="x" type="location" units="tilematrix" axis="column" min="100" max="150"></map-input>
            <map-link rel="tile" tref="dummy/{z}/{y}/{x}"></map-link>
          </map-extent>`
        )
      );
      // The new extent is read once it has one (MapML.js throws until then).
      const boxes = () =>
        inline.evaluate((l) => {
          const box = (e) => {
            const { topLeft, bottomRight, zoom } = e.extent;
            return {
              xmin: topLeft.pcrs.horizontal,
              ymin: bottomRight.pcrs.vertical,
              xmax: bottomRight.pcrs.horizontal,
              ymax: topLeft.pcrs.vertical,
              zmin: zoom.minZoom,
              zmax: zoom.maxZoom
            };
          };
          try {
            const extents = l.querySelectorAll('map-extent');
            box(extents[1]);
            return {
              layer: box(l),
              first: box(extents[0]),
              second: box(extents[1])
            };
          } catch {
            return null;
          }
        });
      await expect.poll(boxes).not.toBeNull();
      const { layer, first, second } = await boxes();
      // The second extent is outside the first, so the union is neither.
      expect(contains(first, second)).toBe(false);
      expect(contains(second, first)).toBe(false);
      expect(layer.xmin).toBeCloseTo(Math.min(first.xmin, second.xmin), 1);
      expect(layer.ymin).toBeCloseTo(Math.min(first.ymin, second.ymin), 1);
      expect(layer.xmax).toBeCloseTo(Math.max(first.xmax, second.xmax), 1);
      expect(layer.ymax).toBeCloseTo(Math.max(first.ymax, second.ymax), 1);
      expect(layer.zmin).toEqual(0);
      expect(layer.zmax).toEqual(17);
      // Reading the layer's extent (first, above) leaves the extents' own.
      expect([first.zmin, first.zmax]).toEqual([3, 17]);
      expect([second.zmin, second.zmax]).toEqual([0, 10]);
    });

    test('map-layer.extent bounds from map-inputs', async ({ page }) => {
      const tilematrix17 = (l) => ({
        xmin: l.extent.topLeft.tilematrix[17].horizontal,
        ymin: l.extent.topLeft.tilematrix[17].vertical,
        xmax: l.extent.bottomRight.tilematrix[17].horizontal,
        ymax: l.extent.bottomRight.tilematrix[17].vertical
      });
      let bounds = await page.getByTestId('inline-layer').evaluate(tilematrix17);
      expect(bounds).toEqual({
        xmin: 27000,
        ymin: 31000,
        xmax: 30000,
        ymax: 34000
      });
      bounds = await page.getByTestId('remote-layer').evaluate(tilematrix17);
      expect(bounds).toEqual({
        xmin: 26484,
        ymin: 29750,
        xmax: 32463,
        ymax: 34475
      });
    });

    test('map-layer.extent bounds update when map-extent changes extent due to map-meta', async ({
      page
    }) => {
      const inline = page.getByTestId('inline-layer');
      expectInputExtent(await inline.evaluate(pcrsBox));

      // Move the <map-link>'s extent and zoom <map-meta>s into the
      // <map-extent>, where they are in scope.
      await page.evaluate(() => {
        const metaExtent = document.querySelector('[data-testid=large-extent]');
        const zoomMeta = document.querySelector(
          '[data-testid=large-zoom-bounds]'
        );
        document
          .querySelector('[data-testid=inline-extent]')
          .insertAdjacentElement('afterbegin', metaExtent);
        metaExtent.insertAdjacentElement('afterend', zoomMeta);
      });
      const bounds = await inline.evaluate(pcrsBox);
      expect(bounds.xmin).toEqual(-5329325);
      expect(bounds.ymin).toEqual(-5601788);
      expect(bounds.xmax).toEqual(5915489);
      expect(bounds.ymax).toEqual(5643026);
      // The zoom <map-meta> sets the display zooms; the native zooms are
      // still the <map-input>'s min/max.
      expect(bounds.zmin).toEqual(5);
      expect(bounds.zmax).toEqual(21);
      expect(bounds.zmaxNative).toEqual(17);
      expect(bounds.zminNative).toEqual(3);
    });

    test('map-layer.extent bounds update with addition of map-meta children', async ({
      page
    }) => {
      // The <map-layer>'s MutationObserver must pick up a <map-meta name=zoom>
      // and <map-meta name=extent> added as its children.
      const inline = page.getByTestId('inline-layer');
      expectInputExtent(await inline.evaluate(pcrsBox));

      await inline.evaluate((l) => {
        const metaExtent = document.querySelector('[data-testid=large-extent]');
        const zoomMeta = document.querySelector(
          '[data-testid=large-zoom-bounds]'
        );
        l.insertAdjacentElement('afterbegin', metaExtent);
        metaExtent.insertAdjacentElement('afterend', zoomMeta);
      });
      const bounds = await inline.evaluate(pcrsBox);
      expect(bounds.xmin).toEqual(-5329325);
      expect(bounds.ymin).toEqual(-5601788);
      expect(bounds.xmax).toEqual(5915489);
      expect(bounds.ymax).toEqual(5643026);
      // The layer's zoom <map-meta> is the fallback for links with none of
      // their own, so it sets the display zooms (5-21) of the extent's
      // link, as when the page loads with it in place.
      expect(bounds.zmin).toEqual(5);
      expect(bounds.zmax).toEqual(21);
      // Native zooms are the <map-input>'s min/max.
      expect(bounds.zmaxNative).toEqual(17);
      expect(bounds.zminNative).toEqual(3);
    });

    test(`map-layer .extent bounds change with added / removed child map-features`, async ({
      page
    }) => {
      const newFeature = `<map-feature data-testid="f1" zoom="0" min="0" max="11"><map-geometry cs="pcrs"><map-linestring>
                        <map-coordinates>-7195964 5732985 4048850 5732985 4048850 -5511829 -7195964 -5511829 -7195964 5732985
                        </map-coordinates></map-linestring></map-geometry>
                      </map-feature>`;
      const inline = page.getByTestId('inline-layer');
      const before = await inline.evaluate(pcrsBox);

      const feature = await inline.evaluate(async (l, f) => {
        l.insertAdjacentHTML('beforeend', f);
        // (CONTRACT.md "Public API that specs may use": an added element's
        // API, and its layer's that depends on it, once the element is ready)
        const added = l.querySelector('[data-testid=f1]');
        await customElements.whenDefined('map-feature');
        await added.whenReady?.();
        const { topLeft, bottomRight } = added.extent;
        return {
          xmin: topLeft.pcrs.horizontal,
          ymin: bottomRight.pcrs.vertical,
          xmax: bottomRight.pcrs.horizontal,
          ymax: topLeft.pcrs.vertical
        };
      }, newFeature);
      expect(contains(before, feature)).toBe(false);

      const withFeature = await inline.evaluate(pcrsBox);
      expect(contains(withFeature, feature)).toBe(true);

      await inline.evaluate((l) => l.querySelector('[data-testid=f1]').remove());
      const after = await inline.evaluate(pcrsBox);
      expect(contains(after, feature)).toBe(false);
    });
  }
);

// From MapML-MapLibre tests/smoke.spec.ts (port tests, batch 10): a layer
// whose only content is its extent and zoom <map-meta>s has their box and
// zooms as its extent, and an empty layer the whole projection. In OSMTILE,
// where a gcrs box's corners come back as they were given.
test.describe(
  'map-layer extent from its map-meta alone',
  { tag: '@OSMTILE' },
  () => {
    test('A layer of map-metas has their extent; an empty layer, the projection', async ({
      page
    }) => {
      await page.goto('empty.html', { waitUntil: 'networkidle' });
      await page.setContent(
        `<!doctype html>
        <html>
        <head>
          <meta charset="UTF-8">
          <script type="module" src="mapml.js"></script>
        </head>
        <body>
          <mapml-viewer projection="OSMTILE" lat="0" lon="0" zoom="2" width="500" height="400">
            <map-layer label="Metas" checked>
              <map-meta name="extent" content="top-left-longitude=-100,top-left-latitude=50,bottom-right-longitude=-50,bottom-right-latitude=20"></map-meta>
              <map-meta name="zoom" content="min=3,max=6"></map-meta>
            </map-layer>
            <map-layer label="Empty" checked></map-layer>
          </mapml-viewer>
        </body>
        </html>`,
        { waitUntil: 'networkidle' }
      );
      await page.waitForLoadState('load');
      const extents = await page.locator('mapml-viewer').evaluate(async (v) => {
        await v.whenLayersReady();
        return [...v.layers].map((l) => {
          const { projection, zoom, topLeft, bottomRight } = l.extent;
          return {
            projection,
            zoom,
            gcrs: [
              topLeft.gcrs.horizontal,
              topLeft.gcrs.vertical,
              bottomRight.gcrs.horizontal,
              bottomRight.gcrs.vertical
            ]
          };
        });
      });
      const [metas, empty] = extents;
      expect(metas.projection).toBe('OSMTILE');
      // nothing gives these layers native zooms (CONTRACT.md "Layer
      // extents")
      expect(metas.zoom).toMatchObject({ minZoom: 3, maxZoom: 6 });
      [-100, 50, -50, 20].forEach((value, i) =>
        expect(metas.gcrs[i]).toBeCloseTo(value, 6)
      );
      expect(empty.projection).toBe('OSMTILE');
      expect(empty.zoom).toMatchObject({ minZoom: 0, maxZoom: 24 });
      // OSMTILE's bounds: the whole world, to Web Mercator's latitude limit
      [-180, 85.0511287798, 180, -85.0511287798].forEach((value, i) =>
        expect(empty.gcrs[i]).toBeCloseTo(value, 6)
      );
    });
  }
);
