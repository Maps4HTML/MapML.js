import { describe, expect, it } from 'vitest';
import {
  pcrsBoundsToLngLatBox,
  tileMatrixRows,
  axisPairToPcrsBounds,
  axisToCS,
  axisToXY,
  csToAxes,
  formatPcrsExtent,
  gcrsCornersToPcrsBounds,
  osmtileGcrsToPcrs,
  osmtilePcrsToGcrs,
  osmtilePcrsToTcrs,
  osmtileTcrsToPcrs,
  osmtileTilematrixToPcrs,
  OSMTILE_RESOLUTIONS,
  OSMTILE_TILE_SIZE,
  projectionMaxZoom,
  projectionPcrsBounds,
  unionPcrsBounds
} from './crs';

const HALF_C = 20037508.342789244;

describe('axisToCS', () => {
  it('classifies each axis by coordinate system', () => {
    expect(axisToCS('column')).toBe('TILEMATRIX');
    expect(axisToCS('row')).toBe('TILEMATRIX');
    expect(axisToCS('easting')).toBe('PCRS');
    expect(axisToCS('northing')).toBe('PCRS');
    expect(axisToCS('longitude')).toBe('GCRS');
    expect(axisToCS('latitude')).toBe('GCRS');
    expect(axisToCS('x')).toBe('TCRS');
    expect(axisToCS('y')).toBe('TCRS');
  });
  it('is case-insensitive', () => {
    expect(axisToCS('LATITUDE')).toBe('GCRS');
    expect(axisToCS('Column')).toBe('TILEMATRIX');
  });
  it('returns null for i/j (pixel axes) and unknown', () => {
    expect(axisToCS('i')).toBeNull();
    expect(axisToCS('j')).toBeNull();
    expect(axisToCS('bogus')).toBeNull();
    expect(axisToCS('')).toBeNull();
  });
});

describe('csToAxes', () => {
  it('returns the horizontal then vertical axis for each CS', () => {
    expect(csToAxes('TILEMATRIX')).toEqual(['column', 'row']);
    expect(csToAxes('PCRS')).toEqual(['easting', 'northing']);
    expect(csToAxes('GCRS')).toEqual(['longitude', 'latitude']);
    expect(csToAxes('TCRS')).toEqual(['x', 'y']);
  });
});

describe('axisToXY', () => {
  it('returns "x" or "y" for horizontal/vertical axes', () => {
    expect(axisToXY('column')).toBe('x');
    expect(axisToXY('easting')).toBe('x');
    expect(axisToXY('longitude')).toBe('x');
    expect(axisToXY('x')).toBe('x');
    expect(axisToXY('row')).toBe('y');
    expect(axisToXY('northing')).toBe('y');
    expect(axisToXY('latitude')).toBe('y');
    expect(axisToXY('y')).toBe('y');
  });
  it('returns null for pixel and unknown axes', () => {
    expect(axisToXY('i')).toBeNull();
    expect(axisToXY('j')).toBeNull();
    expect(axisToXY('bogus')).toBeNull();
  });
});

describe('OSMTILE GCRS \u2194 PCRS', () => {
  it('round-trips (0, 0)', () => {
    const [x, y] = osmtileGcrsToPcrs(0, 0);
    expect(x).toBeCloseTo(0, 6);
    expect(y).toBeCloseTo(0, 6);
    const [lon, lat] = osmtilePcrsToGcrs(0, 0);
    expect(lon).toBeCloseTo(0, 6);
    expect(lat).toBeCloseTo(0, 6);
  });
  it('projects the anti-meridian to \u00b1HALF_C', () => {
    const [xE] = osmtileGcrsToPcrs(180, 0);
    const [xW] = osmtileGcrsToPcrs(-180, 0);
    expect(xE).toBeCloseTo(HALF_C, 3);
    expect(xW).toBeCloseTo(-HALF_C, 3);
  });
  it('round-trips a mid-latitude sample within 1e-9\u00b0', () => {
    const [x, y] = osmtileGcrsToPcrs(-75, 45);
    const [lon, lat] = osmtilePcrsToGcrs(x, y);
    expect(lon).toBeCloseTo(-75, 9);
    expect(lat).toBeCloseTo(45, 9);
  });
  it('clamps latitude beyond the WM valid range instead of returning Infinity', () => {
    const [, yNorth] = osmtileGcrsToPcrs(0, 90);
    const [, ySouth] = osmtileGcrsToPcrs(0, -90);
    expect(Number.isFinite(yNorth)).toBe(true);
    expect(Number.isFinite(ySouth)).toBe(true);
    expect(yNorth).toBeCloseTo(HALF_C, 3);
    expect(ySouth).toBeCloseTo(-HALF_C, 3);
  });
});

describe('OSMTILE PCRS \u2192 TCRS', () => {
  it('maps the whole-world corners to (0,0) / (256,256) at zoom 0', () => {
    const tl = osmtilePcrsToTcrs(-HALF_C, HALF_C, 0);
    expect(tl.horizontal).toBeCloseTo(0, 6);
    expect(tl.vertical).toBeCloseTo(0, 6);
    const br = osmtilePcrsToTcrs(HALF_C, -HALF_C, 0);
    expect(br.horizontal).toBeCloseTo(256, 6);
    expect(br.vertical).toBeCloseTo(256, 6);
  });
  it('doubles each dimension per zoom step (matches Leaflet scale)', () => {
    const br1 = osmtilePcrsToTcrs(HALF_C, -HALF_C, 1);
    expect(br1.horizontal).toBeCloseTo(512, 6);
    expect(br1.vertical).toBeCloseTo(512, 6);
    const br2 = osmtilePcrsToTcrs(HALF_C, -HALF_C, 2);
    expect(br2.horizontal).toBeCloseTo(1024, 6);
    expect(br2.vertical).toBeCloseTo(1024, 6);
  });
});

describe('OSMTILE TILEMATRIX / TCRS \u2192 PCRS', () => {
  it('places tile (0, 0) at zoom 0 at the top-left of the world in PCRS', () => {
    const [x, y] = osmtileTilematrixToPcrs(0, 0, 0);
    expect(x).toBeCloseTo(-HALF_C, 6);
    expect(y).toBeCloseTo(HALF_C, 6);
  });
  it('places tile (1, 1) at zoom 1 at the origin in PCRS', () => {
    const [x, y] = osmtileTilematrixToPcrs(1, 1, 1);
    expect(x).toBeCloseTo(0, 6);
    expect(y).toBeCloseTo(0, 6);
  });
  it('TCRS \u2192 PCRS is TILEMATRIX scaled by tile size', () => {
    const [xTm, yTm] = osmtileTilematrixToPcrs(0.5, 0.5, 2);
    const [xTc, yTc] = osmtileTcrsToPcrs(
      0.5 * OSMTILE_TILE_SIZE,
      0.5 * OSMTILE_TILE_SIZE,
      2
    );
    expect(xTc).toBeCloseTo(xTm, 9);
    expect(yTc).toBeCloseTo(yTm, 9);
  });
});

describe('axisPairToPcrsBounds', () => {
  it('passes a PCRS pair through, normalised', () => {
    expect(
      axisPairToPcrsBounds(
        { cs: 'PCRS', hMin: -HALF_C, hMax: HALF_C, vMin: -HALF_C, vMax: HALF_C },
        'OSMTILE',
        0
      )
    ).toEqual({
      min: [-HALF_C, -HALF_C],
      max: [HALF_C, HALF_C]
    });
  });

  it('projects a GCRS pair to PCRS', () => {
    const out = axisPairToPcrsBounds(
      { cs: 'GCRS', hMin: -180, hMax: 180, vMin: -85.05112878, vMax: 85.05112878 },
      'OSMTILE',
      0
    );
    expect(out).not.toBeNull();
    expect(out!.min[0]).toBeCloseTo(-HALF_C, 3);
    expect(out!.min[1]).toBeCloseTo(-HALF_C, 3);
    expect(out!.max[0]).toBeCloseTo(HALF_C, 3);
    expect(out!.max[1]).toBeCloseTo(HALF_C, 3);
  });

  it('projects a TILEMATRIX pair (whole world at z=0) to whole PCRS', () => {
    const out = axisPairToPcrsBounds(
      { cs: 'TILEMATRIX', hMin: 0, hMax: 1, vMin: 0, vMax: 1 },
      'OSMTILE',
      0
    );
    expect(out).not.toBeNull();
    expect(out!.min[0]).toBeCloseTo(-HALF_C, 6);
    expect(out!.min[1]).toBeCloseTo(-HALF_C, 6);
    expect(out!.max[0]).toBeCloseTo(HALF_C, 6);
    expect(out!.max[1]).toBeCloseTo(HALF_C, 6);
  });

  it('returns null for an unknown projection', () => {
    expect(
      axisPairToPcrsBounds(
        { cs: 'GCRS', hMin: 0, hMax: 1, vMin: 0, vMax: 1 },
        'NOT-A-PROJECTION',
        0
      )
    ).toBeNull();
  });

  it('treats GLOBE as OSMTILE (same tiles, same bounds)', () => {
    const pair = { cs: 'GCRS' as const, hMin: 0, hMax: 1, vMin: 0, vMax: 1 };
    expect(axisPairToPcrsBounds(pair, 'GLOBE', 0)).toEqual(
      axisPairToPcrsBounds(pair, 'OSMTILE', 0)
    );
  });
});

describe('projectionPcrsBounds / projectionMaxZoom', () => {
  it('OSMTILE spans \u00b1HALF_C on both axes', () => {
    expect(projectionPcrsBounds('OSMTILE')).toEqual({
      min: [-HALF_C, -HALF_C],
      max: [HALF_C, HALF_C]
    });
  });
  it('OSMTILE max zoom is 24 (resolutions.length - 1)', () => {
    expect(projectionMaxZoom('OSMTILE')).toBe(24);
    expect(OSMTILE_RESOLUTIONS).toHaveLength(25);
  });
});

describe('gcrsCornersToPcrsBounds', () => {
  it('projects [SW, NE] GCRS \u2192 normalised PCRS min/max', () => {
    const pb = gcrsCornersToPcrsBounds([-75, 45], [-70, 50]);
    // sanity: min.x < max.x, min.y < max.y
    expect(pb.min[0]).toBeLessThan(pb.max[0]);
    expect(pb.min[1]).toBeLessThan(pb.max[1]);
    // check that forward+inverse yields the input corners
    const [swLon, swLat] = osmtilePcrsToGcrs(pb.min[0], pb.min[1]);
    const [neLon, neLat] = osmtilePcrsToGcrs(pb.max[0], pb.max[1]);
    expect(swLon).toBeCloseTo(-75, 9);
    expect(swLat).toBeCloseTo(45, 9);
    expect(neLon).toBeCloseTo(-70, 9);
    expect(neLat).toBeCloseTo(50, 9);
  });
});

describe('unionPcrsBounds', () => {
  it('extends the box to enclose both inputs', () => {
    expect(
      unionPcrsBounds(
        { min: [0, 0], max: [10, 10] },
        { min: [-5, 5], max: [8, 20] }
      )
    ).toEqual({ min: [-5, 0], max: [10, 20] });
  });
});

describe('formatPcrsExtent \u2014 MapML.js envelope shape', () => {
  it('emits topLeft/bottomRight with tcrs, tilematrix, gcrs, pcrs, zoom, projection', () => {
    const ext = formatPcrsExtent(
      { min: [-HALF_C, -HALF_C], max: [HALF_C, HALF_C] },
      'OSMTILE',
      { minZoom: 0, maxZoom: 24 }
    );

    // projection is the field, not a getter
    expect(ext.projection).toBe('OSMTILE');
    // zoom matches MapML.js field names (`minZoom`, `maxZoom`)
    expect(ext.zoom).toEqual({ minZoom: 0, maxZoom: 24 });

    // whole-world PCRS: topLeft = (west, north) = (-HALF_C, +HALF_C);
    // bottomRight = (east, south) = (+HALF_C, -HALF_C)
    expect(ext.topLeft.pcrs.horizontal).toBeCloseTo(-HALF_C, 3);
    expect(ext.topLeft.pcrs.vertical).toBeCloseTo(HALF_C, 3);
    expect(ext.bottomRight.pcrs.horizontal).toBeCloseTo(HALF_C, 3);
    expect(ext.bottomRight.pcrs.vertical).toBeCloseTo(-HALF_C, 3);

    // GCRS single-point per corner (not an array), degrees
    expect(ext.topLeft.gcrs.horizontal).toBeCloseTo(-180, 6);
    expect(ext.topLeft.gcrs.vertical).toBeCloseTo(85.05112878, 6);
    expect(ext.bottomRight.gcrs.horizontal).toBeCloseTo(180, 6);
    expect(ext.bottomRight.gcrs.vertical).toBeCloseTo(-85.05112878, 6);

    // 25 tcrs/tilematrix entries for OSMTILE
    expect(ext.topLeft.tcrs).toHaveLength(25);
    expect(ext.topLeft.tilematrix).toHaveLength(25);
    expect(ext.bottomRight.tcrs).toHaveLength(25);

    // At zoom 0 the whole world maps to a single 256x256 tile
    expect(ext.topLeft.tcrs[0]).toEqual({ horizontal: 0, vertical: 0 });
    expect(ext.bottomRight.tcrs[0]!.horizontal).toBeCloseTo(256, 6);
    expect(ext.bottomRight.tcrs[0]!.vertical).toBeCloseTo(256, 6);
    expect(ext.topLeft.tilematrix[0]).toEqual({ horizontal: 0, vertical: 0 });
    expect(ext.bottomRight.tilematrix[0]!.horizontal).toBeCloseTo(1, 6);
    expect(ext.bottomRight.tilematrix[0]!.vertical).toBeCloseTo(1, 6);
    // At zoom 1 the whole world spans 512 pixels / 2 tiles per axis
    expect(ext.bottomRight.tcrs[1]!.horizontal).toBeCloseTo(512, 6);
    expect(ext.bottomRight.tilematrix[1]!.horizontal).toBeCloseTo(2, 6);
  });
});

describe('tileMatrixRows', () => {
  it('is 2^zoom for the quad-tree CRSs (WGS84 is twice as wide)', () => {
    for (const p of ['OSMTILE', 'WGS84', 'APSTILE']) {
      expect(tileMatrixRows(p, 0)).toBe(1);
      expect(tileMatrixRows(p, 3)).toBe(8);
    }
  });
});

describe('pcrsBoundsToLngLatBox', () => {
  it('is the box itself in WGS84', () => {
    const box = pcrsBoundsToLngLatBox('WGS84', { min: [-10, -20], max: [30, 40] });
    [-10, -20, 30, 40].forEach((v, i) => expect(box[i]).toBeCloseTo(v, 9));
  });

  it('goes right round and to the pole when the box contains the pole (APSTILE)', () => {
    const box = pcrsBoundsToLngLatBox('APSTILE', {
      min: [1000000, 1000000],
      max: [3000000, 3000000]
    });
    expect(box[0]).toBe(-180);
    expect(box[2]).toBe(180);
    expect(box[3]).toBe(90);
    expect(box[1]).toBeGreaterThan(60);
  });
});
