import { describe, expect, it } from 'vitest';
import {
  LatLngBounds,
  toLatLngBounds
} from '../../src/mapml/geo/LatLngBounds.js';
import { LatLng } from '../../src/mapml/geo/LatLng.js';

describe('LatLngBounds', () => {
  it('derives SW/NE corners from two latlngs', () => {
    const b = new LatLngBounds([40, -75], [45, -70]);
    expect(b.getSouth()).toBe(40);
    expect(b.getWest()).toBe(-75);
    expect(b.getNorth()).toBe(45);
    expect(b.getEast()).toBe(-70);
  });

  it('getCenter', () => {
    const b = new LatLngBounds([40, -80], [50, -60]);
    expect(b.getCenter().equals(new LatLng(45, -70))).toBe(true);
  });

  it('contains latlng and bounds', () => {
    const b = new LatLngBounds([40, -80], [50, -60]);
    expect(b.contains([45, -70])).toBe(true);
    expect(b.contains([60, -70])).toBe(false);
    expect(b.contains(new LatLngBounds([42, -78], [48, -62]))).toBe(true);
  });

  it('intersects', () => {
    const b = new LatLngBounds([40, -80], [50, -60]);
    expect(
      b.intersects([
        [45, -70],
        [55, -50]
      ])
    ).toBe(true);
    expect(
      b.intersects([
        [0, 0],
        [10, 10]
      ])
    ).toBe(false);
  });

  it('toBBoxString is west,south,east,north', () => {
    const b = new LatLngBounds([40, -80], [50, -60]);
    expect(b.toBBoxString()).toBe('-80,40,-60,50');
  });

  it('toLatLngBounds factory passes through instances', () => {
    const b = new LatLngBounds([0, 0], [1, 1]);
    expect(toLatLngBounds(b)).toBe(b);
  });
});
