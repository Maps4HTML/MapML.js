// Converted for all implementations (mapml-test docs/PLAN.md). Upstream:
// MapML.js test/e2e/mapml-viewer/mapml-viewerHeightAndWidthAttributes.test.js.
// The scenarios, shared with web-map/mapHeightAndWidthAttributes.test.js, are
// in general/heightAndWidth.js, which says what changed.
import heightAndWidth from './general/heightAndWidth.js';

heightAndWidth('mapml-viewer', {
  CBMTILE: {
    attributes: 'mapml-viewerHeightAndWidthAttributes.html',
    size: [900, 800],
    window: 'windowSizeChange.html',
    none: 'noWidthAndHeight.html'
  },
  OSMTILE: {
    attributes: 'mapml-viewerHeightAndWidthAttributesOSMTILE.html',
    size: [900, 800],
    window: 'windowSizeChangeOSMTILE.html',
    none: 'noWidthAndHeightOSMTILE.html'
  }
}, 'domApi-mapml-viewer.html');
