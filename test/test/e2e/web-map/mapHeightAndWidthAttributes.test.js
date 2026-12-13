// Converted for all implementations (mapml-test docs/PLAN.md). Upstream:
// MapML.js test/e2e/web-map/mapHeightAndWidthAttributes.test.js:
// mapml-viewer/mapml-viewerHeightAndWidthAttributes with <map is="web-map">,
// on its own fixtures. The scenarios, shared with that spec, are in
// ../mapml-viewer/general/heightAndWidth.js, which says what changed.
import heightAndWidth from '../mapml-viewer/general/heightAndWidth.js';

heightAndWidth('web-map', {
  CBMTILE: {
    attributes: 'mapHeightAndWidthAttributes.html',
    size: [800, 800],
    window: 'mapWindowSizeChange.html',
    none: 'mapNoWidthAndHeight.html'
  },
  OSMTILE: {
    attributes: 'mapHeightAndWidthAttributesOSMTILE.html',
    size: [800, 800],
    window: 'mapWindowSizeChangeOSMTILE.html',
    none: 'mapNoWidthAndHeightOSMTILE.html'
  }
}, 'domApi-web-map.html');
