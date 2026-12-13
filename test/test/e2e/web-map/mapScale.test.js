// Converted for all implementations (mapml-test docs/PLAN.md). Upstream:
// MapML.js test/e2e/web-map/mapScale.test.js: mapml-viewer/mapml-viewerScale
// with <map is="web-map">, on its own fixture. The scenarios, shared with
// that spec, are in ../mapml-viewer/general/scale.js, which says what
// changed. The values are upstream's where it had them, else measured on
// MapML.js.
import scale from '../mapml-viewer/general/scale.js';

scale('web-map', {
  CBMTILE: {
    file: 'map.html',
    lat: 45.505204,
    lon: -75.2202344,
    // zooms 2 to 4, the layer's maximum
    metric: [
      '2 centimeters to 1000 kilometers',
      '1.7 centimeters to 500 kilometers',
      '1.7 centimeters to 300 kilometers'
    ],
    imperial: [
      '0.6 inches to 500 miles',
      '0.6 inches to 300 miles',
      '0.7 inches to 200 miles'
    ],
    atMax: true,
    moved: { lat: 50, lon: -120, text: '2.1 centimeters to 1000 kilometers' }
  },
  OSMTILE: {
    file: 'mapScaleOSMTILE.html',
    lat: 45,
    lon: 10,
    // zooms 2 to 4, the layer's maximum
    metric: [
      '1.9 centimeters to 2000 kilometers',
      '1.9 centimeters to 1000 kilometers',
      '1.9 centimeters to 500 kilometers'
    ],
    imperial: [
      '0.6 inches to 1000 miles',
      '0.6 inches to 500 miles',
      '0.7 inches to 300 miles'
    ],
    atMax: true,
    moved: { lat: 60, lon: 10, text: '1.4 centimeters to 1000 kilometers' }
  }
});
