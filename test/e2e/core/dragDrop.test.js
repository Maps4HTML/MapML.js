// Converted for all implementations (mapml-test docs/PLAN.md). Upstream:
// MapML.js test/e2e/core/dragDrop.test.js, quarantined here as
// dragDrop-leaflet.test.js. The scenarios, shared with dragDropMap.test.js,
// are in general/dragDrop.js, which says what changed.
import dragDrop from './general/dragDrop.js';

dragDrop('mapml-viewer', {
  CBMTILE: 'dragDrop.html',
  OSMTILE: 'dragDropOSMTILE.html'
});
