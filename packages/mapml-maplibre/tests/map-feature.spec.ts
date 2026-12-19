// Port-specific, kept (test/docs/PLAN.md, D1): inline features register a per-
// layer GeoJSON source and fill, line and circle style layers (renderer
// internals). The rest of what it tested is in the cross-port suite, test/e2e.
import { expect, test, type Page } from './hermetic-test';

/**
 * `<map-feature>` in MapLibre's terms: each feature layer becomes one
 * GeoJSON source drawn by fill, line and circle style layers. Everything
 * else these tests covered (rendering, tooltips, popups, focus stops,
 * extents) is tested for every implementation in the cross-port suite,
 * test/e2e (test/docs/history/porting.json says where each went).
 *
 * Fixture: [demo/map-feature.html](../demo/map-feature.html) — one
 * OSM tile layer, one `<map-layer>` with three inline GCRS features
 * (Point, LineString, Polygon), and a second `<map-layer>` with one
 * PCRS polygon.
 */

const FIXTURE = '/demo/map-feature.html';

interface FeatureLayerSnapshot {
  fill: boolean;
  line: boolean;
  circle: boolean;
  visibility: {
    fill: string;
    line: string;
    circle: string;
  };
  featureCount: number;
}

async function featureLayers(page: Page): Promise<FeatureLayerSnapshot[]> {
  return page.evaluate(() => {
    const v = document.querySelector('mapml-viewer') as unknown as {
      renderer: {
        map: {
          getStyle(): { layers: Array<{ id: string; source?: string; type: string }> };
          getLayoutProperty(id: string, prop: string): unknown;
          getSource(id: string): unknown;
        };
      };
    };
    const map = v.renderer.map;
    const layers = map.getStyle().layers;
    const composites = new Set<string>();
    for (const l of layers) {
      const m = /^(map-features-\d+):(fill|line|circle)$/.exec(l.id);
      if (m) composites.add(m[1]!);
    }
    const out: FeatureLayerSnapshot[] = [];
    for (const id of composites) {
      const fill = layers.find((l) => l.id === `${id}:fill`);
      const line = layers.find((l) => l.id === `${id}:line`);
      const circle = layers.find((l) => l.id === `${id}:circle`);
      // `serialize()` mirrors the source's initial `data`. It's the
      // documented public API on `GeoJSONSource`; the internal
      // `_data` field only stabilises after a worker round-trip.
      const src = map.getSource(id) as
        | { serialize?(): { data?: { features?: unknown[] } } }
        | undefined;
      const data = src?.serialize?.().data;
      out.push({
        fill: fill !== undefined,
        line: line !== undefined,
        circle: circle !== undefined,
        visibility: {
          fill:
            (map.getLayoutProperty(`${id}:fill`, 'visibility') as string | undefined) ??
            'visible',
          line:
            (map.getLayoutProperty(`${id}:line`, 'visibility') as string | undefined) ??
            'visible',
          circle:
            (map.getLayoutProperty(`${id}:circle`, 'visibility') as string | undefined) ??
            'visible'
        },
        featureCount: Array.isArray(data?.features) ? data!.features!.length : 0
      });
    }
    return out;
  });
}

async function waitForFeatureLayerCount(page: Page, count: number): Promise<void> {
  await page.waitForFunction((expected) => {
    const v = document.querySelector('mapml-viewer') as unknown as {
      renderer?: { map?: { getStyle?(): { layers?: Array<{ id: string }> } | undefined } };
    };
    const layers = v?.renderer?.map?.getStyle?.()?.layers ?? [];
    const composites = new Set<string>();
    for (const l of layers) {
      const m = /^(map-features-\d+):/.exec(l.id);
      if (m) composites.add(m[1]!);
    }
    return composites.size === expected;
  }, count);
}

test.describe('<map-feature>', () => {
  test('inline features register a per-layer GeoJSON source + fill/line/circle sub-layers', async ({
    page
  }) => {
    await page.goto(FIXTURE, { waitUntil: 'networkidle' });
    await page.locator('mapml-viewer canvas.maplibregl-canvas').waitFor();
    await waitForFeatureLayerCount(page, 3);

    const snap = await featureLayers(page);
    expect(snap).toHaveLength(3);
    // GCRS layer contributes 3 features (Point + LineString + Polygon).
    // PCRS layer contributes 1 feature (Polygon).
    // Zoom-gated layer contributes 2 features (two Points).
    const counts = snap.map((s) => s.featureCount).sort();
    expect(counts).toEqual([1, 2, 3]);
    for (const s of snap) {
      expect(s.fill).toBe(true);
      expect(s.line).toBe(true);
      expect(s.circle).toBe(true);
      expect(s.visibility).toEqual({ fill: 'visible', line: 'visible', circle: 'visible' });
    }
  });
});
