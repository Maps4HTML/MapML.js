// Converted for all implementations (mapml-test docs/PLAN.md). Upstream:
// MapML.js test/e2e/geojson/mapml2geojson.test.js.
//
// The fixture's script converts each of its <map-layer>s with
// mapml2geojson() on window load; each test compares one result with the
// expected GeoJSON (docs/CONTRACT.md, "Feature elements"). Upstream ran in
// one persistent context; here each test loads its own page (D4). OSMTILE
// only, as upstream: the expected coordinates are OSMTILE's, and
// mapml2geojson() from CBMTILE is tested in core/mapFeature.
//
// Added: both entry points (the layer's method and M.mapml2geojson) give the
// expected GeoJSON; a pcrs layer comes out in longitude and latitude; and a
// FeatureCollection made MapML with M.geojson2mapml and back is the same.
// Moved in from MapML-MapLibre tests/mapml2geojson.spec.ts.
//
// Upstream's expected GeoJSON for 'map-geometrycollection wrapped in map-a'
// paired the coordinates wrongly (e.g. [-75.7249832, -75.7792282]), as
// MapML.js then did for <map-coordinates> that wrap across lines; it now
// pairs them as written.
import { test, expect } from '@playwright/test';
import { requires } from '../../helpers/capabilities.js';

// Upstream's tests, by the index of the layer they convert (#json<i>,
// expected in #exp<i>).
const LAYERS = [
  'Point Geometry',
  'Line Geometry',
  'Polygon Geometry with holes',
  'MultiPoint Geometry',
  'MultiLineString Geometry',
  'MultiPolygon Geometry',
  'Feature Collections',
  'Geometry Collection',
  'propertyFunction + bbox test',
  'transform is false',
  'map-geometrycollection wrapped in map-a'
];

test.describe('GeoJSON API - mapml2geojson', { tag: '@OSMTILE' }, () => {
  test.beforeEach(async ({ page }) => {
    requires(test, 'OSMTILE');
    await page.goto('mapml2geojson.html', { waitUntil: 'networkidle' });
    await page.waitForLoadState('load');
    // the fixture converts the layers once they are defined and ready
    await expect(page.locator(`#json${LAYERS.length - 1}`)).not.toBeEmpty();
  });

  LAYERS.forEach((name, i) => {
    test(name, async ({ page }) => {
      const out = await page.$eval(`body > p#json${i}`, (p) =>
        JSON.parse(p.innerHTML)
      );
      const exp = await page.$eval(`body > p#exp${i}`, (p) =>
        JSON.parse(p.innerHTML)
      );
      expect(out).toEqual(exp);
    });
  });

  test('M.mapml2geojson public API method exists and works', async ({
    page
  }) => {
    const { method, api } = await page.evaluate(() => {
      const layer = document.querySelector('[data-testid=point]');
      return { method: layer.mapml2geojson(), api: M.mapml2geojson(layer) };
    });
    const exp = await page.$eval('body > p#exp0', (p) =>
      JSON.parse(p.innerHTML)
    );
    expect(api).toEqual(exp);
    expect(method).toEqual(api);
  });

  test('pcrs coordinates become longitude and latitude', async ({ page }) => {
    const json = await page.evaluate(() =>
      document.querySelector('[data-testid=pcrs]').mapml2geojson()
    );
    expect(json.title).toBe('PCRS Line');
    const { type, coordinates } = json.features[0].geometry;
    expect(type).toBe('LineString');
    const expected = [
      [-75.7, 45.4],
      [-75.6, 45.5]
    ];
    expect(coordinates).toHaveLength(expected.length);
    coordinates.forEach((pair, i) => {
      expect(pair[0]).toBeCloseTo(expected[i][0], 6);
      expect(pair[1]).toBeCloseTo(expected[i][1], 6);
    });
  });

  test('GeoJSON made MapML and back is the same GeoJSON', async ({ page }) => {
    const geojson = {
      type: 'FeatureCollection',
      name: 'Round trip',
      features: [
        {
          type: 'Feature',
          properties: { name: 'A point', kind: 'point' },
          geometry: { type: 'Point', coordinates: [-75.69, 45.42] }
        },
        {
          type: 'Feature',
          properties: { name: 'A line', kind: 'line' },
          geometry: {
            type: 'LineString',
            coordinates: [
              [-75.7, 45.4],
              [-75.6, 45.5]
            ]
          }
        },
        {
          type: 'Feature',
          properties: { name: 'A polygon', kind: 'polygon' },
          geometry: {
            type: 'Polygon',
            coordinates: [
              [
                [-75.8, 45.3],
                [-75.5, 45.3],
                [-75.5, 45.6],
                [-75.8, 45.6],
                [-75.8, 45.3]
              ]
            ]
          }
        }
      ]
    };
    const back = await page.evaluate(async (geojson) => {
      const layer = M.geojson2mapml(geojson);
      document.querySelector('mapml-viewer').appendChild(layer);
      await layer.whenReady();
      return M.mapml2geojson(layer);
    }, geojson);
    expect(back.title).toBe('Round trip');
    expect(back.features.map((f) => f.properties)).toEqual(
      geojson.features.map((f) => f.properties)
    );
    expect(back.features.map((f) => f.geometry)).toEqual(
      geojson.features.map((f) => f.geometry)
    );
  });
});
