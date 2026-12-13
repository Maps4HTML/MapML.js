// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import M from '../../src/mapml/GlobalM.js';

describe('GlobalM projections', () => {
  it('defines the four MapML CRSs', () => {
    expect(Object.keys(M)).toEqual(
      expect.arrayContaining(['WGS84', 'CBMTILE', 'APSTILE', 'OSMTILE'])
    );
  });

  it('exposes MapML constants', () => {
    expect(M.TILE_SIZE).toBe(256);
    expect(M.FALLBACK_PROJECTION).toBe('OSMTILE');
    expect(M.FALLBACK_CS).toBe('TILEMATRIX');
  });

  it('exposes M globally (window.M)', () => {
    expect(window.M).toBe(M);
  });

  describe('OSMTILE (EPSG:3857)', () => {
    const crs = () => M.OSMTILE;

    it('has 25 resolutions', () => {
      expect(crs().options.resolutions).toHaveLength(25);
    });

    it('tcrs/tilematrix maxima at zoom 0 (one 256px tile)', () => {
      expect(crs().options.crs.tcrs.horizontal.max(0)).toBe(256);
      expect(crs().options.crs.tilematrix.horizontal.max(0)).toBe(1);
    });

    it('project(0,0) is the projection origin', () => {
      const p = crs().project({ lat: 0, lng: 0 });
      expect(p.x).toBeCloseTo(0, 6);
      expect(p.y).toBeCloseTo(0, 6);
    });

    it('unproject of the SW bounds corner ~= (-180, -85.05)', () => {
      const ll = crs().unproject(crs().options.bounds.min);
      expect(ll.lng).toBeCloseTo(-180, 4);
      expect(ll.lat).toBeCloseTo(-85.0511, 3);
    });

    it('gcrs longitude range derives from unproject', () => {
      expect(crs().options.crs.gcrs.horizontal.min).toBeCloseTo(-180, 4);
      expect(crs().options.crs.gcrs.horizontal.max).toBeCloseTo(180, 4);
    });

    // Ties project + resolutions-based scale + origin transformation together:
    // lat/lng (0,0) must land at the center pixel (128,128) of the zoom-0 world.
    it('latLngToPoint(0,0,0) is the world centre pixel', () => {
      const p = crs().latLngToPoint({ lat: 0, lng: 0 }, 0);
      expect(p.x).toBeCloseTo(128, 6);
      expect(p.y).toBeCloseTo(128, 6);
    });

    it('pointToLatLng inverts latLngToPoint', () => {
      const ll = crs().pointToLatLng(
        crs().latLngToPoint({ lat: 45, lng: -75 }, 5),
        5
      );
      expect(ll.lat).toBeCloseTo(45, 6);
      expect(ll.lng).toBeCloseTo(-75, 6);
    });
  });

  describe('WGS84 (EPSG:4326)', () => {
    it('project is the lon/lat identity', () => {
      const p = M.WGS84.project({ lat: 45, lng: -75 });
      expect(p.x).toBeCloseTo(-75, 9);
      expect(p.y).toBeCloseTo(45, 9);
    });

    it('has two 256px tiles across at zoom 0', () => {
      expect(M.WGS84.options.crs.tcrs.horizontal.max(0)).toBe(512);
      expect(M.WGS84.options.crs.tilematrix.horizontal.max(0)).toBe(2);
    });
  });

  describe('CBMTILE (EPSG:3978) and APSTILE (EPSG:5936)', () => {
    it('register with proj4 and round-trip project/unproject', () => {
      for (const crs of [M.CBMTILE, M.APSTILE]) {
        const ll = { lat: 60, lng: -95 };
        const back = crs.unproject(crs.project(ll));
        expect(back.lat).toBeCloseTo(60, 6);
        expect(back.lng).toBeCloseTo(-95, 6);
      }
    });
  });
});
