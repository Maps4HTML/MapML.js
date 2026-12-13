import { afterEach, describe, expect, it, vi } from 'vitest';
import { FakeMapLibreMap } from './testing/FakeMapLibreMap';
import type {
  RasterTileLayerOptions,
  WmsTileLayerOptions,
  MapTileRunLayerOptions,
  ImageLayerOptions,
  FeatureCollectionLayerOptions
} from './MapRenderer';
import {
  MapLibreRasterTileHandle,
  MapLibreWmsTileHandle,
  MapLibreMapTileRunHandle,
  MapLibreImageHandle,
  MapLibreFeatureHandle,
  MapLibreVectorTileHandle,
  mapmlWmsTileRegistry,
  featureSubLayerIds,
  type FeatureHandleEnvironment
} from './MapLibreLayers';
import { mapmlMapTileRegistry } from './mapLibreMapTileProtocol';
import { mapmlZxyTileRegistry } from './mapLibreZxyProtocol';
import { toMapLibreZoom } from '../core/zoomScale';
import {
  DEFAULT_FEATURE_PAINT,
  withInlineStyle,
  type PaintOverrides
} from '../core/paintExpressions';

// `mapmlWmsTileRegistry` is a module-global (shared with the WMS
// protocol handler across all renderer instances). Clear it after
// every test so entries from one test don't leak into the next —
// simpler than requiring every WMS test to call `handle.remove()`
// manually.
afterEach(() => {
  mapmlWmsTileRegistry.clear();
  mapmlMapTileRegistry.clear();
  mapmlZxyTileRegistry.clear();
});

// ─── MapLibreRasterTileHandle ───────────────────────────────────────

function rasterOptions(overrides: Partial<RasterTileLayerOptions> = {}): RasterTileLayerOptions {
  return {
    id: 'r1',
    tiles: ['https://example.test/{z}/{x}/{y}.png'],
    ...overrides
  };
}

describe('MapLibreRasterTileHandle — construction', () => {
  it('exposes id and kind', () => {
    const map = new FakeMapLibreMap();
    const h = new MapLibreRasterTileHandle(map, rasterOptions());
    expect(h.id).toBe('r1');
    expect(h.kind).toBe('raster-tile');
  });

  it('adds a raster source with tiles + defaults (tileSize 256, scheme xyz)', () => {
    const map = new FakeMapLibreMap();
    new MapLibreRasterTileHandle(map, rasterOptions());
    const src = map.sources.get('r1')!.spec as {
      type: string;
      tiles: string[];
      tileSize: number;
      scheme: string;
    };
    expect(src.type).toBe('raster');
    expect(src.tiles).toEqual(['https://example.test/{z}/{x}/{y}.png']);
    expect(src.tileSize).toBe(256);
    expect(src.scheme).toBe('xyz');
  });

  it('honours tileSize, scheme, attribution, minzoom, maxzoom overrides', () => {
    const map = new FakeMapLibreMap();
    new MapLibreRasterTileHandle(
      map,
      rasterOptions({
        tileSize: 512,
        scheme: 'tms',
        attribution: 'ACME',
        minzoom: 3,
        maxzoom: 12
      })
    );
    const src = map.sources.get('r1')!.spec as Record<string, unknown>;
    expect(src.tileSize).toBe(512);
    expect(src.scheme).toBe('tms');
    expect(src.attribution).toBe('ACME');
    expect(src.minzoom).toBe(3);
    expect(src.maxzoom).toBe(12);
  });

  it('adds a raster layer with visibility=visible by default', () => {
    const map = new FakeMapLibreMap();
    new MapLibreRasterTileHandle(map, rasterOptions());
    expect(map.getLayer('r1')).toBeDefined();
    expect(map.visibilityOf('r1')).toBe('visible');
  });

  it('honours visible=false at construction', () => {
    const map = new FakeMapLibreMap();
    new MapLibreRasterTileHandle(map, rasterOptions({ visible: false }));
    expect(map.visibilityOf('r1')).toBe('none');
  });
});

describe('MapLibreRasterTileHandle — mutation', () => {
  it('setVisible flips layout.visibility on the underlying layer', () => {
    const map = new FakeMapLibreMap();
    const h = new MapLibreRasterTileHandle(map, rasterOptions());
    h.setVisible(false);
    expect(map.visibilityOf('r1')).toBe('none');
    h.setVisible(true);
    expect(map.visibilityOf('r1')).toBe('visible');
  });

  it('setOpacity sets raster-opacity paint property', () => {
    const map = new FakeMapLibreMap();
    const h = new MapLibreRasterTileHandle(map, rasterOptions());
    h.setOpacity(0.5);
    expect(map.getPaintProperty('r1', 'raster-opacity')).toBe(0.5);
  });

  it('moveAbove() with no anchor moves to top of the stack', () => {
    const map = new FakeMapLibreMap();
    const a = new MapLibreRasterTileHandle(map, rasterOptions({ id: 'a' }));
    new MapLibreRasterTileHandle(map, rasterOptions({ id: 'b' }));
    a.moveAbove();
    // 'a' was originally beneath 'b'; after moveAbove(), 'a' sits on top.
    expect(map.layerOrder()).toEqual(['b', 'a']);
  });

  it('moveAbove(other) restacks above other', () => {
    const map = new FakeMapLibreMap();
    const a = new MapLibreRasterTileHandle(map, rasterOptions({ id: 'a' }));
    const b = new MapLibreRasterTileHandle(map, rasterOptions({ id: 'b' }));
    const c = new MapLibreRasterTileHandle(map, rasterOptions({ id: 'c' }));
    // Original order: a, b, c (bottom→top).
    // Move c above a → c should sit immediately above a, so b stays on top of c.
    c.moveAbove(a);
    expect(map.layerOrder()).toEqual(['a', 'c', 'b']);
    void b;
  });

  it('remove() tears down layer and source; is safe on double-remove', () => {
    const map = new FakeMapLibreMap();
    const h = new MapLibreRasterTileHandle(map, rasterOptions());
    h.remove();
    expect(map.getLayer('r1')).toBeUndefined();
    expect(map.getSource('r1')).toBeUndefined();
    // Second remove must not throw.
    expect(() => h.remove()).not.toThrow();
  });
});

describe('MapLibreRasterTileHandle — CBMTILE re-gridding', () => {
  /** A fake map showing CBMTILE level `z`. */
  function mapAt(z: number): FakeMapLibreMap {
    const map = new FakeMapLibreMap();
    map.zoom = toMapLibreZoom('CBMTILE', z);
    return map;
  }

  it('composes its quad tiles through mapmlzxytile://, the level read off the map', () => {
    const map = mapAt(3);
    new MapLibreRasterTileHandle(map, rasterOptions({ projection: 'CBMTILE', scheme: 'tms' }));
    const src = map.sources.get('r1')!.spec as { tiles: string[]; scheme: string };
    expect(src.tiles).toEqual(['mapmlzxytile://r1/{z}/{x}/{y}']);
    // The handler counts TMS rows in MapML's matrix, not MapLibre's.
    expect(src.scheme).toBe('xyz');
    const entry = mapmlZxyTileRegistry.get('r1')!;
    expect(entry.scheme).toBe('tms');
    expect(entry.regrid!.level()).toBe(3);
  });

  it('re-requests its tiles when the view settles on another level of the same quad zoom', () => {
    const map = mapAt(2);
    new MapLibreRasterTileHandle(map, rasterOptions({ projection: 'CBMTILE' }));
    // Its tiles at quad zoom 5 were drawn from level 2 ...
    mapmlZxyTileRegistry.get('r1')!.regrid!.drawn.set(5, new Set([2]));
    // ... and the view settles on level 3, also drawn at quad zoom 5.
    map.zoom = toMapLibreZoom('CBMTILE', 3);
    map.fire('moveend');
    expect(map.calls('raster.setTiles').map((c) => c.args)).toEqual([['r1', ['mapmlzxytile://r1/{z}/{x}/{y}']]]);
  });

  it('stops watching the view once removed', () => {
    const map = mapAt(2);
    const h = new MapLibreRasterTileHandle(map, rasterOptions({ projection: 'CBMTILE' }));
    h.remove();
    expect(map.mapListeners.get('moveend')).toEqual([]);
    expect(mapmlZxyTileRegistry.has('r1')).toBe(false);
  });

  it('a WGS84 source is shifted, not re-gridded', () => {
    const map = new FakeMapLibreMap();
    new MapLibreRasterTileHandle(map, rasterOptions({ projection: 'WGS84' }));
    expect(mapmlZxyTileRegistry.get('r1')!.regrid).toBeUndefined();
    expect(map.mapListeners.get('moveend')).toBeUndefined();
  });
});

// ─── MapLibreWmsTileHandle ──────────────────────────────────────────

function wmsOptions(overrides: Partial<WmsTileLayerOptions> = {}): WmsTileLayerOptions {
  return {
    id: 'w1',
    templateUrl: 'https://example.test/wms?bbox={txmin},{tymin},{txmax},{tymax}',
    cornerMap: {
      txmin: 'west',
      tymin: 'south',
      txmax: 'east',
      tymax: 'north'
    },
    ...overrides
  };
}

describe('MapLibreWmsTileHandle', () => {
  it('exposes id and kind', () => {
    const map = new FakeMapLibreMap();
    const h = new MapLibreWmsTileHandle(map, wmsOptions());
    expect(h.id).toBe('w1');
    expect(h.kind).toBe('wms-tile');
  });

  it('registers its template in the shared WMS registry on construction', () => {
    const map = new FakeMapLibreMap();
    new MapLibreWmsTileHandle(map, wmsOptions());
    expect(mapmlWmsTileRegistry.has('w1')).toBe(true);
    const entry = mapmlWmsTileRegistry.get('w1')!;
    expect(entry.templateUrl).toContain('example.test');
  });

  it('adds a raster source whose tiles use the mapmlwmstile:// wrapper URL', () => {
    const map = new FakeMapLibreMap();
    new MapLibreWmsTileHandle(map, wmsOptions());
    const src = map.sources.get('w1')!.spec as { tiles: string[] };
    expect(src.tiles).toHaveLength(1);
    expect(src.tiles[0]).toMatch(/^mapmlwmstile:\/\/w1\/\{z\}\/\{x\}\/\{y\}$/);
  });

  it('adds the layer + honours visible flag', () => {
    const map = new FakeMapLibreMap();
    new MapLibreWmsTileHandle(map, wmsOptions({ visible: false }));
    expect(map.getLayer('w1')).toBeDefined();
    expect(map.visibilityOf('w1')).toBe('none');
  });

  it('remove() deletes the layer, source, and its registry entry', () => {
    const map = new FakeMapLibreMap();
    const h = new MapLibreWmsTileHandle(map, wmsOptions());
    h.remove();
    expect(map.getLayer('w1')).toBeUndefined();
    expect(map.getSource('w1')).toBeUndefined();
    expect(mapmlWmsTileRegistry.has('w1')).toBe(false);
  });

  it('setVisible / setOpacity / moveAbove behave like the raster handle', () => {
    const map = new FakeMapLibreMap();
    const h = new MapLibreWmsTileHandle(map, wmsOptions());
    h.setVisible(false);
    expect(map.visibilityOf('w1')).toBe('none');
    h.setOpacity(0.75);
    expect(map.getPaintProperty('w1', 'raster-opacity')).toBe(0.75);
  });
});

// ─── MapLibreMapTileRunHandle ───────────────────────────────────────

function tileRunOptions(
  overrides: Partial<MapTileRunLayerOptions> = {}
): MapTileRunLayerOptions {
  return {
    id: 't1',
    tiles: new Map([
      ['3/2/2', 'https://example.test/a.png'],
      ['3/3/2', 'https://example.test/b.png']
    ]),
    minzoom: 3,
    maxzoom: 3,
    ...overrides
  };
}

describe('MapLibreMapTileRunHandle', () => {
  it('exposes id and kind', () => {
    const map = new FakeMapLibreMap();
    const h = new MapLibreMapTileRunHandle(map, tileRunOptions());
    expect(h.id).toBe('t1');
    expect(h.kind).toBe('map-tile-run');
  });

  it('registers a cloned tile table in the shared map-tile registry', () => {
    const map = new FakeMapLibreMap();
    const source = new Map([['3/2/2', 'https://example.test/a.png']]);
    new MapLibreMapTileRunHandle(map, tileRunOptions({ tiles: source }));
    expect(mapmlMapTileRegistry.has('t1')).toBe(true);
    expect(mapmlMapTileRegistry.get('t1')!.get('3/2/2')).toBe(
      'https://example.test/a.png'
    );
    // Cloned: mutating the caller's Map doesn't change the registry.
    source.set('3/2/2', 'https://example.test/CHANGED.png');
    expect(mapmlMapTileRegistry.get('t1')!.get('3/2/2')).toBe(
      'https://example.test/a.png'
    );
  });

  it('adds a raster source whose tiles use the mapmltile:// wrapper URL', () => {
    const map = new FakeMapLibreMap();
    new MapLibreMapTileRunHandle(map, tileRunOptions());
    const src = map.sources.get('t1')!.spec as {
      type: string;
      tiles: string[];
      minzoom: number;
      maxzoom: number;
    };
    expect(src.type).toBe('raster');
    expect(src.tiles).toHaveLength(1);
    expect(src.tiles[0]).toMatch(/^mapmltile:\/\/t1\/\{z\}\/\{x\}\/\{y\}$/);
    expect(src.minzoom).toBe(3);
    expect(src.maxzoom).toBe(3);
  });

  it('encodes the run id in the wrapper URL', () => {
    const map = new FakeMapLibreMap();
    new MapLibreMapTileRunHandle(map, tileRunOptions({ id: 'run/with space' }));
    const src = map.sources.get('run/with space')!.spec as { tiles: string[] };
    expect(src.tiles[0]).toBe(
      `mapmltile://${encodeURIComponent('run/with space')}/{z}/{x}/{y}`
    );
  });

  it('adds the layer + honours visible flag', () => {
    const map = new FakeMapLibreMap();
    new MapLibreMapTileRunHandle(map, tileRunOptions({ visible: false }));
    expect(map.getLayer('t1')).toBeDefined();
    expect(map.visibilityOf('t1')).toBe('none');
  });

  it('setTiles replaces the registry table', () => {
    const map = new FakeMapLibreMap();
    const h = new MapLibreMapTileRunHandle(map, tileRunOptions());
    h.setTiles(new Map([['4/8/8', 'https://example.test/c.png']]));
    const table = mapmlMapTileRegistry.get('t1')!;
    expect(table.has('3/2/2')).toBe(false);
    expect(table.get('4/8/8')).toBe('https://example.test/c.png');
  });

  it('setVisible / setOpacity behave like the raster handle', () => {
    const map = new FakeMapLibreMap();
    const h = new MapLibreMapTileRunHandle(map, tileRunOptions());
    h.setVisible(false);
    expect(map.visibilityOf('t1')).toBe('none');
    h.setOpacity(0.5);
    expect(map.getPaintProperty('t1', 'raster-opacity')).toBe(0.5);
  });

  it('remove() deletes the layer, source, and registry entry', () => {
    const map = new FakeMapLibreMap();
    const h = new MapLibreMapTileRunHandle(map, tileRunOptions());
    h.remove();
    expect(map.getLayer('t1')).toBeUndefined();
    expect(map.getSource('t1')).toBeUndefined();
    expect(mapmlMapTileRegistry.has('t1')).toBe(false);
  });
});

// ─── MapLibreVectorTileHandle ───────────────────────────────────────

describe('MapLibreVectorTileHandle — style resources', () => {
  const mvt = {
    id: 'v1',
    source: 'xyz-mvt' as const,
    tiles: ['https://example.test/{z}/{x}/{y}.pbf'],
    styleLayers: [
      { id: 'shield', type: 'symbol', 'source-layer': 'roads', layout: { 'icon-image': 'shield' } }
    ]
  };

  it("hands the stylesheet's sprite and glyphs to the map", () => {
    const map = new FakeMapLibreMap();
    new MapLibreVectorTileHandle(map, {
      ...mvt,
      glyphs: 'https://example.test/fonts/{fontstack}/{range}.pbf',
      sprite: 'https://example.test/sprites/sprite'
    });
    expect(map.calls('setGlyphs').map((c) => c.args)).toEqual([
      ['https://example.test/fonts/{fontstack}/{range}.pbf']
    ]);
    expect(map.calls('setSprite').map((c) => c.args)).toEqual([
      ['https://example.test/sprites/sprite']
    ]);
  });

  it('leaves the map sprite alone when the stylesheet has none', () => {
    const map = new FakeMapLibreMap();
    new MapLibreVectorTileHandle(map, mvt);
    expect(map.calls('setSprite')).toEqual([]);
  });
});

// ─── MapLibreImageHandle ────────────────────────────────────────────

function imageOptions(overrides: Partial<ImageLayerOptions> = {}): ImageLayerOptions {
  return {
    id: 'i1',
    url: 'https://example.test/wms?bbox=-180,-90,180,90',
    coordinates: [
      [-180, 85],
      [180, 85],
      [180, -85],
      [-180, -85]
    ],
    ...overrides
  };
}

describe('MapLibreImageHandle', () => {
  it('exposes id and kind', () => {
    const map = new FakeMapLibreMap();
    const h = new MapLibreImageHandle(map, imageOptions());
    expect(h.id).toBe('i1');
    expect(h.kind).toBe('image');
  });

  it('adds an image source with url and coordinates', () => {
    const map = new FakeMapLibreMap();
    new MapLibreImageHandle(map, imageOptions());
    const src = map.sources.get('i1')!.spec as {
      type: string;
      url: string;
      coordinates: unknown;
    };
    expect(src.type).toBe('image');
    expect(src.url).toBe('https://example.test/wms?bbox=-180,-90,180,90');
    expect(src.coordinates).toEqual([
      [-180, 85],
      [180, 85],
      [180, -85],
      [-180, -85]
    ]);
  });

  it('adds a raster layer with raster-fade-duration: 0', () => {
    const map = new FakeMapLibreMap();
    new MapLibreImageHandle(map, imageOptions());
    expect(map.getPaintProperty('i1', 'raster-fade-duration')).toBe(0);
  });

  it('routes attribution through layer metadata (image sources reject attribution)', () => {
    const map = new FakeMapLibreMap();
    new MapLibreImageHandle(map, imageOptions({ attribution: 'ACME' }));
    const layer = map.layers.get('i1')!;
    const meta = (layer.spec as { metadata?: Record<string, unknown> }).metadata;
    expect(meta).toEqual({ 'mapml:attribution': 'ACME' });
    // Attribution must NOT be on the image source spec (invalid there).
    const src = map.sources.get('i1')!.spec as Record<string, unknown>;
    expect(src.attribution).toBeUndefined();
  });

  it('update() calls source.updateImage with url + coordinates', () => {
    const map = new FakeMapLibreMap();
    const h = new MapLibreImageHandle(map, imageOptions());
    const nextCoords: [
      [number, number],
      [number, number],
      [number, number],
      [number, number]
    ] = [
      [-90, 45],
      [90, 45],
      [90, -45],
      [-90, -45]
    ];
    h.update({
      url: 'https://example.test/next.png',
      coordinates: nextCoords
    });
    const src = map.sources.get('i1')!;
    expect(src.imageUpdates).toEqual([
      {
        url: 'https://example.test/next.png',
        coordinates: nextCoords
      }
    ]);
  });

  it('update() on a removed handle is a safe no-op', () => {
    const map = new FakeMapLibreMap();
    const h = new MapLibreImageHandle(map, imageOptions());
    h.remove();
    expect(() =>
      h.update({
        url: 'https://example.test/late.png',
        coordinates: [
          [0, 0],
          [1, 0],
          [1, -1],
          [0, -1]
        ]
      })
    ).not.toThrow();
  });

  it('setVisible / setOpacity / remove behave like the raster handle', () => {
    const map = new FakeMapLibreMap();
    const h = new MapLibreImageHandle(map, imageOptions());
    h.setVisible(false);
    expect(map.visibilityOf('i1')).toBe('none');
    h.setOpacity(0.5);
    expect(map.getPaintProperty('i1', 'raster-opacity')).toBe(0.5);
    h.remove();
    expect(map.getLayer('i1')).toBeUndefined();
    expect(map.getSource('i1')).toBeUndefined();
  });
});

// ─── MapLibreFeatureHandle ──────────────────────────────────────────

const EMPTY_FC: GeoJSON.FeatureCollection = {
  type: 'FeatureCollection',
  features: []
};

function featureOptions(
  overrides: Partial<FeatureCollectionLayerOptions> = {}
): FeatureCollectionLayerOptions {
  return {
    id: 'f1',
    data: EMPTY_FC,
    ...overrides
  };
}

function makeEnv(): FeatureHandleEnvironment {
  return {
    onFeatureEnter: vi.fn(),
    onFeatureMove: vi.fn(),
    onFeatureLeave: vi.fn(),
    onFeatureClick: vi.fn(),
    publishFocusItems: vi.fn(),
    onLastCompositeRemoved: vi.fn()
  };
}

describe('MapLibreFeatureHandle — construction', () => {
  it('exposes id, kind, and topStackingId (top-most sub-layer)', () => {
    const map = new FakeMapLibreMap();
    const h = new MapLibreFeatureHandle(map, makeEnv(), featureOptions());
    expect(h.id).toBe('f1');
    expect(h.kind).toBe('feature-collection');
    // Top of the composite is the circle sub-layer (drawn on top).
    expect(h.topStackingId).toBe(featureSubLayerIds('f1').circle);
  });

  it('adds one geojson source with the initial data', () => {
    const map = new FakeMapLibreMap();
    const data: GeoJSON.FeatureCollection = {
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          id: 0,
          properties: { min: 0, max: 24 },
          geometry: { type: 'Point', coordinates: [0, 0] }
        }
      ]
    };
    new MapLibreFeatureHandle(map, makeEnv(), featureOptions({ data }));
    const src = map.sources.get('f1')!;
    expect(src.spec.type).toBe('geojson');
    expect(src.data?.features).toHaveLength(1);
  });

  it('adds three sub-layers (fill, line, circle) in painter order', () => {
    const map = new FakeMapLibreMap();
    new MapLibreFeatureHandle(map, makeEnv(), featureOptions());
    const { fill, line, circle } = featureSubLayerIds('f1');
    // Order is bottom → top on the MapLibre stack.
    expect(map.layerOrder()).toEqual([fill, line, circle]);
  });

  it('routes attribution to the geojson source spec', () => {
    const map = new FakeMapLibreMap();
    new MapLibreFeatureHandle(
      map,
      makeEnv(),
      featureOptions({ attribution: 'ACME' })
    );
    const src = map.sources.get('f1')!.spec as Record<string, unknown>;
    expect(src.attribution).toBe('ACME');
  });

  it('honours visible=false at construction — all three sub-layers hidden', () => {
    const map = new FakeMapLibreMap();
    new MapLibreFeatureHandle(map, makeEnv(), featureOptions({ visible: false }));
    const { fill, line, circle } = featureSubLayerIds('f1');
    expect(map.visibilityOf(fill)).toBe('none');
    expect(map.visibilityOf(line)).toBe('none');
    expect(map.visibilityOf(circle)).toBe('none');
  });

  it('binds hover + click handlers on every sub-layer', () => {
    const map = new FakeMapLibreMap();
    new MapLibreFeatureHandle(map, makeEnv(), featureOptions());
    // 4 events (mouseenter / mousemove / mouseleave / click) × 3 sub-layers.
    expect(map.hoverBindings).toHaveLength(12);
    const events = new Set(map.hoverBindings.map((b) => b.type));
    expect(events).toEqual(new Set(['mouseenter', 'mousemove', 'mouseleave', 'click']));
  });
});

describe('MapLibreFeatureHandle — setData', () => {
  it('hot-swaps the source data without touching sub-layers', () => {
    const map = new FakeMapLibreMap();
    const h = new MapLibreFeatureHandle(map, makeEnv(), featureOptions());
    const before = map.calls('addLayer').length;
    h.setData({
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          id: 0,
          properties: { min: 0, max: 24 },
          geometry: { type: 'Polygon', coordinates: [[[0, 0], [1, 0], [1, 1], [0, 0]]] }
        }
      ]
    });
    const after = map.calls('addLayer').length;
    expect(after).toBe(before); // no new layer creation
    expect(map.sources.get('f1')!.data?.features).toHaveLength(1);
    // setData was invoked through the source proxy.
    expect(map.calls('geojson.setData')).toHaveLength(1);
  });
});

describe('MapLibreFeatureHandle — setVisible', () => {
  it('fans out to all three sub-layers', () => {
    const map = new FakeMapLibreMap();
    const h = new MapLibreFeatureHandle(map, makeEnv(), featureOptions());
    const { fill, line, circle } = featureSubLayerIds('f1');
    h.setVisible(false);
    expect(map.visibilityOf(fill)).toBe('none');
    expect(map.visibilityOf(line)).toBe('none');
    expect(map.visibilityOf(circle)).toBe('none');
    h.setVisible(true);
    expect(map.visibilityOf(fill)).toBe('visible');
    expect(map.visibilityOf(line)).toBe('visible');
    expect(map.visibilityOf(circle)).toBe('visible');
  });
});

describe('MapLibreFeatureHandle — setOpacity', () => {
  it('fill-opacity scales down by the default 0.2 translucency factor', () => {
    const map = new FakeMapLibreMap();
    const h = new MapLibreFeatureHandle(map, makeEnv(), featureOptions());
    const { fill } = featureSubLayerIds('f1');
    h.setOpacity(0.5);
    // 0.5 * 0.2 = 0.1 — matches MapML.js's default FeatureLayer
    // translucency behaviour when the layer's own opacity is 50%.
    expect(map.getPaintProperty(fill, 'fill-opacity')).toBeCloseTo(0.1);
  });

  it('line-opacity + circle-opacity + circle-stroke-opacity get the value verbatim', () => {
    const map = new FakeMapLibreMap();
    const h = new MapLibreFeatureHandle(map, makeEnv(), featureOptions());
    const { line, circle } = featureSubLayerIds('f1');
    h.setOpacity(0.5);
    expect(map.getPaintProperty(line, 'line-opacity')).toBe(0.5);
    expect(map.getPaintProperty(circle, 'circle-opacity')).toBe(0.5);
    expect(map.getPaintProperty(circle, 'circle-stroke-opacity')).toBe(0.5);
  });

  it('clamps out-of-range values to [0, 1]', () => {
    const map = new FakeMapLibreMap();
    const h = new MapLibreFeatureHandle(map, makeEnv(), featureOptions());
    const { line } = featureSubLayerIds('f1');
    h.setOpacity(-1);
    expect(map.getPaintProperty(line, 'line-opacity')).toBe(0);
    h.setOpacity(2);
    expect(map.getPaintProperty(line, 'line-opacity')).toBe(1);
  });

  it('survives setData and setStyle, composing with styled opacities', () => {
    const map = new FakeMapLibreMap();
    const h = new MapLibreFeatureHandle(map, makeEnv(), featureOptions());
    const { fill, line } = featureSubLayerIds('f1');
    h.setOpacity(0.5);
    h.setData({ type: 'FeatureCollection', features: [] });
    expect(map.getPaintProperty(fill, 'fill-opacity')).toBeCloseTo(0.1);
    expect(map.getPaintProperty(line, 'line-opacity')).toBe(0.5);
    const styled = ['case', ['==', ['get', 'className'], 'a'], 0.4, 1];
    h.setStyle({ fill: { 'fill-opacity': 0.6 }, line: { 'line-opacity': styled }, circle: {} });
    expect(map.getPaintProperty(fill, 'fill-opacity')).toBeCloseTo(0.3);
    expect(map.getPaintProperty(line, 'line-opacity')).toEqual(['*', 0.5, styled]);
  });
});

describe('MapLibreFeatureHandle — setStyle', () => {
  it('applies overrides to matching sub-layers', () => {
    const map = new FakeMapLibreMap();
    const h = new MapLibreFeatureHandle(map, makeEnv(), featureOptions());
    const { fill, line, circle } = featureSubLayerIds('f1');
    const overrides: PaintOverrides = {
      fill: { 'fill-color': '#ff0000' },
      line: { 'line-color': '#00ff00', 'line-width': 2 },
      circle: { 'circle-color': '#0000ff' }
    };
    h.setStyle(overrides);
    expect(map.getPaintProperty(fill, 'fill-color')).toBe('#ff0000');
    // a feature's inline style (a <map-span style>) comes first
    expect(map.getPaintProperty(line, 'line-color')).toEqual(
      withInlineStyle('line-color', '#00ff00')
    );
    expect(map.getPaintProperty(line, 'line-width')).toEqual(withInlineStyle('line-width', 2));
    expect(map.getPaintProperty(circle, 'circle-color')).toBe('#0000ff');
  });

  it('resets un-overridden properties to DEFAULT_FEATURE_PAINT', () => {
    const map = new FakeMapLibreMap();
    const h = new MapLibreFeatureHandle(map, makeEnv(), featureOptions());
    const { fill } = featureSubLayerIds('f1');
    // Push a full override first, then an empty one → should revert.
    h.setStyle({
      fill: { 'fill-color': '#ff0000' },
      line: {},
      circle: {}
    });
    expect(map.getPaintProperty(fill, 'fill-color')).toBe('#ff0000');
    h.setStyle({ fill: {}, line: {}, circle: {} });
    expect(map.getPaintProperty(fill, 'fill-color')).toBe(
      DEFAULT_FEATURE_PAINT['fill-color']
    );
  });

  it('caches the last style and re-applies on setData (in-place source refresh)', () => {
    const map = new FakeMapLibreMap();
    const h = new MapLibreFeatureHandle(map, makeEnv(), featureOptions());
    const { fill } = featureSubLayerIds('f1');
    h.setStyle({
      fill: { 'fill-color': '#ff0000' },
      line: {},
      circle: {}
    });
    // setData shouldn't clobber the style — the handle re-applies its
    // last style on every setData for symmetry with MapML.js's
    // MapLayer behaviour.
    h.setData({
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          id: 0,
          properties: { min: 0, max: 24 },
          geometry: { type: 'Point', coordinates: [0, 0] }
        }
      ]
    });
    expect(map.getPaintProperty(fill, 'fill-color')).toBe('#ff0000');
  });
});

describe('MapLibreFeatureHandle — setFocusItems + setAttribution', () => {
  it('setFocusItems forwards to env.publishFocusItems with the handle id', () => {
    const map = new FakeMapLibreMap();
    const env = makeEnv();
    const h = new MapLibreFeatureHandle(map, env, featureOptions());
    const items = [{ featureId: 1, caption: 'a' }, { featureId: 2, caption: 'b' }];
    h.setFocusItems(items);
    expect(env.publishFocusItems).toHaveBeenCalledWith('f1', items);
  });

  it('setAttribution is a no-op safe path (MapLibre attribution updates unsupported here)', () => {
    // MapLibre GL doesn't expose a stable live-update API for source
    // attribution; the handle currently records the value and lets a
    // future implementation flush it. For now this test just guards
    // that the call doesn't throw.
    const map = new FakeMapLibreMap();
    const h = new MapLibreFeatureHandle(map, makeEnv(), featureOptions());
    expect(() => h.setAttribution('CC BY')).not.toThrow();
  });
});

describe('MapLibreFeatureHandle — moveAbove', () => {
  it('moveAbove(undefined) moves fill → line → circle to the top of the stack', () => {
    const map = new FakeMapLibreMap();
    // Two composites: a first (bottom), b second (top).
    const a = new MapLibreFeatureHandle(map, makeEnv(), featureOptions({ id: 'a' }));
    const b = new MapLibreFeatureHandle(map, makeEnv(), featureOptions({ id: 'b' }));
    void b;
    a.moveAbove();
    // a's three sub-layers should now sit on top, still in fill/line/circle order.
    const ids = featureSubLayerIds('a');
    const order = map.layerOrder();
    expect(order.slice(-3)).toEqual([ids.fill, ids.line, ids.circle]);
  });

  it('moveAbove(other simple handle) positions all three sub-layers above other', () => {
    const map = new FakeMapLibreMap();
    // raster below, feature composite above it.
    const r = new MapLibreRasterTileHandle(
      map,
      { id: 'r1', tiles: ['x'] }
    );
    const f = new MapLibreFeatureHandle(map, makeEnv(), featureOptions({ id: 'f1' }));
    // Reset stack: put r above f initially, then ask f to jump above r.
    r.moveAbove(f);
    f.moveAbove(r);
    const { fill, line, circle } = featureSubLayerIds('f1');
    const order = map.layerOrder();
    // Expected: r on the bottom, then f's fill/line/circle above.
    expect(order).toEqual(['r1', fill, line, circle]);
  });
});

describe('MapLibreFeatureHandle — remove', () => {
  it('unbinds all hover handlers, tears down every sub-layer + the source', () => {
    const map = new FakeMapLibreMap();
    const h = new MapLibreFeatureHandle(map, makeEnv(), featureOptions());
    const { fill, line, circle } = featureSubLayerIds('f1');
    h.remove();
    expect(map.getLayer(fill)).toBeUndefined();
    expect(map.getLayer(line)).toBeUndefined();
    expect(map.getLayer(circle)).toBeUndefined();
    expect(map.getSource('f1')).toBeUndefined();
    // All 12 hover bindings are released.
    expect(map.hoverBindings).toHaveLength(0);
  });

  it('publishes an empty focus-items set on remove (drops proxies from tab order)', () => {
    const map = new FakeMapLibreMap();
    const env = makeEnv();
    const h = new MapLibreFeatureHandle(map, env, featureOptions());
    h.remove();
    expect(env.publishFocusItems).toHaveBeenCalledWith('f1', []);
  });

  it('notifies env.onLastCompositeRemoved when no other composite remains on the map', () => {
    const map = new FakeMapLibreMap();
    const env = makeEnv();
    const h = new MapLibreFeatureHandle(map, env, featureOptions());
    h.remove();
    expect(env.onLastCompositeRemoved).toHaveBeenCalledTimes(1);
  });

  it('does NOT fire env.onLastCompositeRemoved while another composite is still on the map', () => {
    const map = new FakeMapLibreMap();
    const env = makeEnv();
    const a = new MapLibreFeatureHandle(map, env, featureOptions({ id: 'a' }));
    new MapLibreFeatureHandle(map, env, featureOptions({ id: 'b' }));
    a.remove();
    // Composite 'b' still present, so no "last composite" signal.
    expect(env.onLastCompositeRemoved).not.toHaveBeenCalled();
  });

  it('is safe on double-remove', () => {
    const map = new FakeMapLibreMap();
    const h = new MapLibreFeatureHandle(map, makeEnv(), featureOptions());
    h.remove();
    expect(() => h.remove()).not.toThrow();
  });
});
