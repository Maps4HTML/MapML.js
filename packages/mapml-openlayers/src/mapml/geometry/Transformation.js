/*
 * Transformation, vendored/adapted from Leaflet's `src/geometry/Transformation.js`.
 *
 * Leaflet is (c) 2010-2024 Volodymyr Agafonkin, released under the
 * BSD-2-Clause license. Retained because ~15 ported MapML.js call sites use
 * `crs.transformation.transform(...)` directly; it is a pure affine helper.
 */

import { Point } from './Point.js';
import { isArray } from '../core/Util.js';

/*
 * @class Transformation
 * @aka L.Transformation
 *
 * Represents an affine transformation: a set of coefficients `a`, `b`, `c`, `d`
 * for transforming a point of a form `(x, y)` into `(a*x + b, c*y + d)` and doing
 * the reverse.
 */

// factory new Transformation(a: Number, b: Number, c: Number, d: Number)
export function Transformation(a, b, c, d) {
  if (isArray(a)) {
    // use array properties
    this._a = a[0];
    this._b = a[1];
    this._c = a[2];
    this._d = a[3];
    return;
  }
  this._a = a;
  this._b = b;
  this._c = c;
  this._d = d;
}

Transformation.prototype = {
  // @method transform(point: Point, scale?: Number): Point
  // Returns a transformed point, optionally multiplied by the given scale.
  // Only accepts actual `Point` instances, not arrays.
  transform: function (point, scale) {
    // (Point, Number) -> Point
    return this._transform(point.clone(), scale);
  },

  // destructive transform (faster)
  _transform: function (point, scale) {
    scale = scale || 1;
    point.x = scale * (this._a * point.x + this._b);
    point.y = scale * (this._c * point.y + this._d);
    return point;
  },

  // @method untransform(point: Point, scale?: Number): Point
  // Returns the reverse transformation of the given point, optionally divided
  // by the given scale. Only accepts actual `Point` instances, not arrays.
  untransform: function (point, scale) {
    scale = scale || 1;
    return new Point(
      (point.x / scale - this._b) / this._a,
      (point.y / scale - this._d) / this._c
    );
  }
};

// @factory toTransformation(a: Number, b: Number, c: Number, d: Number)
export function toTransformation(a, b, c, d) {
  return new Transformation(a, b, c, d);
}
