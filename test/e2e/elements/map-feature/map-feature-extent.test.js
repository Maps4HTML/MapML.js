// Converted for all implementations (mapml-test docs/PLAN.md). Upstream:
// MapML.js test/e2e/elements/map-feature/map-feature-extent.test.js.
//
// A <map-layer>'s extent takes in its <map-meta name="extent">, its
// <map-meta name="zoom"> and its <map-feature>s' extents (contract "Layer
// extents"): the fixture's layer has an extent <map-meta> to the north-west
// of its one feature, so the layer's bounds are exactly the two together,
// and its zoom range is the zoom <map-meta>'s widened by the feature's min
// and max, with the feature's native zoom.
//
// Upstream compared bounds with Leaflet's L.bounds, imported from the test
// server, read the <map-meta>s through MapML.js's private
// M.Util._metaContentToObject, and its tests built on each other's page in a
// persistent slowMo context. Here bounds are plain numbers, the <map-meta>s'
// content is parsed by the spec, and each test loads its own page (D4), in
// OSMTILE on upstream's fixture and in CBMTILE on a counterpart,
// map-feature-extentCBMTILE.html (D3), as upstream's own comment asked.
// Added, from MapML-OpenLayers' test/feature.test.js and MapML-MapLibre's
// tests/map-feature.spec.ts: a lone <map-point>'s extent is a tile centred on
// it, and the layer's extent takes it in; and a feature without min and max
// takes its zoom range from its layer's zoom <map-meta>, else the
// projection's.
import { test, expect } from '@playwright/test';
import { requires } from '../../../helpers/capabilities.js';

const PROJECTIONS = {
  OSMTILE: 'map-feature-extent.html',
  CBMTILE: 'map-feature-extentCBMTILE.html'
};
// the projections' maximum zooms
const MAX_ZOOM = { OSMTILE: 24, CBMTILE: 25 };

// An element's extent as a pcrs box and its zoom.
const extentBox = (el) => {
  const { topLeft, bottomRight, zoom } = el.extent;
  return {
    xmin: topLeft.pcrs.horizontal,
    ymin: bottomRight.pcrs.vertical,
    xmax: bottomRight.pcrs.horizontal,
    ymax: topLeft.pcrs.vertical,
    zoom
  };
};
// A <map-meta name="extent">'s pcrs box, from its content attribute.
const metaBox = (meta) => {
  const c = Object.fromEntries(
    meta
      .getAttribute('content')
      .split(',')
      .map((pair) => pair.split('=').map((s) => s.trim()))
  );
  return {
    xmin: +c['top-left-easting'],
    ymin: +c['bottom-right-northing'],
    xmax: +c['bottom-right-easting'],
    ymax: +c['top-left-northing']
  };
};
const contains = (outer, inner) =>
  outer.xmin <= inner.xmin &&
  outer.ymin <= inner.ymin &&
  outer.xmax >= inner.xmax &&
  outer.ymax >= inner.ymax;
const intersects = (a, b) =>
  a.xmin <= b.xmax && b.xmin <= a.xmax && a.ymin <= b.ymax && b.ymin <= a.ymax;
const union = (a, b) => ({
  xmin: Math.min(a.xmin, b.xmin),
  ymin: Math.min(a.ymin, b.ymin),
  xmax: Math.max(a.xmax, b.xmax),
  ymax: Math.max(a.ymax, b.ymax)
});
const expectSameBox = (actual, expected) => {
  for (const k of ['xmin', 'ymin', 'xmax', 'ymax']) {
    expect(actual[k], k).toBeCloseTo(expected[k], 3);
  }
};

for (const [projection, file] of Object.entries(PROJECTIONS)) {
  test.describe(
    `map-feature extent functionality and API (${projection})`,
    { tag: `@${projection}` },
    () => {
      requires(test, projection);

      let layer, feature, meta;
      test.beforeEach(async ({ page }) => {
        await page.goto(file, { waitUntil: 'networkidle' });
        await page.waitForLoadState('load');
        await page.getByTestId('viewer').evaluate((v) => v.whenLayersReady());
        layer = page.getByTestId('layer1');
        feature = page.getByTestId('f1');
        meta = page.getByTestId('meta-ext1');
      });

      test(`layer extent bounds include map-feature's`, async () => {
        const layerExtent = await layer.evaluate(extentBox);
        const featureExtent = await feature.evaluate(extentBox);
        const metaExtent = await meta.evaluate(metaBox);
        expect(contains(layerExtent, featureExtent)).toBe(true);
        expect(contains(layerExtent, metaExtent)).toBe(true);
        // the fixture's map-meta extent and feature don't overlap
        expect(intersects(metaExtent, featureExtent)).toBe(false);
      });

      test(`bounds of map-meta + map-feature extent bounds equal map-layer extent bounds`, async () => {
        const layerExtent = await layer.evaluate(extentBox);
        const featureExtent = await feature.evaluate(extentBox);
        const metaExtent = await meta.evaluate(metaBox);
        expectSameBox(layerExtent, union(metaExtent, featureExtent));
      });

      test(`zoom bounds of layer include the zoom bounds of child features and map-meta`, async ({
        page
      }) => {
        const layerZoom = (await layer.evaluate(extentBox)).zoom;
        const featureZoom = (await feature.evaluate(extentBox)).zoom;
        // <map-meta name="zoom" content="min=4,max=10">
        const metaZoom = await page
          .getByTestId('meta-zoom1')
          .evaluate((m) =>
            Object.fromEntries(
              m
                .getAttribute('content')
                .split(',')
                .map((pair) => {
                  const [key, value] = pair.split('=');
                  return [key.trim(), +value];
                })
            )
          );
        // <map-feature zoom="11" min="3" max="11">
        expect(featureZoom).toEqual({
          minZoom: 3,
          maxZoom: 11,
          minNativeZoom: 11,
          maxNativeZoom: 11
        });
        expect(layerZoom.minZoom).toBeLessThanOrEqual(featureZoom.minZoom);
        expect(layerZoom.maxZoom).toBeGreaterThanOrEqual(featureZoom.maxZoom);
        expect(layerZoom.minZoom).toBeLessThanOrEqual(metaZoom.min);
        expect(layerZoom.maxZoom).toBeGreaterThanOrEqual(metaZoom.max);
        // the zoom <map-meta> has no value, so the native zooms are the
        // feature's
        expect(layerZoom.minNativeZoom).toBe(featureZoom.minNativeZoom);
        expect(layerZoom.maxNativeZoom).toBe(featureZoom.maxNativeZoom);
        // and nothing else widens it
        expect(layerZoom).toEqual({
          minZoom: 3,
          maxZoom: 11,
          minNativeZoom: 11,
          maxNativeZoom: 11
        });
      });

      test(`a lone map-point's extent is a tile centred on it, and the layer's extent takes it in`, async ({
        page
      }) => {
        const featureExtent = await feature.evaluate(extentBox);
        const before = await layer.evaluate(extentBox);
        // a point 100 km south-east of the polygon, outside the layer's bounds
        const point = [featureExtent.xmax + 100000, featureExtent.ymin - 100000];
        expect(
          contains(before, {
            xmin: point[0],
            ymin: point[1],
            xmax: point[0],
            ymax: point[1]
          })
        ).toBe(false);
        await layer.evaluate((l, [x, y]) => {
          l.insertAdjacentHTML(
            'beforeend',
            `<map-feature data-testid="p1" zoom="11"><map-geometry cs="pcrs">
               <map-point><map-coordinates>${x} ${y}</map-coordinates></map-point>
             </map-geometry></map-feature>`
          );
        }, point);
        const p1 = page.getByTestId('p1');
        const pointExtent = await p1.evaluate(extentBox);
        expect(await p1.evaluate((f) => f.extent.projection)).toBe(projection);
        // centred on the point...
        expect((pointExtent.xmin + pointExtent.xmax) / 2).toBeCloseTo(point[0], 3);
        expect((pointExtent.ymin + pointExtent.ymax) / 2).toBeCloseTo(point[1], 3);
        // ...and one 256px tile wide and high at its zoom
        const tcrs = await p1.evaluate((f) => {
          const { topLeft, bottomRight } = f.extent;
          return {
            width: bottomRight.tcrs[11].horizontal - topLeft.tcrs[11].horizontal,
            height: bottomRight.tcrs[11].vertical - topLeft.tcrs[11].vertical
          };
        });
        expect(tcrs.width).toBeCloseTo(256, 6);
        expect(tcrs.height).toBeCloseTo(256, 6);

        await expect
          .poll(() => layer.evaluate(extentBox))
          .toMatchObject({ xmax: pointExtent.xmax });
        expectSameBox(
          await layer.evaluate(extentBox),
          union(before, pointExtent)
        );
      });

      // Added: OSMTILE is Leaflet's spherical Mercator, which projects a
      // longitude past -180 as it is, so a feature drawn across the
      // antimeridian (us_pop_density's Alaska reaches -188.9) keeps its
      // extent on its side of it. Wrapped to +170, it went half the world
      // wide, and zoomTo() went 180 degrees off.
      if (projection === 'OSMTILE') {
        test(`a map-feature past the antimeridian keeps its extent on its side of it`, async ({
          page
        }) => {
          await layer.evaluate((l) => {
            l.insertAdjacentHTML(
              'beforeend',
              `<map-feature data-testid="am1" zoom="4"><map-geometry cs="gcrs">
                 <map-polygon><map-coordinates>-190 50 -170 50 -170 60 -190 60 -190 50</map-coordinates></map-polygon>
               </map-geometry></map-feature>`
            );
          });
          const extent = await page
            .getByTestId('am1')
            .evaluate((f) => ({
              west: f.extent.topLeft.gcrs.horizontal,
              east: f.extent.bottomRight.gcrs.horizontal,
              xmin: f.extent.topLeft.pcrs.horizontal,
              xmax: f.extent.bottomRight.pcrs.horizontal
            }));
          const metresPerDegree = 20037508.342789244 / 180;
          expect(extent.west).toBeCloseTo(-190, 6);
          expect(extent.east).toBeCloseTo(-170, 6);
          expect(extent.xmin).toBeCloseTo(-190 * metresPerDegree, 3);
          expect(extent.xmax).toBeCloseTo(-170 * metresPerDegree, 3);
        });
      }

      test(`a map-feature without min and max takes its layer's zoom map-meta's, else the projection's zoom range`, async ({
        page
      }) => {
        const addPoint = (id) =>
          layer.evaluate((l, id) => {
            l.insertAdjacentHTML(
              'beforeend',
              `<map-feature data-testid="${id}" zoom="11"><map-geometry>
                 <map-point><map-coordinates>-75.7 45.4</map-coordinates></map-point>
               </map-geometry></map-feature>`
            );
          }, id);
        await addPoint('p1');
        // <map-meta name="zoom" content="min=4,max=10">
        expect(
          await page.getByTestId('p1').evaluate((f) => f.extent.zoom)
        ).toEqual({
          minZoom: 4,
          maxZoom: 10,
          minNativeZoom: 11,
          maxNativeZoom: 11
        });

        await page.getByTestId('meta-zoom1').evaluate((m) => m.remove());
        await addPoint('p2');
        expect(
          await page.getByTestId('p2').evaluate((f) => f.extent.zoom)
        ).toEqual({
          minZoom: 0,
          maxZoom: MAX_ZOOM[projection],
          minNativeZoom: 11,
          maxNativeZoom: 11
        });
      });
    }
  );
}
