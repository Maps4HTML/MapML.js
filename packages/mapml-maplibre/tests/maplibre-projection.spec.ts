// Port-specific, kept (test/docs/PLAN.md, D1): MapML's projections registered
// with MapLibre, and its workers (renderer internals). The rest of what it
// tested is in the cross-port suite, test/e2e.
import { expect, test } from './hermetic-test';

/**
 * Phase 2: a MapML CRS registered as a MapLibre projection. Until the
 * viewer accepts non-OSMTILE projections (phase 3) this builds a bare
 * MapLibre map through src/renderer/maplibreProjection.ts, reusing the
 * demo page's MapLibre (and its worker).
 */
test('CBMTILE registers as a MapLibre projection; workers project GeoJSON at MapML.js scale', async ({
  page
}) => {
  const warnings: string[] = [];
  page.on('console', (m) => {
    if (m.type() === 'warning' || m.type() === 'error') warnings.push(m.text());
  });
  await page.goto('/demo/', { waitUntil: 'networkidle' });
  await page.locator('mapml-viewer canvas.maplibregl-canvas').waitFor();

  const result = await page.evaluate(async () => {
    const binding = await import('/src/renderer/maplibreProjection.ts' as string);
    const zoomScale = await import('/src/core/zoomScale.ts' as string);
    const projections = await import('/src/core/projections.ts' as string);
    const viewer = document.querySelector('mapml-viewer') as unknown as {
      whenReady(): Promise<void>;
      renderer: { map: { constructor: new (o: unknown) => any } };
    };
    await viewer.whenReady();
    const name: string = binding.ensureMapLibreProjection('CBMTILE');
    // Registering twice is a no-op, not MapLibre's "already exists" throw.
    binding.ensureMapLibreProjection('CBMTILE');
    await binding.whenProjectionReady('CBMTILE');

    const container = document.createElement('div');
    container.style.cssText = 'width:400px;height:400px';
    document.body.appendChild(container);
    const MapCtor = viewer.renderer.map.constructor;
    const ottawa = [-75.7, 45.4];
    const map = new MapCtor({
      container,
      style: {
        version: 8,
        projection: { type: name },
        sources: {
          p: { type: 'geojson', data: { type: 'Point', coordinates: ottawa } }
        },
        layers: [{ id: 'p', type: 'circle', source: 'p', paint: { 'circle-radius': 6 } }]
      },
      center: ottawa,
      zoom: zoomScale.toMapLibreZoom('CBMTILE', 5),
      attributionControl: false
    });
    await new Promise((r) => map.once('idle', r));

    // MapLibre's resolution at the centre, measured through the CRS.
    const crs = projections.tiledCrs('CBMTILE');
    const a = map.unproject([200, 200]);
    const b = map.unproject([300, 200]);
    const [ax, ay] = crs.project(a.lng, a.lat);
    const [bx, by] = crs.project(b.lng, b.lat);
    const hits = map.queryRenderedFeatures(
      [
        [196, 196],
        [204, 204]
      ],
      { layers: ['p'] }
    ).length;
    return {
      name,
      type: map.getProjection()?.type,
      measuredRes: Math.hypot(bx - ax, by - ay) / 100,
      expectedRes: crs.resolutions[5],
      mapmlZoom: zoomScale.toMapmlZoom('CBMTILE', map.getZoom()),
      hits
    };
  });

  expect(result.name).toBe('EPSG:3978');
  expect(result.type).toBe('EPSG:3978');
  expect(result.measuredRes / result.expectedRes).toBeCloseTo(1, 6);
  expect(result.mapmlZoom).toBeCloseTo(5, 9);
  // The point drawn at the centre: projected in the workers, not misplaced.
  expect(result.hits).toBe(1);
  expect(warnings.filter((w) => /wrong place|projection handler/i.test(w))).toEqual([]);
});
