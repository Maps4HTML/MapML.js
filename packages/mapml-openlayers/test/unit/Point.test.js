import { describe, expect, it } from 'vitest';
import { Point, toPoint } from '../../src/mapml/geometry/Point.js';

describe('Point', () => {
  it('stores x and y', () => {
    const p = new Point(1.5, 2.5);
    expect(p.x).toBe(1.5);
    expect(p.y).toBe(2.5);
  });

  it('rounds when the round flag is set', () => {
    const p = new Point(1.4, 2.6, true);
    expect(p.x).toBe(1);
    expect(p.y).toBe(3);
  });

  it('add/subtract are non-destructive', () => {
    const a = new Point(1, 2);
    const b = a.add([3, 4]);
    expect(b.x).toBe(4);
    expect(b.y).toBe(6);
    expect(a.x).toBe(1);
    const c = b.subtract(a);
    expect(c.x).toBe(3);
    expect(c.y).toBe(4);
  });

  it('multiplyBy/divideBy', () => {
    const p = new Point(2, 3).multiplyBy(2);
    expect(p.equals([4, 6])).toBe(true);
    expect(p.divideBy(2).equals([2, 3])).toBe(true);
  });

  it('distanceTo', () => {
    expect(new Point(0, 0).distanceTo([3, 4])).toBe(5);
  });

  describe('toPoint factory', () => {
    it('passes through Point instances', () => {
      const p = new Point(1, 2);
      expect(toPoint(p)).toBe(p);
    });
    it('accepts [x, y] arrays', () => {
      expect(toPoint([7, 8]).equals(new Point(7, 8))).toBe(true);
    });
    it('accepts {x, y} objects', () => {
      expect(toPoint({ x: 5, y: 6 }).equals(new Point(5, 6))).toBe(true);
    });
    it('accepts two scalar args', () => {
      expect(toPoint(5, 6).equals(new Point(5, 6))).toBe(true);
    });
  });
});
