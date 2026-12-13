import { describe, expect, it } from 'vitest';

import {
  parseCoordinatesText,
  parseGeometryCS,
  shapesFromGeometry,
  shapesToGeoJson,
  shapesToPcrsBounds,
  pointBoundsToTileBounds
} from './feature';

/**
 * Unit coverage for the `<map-feature>` parsing/CRS helpers.
 *
 * Vitest runs under the Node environment (no `DOMParser`), so
 * `shapesFromGeometry` is exercised via a hand-rolled minimal DOM
 * shape that satisfies the methods the parser touches (`children`,
 * `tagName`, `querySelectorAll('map-coordinates')`, `textContent`,
 * `getAttribute`). This keeps the pure-function suite in `node` mode
 * without pulling in `jsdom`; the full DOM path is exercised by the
 * Playwright e2e specs.
 */

interface MockCoordEl {
  tagName: string;
  textContent: string;
}

interface MockShapeEl {
  tagName: string;
  querySelectorAll(sel: string): MockCoordEl[];
  /** Only used by the `<map-multipolygon>` branch (direct-child iteration). */
  children?: MockPolygonChildEl[];
}

interface MockPolygonChildEl {
  tagName: string;
  querySelectorAll(sel: string): MockCoordEl[];
}

interface MockGeometryEl {
  children: MockShapeEl[];
  getAttribute?(name: string): string | null;
}

function coord(text: string): MockCoordEl {
  return { tagName: 'MAP-COORDINATES', textContent: text };
}

function shape(tag: string, coords: string[]): MockShapeEl {
  const els = coords.map(coord);
  return {
    tagName: tag.toUpperCase(),
    querySelectorAll: (sel: string): MockCoordEl[] => (sel === 'map-coordinates' ? els : [])
  };
}

/**
 * Build a `<map-multipolygon>` mock. Each entry in `polygons` is the
 * list of `<map-coordinates>` textContents for one child `<map-polygon>`
 * (v1 emits a single ring per polygon; holes deferred).
 */
function multiPolygonShape(polygons: string[][]): MockShapeEl {
  const children: MockPolygonChildEl[] = polygons.map((polyCoords) => {
    const els = polyCoords.map(coord);
    return {
      tagName: 'MAP-POLYGON',
      querySelectorAll: (sel: string): MockCoordEl[] =>
        sel === 'map-coordinates' ? els : []
    };
  });
  return {
    tagName: 'MAP-MULTIPOLYGON',
    children,
    // The multipolygon branch drives children iteration, but keep a
    // permissive querySelectorAll in case something upstream calls it.
    querySelectorAll: (): MockCoordEl[] => []
  };
}

function geometry(shapes: MockShapeEl[]): Element {
  const mock: MockGeometryEl = { children: shapes };
  return mock as unknown as Element;
}

describe('parseCoordinatesText', () => {
  it('splits whitespace-separated pairs', () => {
    expect(parseCoordinatesText('-75 45 -74 46')).toEqual([-75, 45, -74, 46]);
  });

  it('handles inline markup, commas, and mixed whitespace', () => {
    expect(
      parseCoordinatesText(' -75,45\n -74\t46 <map-span>ignored</map-span> -73 47 ')
    ).toEqual([-75, 45, -74, 46, -73, 47]);
  });

  it('filters non-finite values', () => {
    expect(parseCoordinatesText('1 2 foo 3 4')).toEqual([1, 2, 3, 4]);
  });
});

describe('parseGeometryCS', () => {
  it('accepts gcrs and pcrs case-insensitively', () => {
    expect(parseGeometryCS('gcrs')).toBe('gcrs');
    expect(parseGeometryCS(' GCRS ')).toBe('gcrs');
    expect(parseGeometryCS('PCRS')).toBe('pcrs');
  });

  it('returns null for unsupported / unknown values', () => {
    expect(parseGeometryCS('tcrs')).toBeNull();
    expect(parseGeometryCS('tilematrix')).toBeNull();
    expect(parseGeometryCS(null)).toBeNull();
    expect(parseGeometryCS('')).toBeNull();
  });
});

describe('shapesFromGeometry', () => {
  it('parses a single map-point', () => {
    const g = geometry([shape('map-point', ['-75 45'])]);
    expect(shapesFromGeometry(g)).toEqual([
      { kind: 'Point', coordinates: [-75, 45] }
    ]);
  });

  it('parses a map-linestring', () => {
    const g = geometry([shape('map-linestring', ['-75 45 -74 46 -73 47'])]);
    expect(shapesFromGeometry(g)).toEqual([
      {
        kind: 'LineString',
        coordinates: [
          [-75, 45],
          [-74, 46],
          [-73, 47]
        ]
      }
    ]);
  });

  it('parses a map-polygon and closes the ring', () => {
    const g = geometry([shape('map-polygon', ['0 0 10 0 10 10 0 10'])]);
    const shapes = shapesFromGeometry(g);
    expect(shapes).toHaveLength(1);
    expect(shapes[0]!.kind).toBe('Polygon');
    expect((shapes[0] as { coordinates: [number, number][][] }).coordinates).toEqual([
      [
        [0, 0],
        [10, 0],
        [10, 10],
        [0, 10],
        [0, 0]
      ]
    ]);
  });

  it('keeps an already-closed polygon ring unchanged', () => {
    const g = geometry([shape('map-polygon', ['0 0 10 0 10 10 0 10 0 0'])]);
    const shapes = shapesFromGeometry(g);
    expect((shapes[0] as { coordinates: [number, number][][] }).coordinates[0]).toHaveLength(5);
  });

  it('parses a map-polygon with a hole (second <map-coordinates> becomes an inner ring)', () => {
    const g = geometry([
      shape('map-polygon', [
        '0 0 10 0 10 10 0 10',
        '2 2 8 2 8 8 2 8'
      ])
    ]);
    const shapes = shapesFromGeometry(g);
    expect(shapes).toHaveLength(1);
    expect(shapes[0]!.kind).toBe('Polygon');
    const rings = (shapes[0] as { coordinates: [number, number][][] }).coordinates;
    expect(rings).toHaveLength(2);
    expect(rings[0]).toEqual([
      [0, 0],
      [10, 0],
      [10, 10],
      [0, 10],
      [0, 0]
    ]);
    expect(rings[1]).toEqual([
      [2, 2],
      [8, 2],
      [8, 8],
      [2, 8],
      [2, 2]
    ]);
  });

  it('skips degenerate <map-coordinates> rings and keeps the valid ones', () => {
    const g = geometry([
      shape('map-polygon', [
        '0 0 10 0 10 10 0 10',
        '5 5', // degenerate: fewer than 3 pairs
        '3 3 4 3 4 4 3 4'
      ])
    ]);
    const shapes = shapesFromGeometry(g);
    const rings = (shapes[0] as { coordinates: [number, number][][] }).coordinates;
    expect(rings).toHaveLength(2);
    expect(rings[1]![0]).toEqual([3, 3]);
  });

  it('yields multiple shapes when siblings are present', () => {
    const g = geometry([
      shape('map-point', ['0 0']),
      shape('map-linestring', ['1 1 2 2'])
    ]);
    expect(shapesFromGeometry(g)).toEqual([
      { kind: 'Point', coordinates: [0, 0] },
      { kind: 'LineString', coordinates: [[1, 1], [2, 2]] }
    ]);
  });

  it('ignores unsupported geometry element names', () => {
    // `<map-circle>` isn't a real MapML shape element; skipped silently
    // (matches MapML.js's forgiving `_convertMarkup` pass, which only
    // recognises the primitive shapes plus the `<map-a>` / `<map-span>`
    // / `<map-geometrycollection>` wrappers).
    const g = geometry([shape('map-circle', ['0 0 1 1'])]);
    expect(shapesFromGeometry(g)).toEqual([]);
  });

  it('rejects a linestring with fewer than 2 pairs', () => {
    const g = geometry([shape('map-linestring', ['0 0'])]);
    expect(shapesFromGeometry(g)).toEqual([]);
  });
});

describe('shapesToGeoJson', () => {
  it('passes GCRS coordinates through unchanged', () => {
    const features = shapesToGeoJson(
      [{ kind: 'Point', coordinates: [-75, 45] }],
      'gcrs',
      'OSMTILE'
    );
    expect(features).toEqual([
      {
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [-75, 45] },
        properties: {}
      }
    ]);
  });

  it('reprojects PCRS to GCRS via osmtile', () => {
    // OSMTILE origin (0, 0) in meters is (0deg, 0deg).
    const features = shapesToGeoJson(
      [{ kind: 'Point', coordinates: [0, 0] }],
      'pcrs',
      'OSMTILE'
    );
    const coords = (features[0]!.geometry as GeoJSON.Point).coordinates;
    expect(coords[0]).toBeCloseTo(0, 6);
    expect(coords[1]).toBeCloseTo(0, 6);
  });

  it('carries author-supplied properties through', () => {
    const features = shapesToGeoJson(
      [{ kind: 'Point', coordinates: [0, 0] }],
      'gcrs',
      'OSMTILE',
      { caption: 'Origin', min: 0, max: 24 }
    );
    expect(features[0]!.properties).toEqual({ caption: 'Origin', min: 0, max: 24 });
  });
});

describe('shapesToPcrsBounds', () => {
  it('returns null for empty input', () => {
    expect(shapesToPcrsBounds([], 'gcrs', 'OSMTILE')).toBeNull();
  });

  it('computes the min/max bbox for a linestring in PCRS input', () => {
    const b = shapesToPcrsBounds(
      [
        {
          kind: 'LineString',
          coordinates: [
            [100, 200],
            [300, 400],
            [-50, 50]
          ]
        }
      ],
      'pcrs',
      'OSMTILE'
    );
    expect(b).toEqual({ min: [-50, 50], max: [300, 400] });
  });

  it('projects GCRS to PCRS before taking min/max', () => {
    // (0,0) lat/lon reprojects to (0,0) meters, so a symmetric box
    // around the origin stays symmetric.
    const b = shapesToPcrsBounds(
      [
        {
          kind: 'Polygon',
          coordinates: [
            [
              [-1, -1],
              [1, -1],
              [1, 1],
              [-1, 1],
              [-1, -1]
            ]
          ]
        }
      ],
      'gcrs',
      'OSMTILE'
    );
    expect(b).not.toBeNull();
    expect(b!.min[0]).toBeCloseTo(-b!.max[0], 6);
    expect(b!.min[1]).toBeCloseTo(-b!.max[1], 6);
  });

  // Expected values are MapML.js's `<map-feature>.extent` for the
  // features of mapml-test's features-tiles-extents.mapml (CBMTILE).
  const ring = (pts: [number, number][]) => [
    { kind: 'Polygon' as const, coordinates: [[...pts, pts[0]!]] }
  ];

  it('scales tcrs and tilematrix by the zoom', () => {
    const tcrs = shapesToPcrsBounds(
      ring([[2771, 3106], [2946, 3113], [2954, 3210], [2815, 3192]]),
      'tcrs',
      'CBMTILE',
      0
    )!;
    expect(tcrs.min[0]).toBeCloseTo(71652673.03361274, 3);
    expect(tcrs.min[1]).toBeCloseTo(-83840558.80111761, 3);
    expect(tcrs.max[0]).toBeCloseTo(78673405.82507832, 3);
    expect(tcrs.max[1]).toBeCloseTo(-79850634.15460165, 3);
    const tilematrix = shapesToPcrsBounds(
      ring([[11, 11], [12, 11], [12, 12], [11, 12]]),
      'tilematrix',
      'CBMTILE',
      0
    )!;
    expect(tilematrix.min[0]).toBeCloseTo(73379082.73643215, 3);
    expect(tilematrix.min[1]).toBeCloseTo(-78546235.71247144, 3);
    expect(tilematrix.max[0]).toBeCloseTo(83200435.71247144, 3);
    expect(tilematrix.max[1]).toBeCloseTo(-68724882.73643215, 3);
  });

  it('projects the two corners of a gcrs box, as MapML.js, in a conic CRS', () => {
    // Alabama's lon/lat box: projecting every vertex would give a wider
    // PCRS box in CBMTILE (Lambert conformal conic).
    const b = shapesToPcrsBounds(
      ring([[-88.471115, 30.247195], [-84.889196, 30.247195], [-84.889196, 35.00118], [-88.471115, 35.00118]]),
      'gcrs',
      'CBMTILE'
    )!;
    expect(b.min[0]).toBeCloseTo(701116.2467996374, 3);
    expect(b.min[1]).toBeCloseTo(-2152280.5359893898, 3);
    expect(b.max[0]).toBeCloseTo(991498.3059199754, 3);
    expect(b.max[1]).toBeCloseTo(-1530624.7301433962, 3);
  });
});

describe('shapesFromGeometry — <map-multipoint>', () => {
  it('parses all pairs from a single <map-coordinates> child into one MultiPoint', () => {
    const g = geometry([shape('map-multipoint', ['-75 45 -74 46 -73 47'])]);
    expect(shapesFromGeometry(g)).toEqual([
      {
        kind: 'MultiPoint',
        coordinates: [
          [-75, 45],
          [-74, 46],
          [-73, 47]
        ]
      }
    ]);
  });

  it('flattens multiple <map-coordinates> children into one MultiPoint', () => {
    // Rare shape but MapML.js's path.js concatenates them, so we do too.
    const g = geometry([shape('map-multipoint', ['-75 45', '-74 46'])]);
    expect(shapesFromGeometry(g)).toEqual([
      {
        kind: 'MultiPoint',
        coordinates: [
          [-75, 45],
          [-74, 46]
        ]
      }
    ]);
  });

  it('rejects a multipoint with zero pairs', () => {
    const g = geometry([shape('map-multipoint', [''])]);
    expect(shapesFromGeometry(g)).toEqual([]);
  });

  it('renders a MultiPoint as GeoJSON, reprojecting from PCRS', () => {
    const features = shapesToGeoJson(
      [{ kind: 'MultiPoint', coordinates: [[0, 0], [0, 0]] }],
      'pcrs',
      'OSMTILE'
    );
    expect(features).toHaveLength(1);
    expect(features[0]!.geometry.type).toBe('MultiPoint');
    const coords = (features[0]!.geometry as GeoJSON.MultiPoint).coordinates;
    expect(coords).toHaveLength(2);
    expect(coords[0]![0]).toBeCloseTo(0, 6);
    expect(coords[0]![1]).toBeCloseTo(0, 6);
  });

  it('MultiPoint PCRS bounds is the min/max over all points', () => {
    const b = shapesToPcrsBounds(
      [{ kind: 'MultiPoint', coordinates: [[10, 20], [-5, 30], [40, 0]] }],
      'pcrs',
      'OSMTILE'
    );
    expect(b).toEqual({ min: [-5, 0], max: [40, 30] });
  });
});

// Ported from MapML.js map-feature.js `_memoizeExtent`: a lone <map-point>
// has no area, so its extent defaults to a tile-sized box around the point.
describe('pointBoundsToTileBounds', () => {
  it('grows a point into a tile-sized box centred on it', () => {
    const zoom = 2;
    const tile = (2 * 20037508.342789244) / Math.pow(2, zoom);
    const b = pointBoundsToTileBounds({ min: [0, 0], max: [0, 0] }, zoom);
    expect(b.max[0] - b.min[0]).toBeCloseTo(tile, 3);
    expect(b.max[1] - b.min[1]).toBeCloseTo(tile, 3);
    expect((b.min[0] + b.max[0]) / 2).toBeCloseTo(0, 6);
    expect((b.min[1] + b.max[1]) / 2).toBeCloseTo(0, 6);
  });

  it('halves the box with each zoom level', () => {
    const at = (zoom: number): number => {
      const b = pointBoundsToTileBounds({ min: [100, 200], max: [100, 200] }, zoom);
      return b.max[0] - b.min[0];
    };
    expect(at(11)).toBeCloseTo(at(10) / 2, 6);
  });
});

describe('shapesFromGeometry — <map-multilinestring>', () => {
  it('parses each <map-coordinates> child as its own line', () => {
    const g = geometry([
      shape('map-multilinestring', ['0 0 1 1 2 2', '10 10 20 20'])
    ]);
    expect(shapesFromGeometry(g)).toEqual([
      {
        kind: 'MultiLineString',
        coordinates: [
          [
            [0, 0],
            [1, 1],
            [2, 2]
          ],
          [
            [10, 10],
            [20, 20]
          ]
        ]
      }
    ]);
  });

  it('drops lines with fewer than 2 pairs and keeps the rest', () => {
    const g = geometry([
      shape('map-multilinestring', ['0 0', '10 10 20 20'])
    ]);
    const shapes = shapesFromGeometry(g);
    expect(shapes).toHaveLength(1);
    expect((shapes[0] as { coordinates: [number, number][][] }).coordinates).toEqual([
      [
        [10, 10],
        [20, 20]
      ]
    ]);
  });

  it('rejects a multilinestring with no valid lines', () => {
    const g = geometry([shape('map-multilinestring', ['0 0'])]);
    expect(shapesFromGeometry(g)).toEqual([]);
  });

  it('renders a MultiLineString as GeoJSON', () => {
    const features = shapesToGeoJson(
      [
        {
          kind: 'MultiLineString',
          coordinates: [
            [
              [0, 0],
              [1, 1]
            ],
            [
              [2, 2],
              [3, 3]
            ]
          ]
        }
      ],
      'gcrs',
      'OSMTILE'
    );
    expect(features).toEqual([
      {
        type: 'Feature',
        geometry: {
          type: 'MultiLineString',
          coordinates: [
            [
              [0, 0],
              [1, 1]
            ],
            [
              [2, 2],
              [3, 3]
            ]
          ]
        },
        properties: {}
      }
    ]);
  });

  it('MultiLineString PCRS bounds unions every vertex on every line', () => {
    const b = shapesToPcrsBounds(
      [
        {
          kind: 'MultiLineString',
          coordinates: [
            [
              [0, 0],
              [10, 10]
            ],
            [
              [-5, 20],
              [15, -3]
            ]
          ]
        }
      ],
      'pcrs',
      'OSMTILE'
    );
    expect(b).toEqual({ min: [-5, -3], max: [15, 20] });
  });
});

describe('shapesFromGeometry — <map-multipolygon>', () => {
  it('parses each <map-polygon> child as its own polygon', () => {
    const g = geometry([
      multiPolygonShape([
        ['0 0 10 0 10 10 0 10'],
        ['20 20 30 20 30 30 20 30']
      ])
    ]);
    const shapes = shapesFromGeometry(g);
    expect(shapes).toHaveLength(1);
    expect(shapes[0]!.kind).toBe('MultiPolygon');
    expect(
      (shapes[0] as { coordinates: [number, number][][][] }).coordinates
    ).toEqual([
      [
        [
          [0, 0],
          [10, 0],
          [10, 10],
          [0, 10],
          [0, 0]
        ]
      ],
      [
        [
          [20, 20],
          [30, 20],
          [30, 30],
          [20, 30],
          [20, 20]
        ]
      ]
    ]);
  });

  it('drops polygons with fewer than 3 vertex pairs and keeps the rest', () => {
    const g = geometry([
      multiPolygonShape([
        ['0 0 1 0'], // only 2 pairs — invalid
        ['20 20 30 20 30 30 20 30']
      ])
    ]);
    const shapes = shapesFromGeometry(g);
    expect(shapes).toHaveLength(1);
    expect(
      (shapes[0] as { coordinates: [number, number][][][] }).coordinates
    ).toHaveLength(1);
  });

  it('honours holes on a child <map-polygon> inside <map-multipolygon>', () => {
    // Matches the New Brunswick shape: the first polygon has an outer
    // ring plus three small hole rings; the second polygon is a plain
    // outer ring. Regression for the "misrendered multipolygon" bug.
    const g = geometry([
      multiPolygonShape([
        [
          '0 0 100 0 100 100 0 100',
          '10 10 20 10 20 20 10 20',
          '40 40 50 40 50 50 40 50',
          '70 70 80 70 80 80 70 80'
        ],
        ['200 200 210 200 210 210 200 210']
      ])
    ]);
    const shapes = shapesFromGeometry(g);
    expect(shapes).toHaveLength(1);
    const polys = (shapes[0] as { coordinates: [number, number][][][] })
      .coordinates;
    expect(polys).toHaveLength(2);
    // First polygon: 1 outer + 3 holes.
    expect(polys[0]).toHaveLength(4);
    expect(polys[0]![1]).toEqual([
      [10, 10],
      [20, 10],
      [20, 20],
      [10, 20],
      [10, 10]
    ]);
    // Second polygon: just an outer ring.
    expect(polys[1]).toHaveLength(1);
  });

  it('rejects a multipolygon with no valid polygons', () => {
    const g = geometry([multiPolygonShape([['0 0']])]);
    expect(shapesFromGeometry(g)).toEqual([]);
  });

  it('renders a MultiPolygon as GeoJSON', () => {
    const features = shapesToGeoJson(
      [
        {
          kind: 'MultiPolygon',
          coordinates: [
            [
              [
                [0, 0],
                [1, 0],
                [1, 1],
                [0, 1],
                [0, 0]
              ]
            ]
          ]
        }
      ],
      'gcrs',
      'OSMTILE'
    );
    expect(features).toHaveLength(1);
    expect(features[0]!.geometry.type).toBe('MultiPolygon');
    expect(
      (features[0]!.geometry as GeoJSON.MultiPolygon).coordinates
    ).toEqual([
      [
        [
          [0, 0],
          [1, 0],
          [1, 1],
          [0, 1],
          [0, 0]
        ]
      ]
    ]);
  });

  it('MultiPolygon PCRS bounds unions every vertex on every ring', () => {
    const b = shapesToPcrsBounds(
      [
        {
          kind: 'MultiPolygon',
          coordinates: [
            [
              [
                [0, 0],
                [10, 0],
                [10, 10],
                [0, 10],
                [0, 0]
              ]
            ],
            [
              [
                [-5, -5],
                [3, -5],
                [3, 20],
                [-5, 20],
                [-5, -5]
              ]
            ]
          ]
        }
      ],
      'pcrs',
      'OSMTILE'
    );
    expect(b).toEqual({ min: [-5, -5], max: [10, 20] });
  });
});
