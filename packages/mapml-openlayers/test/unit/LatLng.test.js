import { describe, expect, it } from 'vitest';
import { LatLng, toLatLng } from '../../src/mapml/geo/LatLng.js';

describe('LatLng', () => {
  it('stores lat/lng/alt', () => {
    const ll = new LatLng(45, -75, 100);
    expect(ll.lat).toBe(45);
    expect(ll.lng).toBe(-75);
    expect(ll.alt).toBe(100);
  });

  it('throws on NaN coordinates', () => {
    expect(() => new LatLng(NaN, 0)).toThrow(/Invalid LatLng/);
  });

  it('equals within a small margin', () => {
    expect(new LatLng(1, 2).equals([1, 2])).toBe(true);
    expect(new LatLng(1, 2).equals([1.1, 2])).toBe(false);
  });

  it('wrap() normalizes longitude into [-180, 180]', () => {
    expect(new LatLng(0, 200).wrap().lng).toBe(-160);
    expect(new LatLng(0, -200).wrap().lng).toBe(160);
    expect(new LatLng(0, 180).wrap().lng).toBe(180);
  });

  it('distanceTo returns meters via spherical law of cosines', () => {
    // ~1 degree of latitude near the equator ~= 111.19 km
    const d = new LatLng(0, 0).distanceTo([1, 0]);
    expect(d).toBeCloseTo(111194.9, 0);
  });

  describe('toLatLng factory', () => {
    it('passes through instances', () => {
      const ll = new LatLng(1, 2);
      expect(toLatLng(ll)).toBe(ll);
    });
    it('accepts [lat, lng] arrays', () => {
      expect(toLatLng([3, 4]).equals(new LatLng(3, 4))).toBe(true);
    });
    it('accepts {lat, lng} and {lat, lon} objects', () => {
      expect(toLatLng({ lat: 3, lng: 4 }).equals([3, 4])).toBe(true);
      expect(toLatLng({ lat: 3, lon: 4 }).equals([3, 4])).toBe(true);
    });
  });
});
