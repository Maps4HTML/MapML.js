// Converted for all implementations (mapml-test docs/PLAN.md). Upstream:
// MapML.js test/e2e/web-map/map.test.js, mapml-viewer/mapml-viewer.test.js
// with <map is="web-map"> and fewer tests. The scenarios, shared with that
// spec, are in ../mapml-viewer/general/mapml-viewer.js, which says what
// changed. Here are this spec's fixtures, in CBMTILE upstream's and in
// OSMTILE mapOSMTILE.html (../core/historyOSMTILE.html with web-map), and
// what MapML.js does on them, measured there.
//
// Upstream's zoomToExtent only checked that the zoom went up and the centre
// was within half a degree of the box's; here, as for mapml-viewer, the zoom
// and the centre are MapML.js's, and in CBMTILE upstream's box is clamped to
// the layer's maximum zoom (4), so a box that fits at zoom 1 is added.
import mapmlViewer from '../mapml-viewer/general/mapml-viewer.js';

// gcrs is checked in OSMTILE only: in CBMTILE (Lambert conformal conic),
// MapML.js's top-left longitude and latitude are those of two other corners
// (see core/mapElement.test.js).
const PROJECTIONS = {
  CBMTILE: {
    file: 'map.html',
    zooms: { minZoom: 0, maxZoom: 4 },
    zero: 38364.660062653464,
    start: {
      zoom: 2,
      pixel: 13229.193125052918,
      pcrs: { horizontal: -1768025.8911184482, vertical: 3154615.189230375 },
      tilematrix: {
        horizontal: 3.3485991379310343,
        vertical: 3.6813038793103448
      },
      tcrs: { horizontal: 857.2413793103448, vertical: 942.4137931034483 }
    },
    moved: {
      to: [81, -63, 1],
      zoom: 1,
      pixel: 22489.62831258996,
      pcrs: { horizontal: -5059449.140631609, vertical: 9263856.57437981 },
      tilematrix: {
        horizontal: 3.0134698275862073,
        vertical: 3.0592672413793105
      },
      tcrs: { horizontal: 771.4482758620691, vertical: 783.1724137931035 }
    },
    fits: [
      {
        bbox: [-130, 20, -30, 60],
        zoom: 1,
        pixel: 22489.62831258996,
        lat: 51.00485832990208,
        lon: -104.57256898719076
      },
      // upstream's: it would fit at zoom 5
      {
        bbox: [-80, 43, -70, 48],
        zoom: 4,
        pixel: 4630.2175937685215,
        lat: 45.6237747827807,
        lon: -75.28001386938136
      }
    ]
  },
  OSMTILE: {
    file: 'mapOSMTILE.html',
    zooms: { minZoom: 2, maxZoom: 3 },
    zero: 156543.0339,
    start: {
      zoom: 2,
      pixel: 39135.758475,
      degrees: { horizontal: 0.35, vertical: 0.18 },
      pcrs: { horizontal: -9783939.620502561, vertical: 8218509.281222152 },
      gcrs: { horizontal: -87.89062500000001, vertical: 59.17592824927138 },
      tilematrix: { horizontal: 0.255859375, vertical: 0.294921875 },
      tcrs: { horizontal: 65.5, vertical: 75.5 }
    },
    moved: {
      to: [60, -63, 3],
      zoom: 3,
      pixel: 19567.8792375,
      degrees: { horizontal: 0.18, vertical: 0.037 },
      pcrs: { horizontal: -11897270.578531114, vertical: 14264983.966692735 },
      gcrs: { horizontal: -106.87500000000001, vertical: 77.80477074199557 },
      tilematrix: { horizontal: 0.203125, vertical: 0.14404296875 },
      tcrs: { horizontal: 52, vertical: 36.875 }
    },
    // the first box fits at zoom 2 but not 3; the second (upstream's) would
    // fit deeper, but the layer stops at zoom 3
    fits: [
      {
        bbox: [-130, 20, -30, 60],
        zoom: 2,
        pixel: 39135.758475,
        lat: 43.068887774169625,
        lon: -80.15625000000001
      },
      {
        bbox: [-80, 43, -70, 48],
        zoom: 3,
        pixel: 19567.8792375,
        lat: 45.55557337039955,
        lon: -75
      }
    ]
  }
};

mapmlViewer('web-map', PROJECTIONS);
