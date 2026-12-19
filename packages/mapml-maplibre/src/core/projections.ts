/**
 * MapML's tiled coordinate reference systems: OSMTILE, WGS84, CBMTILE and
 * APSTILE, ported from MapML.js `src/mapml/GlobalM.js` (`M.OSMTILE`,
 * `M.WGS84`, `M.CBMTILE`, `M.APSTILE`) together with the parts of
 * Proj4Leaflet's `Proj.CRS` and Leaflet's `CRS.EPSG3857` that MapML.js
 * reaches through them (`project`, `unproject`, `transformation`,
 * `scale`, `zoom`).
 *
 * Each CRS keeps MapML.js's shape: `origin`, `bounds` (PCRS),
 * `resolutions`, and a `crs` object describing the six MapML coordinate
 * systems' axes (`tcrs`, `pcrs`, `gcrs`, `map`, `tile`, `tilematrix`),
 * so code ported from MapML.js that reads `M[projection].options.crs…`
 * reads the same values here.
 *
 * Renderer concerns (how MapLibre draws a CRS) live elsewhere; this
 * module is pure MapML coordinate math.
 */
import proj4 from 'proj4';

/** The CRS names MapML defines. `GLOBE` is a deprecated alias of OSMTILE. */
export const MAPML_CRS_NAMES = ['OSMTILE', 'WGS84', 'CBMTILE', 'APSTILE'] as const;

export type MapmlCrsName = (typeof MAPML_CRS_NAMES)[number];

/** A PCRS bounding box, `{ min: [x, y], max: [x, y] }`. */
export interface Bounds {
  min: [number, number];
  max: [number, number];
}

interface Axis<T> {
  readonly name: string;
  readonly min: number;
  readonly max: T;
}

interface AxisPairDef<T> {
  readonly horizontal: Axis<T>;
  readonly vertical: Axis<T>;
}

/** MapML.js's `M[projection].options.crs`: the axes of each coordinate system. */
export interface CrsAxes {
  /** Tiled CRS pixels at a zoom: `x`, `y`; maxima depend on the zoom. */
  readonly tcrs: AxisPairDef<(zoom: number) => number> & { bounds(zoom: number): Bounds };
  /** Projected CRS: `easting`, `northing`. */
  readonly pcrs: AxisPairDef<number> & { readonly bounds: Bounds };
  /** Geographic CRS: `longitude`, `latitude`. */
  readonly gcrs: AxisPairDef<number> & { readonly bounds: Bounds };
  /** Map viewport pixels: `i`, `j`; maxima are the map's size. */
  readonly map: AxisPairDef<(size: [number, number]) => number>;
  /** Pixels within a tile: `i`, `j`. */
  readonly tile: AxisPairDef<number> & { readonly bounds: Bounds };
  /** Tile column / row at a zoom; maxima depend on the zoom. */
  readonly tilematrix: AxisPairDef<(zoom: number) => number> & {
    bounds(zoom: number): Bounds;
  };
}

/**
 * A MapML tiled CRS: the `Proj.CRS` / `CRS.EPSG3857` instance MapML.js
 * keeps as `M[projection]`, with its `options` flattened onto it.
 */
export interface TiledCrs {
  /** MapML name, e.g. `CBMTILE`. */
  readonly name: string;
  /** EPSG code (or, for a custom projection, its name). */
  readonly code: string;
  /** proj4 definition string. */
  readonly proj4: string;
  /** PCRS of TCRS pixel (0, 0): the top-left corner of the tile matrix. */
  readonly origin: readonly [number, number];
  /** The PCRS extent of the tile matrix. */
  readonly bounds: Bounds;
  /** PCRS units per pixel, one per zoom level. */
  readonly resolutions: readonly number[];
  readonly tileSize: number;
  readonly crs: CrsAxes;
  /** `[lon, lat]` → PCRS `[x, y]`. */
  project(lon: number, lat: number): [number, number];
  /** PCRS `[x, y]` → `[lon, lat]`; positions without one come back as 0. */
  unproject(x: number, y: number): [number, number];
  /** Pixels per PCRS unit at a (possibly fractional) zoom. */
  scale(zoom: number): number;
  /** The (possibly fractional) zoom of a scale; ±Infinity outside the table. */
  zoom(scale: number): number;
  /** PCRS → TCRS pixels at `scale`. */
  transform(x: number, y: number, scale: number): [number, number];
  /** TCRS pixels at `scale` → PCRS. */
  untransform(x: number, y: number, scale: number): [number, number];
}

/** M.TILE_SIZE */
export const TILE_SIZE = 256;

const sizeOf = (b: Bounds): [number, number] => [b.max[0] - b.min[0], b.max[1] - b.min[1]];

/**
 * The `crs` axes object MapML.js writes out per projection (and builds
 * from a template in `defineCustomProjection`). `gcrsRange` is the EPSG
 * area of use MapML.js hard-codes for its built-in CRSs; without it the
 * range is the corners of `gcrsFrom()` unprojected: the PCRS bounds by
 * default, as MapML.js does for OSMTILE, and for custom projections
 * OSMTILE's bounds, as MapML.js's `defineCustomProjection` does.
 */
function crsAxes(
  self: () => TiledCrs,
  gcrsRange?: { lon: [number, number]; lat: [number, number] },
  gcrsFrom?: () => Bounds
): CrsAxes {
  const gcrsCorner = (corner: 'min' | 'max') => {
    const c = (gcrsFrom ? gcrsFrom() : self().bounds)[corner];
    return self().unproject(c[0], c[1]);
  };
  const crs: CrsAxes = {
    tcrs: {
      horizontal: {
        name: 'x',
        min: 0,
        max: (zoom) => Math.round(sizeOf(self().bounds)[0] / self().resolutions[zoom]!)
      },
      vertical: {
        name: 'y',
        min: 0,
        max: (zoom) => Math.round(sizeOf(self().bounds)[1] / self().resolutions[zoom]!)
      },
      bounds: (zoom) => ({
        min: [crs.tcrs.horizontal.min, crs.tcrs.vertical.min],
        max: [crs.tcrs.horizontal.max(zoom), crs.tcrs.vertical.max(zoom)]
      })
    },
    pcrs: {
      horizontal: {
        name: 'easting',
        get min() {
          return self().bounds.min[0];
        },
        get max() {
          return self().bounds.max[0];
        }
      },
      vertical: {
        name: 'northing',
        get min() {
          return self().bounds.min[1];
        },
        get max() {
          return self().bounds.max[1];
        }
      },
      get bounds() {
        return self().bounds;
      }
    },
    gcrs: {
      horizontal: {
        name: 'longitude',
        get min() {
          return gcrsRange ? gcrsRange.lon[0] : gcrsCorner('min')[0];
        },
        get max() {
          return gcrsRange ? gcrsRange.lon[1] : gcrsCorner('max')[0];
        }
      },
      vertical: {
        name: 'latitude',
        get min() {
          return gcrsRange ? gcrsRange.lat[0] : gcrsCorner('min')[1];
        },
        get max() {
          return gcrsRange ? gcrsRange.lat[1] : gcrsCorner('max')[1];
        }
      },
      get bounds(): Bounds {
        return {
          min: [crs.gcrs.horizontal.min, crs.gcrs.vertical.min],
          max: [crs.gcrs.horizontal.max, crs.gcrs.vertical.max]
        };
      }
    },
    map: {
      horizontal: { name: 'i', min: 0, max: (size) => size[0] },
      vertical: { name: 'j', min: 0, max: (size) => size[1] }
    },
    tile: {
      horizontal: { name: 'i', min: 0, max: self().tileSize },
      vertical: { name: 'j', min: 0, max: self().tileSize },
      get bounds(): Bounds {
        return {
          min: [crs.tile.horizontal.min, crs.tile.vertical.min],
          max: [crs.tile.horizontal.max, crs.tile.vertical.max]
        };
      }
    },
    tilematrix: {
      horizontal: {
        name: 'column',
        min: 0,
        max: (zoom) =>
          Math.round(crs.tcrs.horizontal.max(zoom) / sizeOf(crs.tile.bounds)[0])
      },
      vertical: {
        name: 'row',
        min: 0,
        max: (zoom) =>
          Math.round(crs.tcrs.vertical.max(zoom) / sizeOf(crs.tile.bounds)[1])
      },
      bounds: (zoom) => ({
        min: [crs.tilematrix.horizontal.min, crs.tilematrix.vertical.min],
        max: [crs.tilematrix.horizontal.max(zoom), crs.tilematrix.vertical.max(zoom)]
      })
    }
  };
  return crs;
}

/**
 * Proj4Leaflet's `scale(zoom)` / `zoom(scale)` over a table of scales:
 * linear interpolation between levels.
 */
function scaleTable(resolutions: readonly number[]) {
  const scales = resolutions.map((r) => 1 / r);
  const closestBelow = (s: number): number | undefined => {
    let low: number | undefined;
    for (let i = scales.length; i--; ) {
      if (scales[i]! <= s && (low === undefined || low < scales[i]!)) low = scales[i];
    }
    return low;
  };
  return {
    scale(zoom: number): number {
      const iZoom = Math.floor(zoom);
      if (zoom === iZoom) return scales[zoom]!;
      const base = scales[iZoom]!;
      return base + (scales[iZoom + 1]! - base) * (zoom - iZoom);
    },
    zoom(scale: number): number {
      const down = closestBelow(scale);
      if (down === undefined) return -Infinity;
      const downZoom = scales.indexOf(down);
      if (scale === down) return downZoom;
      const next = scales[downZoom + 1];
      if (next === undefined) return Infinity;
      return (scale - down) / (next - down) + downZoom;
    }
  };
}

export interface TiledCrsDefinition {
  name: string;
  code: string;
  proj4: string;
  origin: [number, number];
  bounds: Bounds;
  resolutions: readonly number[];
  tileSize?: number;
  /** EPSG area of use; derived from `bounds` when omitted. */
  gcrsRange?: { lon: [number, number]; lat: [number, number] };
  /** The PCRS box whose corners, unprojected, give the gcrs range; `bounds` when omitted. */
  gcrsFrom?: () => Bounds;
}

/**
 * A `Proj.CRS`: proj4 for `project` / `unproject`, and the transformation
 * `(1, -origin.x, -1, origin.y)` scaled by `1 / resolutions[zoom]`.
 */
export function createTiledCrs(def: TiledCrsDefinition): TiledCrs {
  const converter = proj4('EPSG:4326', def.proj4);
  const table = scaleTable(def.resolutions);
  const [ox, oy] = def.origin;
  const crsObj: TiledCrs = {
    name: def.name,
    code: def.code,
    proj4: def.proj4,
    origin: def.origin,
    bounds: def.bounds,
    resolutions: def.resolutions,
    tileSize: def.tileSize ?? TILE_SIZE,
    crs: undefined as unknown as CrsAxes,
    project(lon, lat) {
      const p = converter.forward([lon, lat]);
      return [p[0]!, p[1]!];
    },
    unproject(x, y) {
      const ll = converter.inverse([x, y]);
      // Proj4Leaflet: 0 rather than NaN where there is no earth location.
      return [ll[0]! || 0, ll[1]! || 0];
    },
    scale: table.scale,
    zoom: table.zoom,
    transform(x, y, scale) {
      return [scale * (x - ox), scale * (oy - y)];
    },
    untransform(x, y, scale) {
      return [x / scale + ox, oy - y / scale];
    }
  };
  (crsObj as { crs: CrsAxes }).crs = crsAxes(
    () => crsObj,
    def.gcrsRange,
    def.gcrsFrom
  );
  return crsObj;
}

// ---- OSMTILE: Leaflet's CRS.EPSG3857 with MapML.js's options --------------

/** Web Mercator sphere radius, meters. */
const EARTH_RADIUS = 6378137;
/** Half the Web Mercator world width, meters (≈ 20037508.342789244). */
const HALF_CIRCUMFERENCE = Math.PI * EARTH_RADIUS;
/**
 * Web Mercator's valid latitude limit, degrees; beyond it the projection
 * runs to infinity, so latitudes are clamped before projecting.
 */
export const MAX_MERCATOR_LATITUDE = 85.05112878;

function createOsmtile(): TiledCrs {
  const bounds: Bounds = {
    min: [-20037508.342787, -20037508.342787],
    max: [20037508.342787, 20037508.342787]
  };
  const crsObj: TiledCrs = {
    name: 'OSMTILE',
    code: 'EPSG:3857',
    proj4:
      '+proj=merc +a=6378137 +b=6378137 +lat_ts=0 +lon_0=0 +x_0=0 +y_0=0 +k=1 +units=m +nadgrids=@null +wktext +no_defs',
    origin: [-20037508.342787, 20037508.342787],
    bounds,
    resolutions: [
      156543.0339, 78271.51695, 39135.758475, 19567.8792375, 9783.93961875,
      4891.969809375, 2445.9849046875, 1222.9924523438, 611.49622617188,
      305.74811308594, 152.87405654297, 76.437028271484, 38.218514135742,
      19.109257067871, 9.5546285339355, 4.7773142669678, 2.3886571334839,
      1.1943285667419, 0.59716428337097, 0.29858214168549, 0.14929107084274,
      0.074645535421371, 0.03732276771068573, 0.018661383855342865,
      0.009330691927671432495
    ],
    tileSize: TILE_SIZE,
    crs: undefined as unknown as CrsAxes,
    // Spherical Mercator (Leaflet SphericalMercator), latitude clamped.
    project(lon, lat) {
      const clamped = Math.max(Math.min(lat, MAX_MERCATOR_LATITUDE), -MAX_MERCATOR_LATITUDE);
      return [
        (lon * HALF_CIRCUMFERENCE) / 180,
        Math.log(Math.tan(((90 + clamped) * Math.PI) / 360)) * EARTH_RADIUS
      ];
    },
    unproject(x, y) {
      return [
        (x / HALF_CIRCUMFERENCE) * 180,
        (Math.atan(Math.exp(y / EARTH_RADIUS)) * 360) / Math.PI - 90
      ];
    },
    // Leaflet CRS.scale / zoom: 256 * 2^zoom.
    scale: (zoom) => TILE_SIZE * Math.pow(2, zoom),
    zoom: (scale) => Math.log(scale / TILE_SIZE) / Math.LN2,
    // Leaflet EPSG3857 transformation (0.5/πR, 0.5, -0.5/πR, 0.5).
    transform(x, y, scale) {
      return [
        scale * (x / (2 * HALF_CIRCUMFERENCE) + 0.5),
        scale * (-y / (2 * HALF_CIRCUMFERENCE) + 0.5)
      ];
    },
    untransform(x, y, scale) {
      return [
        2 * HALF_CIRCUMFERENCE * (x / scale - 0.5),
        2 * HALF_CIRCUMFERENCE * (0.5 - y / scale)
      ];
    }
  };
  (crsObj as { crs: CrsAxes }).crs = crsAxes(() => crsObj);
  return crsObj;
}

// ---- M.WGS84 / M.CBMTILE / M.APSTILE --------------------------------------

const WGS84 = createTiledCrs({
  name: 'WGS84',
  code: 'EPSG:4326',
  proj4: '+proj=longlat +ellps=WGS84 +datum=WGS84 +no_defs ',
  origin: [-180, +90],
  bounds: { min: [-180, -90], max: [180, 90] },
  resolutions: [
    0.703125, 0.3515625, 0.17578125, 0.087890625, 0.0439453125, 0.02197265625,
    0.010986328125, 0.0054931640625, 0.00274658203125, 0.001373291015625,
    0.0006866455078125, 0.0003433227539062, 0.0001716613769531, 0.0000858306884766,
    0.0000429153442383, 0.0000214576721191, 0.0000107288360596, 0.0000053644180298,
    0.0000026822090149, 0.0000013411045074, 0.0000006705522537, 0.0000003352761269
  ],
  // EPSG registry area of use, retrieved 2019-07-25
  gcrsRange: { lon: [-180.0, 180.0], lat: [-90.0, 90.0] }
});

const CBMTILE = createTiledCrs({
  name: 'CBMTILE',
  code: 'EPSG:3978',
  proj4:
    '+proj=lcc +lat_1=49 +lat_2=77 +lat_0=49 +lon_0=-95 +x_0=0 +y_0=0 +ellps=GRS80 +datum=NAD83 +units=m +no_defs',
  origin: [-34655800, 39310000],
  bounds: { min: [-34655800, -39000000], max: [10000000, 39310000] },
  resolutions: [
    38364.660062653464, 22489.62831258996, 13229.193125052918, 7937.5158750317505,
    4630.2175937685215, 2645.8386250105837, 1587.5031750063501, 926.0435187537042,
    529.1677250021168, 317.50063500127004, 185.20870375074085, 111.12522225044451,
    66.1459656252646, 38.36466006265346, 22.48962831258996, 13.229193125052918,
    7.9375158750317505, 4.6302175937685215, 2.6458386250105836, 1.5875031750063502,
    0.92604351875370428, 0.52916772500211673, 0.31750063500127002,
    0.18520870375074083, 0.11112522225044451, 0.066145965625264591
  ],
  // EPSG registry area of use, retrieved 2019-07-25
  gcrsRange: { lon: [-141.01, -47.74], lat: [40.04, 86.46] }
});

const APSTILE = createTiledCrs({
  name: 'APSTILE',
  code: 'EPSG:5936',
  proj4:
    '+proj=stere +lat_0=90 +lat_ts=50 +lon_0=-150 +k=0.994 +x_0=2000000 +y_0=2000000 +datum=WGS84 +units=m +no_defs',
  origin: [-2.8567784109255e7, 3.2567784109255e7],
  bounds: {
    min: [-28567784.109254867, -28567784.109254755],
    max: [32567784.109255023, 32567784.10925506]
  },
  resolutions: [
    238810.813354, 119405.406677, 59702.7033384999, 29851.3516692501, 14925.675834625,
    7462.83791731252, 3731.41895865639, 1865.70947932806, 932.854739664032,
    466.427369832148, 233.213684916074, 116.606842458037, 58.3034212288862,
    29.1517106145754, 14.5758553072877, 7.28792765351156, 3.64396382688807,
    1.82198191331174, 0.910990956788164, 0.45549547826179
  ],
  // EPSG registry area of use, retrieved 2019-07-25
  gcrsRange: { lon: [-180.0, 180.0], lat: [60.0, 90.0] }
});

const OSMTILE = createOsmtile();

const registry = new Map<string, TiledCrs>([
  ['OSMTILE', OSMTILE],
  ['WGS84', WGS84],
  ['CBMTILE', CBMTILE],
  ['APSTILE', APSTILE]
]);

/**
 * `M[projection]`: the tiled CRS of a MapML projection name. `GLOBE` (the
 * port's deprecated alias) is OSMTILE. Unknown names give `undefined`.
 */
export function getTiledCrs(projection: string): TiledCrs | undefined {
  const name = projection.toUpperCase();
  return registry.get(name === 'GLOBE' ? 'OSMTILE' : name);
}

/**
 * The names custom projections were defined under: as given and in upper
 * case, the two keys MapML.js's `defineCustomProjection` sets on `M`.
 */
const customNames = new Set<string>();

/** Whether `name` names a projection defined with {@link defineCustomTiledCrs}. */
export function isCustomProjection(name: string): boolean {
  return customNames.has(name);
}

/**
 * Define a custom TCRS from MapML.js's JSON template (`projection`,
 * `proj4string`, `origin`, `resolutions`, `bounds`, optional `tilesize`)
 * and return its name. Ports MapML.js `defineCustomProjection`
 * (`src/mapml-viewer.js`): the same errors, and a name already defined
 * (in any case) returns that name in upper case without redefining it.
 * As in MapML.js, the gcrs axes' range is the OSMTILE bounds unprojected
 * in the custom CRS.
 */
export function defineCustomTiledCrs(jsonTemplate: string): string {
  const t = JSON.parse(jsonTemplate) as {
    projection?: string;
    proj4string?: string;
    origin?: [number, number];
    resolutions?: number[];
    bounds?: [[number, number], [number, number]];
    tilesize?: number;
  };
  if (
    t === undefined ||
    t === null ||
    !t.proj4string ||
    !t.projection ||
    !t.resolutions ||
    !t.origin ||
    !t.bounds
  ) {
    throw new Error('Incomplete TCRS Definition');
  }
  if (t.projection.indexOf(':') >= 0) {
    throw new Error('":" is not permitted in projection name');
  }
  const upper = t.projection.toUpperCase();
  if (registry.has(upper)) return upper;
  const [a, b] = t.bounds;
  const crs = createTiledCrs({
    name: t.projection,
    code: t.projection,
    proj4: t.proj4string,
    origin: [t.origin[0], t.origin[1]],
    // Leaflet's bounds(): the box around the two corners, in any order.
    bounds: {
      min: [Math.min(a[0], b[0]), Math.min(a[1], b[1])],
      max: [Math.max(a[0], b[0]), Math.max(a[1], b[1])]
    },
    resolutions: t.resolutions,
    tileSize: [256, 512, 1024, 2048, 4096].includes(t.tilesize as number)
      ? (t.tilesize as number)
      : TILE_SIZE,
    gcrsFrom: () => OSMTILE.bounds
  });
  registry.set(upper, crs);
  customNames.add(t.projection);
  customNames.add(upper);
  return t.projection;
}

/** {@link getTiledCrs}, falling back to OSMTILE (`M.FALLBACK_PROJECTION`). */
export function tiledCrs(projection: string): TiledCrs {
  return getTiledCrs(projection) ?? OSMTILE;
}

/**
 * The zoom level of `to` whose scale is nearest that of `from` at `zoom`,
 * so that a projection change keeps the scale rather than the zoom number
 * (which means a different scale in each CRS). Nearest is by ratio of the
 * resolutions in metres per pixel (scale is multiplicative), the coarser
 * level on a tie; a degree of a geographic CRS counts as 2π·6378137/360 m,
 * as OpenLayers' EPSG:4326 does. Ports MapML.js `Util.nearestScaleZoom`.
 */
export function nearestScaleZoom(from: string, zoom: number, to: string): number {
  const metresPerUnit = (crs: TiledCrs): number =>
    /\+proj=(longlat|latlong|lonlat|latlon)\b/.test(crs.proj4) ? (2 * Math.PI * 6378137) / 360 : 1;
  const fromCrs = tiledCrs(from);
  const toCrs = tiledCrs(to);
  const level = Math.max(0, Math.min(fromCrs.resolutions.length - 1, Math.round(zoom)));
  const target = fromCrs.resolutions[level]! * metresPerUnit(fromCrs);
  const distance = (i: number): number =>
    Math.abs(Math.log((toCrs.resolutions[i]! * metresPerUnit(toCrs)) / target));
  let best = 0;
  for (let i = 1; i < toCrs.resolutions.length; i++) {
    if (distance(i) < distance(best)) best = i;
  }
  return best;
}
