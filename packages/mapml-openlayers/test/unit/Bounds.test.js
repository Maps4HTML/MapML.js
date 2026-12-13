import { describe, expect, it } from 'vitest';
import { Bounds, toBounds } from '../../src/mapml/geometry/Bounds.js';
import { Point } from '../../src/mapml/geometry/Point.js';

describe('Bounds', () => {
  it('derives min/max from two corners', () => {
    const b = new Bounds([50, 60], [10, 20]);
    expect(b.min.x).toBe(10);
    expect(b.min.y).toBe(20);
    expect(b.max.x).toBe(50);
    expect(b.max.y).toBe(60);
  });

  it('accepts a single array of corners', () => {
    const b = new Bounds([
      [-180, -90],
      [180, 90]
    ]);
    expect(b.min.x).toBe(-180);
    expect(b.max.y).toBe(90);
  });

  // The property GlobalM.js relies on the most.
  it('getSize returns a Point of width/height', () => {
    const b = new Bounds(
      [-20037508.342787, -20037508.342787],
      [20037508.342787, 20037508.342787]
    );
    const size = b.getSize();
    expect(size).toBeInstanceOf(Point);
    expect(size.x).toBeCloseTo(40075016.685574, 4);
    expect(size.y).toBeCloseTo(40075016.685574, 4);
  });

  it('getCenter', () => {
    const b = new Bounds([0, 0], [10, 20]);
    expect(b.getCenter().equals([5, 10])).toBe(true);
  });

  it('contains points and bounds', () => {
    const b = new Bounds([0, 0], [10, 10]);
    expect(b.contains([5, 5])).toBe(true);
    expect(b.contains([15, 5])).toBe(false);
    expect(b.contains(new Bounds([1, 1], [9, 9]))).toBe(true);
  });

  it('intersects/overlaps', () => {
    const b = new Bounds([0, 0], [10, 10]);
    expect(
      b.intersects([
        [5, 5],
        [15, 15]
      ])
    ).toBe(true);
    expect(
      b.overlaps([
        [10, 10],
        [20, 20]
      ])
    ).toBe(false);
  });

  it('toBounds factory passes through instances', () => {
    const b = new Bounds([0, 0], [1, 1]);
    expect(toBounds(b)).toBe(b);
  });
});
