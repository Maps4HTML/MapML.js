// Converted for all implementations (mapml-test docs/PLAN.md). Upstream:
// MapML.js test/e2e/web-map/mapCaption.test.js: mapml-viewer/
// mapml-viewerCaption.test.js with <map is="web-map">. The scenarios, shared
// with that spec, are in ../mapml-viewer/general/caption.js, which says what
// changed.
import caption from '../mapml-viewer/general/caption.js';

caption(
  'web-map',
  {
    CBMTILE: {
      file: 'mapCaption.html',
      view: { zoom: 2, lat: 45.505204, lon: -75.2202344 }
    },
    OSMTILE: {
      file: 'mapCaptionOSMTILE.html',
      view: { zoom: 2, lat: 30, lon: 0 }
    }
  },
  'This is a test for web-map'
);
