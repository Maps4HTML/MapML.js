/*
 * Earth CRS helpers, vendored/adapted from Leaflet's `src/geo/crs/CRS.Earth.js`
 * and the `wrapLatLng` method of `src/geo/crs/CRS.js`.
 *
 * Leaflet is (c) 2010-2024 Volodymyr Agafonkin, released under the
 * BSD-2-Clause license. Only the pieces `LatLng` depends on (spherical
 * `distance` and `wrapLatLng`) are retained so `LatLng` ports 1:1.
 */

import { wrapNum } from '../core/Util.js';
import { LatLng } from './LatLng.js';

// @namespace CRS
// @crs Earth
//
// Serves as the base for CRS that are global such that they cover the earth.
export var Earth = {
  wrapLng: [-180, 180],

  // Mean Earth Radius, as recommended for use by
  // the International Union of Geodesy and Geophysics,
  // see https://rosettacode.org/wiki/Haversine_formula
  R: 6371000,

  // distance between two geographical points using spherical law of cosines approximation
  distance: function (latlng1, latlng2) {
    var rad = Math.PI / 180,
      lat1 = latlng1.lat * rad,
      lat2 = latlng2.lat * rad,
      sinDLat = Math.sin(((latlng2.lat - latlng1.lat) * rad) / 2),
      sinDLon = Math.sin(((latlng2.lng - latlng1.lng) * rad) / 2),
      a =
        sinDLat * sinDLat + Math.cos(lat1) * Math.cos(lat2) * sinDLon * sinDLon,
      c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return this.R * c;
  },

  // @method wrapLatLng(latlng: LatLng): LatLng
  // Returns a `LatLng` where lat and lng has been wrapped according to the
  // CRS's `wrapLat` and `wrapLng` properties, if they are outside the CRS's bounds.
  wrapLatLng: function (latlng) {
    var lng = this.wrapLng
        ? wrapNum(latlng.lng, this.wrapLng, true)
        : latlng.lng,
      lat = this.wrapLat ? wrapNum(latlng.lat, this.wrapLat, true) : latlng.lat,
      alt = latlng.alt;

    return new LatLng(lat, lng, alt);
  }
};
