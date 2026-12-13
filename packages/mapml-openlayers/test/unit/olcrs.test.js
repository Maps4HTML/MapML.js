// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { get as getOLProjection, transform } from 'ol/proj.js';
import '../../src/mapml/GlobalM.js';
import {
  getProjection,
  getTileGrid,
  registerProj4
} from '../../src/mapml/geo/crs/olcrs.js';

const M = window.M;

describe('olcrs — ol/proj + TileGrid derived from M tables', () => {
  it('registers the custom proj4 defs into ol/proj', () => {
    registerProj4();
    expect(getOLProjection('EPSG:3978')).toBeTruthy(); // CBMTILE
    expect(getOLProjection('EPSG:5936')).toBeTruthy(); // APSTILE
  });

  it('bridges each M projection to an OL projection with MapML extent', () => {
    for (const name of ['WGS84', 'CBMTILE', 'APSTILE', 'OSMTILE']) {
      const proj = getProjection(M[name]);
      const b = M[name].options.bounds;
      expect(proj.getCode()).toBe(M[name].code);
      expect(proj.getExtent()).toEqual([b.min.x, b.min.y, b.max.x, b.max.y]);
    }
  });

  it('marks OSMTILE and WGS84 global, CBMTILE/APSTILE not', () => {
    expect(getProjection(M.OSMTILE).isGlobal()).toBe(true);
    expect(getProjection(M.WGS84).isGlobal()).toBe(true);
    expect(getProjection(M.CBMTILE).isGlobal()).toBe(false);
    expect(getProjection(M.APSTILE).isGlobal()).toBe(false);
  });

  it('uses degrees for WGS84 and metres for the projected CRS', () => {
    expect(getProjection(M.WGS84).getUnits()).toBe('degrees');
    expect(getProjection(M.OSMTILE).getUnits()).toBe('m');
  });

  it('builds a TileGrid from the M origin + resolutions', () => {
    const tg = getTileGrid(M.CBMTILE);
    expect(tg.getOrigin(0)).toEqual(M.CBMTILE.options.origin);
    expect(tg.getResolutions()).toEqual(M.CBMTILE.options.resolutions);
    expect(tg.getTileSize(0)).toBe(256);
  });

  it('enables cross-CRS transforms (LCC origin maps to 0,0)', () => {
    registerProj4();
    // CBMTILE is LCC with lat_0=49, lon_0=-95 → that point projects to (0,0).
    const [x, y] = transform([-95, 49], 'EPSG:4326', 'EPSG:3978');
    expect(x).toBeCloseTo(0, 3);
    expect(y).toBeCloseTo(0, 3);
  });

  it('caches projections and tile grids by code', () => {
    expect(getProjection(M.OSMTILE)).toBe(getProjection(M.OSMTILE));
    expect(getTileGrid(M.OSMTILE)).toBe(getTileGrid(M.OSMTILE));
  });
});
