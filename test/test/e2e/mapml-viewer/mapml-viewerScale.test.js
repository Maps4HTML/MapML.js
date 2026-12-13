// Converted for all implementations (mapml-test docs/PLAN.md). Upstream:
// MapML.js test/e2e/mapml-viewer/mapml-viewerScale.test.js. The scenarios,
// shared with web-map/mapScale.test.js, are in general/scale.js, which says
// what changed. Upstream's last value is at zoom 1, though its comment says 0.
// The values are upstream's where it had them, else measured on MapML.js.
import scale from './general/scale.js';

scale('mapml-viewer', {
  CBMTILE: {
    file: 'mapml-viewer.html',
    lat: 47,
    lon: -92,
    // zooms 0 to 3
    metric: [
      '1.8 centimeters to 2000 kilometers',
      '2.6 centimeters to 2000 kilometers',
      '2.1 centimeters to 1000 kilometers',
      '1.7 centimeters to 500 kilometers'
    ],
    imperial: [
      '0.6 inches to 1000 miles',
      '0.8 inches to 1000 miles',
      '0.7 inches to 500 miles',
      '0.6 inches to 300 miles'
    ],
    atMax: false,
    moved: { lat: -25, lon: -131, text: '1.4 centimeters to 500 kilometers' }
  },
  OSMTILE: {
    file: 'mapml-viewerScaleOSMTILE.html',
    lat: 45,
    lon: 10,
    // zooms 2 (the layer's minimum) to 5
    metric: [
      '1.9 centimeters to 2000 kilometers',
      '1.9 centimeters to 1000 kilometers',
      '1.9 centimeters to 500 kilometers',
      '2.3 centimeters to 300 kilometers'
    ],
    imperial: [
      '0.6 inches to 1000 miles',
      '0.6 inches to 500 miles',
      '0.7 inches to 300 miles',
      '1 inches to 200 miles'
    ],
    atMax: false,
    moved: { lat: -32, lon: 10, text: '2.4 centimeters to 3000 kilometers' }
  },
  // Added with the port tests, batch 7: measured on MapML.js.
  WGS84: {
    file: 'mapml-viewerScaleWGS84.html',
    lat: 0,
    lon: 10,
    // zooms 2 to 5
    metric: [
      '1.3 centimeters to 1000 kilometers',
      '1.3 centimeters to 500 kilometers',
      '1.6 centimeters to 300 kilometers',
      '2.2 centimeters to 200 kilometers'
    ],
    imperial: [
      '0.9 inches to 1000 miles',
      '0.9 inches to 500 miles',
      '1 inches to 300 miles',
      '0.7 inches to 100 miles'
    ],
    atMax: false,
    moved: { lat: 30, lon: 10, text: '1.6 centimeters to 1000 kilometers' }
  }
});
