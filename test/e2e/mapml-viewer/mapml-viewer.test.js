// Converted for all implementations (mapml-test docs/PLAN.md). Upstream:
// MapML.js test/e2e/mapml-viewer/mapml-viewer.test.js. The scenarios, shared
// with web-map/map.test.js, are in ./general/mapml-viewer.js, which says what
// changed. Here are this spec's fixtures, in CBMTILE upstream's and in
// OSMTILE ../core/historyOSMTILE.html, and what MapML.js does on them.
import mapmlViewer from './general/mapml-viewer.js';

// gcrs is checked in OSMTILE only: in CBMTILE (Lambert conformal conic),
// MapML.js's top-left longitude and latitude are those of two other corners
// (see core/mapElement.test.js).
const PROJECTIONS = {
  CBMTILE: {
    file: 'mapml-viewer.html',
    zooms: { minZoom: 0, maxZoom: 25 },
    zero: 38364.660062653464,
    // upstream's
    start: {
      zoom: 0,
      pixel: 38364.660062653464,
      pcrs: { horizontal: -9373489.01871137, vertical: 11303798.154262971 },
      tilematrix: { horizontal: 2.57421875, vertical: 2.8515625 },
      tcrs: { horizontal: 659, vertical: 730 }
    },
    moved: {
      to: [81, -63, 1],
      zoom: 1,
      pixel: 22489.62831258996,
      pcrs: { horizontal: -5059449.140631609, vertical: 10388337.990009308 },
      tilematrix: {
        horizontal: 3.0134698275862073,
        vertical: 2.944773706896552
      },
      tcrs: { horizontal: 771.4482758620691, vertical: 753.8620689655173 }
    },
    // upstream's box; the rest measured on MapML.js
    fits: [
      {
        bbox: [-80, 43, -70, 48],
        zoom: 5,
        pixel: 2645.8386250105837,
        lat: 45.62377478278064,
        lon: -75.28001386938139
      }
    ]
  },
  OSMTILE: {
    file: 'historyOSMTILE.html',
    zooms: { minZoom: 2, maxZoom: 3 },
    zero: 156543.0339,
    // measured on MapML.js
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
      gcrs: { horizontal: -106.875, vertical: 77.80477074199557 },
      tilematrix: { horizontal: 0.203125, vertical: 0.14404296875 },
      tcrs: { horizontal: 52, vertical: 36.875 }
    },
    // measured on MapML.js: the first box fits at zoom 2 but not 3; the
    // second (upstream's) would fit deeper, but the layer stops at zoom 3
    fits: [
      {
        bbox: [-130, 20, -30, 60],
        zoom: 2,
        pixel: 39135.758475,
        lat: 43.160177799818335,
        lon: -80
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

mapmlViewer('mapml-viewer', PROJECTIONS);
