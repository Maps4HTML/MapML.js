// Converted for all implementations (mapml-test docs/PLAN.md). Upstream:
// MapML.js test/e2e/mapml-viewer/mapml-viewerCaption.test.js. The scenarios,
// shared with web-map/mapCaption.test.js, are in general/caption.js, which
// says what changed.
import caption from './general/caption.js';

caption(
  'mapml-viewer',
  {
    CBMTILE: {
      file: 'mapml-viewerCaption.html',
      view: { zoom: 0, lat: 47, lon: -92 }
    },
    OSMTILE: {
      file: 'mapml-viewerCaptionOSMTILE.html',
      view: { zoom: 2, lat: 30, lon: 0 }
    }
  },
  'This is a test for mapml-viewer'
);
