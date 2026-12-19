// Converted for all implementations (mapml-test docs/PLAN.md). Upstream:
// MapML.js test/e2e/core/dragDropMap.test.js, quarantined here as
// dragDropMap-leaflet.test.js: dragDrop.test.js with <map is="web-map">. The
// scenarios, shared with dragDrop.test.js, are in general/dragDrop.js, which
// says what changed.
import dragDrop from './general/dragDrop.js';

dragDrop('web-map', {
  CBMTILE: 'dragDropMap.html',
  OSMTILE: 'dragDropMapOSMTILE.html'
});
