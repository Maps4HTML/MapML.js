import { describe, expect, it } from 'vitest';
import {
  flatToGlobeZoom,
  globeToFlatZoom,
  isWholeMapmlLevel,
  mapLibreResolution,
  mapLibreZoomSnap,
  quadGrid,
  snapMapLibreZoom,
  tileZoomOffset,
  toMapLibreZoom,
  toMapmlZoom,
  wholeMapmlZoom
} from './zoomScale';
import { defineCustomTiledCrs, tiledCrs } from './projections';


describe('quadGrid', () => {
  it('OSMTILE, APSTILE: one MapML zoom-0 tile is MapLibre tile 0/0/0', () => {
    for (const p of ['OSMTILE', 'APSTILE']) {
      const g = quadGrid(p);
      expect(g.native).toBe(true);
      expect(g.k).toBe(0);
      expect(g.zoomOffset).toBe(-1);
      expect(g.extentAtZoom0).toBeCloseTo(256 * tiledCrs(p).resolutions[0]!, 3);
    }
  });

  it('WGS84: zoom 0 is two tiles wide, so the quad grid starts a level above', () => {
    const g = quadGrid('WGS84');
    expect(g).toMatchObject({ native: true, k: 1, zoomOffset: 0, extentAtZoom0: 360 });
    expect(g.origin).toEqual([-180, 90]);
  });

  it('CBMTILE: not a power-of-two pyramid; the square covers the CRS bounds', () => {
    const g = quadGrid('CBMTILE');
    const crs = tiledCrs('CBMTILE');
    expect(g.native).toBe(false);
    expect(g.origin).toEqual([-34655800, 39310000]);
    expect(g.extentAtZoom0).toBeGreaterThanOrEqual(crs.bounds.max[1] - crs.bounds.min[1]);
  });

  it('a TCRS whose bounds reach past its origin: the square starts at their top-left', () => {
    // mapml-test mapml-viewer/customTCRS.html's "basic": origin [0, 0]
    // inside its bounds, so its tiles have negative columns and rows.
    const p = defineCustomTiledCrs(
      JSON.stringify({
        projection: 'QUADGRIDOFFSET',
        proj4string: '+proj=utm +zone=33 +ellps=GRS80 +units=m +no_defs',
        resolutions: [8192, 4096, 2048, 1024],
        origin: [0, 0],
        bounds: [[-34655800, -39000000], [10000000, 39310000]]
      })
    );
    const g = quadGrid(p);
    expect(g.origin).toEqual([-34655800, 39310000]);
    // 78310000 m tall: 2^6 zoom-0 tiles of 256 · 8192 m.
    expect(g).toMatchObject({ pyramid: true, native: false, k: 6, zoomOffset: 5 });
    expect(tileZoomOffset(p)).toBeNull();
    expect(toMapLibreZoom(p, 2)).toBe(7);
    expect(mapLibreZoomSnap(p)).toBe(1);
  });

  it('GLOBE is OSMTILE', () => {
    expect(quadGrid('GLOBE')).toBe(quadGrid('OSMTILE'));
  });
});

describe('toMapLibreZoom / toMapmlZoom', () => {
  it('shows each MapML level at its own resolution, in every CRS', () => {
    for (const p of ['OSMTILE', 'WGS84', 'CBMTILE', 'APSTILE']) {
      const res = tiledCrs(p).resolutions;
      for (const z of [0, 3, 7]) {
        expect(mapLibreResolution(p, toMapLibreZoom(p, z)) / res[z]!).toBeCloseTo(1, 6);
      }
    }
  });

  it('OSMTILE stays an exact integer offset', () => {
    expect(toMapLibreZoom('OSMTILE', 3)).toBe(2);
    expect(toMapmlZoom('OSMTILE', 2)).toBe(3);
  });

  it('round-trips fractional zooms, CBMTILE included', () => {
    for (const p of ['OSMTILE', 'WGS84', 'CBMTILE', 'APSTILE']) {
      for (const z of [0, 2.5, 5.25, 11]) {
        expect(toMapmlZoom(p, toMapLibreZoom(p, z))).toBeCloseTo(z, 9);
      }
    }
  });

  it('CBMTILE levels land on fractional MapLibre zooms', () => {
    expect(toMapLibreZoom('CBMTILE', 0)).toBeCloseTo(2, 9);
    expect(toMapLibreZoom('CBMTILE', 5)).toBeCloseTo(5.858, 3);
  });

  it('extrapolates past the ends of the CBMTILE table', () => {
    const m0 = toMapLibreZoom('CBMTILE', 0);
    expect(toMapmlZoom('CBMTILE', m0 - 1)).toBeCloseTo(-1, 9);
  });
});

describe('wholeMapmlZoom', () => {
  it('floors, tolerating float error just under a level', () => {
    expect(wholeMapmlZoom(1.23)).toBe(1);
    expect(wholeMapmlZoom(2.9999999998)).toBe(3);
  });
});

describe('mapLibreZoomSnap', () => {
  it('is 1 where MapML levels are whole MapLibre levels, else 0', () => {
    for (const p of ['OSMTILE', 'GLOBE', 'WGS84', 'APSTILE']) expect(mapLibreZoomSnap(p)).toBe(1);
    expect(mapLibreZoomSnap('CBMTILE')).toBe(0);
  });
});

describe('snapMapLibreZoom / isWholeMapmlLevel', () => {
  it('snaps CBMTILE onto its resolution table: nearest, up and down', () => {
    const m3 = toMapLibreZoom('CBMTILE', 3);
    const m4 = toMapLibreZoom('CBMTILE', 4);
    const nearM3 = m3 + 0.3 * (m4 - m3);
    expect(snapMapLibreZoom('CBMTILE', nearM3)).toBeCloseTo(m3, 9);
    expect(snapMapLibreZoom('CBMTILE', nearM3, 1)).toBeCloseTo(m4, 9);
    expect(snapMapLibreZoom('CBMTILE', nearM3, -1)).toBeCloseTo(m3, 9);
    expect(isWholeMapmlLevel('CBMTILE', nearM3)).toBe(false);
    expect(isWholeMapmlLevel('CBMTILE', m4)).toBe(true);
  });

  it('a zoom already on a level stays there in every direction', () => {
    for (const p of ['OSMTILE', 'WGS84', 'CBMTILE', 'APSTILE']) {
      const m = toMapLibreZoom(p, 5);
      for (const d of [-1, 0, 1]) expect(snapMapLibreZoom(p, m, d)).toBeCloseTo(m, 9);
    }
  });

  it('OSMTILE snaps to whole MapLibre zooms (MapML zoom - 1)', () => {
    expect(snapMapLibreZoom('OSMTILE', 2.4)).toBe(2);
    expect(snapMapLibreZoom('OSMTILE', 2.4, 1)).toBe(3);
    expect(isWholeMapmlLevel('OSMTILE', 0.23)).toBe(false);
  });
});

describe('tileZoomOffset', () => {
  it('is the quad grid level of MapML zoom 0, where MapML tiles are quad tiles', () => {
    expect(tileZoomOffset('OSMTILE')).toBe(0);
    expect(tileZoomOffset('APSTILE')).toBe(0);
    expect(tileZoomOffset('WGS84')).toBe(1);
    expect(tileZoomOffset('CBMTILE')).toBeNull();
  });
});

describe('globeToFlatZoom / flatToGlobeZoom', () => {
  // MapLibre's globe pans keep the globe's size: zoom − log2(cos lat).
  const panned = (m: number, from: number, to: number): number =>
    m + Math.log2(Math.cos((to * Math.PI) / 180) / Math.cos((from * Math.PI) / 180));

  it('a pan across the globe keeps the zoom below the fade', () => {
    const m = 3;
    expect(globeToFlatZoom(panned(m, 45, 55), 55)).toBeCloseTo(globeToFlatZoom(m, 45), 9);
    expect(globeToFlatZoom(m, 0)).toBe(m);
  });

  it('is MapLibre zoom from the flat map on (zoom 12)', () => {
    for (const lat of [0, 45, 70, 85]) expect(globeToFlatZoom(12.5, lat)).toBe(12.5);
  });

  it('rises with the zoom at every latitude, and inverts', () => {
    for (const lat of [0, 30, 45, 60, 70, 80, 85, 89]) {
      let last = -Infinity;
      for (let m = -2; m <= 14; m += 0.125) {
        const f = globeToFlatZoom(m, lat);
        expect(f).toBeGreaterThan(last);
        expect(flatToGlobeZoom(f, lat)).toBeCloseTo(m, 9);
        last = f;
      }
    }
  });
});
