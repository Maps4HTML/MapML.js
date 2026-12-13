// Converted for all implementations (mapml-test docs/PLAN.md). Upstream:
// MapML.js test/e2e/mapml-viewer/staticAttribute.test.js, quarantined here as
// staticAttribute-leaflet.test.js. The scenarios, shared with
// web-map/mapStatic.test.js, are in general/staticAttribute.js, which says
// what changed.
import staticAttribute from './general/staticAttribute.js';

staticAttribute('mapml-viewer', {
  CBMTILE: 'staticAttribute.html',
  OSMTILE: 'staticAttributeOSMTILE.html'
});
