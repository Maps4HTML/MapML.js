// Converted for all implementations (mapml-test docs/PLAN.md). Upstream:
// MapML.js test/e2e/web-map/mapStatic.test.js, quarantined here as
// mapStatic-leaflet.test.js: mapml-viewer/staticAttribute.test.js with
// <map is="web-map">. The scenarios, shared with that spec, are in
// ../mapml-viewer/general/staticAttribute.js, which says what changed.
import staticAttribute from '../mapml-viewer/general/staticAttribute.js';

staticAttribute('web-map', {
  CBMTILE: 'mapStatic.html',
  OSMTILE: 'mapStaticOSMTILE.html'
});
