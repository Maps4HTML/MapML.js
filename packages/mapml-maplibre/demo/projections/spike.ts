/**
 * Phase 0 spike — can MapLibre GL JS 6.16 `addProjection` render MapML's
 * WGS84 / APSTILE / CBMTILE?  Plain MapLibre, no MapML elements.
 *
 * Open /demo/projections/?proj=CBMTILE|APSTILE|WGS84[&live=0].
 * Results land in `window.__spike` and the <pre id="out">.
 *
 * The projection constants are copied verbatim from MapML.js
 * src/mapml/GlobalM.js (M.WGS84 / M.CBMTILE / M.APSTILE).
 */
import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import proj4 from 'proj4';

maplibregl.setWorkerUrl(maplibreWorkerUrl);

interface MapmlCrs {
  code: string;
  proj4: string;
  origin: [number, number];
  bounds: [[number, number], [number, number]];
  resolutions: number[];
  tileSize: number;
}

// ---- MapML.js GlobalM.js, verbatim values -------------------------------
const MAPML: Record<string, MapmlCrs> = {
  WGS84: {
    code: 'EPSG:4326',
    proj4: '+proj=longlat +ellps=WGS84 +datum=WGS84 +no_defs ',
    origin: [-180, +90],
    bounds: [[-180, -90], [180, 90]],
    resolutions: [
      0.703125, 0.3515625, 0.17578125, 0.087890625, 0.0439453125,
      0.02197265625, 0.010986328125, 0.0054931640625, 0.00274658203125,
      0.001373291015625, 0.0006866455078125, 0.0003433227539062,
      0.0001716613769531, 0.0000858306884766, 0.0000429153442383,
      0.0000214576721191, 0.0000107288360596, 0.0000053644180298,
      0.0000026822090149, 0.0000013411045074, 0.0000006705522537,
      0.0000003352761269
    ],
    tileSize: 256
  },
  CBMTILE: {
    code: 'EPSG:3978',
    proj4:
      '+proj=lcc +lat_1=49 +lat_2=77 +lat_0=49 +lon_0=-95 +x_0=0 +y_0=0 +ellps=GRS80 +datum=NAD83 +units=m +no_defs',
    origin: [-34655800, 39310000],
    bounds: [[-34655800, -39000000], [10000000, 39310000]],
    resolutions: [
      38364.660062653464, 22489.62831258996, 13229.193125052918,
      7937.5158750317505, 4630.2175937685215, 2645.8386250105837,
      1587.5031750063501, 926.0435187537042, 529.1677250021168,
      317.50063500127004, 185.20870375074085, 111.12522225044451,
      66.1459656252646, 38.36466006265346, 22.48962831258996,
      13.229193125052918, 7.9375158750317505, 4.6302175937685215,
      2.6458386250105836, 1.5875031750063502, 0.92604351875370428,
      0.52916772500211673, 0.31750063500127002, 0.18520870375074083,
      0.11112522225044451, 0.066145965625264591
    ],
    tileSize: 256
  },
  APSTILE: {
    code: 'EPSG:5936',
    proj4:
      '+proj=stere +lat_0=90 +lat_ts=50 +lon_0=-150 +k=0.994 +x_0=2000000 +y_0=2000000 +datum=WGS84 +units=m +no_defs',
    origin: [-2.8567784109255e7, 3.2567784109255e7],
    bounds: [
      [-28567784.109254867, -28567784.109254755],
      [32567784.109255023, 32567784.10925506]
    ],
    resolutions: [
      238810.813354, 119405.406677, 59702.7033384999, 29851.3516692501,
      14925.675834625, 7462.83791731252, 3731.41895865639, 1865.70947932806,
      932.854739664032, 466.427369832148, 233.213684916074, 116.606842458037,
      58.3034212288862, 29.1517106145754, 14.5758553072877, 7.28792765351156,
      3.64396382688807, 1.82198191331174, 0.910990956788164, 0.45549547826179
    ],
    tileSize: 256
  }
};

// ---- the MapLibre binding derived from a MapML CRS ----------------------
interface Binding {
  name: string; // MapLibre projection name (must contain ':')
  mapml: MapmlCrs;
  /** true when every level halves: MapML tiles ARE MapLibre quad tiles */
  native: boolean;
  /** quad tile z - k = MapML tile z (native only) */
  k: number;
  extentAtZoom0: number;
  origin: [number, number];
}

function isPowerOfTwoPyramid(res: number[]): boolean {
  return res.every((r, i) => i === 0 || Math.abs(res[i - 1]! / r - 2) < 1e-6);
}

/**
 * Quad grid = MapML origin + square of side tileSize*res0*2^k, the smallest k
 * that covers the MapML bounds. For a power-of-two pyramid that grid IS the
 * MapML tile matrix shifted by k levels; otherwise it is a synthetic grid
 * anchored on level 0 that tiles are resampled into.
 */
function bindingFor(id: string): Binding {
  const m = MAPML[id]!;
  const [ox, oy] = m.origin;
  const need = Math.max(m.bounds[1][0] - ox, oy - m.bounds[0][1]);
  const base = m.tileSize * m.resolutions[0]!;
  let k = 0;
  while (base * 2 ** k < need * (1 - 1e-9)) k++;
  return {
    name: m.code,
    mapml: m,
    native: isPowerOfTwoPyramid(m.resolutions),
    k,
    extentAtZoom0: base * 2 ** k,
    origin: m.origin
  };
}

function converter(def: string) {
  const p = proj4('EPSG:4326', def);
  return {
    forward: (ll: number[]) => p.forward(ll as [number, number]) as number[],
    inverse: (xy: number[]) => {
      const ll = p.inverse(xy as [number, number]) as number[];
      return ll && Number.isFinite(ll[0]) && Number.isFinite(ll[1]) &&
        Math.abs(ll[0]!) <= 180 && Math.abs(ll[1]!) <= 90
        ? ll
        : null;
    }
  };
}

/** MapLibre zoom whose resolution equals `res` (world square = 512 px at zoom 0). */
const mlZoomForRes = (b: Binding, res: number) => Math.log2(b.extentAtZoom0 / (512 * res));
const resForMlZoom = (b: Binding, z: number) => b.extentAtZoom0 / (512 * 2 ** z);

/** CRS box of quad tile t/x/y. */
function quadBox(b: Binding, t: number, x: number, y: number) {
  const s = b.extentAtZoom0 / 2 ** t;
  const minx = b.origin[0] + x * s;
  const maxy = b.origin[1] - y * s;
  return { minx, maxx: minx + s, miny: maxy - s, maxy, size: s };
}

// ---- stats ---------------------------------------------------------------
const stats = {
  quadTiles: 0,
  nativeFetches: 0,
  nativeCacheHits: 0,
  regridMs: [] as number[],
  levelsUsed: {} as Record<string, number>,
  errors: [] as string[],
  warnings: [] as string[]
};
const origWarn = console.warn;
console.warn = (...a: unknown[]) => {
  stats.warnings.push(a.map(String).join(' '));
  origWarn(...a);
};

// ---- live tile templates (MapML tile coordinates) ------------------------
const LIVE: Record<string, (z: number, x: number, y: number) => string> = {
  CBMTILE: (z, x, y) =>
    `https://maps-cartes.services.geo.ca/server2_serveur2/rest/services/BaseMaps/CBMT3978/MapServer/tile/${z}/${y}/${x}`,
  APSTILE: (z, x, y) =>
    `https://server.arcgisonline.com/arcgis/rest/services/Polar/Arctic_Ocean_Base/MapServer/tile/${z}/${y}/${x}`,
  // No public WGS84 z/x/y raster pyramid with MapML's 2x1 z0; emulate one by
  // asking a WMS for the box of MapML WGS84 tile z/x/y. A wrong k offset
  // shows up as imagery misaligned with the graticule.
  WGS84: (z, x, y) => {
    const s = 256 * MAPML.WGS84!.resolutions[z]!;
    const minx = -180 + x * s;
    const maxy = 90 - y * s;
    return `https://ows.terrestris.de/osm/service?SERVICE=WMS&VERSION=1.1.1&REQUEST=GetMap&LAYERS=OSM-WMS&STYLES=&SRS=EPSG:4326&BBOX=${minx},${maxy - s},${minx + s},${maxy}&WIDTH=256&HEIGHT=256&FORMAT=image/png`;
  }
};

// ---- native tile cache (decoded bitmaps, shared by neighbouring quads) --
const nativeCache = new Map<string, Promise<ImageBitmap | null>>();
function nativeTile(url: string): Promise<ImageBitmap | null> {
  const hit = nativeCache.get(url);
  if (hit) {
    stats.nativeCacheHits++;
    nativeCache.delete(url);
    nativeCache.set(url, hit);
    return hit;
  }
  stats.nativeFetches++;
  const p = fetch(url)
    .then((r) => (r.ok ? r.blob() : null))
    .then((b) => (b ? createImageBitmap(b) : null))
    .catch(() => null);
  nativeCache.set(url, p);
  if (nativeCache.size > 256) nativeCache.delete(nativeCache.keys().next().value!);
  return p;
}

/**
 * Resample MapML tiles of the next-finer level into quad tile t/x/y. Same
 * CRS, so it is translate + scale only (drawImage), no reprojection.
 */
async function regrid(b: Binding, t: number, x: number, y: number, T: number): Promise<ImageBitmap | null> {
  const t0 = performance.now();
  const m = b.mapml;
  const box = quadBox(b, t, x, y);
  const r = box.size / T; // target CRS units per output pixel
  // next-finer level (allow 2% slack so an exact match is not skipped)
  let z = m.resolutions.findIndex((res) => res <= r * 1.02);
  if (z < 0) z = m.resolutions.length - 1;
  const res = m.resolutions[z]!;
  const N = m.tileSize * res; // native tile side in CRS units
  const [ox, oy] = m.origin;
  const maxCol = Math.ceil((m.bounds[1][0] - ox) / N) - 1;
  const maxRow = Math.ceil((oy - m.bounds[0][1]) / N) - 1;
  const c0 = Math.max(0, Math.floor((box.minx - ox) / N));
  const c1 = Math.min(maxCol, Math.floor((box.maxx - ox) / N - 1e-9));
  const r0 = Math.max(0, Math.floor((oy - box.maxy) / N));
  const r1 = Math.min(maxRow, Math.floor((oy - box.miny) / N - 1e-9));
  if (c0 > c1 || r0 > r1) return null;
  stats.levelsUsed[z] = (stats.levelsUsed[z] ?? 0) + 1;
  const jobs: Promise<void>[] = [];
  const canvas = new OffscreenCanvas(T, T);
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingQuality = 'high';
  for (let row = r0; row <= r1; row++) {
    for (let col = c0; col <= c1; col++) {
      const url = LIVE.CBMTILE!(z, col, row);
      jobs.push(
        nativeTile(url).then((bmp) => {
          if (!bmp) return;
          const dx = (ox + col * N - box.minx) / r;
          const dy = (box.maxy - (oy - row * N)) / r;
          ctx.drawImage(bmp, dx, dy, N / r, N / r);
        })
      );
    }
  }
  await Promise.all(jobs);
  stats.regridMs.push(performance.now() - t0);
  return canvas.transferToImageBitmap();
}

// ---- debug overlay: tile border + proj4 graticule drawn in the RASTER path
const GRAT_RANGE: Record<string, { lat: [number, number]; lng: [number, number] }> = {
  CBMTILE: { lat: [30, 85], lng: [-170, -30] },
  APSTILE: { lat: [40, 90], lng: [-180, 180] },
  WGS84: { lat: [-90, 90], lng: [-180, 180] }
};

function debugTile(b: Binding, id: string, t: number, x: number, y: number, T: number): ImageBitmap {
  const box = quadBox(b, t, x, y);
  const canvas = new OffscreenCanvas(T, T);
  const ctx = canvas.getContext('2d')!;
  ctx.strokeStyle = 'rgba(0,0,0,0.35)';
  ctx.strokeRect(0.5, 0.5, T - 1, T - 1);
  ctx.fillStyle = 'rgba(0,0,0,0.6)';
  ctx.font = '11px monospace';
  ctx.fillText(`quad ${t}/${x}/${y}`, 4, 14);
  if (b.native) ctx.fillText(`mapml ${t - b.k}/${x}/${y}`, 4, 28);
  const fwd = converter(b.mapml.proj4).forward;
  const px = (ll: number[]) => {
    const [X, Y] = fwd(ll);
    return [((X! - box.minx) / box.size) * T, ((box.maxy - Y!) / box.size) * T];
  };
  ctx.strokeStyle = 'rgba(220,0,0,0.6)';
  ctx.lineWidth = 3;
  const g = GRAT_RANGE[id]!;
  const step = 10;
  const line = (pts: number[][]) => {
    ctx.beginPath();
    pts.forEach((p, i) => {
      const [a, c] = px(p);
      if (i === 0) ctx.moveTo(a!, c!);
      else ctx.lineTo(a!, c!);
    });
    ctx.stroke();
  };
  for (let lat = Math.ceil(g.lat[0] / step) * step; lat <= g.lat[1]; lat += step) {
    const pts = [];
    for (let lng = g.lng[0]; lng <= g.lng[1]; lng += 1) pts.push([lng, lat]);
    line(pts);
  }
  for (let lng = Math.ceil(g.lng[0] / step) * step; lng <= g.lng[1]; lng += step) {
    const pts = [];
    for (let lat = g.lat[0]; lat <= g.lat[1]; lat += 1) pts.push([lng, lat]);
    line(pts);
  }
  return canvas.transferToImageBitmap();
}

function graticule(id: string): GeoJSON.FeatureCollection {
  const g = GRAT_RANGE[id]!;
  const step = 10;
  const features: GeoJSON.Feature[] = [];
  const add = (coordinates: number[][]) =>
    features.push({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates } });
  for (let lat = Math.ceil(g.lat[0] / step) * step; lat <= g.lat[1]; lat += step) {
    const c = [];
    for (let lng = g.lng[0]; lng <= g.lng[1]; lng += 1) c.push([lng, lat]);
    add(c);
  }
  for (let lng = Math.ceil(g.lng[0] / step) * step; lng <= g.lng[1]; lng += step) {
    const c = [];
    for (let lat = g.lat[0]; lat <= g.lat[1]; lat += 1) c.push([lng, lat]);
    add(c);
  }
  return { type: 'FeatureCollection', features };
}

// ---- per-projection test places + initial MapML zoom ---------------------
const PLACES: Record<string, { center: [number, number]; mapmlZoom: number; probe: [number, number]; name: string }> = {
  CBMTILE: { center: [-75.7, 45.4], mapmlZoom: 5, probe: [-79.38, 43.65], name: 'Toronto' },
  APSTILE: { center: [-70, 80], mapmlZoom: 4, probe: [-62.35, 82.5], name: 'Alert' },
  WGS84: { center: [2.35, 48.85], mapmlZoom: 5, probe: [-0.13, 51.5], name: 'London' }
};

// ---- protocols ------------------------------------------------------------
const params = new URLSearchParams(location.search);
const id = (params.get('proj') ?? 'CBMTILE').toUpperCase();
const live = params.get('live') !== '0';
const b = bindingFor(id);
const T = 256;

maplibregl.addProtocol('spike-tile', async (req) => {
  // spike-tile://<z>/<x>/<y>  (quad tile)
  const [t, x, y] = req.url.replace('spike-tile://', '').split('/').map(Number) as [number, number, number];
  stats.quadTiles++;
  if (!b.native) return { data: (await regrid(b, t, x, y, T)) ?? new ArrayBuffer(0) };
  const z = t - b.k;
  if (z < 0 || z >= b.mapml.resolutions.length) return { data: new ArrayBuffer(0) };
  const resp = await fetch(LIVE[id]!(z, x, y));
  return { data: resp.ok ? await resp.arrayBuffer() : new ArrayBuffer(0) };
});
maplibregl.addProtocol('spike-debug', async (req) => {
  const [t, x, y] = req.url.replace('spike-debug://', '').split('/').map(Number) as [number, number, number];
  return { data: debugTile(b, id, t, x, y, T) };
});

// ---- map ------------------------------------------------------------------
const crsProjection = converter(b.mapml.proj4);
maplibregl.addProjection({
  name: b.name,
  definition: b.mapml.proj4,
  projection: crsProjection,
  tileMatrixSet: { origin: b.origin, extentAtZoom0: b.extentAtZoom0 }
});
const workersReady = maplibregl.importScriptInWorkers(
  new URL('./projection-handler.mjs', import.meta.url).href
);

const place = PLACES[id]!;
const initialZoom = mlZoomForRes(b, b.mapml.resolutions[place.mapmlZoom]!);

await workersReady;
const map = new maplibregl.Map({
  container: 'map',
  style: {
    version: 8,
    projection: { type: b.name },
    sources: {
      ...(live
        ? { live: { type: 'raster', tiles: ['spike-tile://{z}/{x}/{y}'], tileSize: T } }
        : {}),
      debug: { type: 'raster', tiles: ['spike-debug://{z}/{x}/{y}'], tileSize: T },
      graticule: { type: 'geojson', data: graticule(id) },
      probe: {
        type: 'geojson',
        data: { type: 'Feature', properties: { name: place.name }, geometry: { type: 'Point', coordinates: place.probe } }
      }
    },
    layers: [
      { id: 'bg', type: 'background', paint: { 'background-color': '#eee' } },
      ...(live ? [{ id: 'live', type: 'raster' as const, source: 'live' }] : []),
      { id: 'debug', type: 'raster', source: 'debug' },
      { id: 'graticule', type: 'line', source: 'graticule', paint: { 'line-color': '#0050ff', 'line-width': 1 } },
      { id: 'probe', type: 'circle', source: 'probe', paint: { 'circle-radius': 6, 'circle-color': '#ff7a00', 'circle-stroke-color': '#fff', 'circle-stroke-width': 2 } }
    ]
  },
  center: place.center,
  zoom: initialZoom,
  attributionControl: false
});
(window as any).__map = map;

const once = (ev: string) => new Promise((r) => map.once(ev as any, r));
await once('load');
map.jumpTo({ center: place.center, zoom: initialZoom });
await once('idle');

// ---- checks ---------------------------------------------------------------
function placementError(ll: [number, number]): number {
  const c = map.getCenter();
  const res = resForMlZoom(b, map.getZoom());
  const [cx, cy] = crsProjection.forward([c.lng, c.lat]);
  const [px, py] = crsProjection.forward(ll);
  const w = map.getContainer().clientWidth / 2;
  const h = map.getContainer().clientHeight / 2;
  const expected = [w + (px! - cx!) / res, h - (py! - cy!) / res];
  const got = map.project(ll);
  return Math.hypot(got.x - expected[0]!, got.y - expected[1]!);
}

function measuredRes(): number {
  const w = map.getContainer().clientWidth / 2;
  const h = map.getContainer().clientHeight / 2;
  const a = map.unproject([w, h]);
  const c = map.unproject([w + 100, h]);
  const [ax, ay] = crsProjection.forward([a.lng, a.lat]);
  const [cx, cy] = crsProjection.forward([c.lng, c.lat]);
  return Math.hypot(cx! - ax!, cy! - ay!) / 100;
}

const results: Record<string, unknown> = {
  proj: id,
  binding: {
    name: b.name,
    native: b.native,
    k: b.k,
    extentAtZoom0: b.extentAtZoom0,
    origin: b.origin
  },
  mapmlZoomToMapLibreZoom: b.mapml.resolutions.slice(0, 8).map((r, z) => [z, +mlZoomForRes(b, r).toFixed(4)])
};

results.initial = {
  mapmlZoom: place.mapmlZoom,
  mlZoom: map.getZoom(),
  expectedRes: b.mapml.resolutions[place.mapmlZoom],
  measuredRes: measuredRes()
};
results.probePlacementErrorPx = placementError(place.probe);
const probePx = map.project(place.probe);
results.probeRendered =
  map.queryRenderedFeatures(
    [
      [probePx.x - 4, probePx.y - 4],
      [probePx.x + 4, probePx.y + 4]
    ],
    { layers: ['probe'] }
  ).length > 0;
const rt = map.unproject(map.project(place.probe));
results.roundTripDeg = Math.hypot(rt.lng - place.probe[0], rt.lat - place.probe[1]);

// pitch + bearing ("perspective" view)
map.jumpTo({ pitch: 50, bearing: 20 });
await once('idle');
results.pitch = { pitch: map.getPitch(), bearing: map.getBearing() };
(window as any).__screenshotPitched = true;
await new Promise((r) => ((window as any).__resume = r));
map.jumpTo({ pitch: 0, bearing: 0 });
await once('idle');

// zoom in two MapML levels, re-check
const z2 = place.mapmlZoom + 2;
map.jumpTo({ zoom: mlZoomForRes(b, b.mapml.resolutions[z2]!) });
await once('idle');
results.zoomedIn = {
  mapmlZoom: z2,
  expectedRes: b.mapml.resolutions[z2],
  measuredRes: measuredRes(),
  probePlacementErrorPx: placementError(map.getCenter().toArray() as [number, number])
};

// projection round trip: mercator and back
map.setProjection({ type: 'mercator' });
await once('idle');
results.afterMercator = (map.getProjection() as any)?.type;
map.setProjection({ type: b.name });
await once('idle');
map.jumpTo({ center: place.center, zoom: initialZoom });
await once('idle');
results.afterBack = {
  type: (map.getProjection() as any)?.type,
  probePlacementErrorPx: placementError(place.probe),
  measuredRes: measuredRes()
};

// rel=image analog: one viewport-sized WMS GetMap in the map CRS, placed with
// an ImageSource whose corners are the inverse of the CRS box corners.
if (id === 'CBMTILE') {
  const W = map.getContainer().clientWidth;
  const H = map.getContainer().clientHeight;
  const res = resForMlZoom(b, map.getZoom());
  const c = map.getCenter();
  const [cx, cy] = crsProjection.forward([c.lng, c.lat]);
  const minx = cx! - (W / 2) * res, maxx = cx! + (W / 2) * res;
  const miny = cy! - (H / 2) * res, maxy = cy! + (H / 2) * res;
  const corner = (x: number, y: number) => crsProjection.inverse([x, y]) as [number, number];
  const coordinates: [[number, number], [number, number], [number, number], [number, number]] = [
    corner(minx, maxy), corner(maxx, maxy), corner(maxx, miny), corner(minx, miny)
  ];
  map.addSource('wms', {
    type: 'image',
    url: `https://maps.geogratis.gc.ca/wms/canvec_en?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=canvec&STYLES=&CRS=EPSG:3978&BBOX=${minx},${miny},${maxx},${maxy}&WIDTH=${W}&HEIGHT=${H}&FORMAT=image/png&TRANSPARENT=TRUE`,
    coordinates
  });
  map.addLayer({ id: 'wms', type: 'raster', source: 'wms', paint: { 'raster-opacity': 0.6 } }, 'graticule');
  await once('idle');
  const expectedPx = [[0, 0], [W, 0], [W, H], [0, H]];
  results.imageSourceCornerErrorPx = Math.max(
    ...coordinates.map((ll, i) => {
      const p = map.project(ll);
      return Math.hypot(p.x - expectedPx[i]![0]!, p.y - expectedPx[i]![1]!);
    })
  );
  results.imageSourceWarp = (map.getSource('wms') as maplibregl.ImageSource).getWarp?.();
  results.imageSourceLoaded = map.isSourceLoaded('wms');
}

const ms = stats.regridMs;
results.stats = {
  quadTiles: stats.quadTiles,
  nativeFetches: stats.nativeFetches,
  nativeCacheHits: stats.nativeCacheHits,
  levelsUsed: stats.levelsUsed,
  regridTiles: ms.length,
  regridMsMedian: ms.length ? ms.slice().sort((a, c) => a - c)[Math.floor(ms.length / 2)] : null,
  warnings: stats.warnings
};
(window as any).__spike = results;
document.getElementById('out')!.textContent = JSON.stringify(results, null, 2);
