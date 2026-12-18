/**
 * The MapML CRSs ported from MapML.js GlobalM.js, checked against
 * figures MapML.js itself produces (its e2e tests' expectations), not
 * against this module's own arithmetic.
 */
import { describe, expect, it } from 'vitest';
import { getTiledCrs, tiledCrs, MAPML_CRS_NAMES } from './projections';
import { formatPcrsExtent, gcrsToPcrs, pcrsToGcrs, pcrsToTcrs, tilematrixToPcrs } from './crs';

describe('the MapML CRS registry', () => {
  it('defines OSMTILE, WGS84, CBMTILE and APSTILE', () => {
    for (const name of MAPML_CRS_NAMES) expect(getTiledCrs(name)?.name).toBe(name);
  });

  it('resolves GLOBE to OSMTILE and is case-insensitive', () => {
    expect(getTiledCrs('GLOBE')?.name).toBe('OSMTILE');
    expect(getTiledCrs('cbmtile')?.name).toBe('CBMTILE');
  });

  it('gives undefined for an unknown name, and tiledCrs falls back to OSMTILE', () => {
    expect(getTiledCrs('NOPE')).toBeUndefined();
    expect(tiledCrs('NOPE').name).toBe('OSMTILE');
  });

  it('carries MapML.js EPSG codes and level counts', () => {
    expect(tiledCrs('OSMTILE').code).toBe('EPSG:3857');
    expect(tiledCrs('WGS84').code).toBe('EPSG:4326');
    expect(tiledCrs('CBMTILE').code).toBe('EPSG:3978');
    expect(tiledCrs('APSTILE').code).toBe('EPSG:5936');
    expect(tiledCrs('OSMTILE').resolutions).toHaveLength(25);
    expect(tiledCrs('WGS84').resolutions).toHaveLength(22);
    expect(tiledCrs('CBMTILE').resolutions).toHaveLength(26);
    expect(tiledCrs('APSTILE').resolutions).toHaveLength(20);
  });
});

describe('CBMTILE (MapML.js debugMode.test.js, centre of a zoom-0 map at 47,-92)', () => {
  // The debug panel reads tcrs 909,1030; tilematrix 3,4; tile 141,6.
  const [x, y] = gcrsToPcrs('CBMTILE', -92, 47);
  const tcrs = pcrsToTcrs('CBMTILE', x, y, 0);

  it('puts the point at the same TCRS pixel', () => {
    expect(Math.trunc(tcrs.horizontal)).toBe(909);
    expect(Math.trunc(tcrs.vertical)).toBe(1030);
  });

  it('puts it in the same tile, at the same pixel within it', () => {
    const col = Math.trunc(tcrs.horizontal / 256);
    const row = Math.trunc(tcrs.vertical / 256);
    expect([col, row]).toEqual([3, 4]);
    expect([Math.trunc(tcrs.horizontal) - col * 256, Math.trunc(tcrs.vertical) - row * 256]).toEqual(
      [141, 6]
    );
  });

  it('round-trips gcrs → pcrs → gcrs', () => {
    const [lon, lat] = pcrsToGcrs('CBMTILE', x, y);
    expect(lon).toBeCloseTo(-92, 9);
    expect(lat).toBeCloseTo(47, 9);
  });
});

describe('CBMTILE extent (MapML.js mapml-viewer.test.js, a 500x600 map at zoom 0)', () => {
  const res0 = tiledCrs('CBMTILE').resolutions[0]!;
  const left = -9373489.01871137;
  const top = 11303798.154262971;
  const extent = formatPcrsExtent(
    { min: [left, top - 600 * res0], max: [left + 500 * res0, top] },
    'CBMTILE',
    { minZoom: 0, maxZoom: 25 }
  );

  it('has one tcrs / tilematrix entry per CBMTILE level', () => {
    expect(extent.topLeft.tcrs).toHaveLength(26);
    expect(extent.topLeft.tilematrix).toHaveLength(26);
  });

  it('matches MapML.js topLeft tcrs and tilematrix at zoom 0', () => {
    expect(extent.topLeft.tcrs[0]!.horizontal).toBeCloseTo(659, 6);
    expect(extent.topLeft.tcrs[0]!.vertical).toBeCloseTo(730, 6);
    expect(extent.topLeft.tilematrix[0]!.horizontal).toBeCloseTo(2.57421875, 9);
    expect(extent.topLeft.tilematrix[0]!.vertical).toBeCloseTo(2.8515625, 9);
  });

  it('matches MapML.js topLeft gcrs (south-west longitude, north-east latitude)', () => {
    expect(extent.topLeft.gcrs.horizontal).toBeCloseTo(-128.07848522325827, 6);
    expect(extent.topLeft.gcrs.vertical).toBeCloseTo(-3.3883427348651636, 6);
  });

  it('matches MapML.js viewerContextMenu.test.js rounded pcrs corners', () => {
    expect(Math.round(extent.bottomRight.pcrs.horizontal)).toBe(9808841);
    expect(Math.round(extent.bottomRight.pcrs.vertical)).toBe(-11714998);
  });

  it('matches MapML.js after the map moved (tcrs 771.448…, 753.862…)', () => {
    const t = pcrsToTcrs('CBMTILE', -5059449.140631609, 10388337.990009308, 0);
    expect(t.horizontal).toBeCloseTo(771.4482758620691, 6);
    expect(t.vertical).toBeCloseTo(753.8620689655173, 6);
  });
});

describe('APSTILE (polar stereographic, one tile at zoom 0)', () => {
  it('puts the North Pole in the middle of the zoom-0 tile', () => {
    const [x, y] = gcrsToPcrs('APSTILE', 0, 90);
    const t = pcrsToTcrs('APSTILE', x, y, 0);
    expect(t.horizontal).toBeCloseTo(128, 6);
    expect(t.vertical).toBeCloseTo(128, 6);
  });

  it('has a 1x1 tile matrix at zoom 0 that doubles each level', () => {
    const tm = tiledCrs('APSTILE').crs.tilematrix;
    expect([tm.horizontal.max(0), tm.vertical.max(0)]).toEqual([1, 1]);
    expect([tm.horizontal.max(3), tm.vertical.max(3)]).toEqual([8, 8]);
  });

  it('declares the EPSG area of use for its gcrs axes', () => {
    const g = tiledCrs('APSTILE').crs.gcrs;
    expect([g.vertical.min, g.vertical.max]).toEqual([60, 90]);
  });
});

describe('WGS84', () => {
  it('is 2x1 tiles at zoom 0, with easting/northing PCRS axes', () => {
    const c = tiledCrs('WGS84').crs;
    expect([c.tilematrix.horizontal.max(0), c.tilematrix.vertical.max(0)]).toEqual([2, 1]);
    expect([c.pcrs.horizontal.name, c.pcrs.vertical.name]).toEqual(['easting', 'northing']);
  });

  it('projects degrees to themselves', () => {
    expect(gcrsToPcrs('WGS84', 12.5, -33.25)).toEqual([12.5, -33.25]);
  });

  it('puts tile 1/0 of zoom 0 at the prime meridian, north pole edge', () => {
    const [x, y] = tilematrixToPcrs('WGS84', 1, 0, 0);
    expect(x).toBeCloseTo(0, 9);
    expect(y).toBeCloseTo(90, 9);
  });
});

describe('Proj4Leaflet scale / zoom', () => {
  const cbmt = tiledCrs('CBMTILE');

  it('scale is 1 / resolution at whole levels', () => {
    expect(cbmt.scale(3)).toBe(1 / cbmt.resolutions[3]!);
  });

  it('interpolates fractional zooms linearly in scale, and zoom inverts it', () => {
    const s = cbmt.scale(2.5);
    expect(s).toBeCloseTo((cbmt.scale(2) + cbmt.scale(3)) / 2, 15);
    expect(cbmt.zoom(s)).toBeCloseTo(2.5, 12);
  });

  it('zoom is ±Infinity outside the table', () => {
    expect(cbmt.zoom(cbmt.scale(0) / 2)).toBe(-Infinity);
    expect(cbmt.zoom(cbmt.scale(25) * 2)).toBe(Infinity);
  });
});

describe('OSMTILE keeps the closed-form Web Mercator', () => {
  it('scale is 256 * 2^zoom, as Leaflet CRS.EPSG3857', () => {
    expect(tiledCrs('OSMTILE').scale(3)).toBe(2048);
  });

  it('crs functions agree with the OSMTILE CRS object', () => {
    const [x, y] = gcrsToPcrs('OSMTILE', -75.7, 45.4);
    expect(tiledCrs('OSMTILE').project(-75.7, 45.4)).toEqual([x, y]);
  });
});
