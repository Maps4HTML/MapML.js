import type { MapmlProjection } from '../core/projection';
import type { PcrsBounds } from '../core/crs';
import type { MapmlView } from '../core/view';
import type { Locale } from '../i18n/locale';
import type { FeatureFocusItem } from './FeatureFocusIndex';
import type { ImageCrop, TileCorner } from '../core/template';
import type { TileZoom } from '../core/tileZoom';
import type { PaintOverrides } from '../core/paintExpressions';
import type { LayerGroup, RendererLayer } from '../core/LayerGroup';
import type { MetaTileParsedCallback } from './mapLibreMapmlTileProtocol';
import type {
  FeatureRendererLayer,
  ImageRendererLayer,
  MapmlTileRendererLayer,
  MapTileRunRendererLayer
} from '../core/RendererHandles';

export type { FeatureFocusItem } from './FeatureFocusIndex';

export interface RendererInitOptions {
  container: HTMLElement;
  projection: MapmlProjection;
  /**
   * Presentation / camera regime. Selects the MapLibre projection and
   * whether interactive rotation + tilt are enabled. Defaults to `map`.
   */
  view?: MapmlView;
  /** [longitude, latitude] */
  center: [number, number];
  /** MapML zoom (see {@link MapRenderer.getZoom}). */
  zoom: number;
  /** Initial camera rotation, in degrees. Only honoured in tilt-capable views. */
  bearing?: number;
  /** Initial camera tilt, in degrees. Only honoured in tilt-capable views. */
  pitch?: number;
  /** Optional lower MapML zoom bound; defaults to the projection's level 0. */
  minZoom?: number;
  /** Optional upper MapML zoom bound; defaults to the projection's deepest level. */
  maxZoom?: number;
  controls?: boolean;
  /**
   * Localized UI strings for renderer-owned controls (zoom, fullscreen,
   * attribution, geolocate). Keys use the renderer's own namespace —
   * for MapLibre that's `NavigationControl.ZoomIn`, `FullscreenControl.Enter`,
   * etc. — because we can't retroactively change MapLibre's stock
   * button labels without hijacking its constructor.
   *
   * Set once at map creation; changing the viewer's locale later won't
   * relabel these buttons, matching MapML.js which also picks locale
   * once per install.
   */
  locale?: Record<string, string>;
  /**
   * MapML {@link Locale} bundle. Used by renderer-owned surfaces that
   * MapLibre doesn't localise for us — currently the feature-popup
   * pipeline ("Zoom to here" link + `dfFeatureCaption` heading
   * fallback). Read once at init; subsequent viewer-locale changes
   * don't relabel already-open popups (matches MapML.js's
   * once-per-install policy).
   */
  mapmlLocale?: Locale;
  /**
   * Callback fired when the user activates a `<map-a>`-wrapped
   * feature via mouse click or keyboard Enter/Space. Reciever is
   * responsible for dispatching the link (see
   * `../core/featureLinks.ts#handleFeatureLink` for the MapML.js
   * `Util._handleLink` port). Optional — when absent, feature-link
   * activation is a no-op and the popup pipeline continues to
   * handle `<map-properties>` as before.
   *
   * Kept as an init-time hook (rather than an event on the map) so
   * the renderer doesn't have to know about `<mapml-viewer>` — the
   * viewer wires the callback with a bound `this`.
   */
  onFeatureLinkActivate?: (item: FeatureFocusItem) => void;
}

export interface RasterTileLayerOptions {
  /** Stable id assigned by the caller; used by `removeLayer`. */
  id: string;
  /** Fully-substituted tile URL templates (MapLibre interpolates `{z}/{x}/{y}`). */
  tiles: string[];
  /** Tile pixel size; defaults to 256. */
  tileSize?: number;
  /** `xyz` (default) or `tms` (y-flipped). */
  scheme?: 'xyz' | 'tms';
  /** Optional attribution HTML. */
  attribution?: string;
  minzoom?: number;
  maxzoom?: number;
  /**
   * Optional geographic bounding box `[west, south, east, north]`
   * in WGS84 degrees. When set, MapLibre only requests tiles that
   * intersect this box — the natural fit for a MapML `<map-link>`
   * whose `<map-input type="location">` min/max declare the
   * extent of available tiles (interpreted at the sibling
   * `<map-input type="zoom" value="…">`'s zoom when the inputs
   * are in `tilematrix` / `tcrs` space).
   */
  bounds?: [number, number, number, number];
  /** When false, the layer is added with `visibility: none`. */
  visible?: boolean;
  /**
   * The MapML CRS whose tile matrix the tiles are cut in (the
   * `<map-extent units>`); OSMTILE when absent. Where MapLibre's quad
   * tile zoom isn't the CRS's tile zoom (WGS84), the renderer maps one
   * onto the other.
   */
  projection?: string;
  /**
   * Present when, at some zoom in the link's range, its tiles are
   * fetched at another zoom (`core/tileZoom.ts` {@link TileZoom}): a
   * zoom input `step`, or beyond its native zooms. They are then drawn
   * scaled.
   */
  tileZoom?: TileZoom;
}

/**
 * Options for a WMS-style raster tile layer driven by a
 * `<map-link rel="tile">` tref whose variables include four
 * viewport-corner location inputs (`{txmin},{tymin},{txmax},{tymax}`
 * with `position="…"`). The renderer wraps `templateUrl` behind a
 * `mapmlwmstile://` protocol handler that computes each tile's PCRS
 * (or GCRS) bbox from MapLibre's `z/x/y` and substitutes the corner
 * tokens per request.
 *
 * Every non-corner variable is already substituted into `templateUrl`
 * by the template engine before the caller reaches this method;
 * only `cornerMap`'s keys remain unresolved (plus MapLibre-native
 * `{z}`/`{x}`/`{y}` tokens if the tref referenced them).
 *
 * Each corner token is substituted in the coordinate system its
 * {@link TileCorner} names: the tile's pcrs box, or (`gcrs-…`, from a
 * `<map-input>` whose `axis` is `longitude` or `latitude`) the
 * longitude/latitude box covering it.
 */
export interface WmsTileLayerOptions {
  /** Stable id assigned by the caller; used by `removeLayer`. */
  id: string;
  /**
   * Tref with every non-corner variable already substituted. The
   * remaining `{name}` tokens are all keys of {@link cornerMap}. May
   * also contain MapLibre-native `{z}`/`{x}`/`{y}` tokens that the
   * outer tile URL template expands before the protocol handler runs.
   */
  templateUrl: string;
  /** Token name → which of the tile's four cardinal edges it resolves to, in which CS. */
  cornerMap: Record<string, TileCorner>;
  /** Tile pixel size; defaults to 256. */
  tileSize?: number;
  /** `xyz` (default) or `tms` (y-flipped). */
  scheme?: 'xyz' | 'tms';
  /** Optional attribution HTML. */
  attribution?: string;
  minzoom?: number;
  maxzoom?: number;
  /**
   * Optional geographic bounding box `[west, south, east, north]`
   * in WGS84 degrees. See {@link RasterTileLayerOptions.bounds}.
   */
  bounds?: [number, number, number, number];
  /** When false, the layer is added with `visibility: none`. */
  visible?: boolean;
  /**
   * The MapML CRS whose tile matrix the tiles are cut in; OSMTILE when
   * absent. See {@link RasterTileLayerOptions.projection}.
   */
  projection?: string;
  /** See {@link RasterTileLayerOptions.tileZoom}. */
  tileZoom?: TileZoom;
}

/**
 * Options for a `<map-tile>` contiguous-run raster layer. Unlike
 * {@link RasterTileLayerOptions} (whose tiles come from a URL
 * template) or {@link WmsTileLayerOptions} (whose tiles come from a
 * per-request-computed bbox), a `<map-tile>` run's tiles are a sparse
 * set of author-supplied `src` URLs keyed by explicit `col`/`row`/
 * `zoom`. The renderer wraps them behind a `mapmltile://` protocol
 * handler (see {@link MapTileRunLayerOptions.tiles}).
 *
 * `tiles` keys are the `<map-tile>`s' own `"zoom/col/row"` in
 * {@link MapTileRunLayerOptions.projection}'s tile matrix.
 */
export interface MapTileRunLayerOptions {
  /** Stable id assigned by the caller; used by `remove`. */
  id: string;
  /**
   * Sparse tile table: `"z/x/y"` → absolute `src` URL. The renderer
   * registers this behind the shared `mapmltile://` protocol handler
   * and rebuilds a raster source whose template resolves each visible
   * cell against the table.
   */
  tiles: Map<string, string>;
  /** Tile pixel size; defaults to 256. */
  tileSize?: number;
  /** Optional attribution HTML. */
  attribution?: string;
  /**
   * Optional geographic bounding box `[west, south, east, north]` in
   * WGS84 degrees — the union of the run's tile extents. Lets MapLibre
   * skip requesting cells the run can't fill. See
   * {@link RasterTileLayerOptions.bounds}.
   */
  bounds?: [number, number, number, number];
  /** Lowest `zoom` present in the run. */
  minzoom?: number;
  /** Highest `zoom` present in the run. */
  maxzoom?: number;
  /** When false, the layer is added with `visibility: none`. */
  visible?: boolean;
  /**
   * The MapML CRS whose tile matrix the `<map-tile>`s are cut in; OSMTILE when
   * absent. See {@link RasterTileLayerOptions.projection}.
   */
  projection?: string;
}

/**
 * Options for a `<map-link rel="tile" type="text/mapml">` templated
 * MapML-tile layer. The tref points at a per-tile *MapML document*
 * (GeoServer's `mapmlusetiles:true;mapmlusefeatures:true` output)
 * rather than an image. The renderer wraps the template behind the
 * `mapmlmetatile://` protocol handler: MapLibre drives the tile grid,
 * the handler fetches + parses each tile's MapML, and returns the
 * `<map-tile src>` bytes for the requested *run index* (one raster
 * source per stacked raster layer). `<map-feature>`s in each tile are
 * surfaced to {@link onTileParsed} for the owning `<map-link>` to
 * harvest into its own GeoJSON source.
 *
 * The tref's `<map-input units="tilematrix">` `col`/`row` are tiles of
 * {@link MapmlTileLayerOptions.projection}'s matrix (OSMTILE, WGS84 or
 * APSTILE).
 */
/**
 * Options for a `<map-link rel="tile">` without a `tref`: tiles drawn
 * by the author (MapML.js's custom tiles). The renderer gives each tile
 * covering the map an empty `<div>` laid out over it, and reports it
 * through {@link onTile} so the link can announce it.
 */
export interface CustomTileLayerOptions {
  /** Stable id assigned by the caller. */
  id: string;
  /** The MapML CRS whose tile matrix the tiles are cut in. */
  projection: string;
  /**
   * The tile zooms (the link's zoom input's `min`/`max`): beyond them
   * the nearest one's tiles are shown, scaled.
   */
  minNativeZoom: number;
  maxNativeZoom: number;
  /** The zoom input's `step` (`core/tileZoom.ts` `clampZoom`); 1 for none. */
  step?: number;
  /** When false, nothing is drawn. */
  visible?: boolean;
  /** Whether the link is in view (its zoom range and extent). */
  inView: () => boolean;
  /** A tile's `<div>` was created: `x`/`y` are its column and row. */
  onTile: (tile: { x: number; y: number; zoom: number; element: HTMLElement }) => void;
}

export interface MapmlTileLayerOptions {
  /** Stable id assigned by the caller; used by `remove`. */
  id: string;
  /**
   * Tile URL template carrying `{z}`/`{x}`/`{y}` tokens (already
   * resolved against the link's base). Fetched as `text/mapml`.
   * When {@link cornerMap} is set, the template instead carries the
   * four `{corner}` bbox tokens (WMS GetMap-per-tile form).
   */
  template: string;
  /**
   * When set, {@link template} is a WMS-bbox document URL whose
   * `{token}` placeholders resolve to each tile's bbox corners (the
   * shape GeoServer emits for `rel="tile" type="text/mapml"` when the
   * layer's tile cache is dropped). Absent → a `{z}`/`{x}`/`{y}` WMTS
   * template.
   */
  cornerMap?: Record<string, TileCorner>;
  /** Tile row scheme (`'xyz'` default, `'tms'` inverts the row). */
  scheme?: 'xyz' | 'tms';
  /**
   * Number of raster run sources to create up front (default 1). Grown
   * on demand via the handle's `setRunCount` when a fetched tile
   * reveals more stacked `<map-tile>` runs than modelled.
   */
  runCount?: number;
  /** Tile pixel size; defaults to 256. */
  tileSize?: number;
  /** Optional attribution HTML. */
  attribution?: string;
  /**
   * Optional geographic bounding box `[west, south, east, north]` in
   * WGS84 degrees. Applied to every run source so MapLibre skips
   * tiles outside the layer's declared extent — keeps GeoServer from
   * being asked for cells that will only ever return over-bound
   * padding features. See {@link RasterTileLayerOptions.bounds}.
   */
  bounds?: [number, number, number, number];
  /** Lowest zoom the tile template is valid at. */
  minzoom?: number;
  /** Highest zoom the tile template is valid at. */
  maxzoom?: number;
  /** When false, the run sources are added with `visibility: none`. */
  visible?: boolean;
  /**
   * Fired once per unique tile after its MapML document is parsed, so
   * the owning `<map-link>` can harvest `<map-feature>`s and grow the
   * run-source set.
   */
  onTileParsed?: MetaTileParsedCallback;
  /**
   * The MapML CRS whose tile matrix the tiles are cut in; OSMTILE when
   * absent. See {@link RasterTileLayerOptions.projection}.
   */
  projection?: string;
  /** See {@link RasterTileLayerOptions.tileZoom}. */
  tileZoom?: TileZoom;
}

/**
 * Options for a per-`<map-layer>` aggregated GeoJSON feature collection.
 *
 * The renderer maintains a single source per `id` and three "sub-layer"
 * ids derived from it — one each for polygon fill, polyline / polygon
 * stroke, and point — so a mixed feature collection renders in a single
 * pass without the author having to manage stack order. The composite
 * `id` is what the caller passes to {@link MapRenderer.setLayerVisibility}
 * / {@link MapRenderer.setLayerOpacity} / {@link MapRenderer.moveLayer};
 * the renderer fans the operation out across the sub-layers internally.
 */
export interface FeatureCollectionLayerOptions {
  /** Stable id assigned by the caller. */
  id: string;
  /** GeoJSON FeatureCollection to render. */
  data: GeoJSON.FeatureCollection;
  /** When false, the composite layer is added with `visibility: none`. */
  visible?: boolean;
  /** Optional attribution HTML (concatenated onto MapLibre's popover). */
  attribution?: string;
}

/**
 * Options for a WMS-style single-image overlay driven by a
 * `<map-link rel="image">` template.
 *
 * MapLibre's `type: "image"` source takes a URL + four corner
 * coordinates and stretches the image to fit. The corners are
 * `[lon, lat]` pairs in top-left, top-right, bottom-right, bottom-left
 * order — matches MapLibre's `ImageSourceSpecification.coordinates`
 * shape verbatim. Callers regenerate `url` and `coordinates` for the
 * current viewport on each `moveend` and pass them through
 * {@link MapRenderer.updateImageLayer}.
 */
export interface ImageLayerOptions {
  /** Stable id assigned by the caller; used by `updateImageLayer` / `removeLayer`. */
  id: string;
  /** Fully-substituted request URL. */
  url: string;
  /** Corner coordinates: `[top-left, top-right, bottom-right, bottom-left]` in `[lon, lat]`. */
  coordinates: [
    [number, number],
    [number, number],
    [number, number],
    [number, number]
  ];
  /**
   * The rows of the image to draw (fractions of its height from its
   * top), placed at `coordinates`; the whole image when absent.
   */
  crop?: ImageCrop;
  /** When false, the layer is added with `visibility: none`. */
  visible?: boolean;
  /** Optional attribution HTML. */
  attribution?: string;
}

/**
 * Just the mutable slice of {@link ImageLayerOptions} — everything a
 * per-`moveend` refresh cycle changes. Called from the `<map-link>`
 * moveend listener each time the viewport shifts.
 */
export interface ImageLayerUpdate {
  url: string;
  coordinates: [
    [number, number],
    [number, number],
    [number, number],
    [number, number]
  ];
  crop?: ImageCrop;
}

/**
 * Options for a vector-tile layer driven by a `<map-link rel="tile">`
 * plus a sibling `<map-link rel="stylesheet"
 * type="application/vnd.maplibre-style+json">`.
 *
 * Two source formats share this shape (the stylesheet + `layers[]`
 * pipeline is identical between them):
 *
 *   - **PMTiles archive** (`type="application/pmtiles"`, discriminator
 *     `source: 'pmtiles'`). The renderer registers the `pmtiles://`
 *     protocol handler on first use (idempotent) and creates a
 *     `type: "vector"` source whose `url` is
 *     `pmtiles://<tileUrl>`.
 *   - **XYZ MVT tiles** (`type="application/vnd.mapbox-vector-tile"`,
 *     discriminator `source: 'xyz-mvt'`). Plain HTTP delivery; no
 *     protocol handler needed. Creates a `type: "vector"` source
 *     whose `tiles` array is the fully-substituted tref (author-
 *     named `{col}`/`{row}`/`{level}` already rewritten to MapLibre-
 *     native `{x}`/`{y}`/`{z}` by the URL-template engine).
 *
 * Every entry in {@link VectorTileLayerCommonOptions.styleLayers} is
 * added as a MapLibre style layer pointing at the composite source;
 * the `source` field of each style-layer spec is overwritten with
 * the source id we choose, so authors don't need to know it in
 * advance. `id` on each style layer is namespaced with the composite
 * `id` so multiple vector-tile layers on the same page don't collide.
 *
 * The style layers array is the MapLibre style spec's `layers[]`
 * shape verbatim
 * (see https://maplibre.org/maplibre-style-spec/layers/) with one
 * small extension: the `source` field is optional and, when present,
 * is ignored \u2014 the renderer always substitutes the composite source id.
 */
export interface VectorTileLayerCommonOptions {
  /** Stable id assigned by the caller; used by `removeLayer`. */
  id: string;
  /**
   * MapLibre style-spec layer specifications to add against this
   * source. Each entry's `source` field is overwritten with the
   * composite source id; each entry's `id` is namespaced to avoid
   * cross-layer collisions.
   */
  styleLayers: ReadonlyArray<Record<string, unknown>>;
  /**
   * Optional glyphs URL template (MapLibre style-spec top-level
   * `glyphs` field). Required for `symbol` layers with a
   * `text-field` to render; a stylesheet that draws labels should
   * ship one along with the layers.
   *
   * When set, the renderer forwards the value to `map.setGlyphs`
   * so subsequent `symbol` layers on the same map can resolve
   * fonts. Repeated calls with the same URL are effectively
   * no-ops (MapLibre re-fetches only the ranges it needs), so
   * multiple vector-tile handles on the same page pointing at the
   * same font server cost one glyph fetch per range.
   */
  glyphs?: string;
  /**
   * Optional sprite (MapLibre style-spec top-level `sprite` field: a
   * URL, or an array of `{ id, url }`). Required for icons
   * (`icon-image`) and `*-pattern` fills. Forwarded to
   * `map.setSprite`, which, like `glyphs`, is one per map.
   */
  sprite?: string | Array<{ id: string; url: string }>;
  /** Optional attribution HTML. */
  attribution?: string;
  minzoom?: number;
  maxzoom?: number;
  /**
   * Optional geographic bounding box `[west, south, east, north]`
   * in WGS84 degrees. See {@link RasterTileLayerOptions.bounds}.
   */
  bounds?: [number, number, number, number];
  /** When false, the layer is added with `visibility: none`. */
  visible?: boolean;
}

/**
 * PMTiles archive variant of {@link VectorTileLayerOptions}. The
 * archive URL is passed unmodified (or already prefixed with
 * `pmtiles://`); the handle wraps it in the scheme if needed.
 */
export interface PmtilesArchiveOptions extends VectorTileLayerCommonOptions {
  source: 'pmtiles';
  /**
   * The archive URL. Absolute URL to a `.pmtiles` archive; the
   * renderer prefixes it with `pmtiles://` before handing it to
   * MapLibre.
   */
  tileUrl: string;
}

/**
 * XYZ MVT variant of {@link VectorTileLayerOptions}. Tiles are
 * fetched over plain HTTP by MapLibre's native tile loader; no
 * protocol handler is registered.
 */
export interface XyzMvtOptions extends VectorTileLayerCommonOptions {
  source: 'xyz-mvt';
  /**
   * Fully-substituted tile URL template(s). Author-named variables
   * (`{col}`, `{row}`, `{level}`, or MapLibre-native `{x}`/`{y}`/`{z}`)
   * must already be rewritten to `{x}`/`{y}`/`{z}` by the URL-
   * template engine before reaching the renderer.
   */
  tiles: readonly string[];
  /** `xyz` (default) or `tms` (y-flipped). */
  scheme?: 'xyz' | 'tms';
}

/**
 * Discriminated union of vector-tile layer options. Callers pick a
 * variant via the `source` discriminator; the renderer branches on
 * it to shape the underlying MapLibre source spec.
 */
export type VectorTileLayerOptions = PmtilesArchiveOptions | XyzMvtOptions;

/**
 * @deprecated Use {@link VectorTileLayerOptions} directly. Retained
 * as an alias for the pmtiles-only variant so pre-MVT callers keep
 * compiling; new code should discriminate on `source`.
 */
export type PmtilesLayerOptions = PmtilesArchiveOptions;

/**
 * Renderer-agnostic contract that the MapML custom elements depend on.
 *
 * The MapLibre implementation lives in `./MapLibreRenderer.ts`. A future
 * Leaflet implementation could conform to the same interface so both renderers
 * can be exercised by the same MapML element layer.
 *
 * The interface will grow as porting work proceeds (image layers, feature
 * layers, control registration, event subscription, point/feature querying).
 */
export interface MapRenderer {
  init(options: RendererInitOptions): void | Promise<void>;
  /** `zoom` is a MapML zoom (see {@link getZoom}). */
  setView(center: [number, number], zoom: number): void;
  /**
   * The map's current zoom as a MapML zoom: the level of the viewer's
   * projection whose resolution is on screen (on a globe, at its
   * equator), fractional between levels.
   * Every zoom the renderer takes or returns is in these units; only
   * {@link toNativeZoom} / {@link toMapmlZoom} cross into the underlying
   * map library's own zoom scale.
   */
  getZoom(): number;
  /**
   * MapML zoom → the underlying map library's zoom, for a view centred at
   * latitude `lat` (default: the map's centre). On a globe a MapML zoom
   * is the globe's size, so the library's zoom for it varies with the
   * latitude (`core/zoomScale.ts` `globeToFlatZoom`).
   */
  toNativeZoom(zoom: number, lat?: number): number;
  /** The underlying map library's zoom → MapML zoom (see {@link toNativeZoom}). */
  toMapmlZoom(nativeZoom: number, lat?: number): number;
  /** The map's zoom range, as MapML zooms. */
  getZoomRange(): { minZoom: number; maxZoom: number };
  /** Limit the map's zoom to a range of MapML zooms, moving it into the range. */
  setZoomRange(minZoom: number, maxZoom: number): void;
  /**
   * True while a zoom gesture that stopped between MapML levels waits to
   * settle on one: its `zoomend` / `moveend` describe a view that is
   * about to change, which the viewer leaves out of its history.
   */
  isSettlingZoom(): boolean;
  /**
   * The viewport's PCRS bounds in the viewer's projection, or null before
   * init. Their top-left is rounded to a whole TCRS pixel, as Leaflet
   * rounds its pixel origin, unless `round` is false. With `zoom`, the
   * viewport's size around its centre at that MapML zoom's scale
   * (Leaflet's `getPixelBounds(center, zoom)`).
   */
  getViewPcrsBounds(options?: { round?: boolean; zoom?: number }): PcrsBounds | null;
  /**
   * Centre on PCRS `bounds` at the deepest whole MapML level showing all
   * of them, clamped to the given MapML zoom range.
   */
  fitPcrsBounds(bounds: PcrsBounds, options?: { minZoom?: number; maxZoom?: number }): void;
  /**
   * The deepest whole MapML level showing all of PCRS `bounds` (MapML.js
   * `Util.getMaxZoom`, unclamped).
   */
  getFitZoom(bounds: PcrsBounds): number;
  /**
   * MapML.js `Util.getMaxZoom(bounds, map, minZoom, maxZoom)`: the deepest
   * whole MapML level showing all of PCRS `bounds`, searched from the
   * current zoom. `maxZoom` stops a search that zooms in and `minZoom` one
   * that zooms out, so the result can be outside `[minZoom, maxZoom]`.
   */
  getMaxZoom(bounds: PcrsBounds, minZoom: number, maxZoom: number): number;
  /**
   * Switch the presentation / camera regime: sets the MapLibre projection
   * and enables or disables interactive rotation + tilt for the given view.
   */
  applyViewMode(view: MapmlView): void;
  /**
   * Draw the map in another MapML projection (a live `projection`
   * change), centred on `center` (lng/lat) at MapML zoom `zoom`. Layers
   * are not converted; the viewer re-attaches them. Resolves when the
   * map can load sources in the new projection.
   */
  setProjection(
    projection: MapmlProjection,
    view: MapmlView,
    center: [number, number],
    zoom: number
  ): Promise<void>;
  destroy(): void;

  /** Resolves once the underlying map is ready to accept sources/layers. */
  whenReady(): Promise<void>;

  /**
   * Root of the renderer's `LayerGroup` tree. `<map-layer>` /
   * `<map-extent>` groups attach here (Stages 6–8); the id-keyed
   * `addXxxLayer` methods below are transitional adapters that
   * bookkeep handles in a side-map until element migration is
   * complete.
   */
  readonly root: LayerGroup;

  // ── factory API (Stages 6+ callers) ─────────────────────────────
  /**
   * Create a raster tile layer and return its handle. The handle
   * owns its MapLibre source + layer; callers add it to a
   * `LayerGroup` (which retains the reference) and call methods on
   * the handle directly instead of routing through id-keyed
   * renderer methods.
   */
  createRasterTileLayer(options: RasterTileLayerOptions): RendererLayer;
  createWmsTileLayer(options: WmsTileLayerOptions): RendererLayer;
  /**
   * Create a `<map-tile>` contiguous-run raster layer and return its
   * handle. The run's author-supplied `src` URLs are served on demand
   * behind the shared `mapmltile://` protocol handler. See
   * {@link MapTileRunLayerOptions}.
   */
  createMapTileRunLayer(options: MapTileRunLayerOptions): MapTileRunRendererLayer;
  /**
   * Create a `<map-link rel="tile" type="text/mapml">` templated
   * MapML-tile layer and return its handle. The tref template is served
   * behind the `mapmlmetatile://` protocol handler; the handle owns one
   * raster source per stacked `<map-tile>` run and grows that set on
   * demand. See {@link MapmlTileLayerOptions}.
   */
  createMapmlTileLayer(options: MapmlTileLayerOptions): MapmlTileRendererLayer;
  /**
   * Create the layer of a `<map-link rel="tile">` without a `tref`,
   * whose tiles the author draws. See {@link CustomTileLayerOptions}.
   */
  createCustomTileLayer(options: CustomTileLayerOptions): RendererLayer;
  createImageLayer(options: ImageLayerOptions): ImageRendererLayer;
  createFeatureCollectionLayer(
    options: FeatureCollectionLayerOptions
  ): FeatureRendererLayer;
  /**
   * Create a vector-tile layer and return its handle. Two source
   * shapes are supported via the `source` discriminator on
   * {@link VectorTileLayerOptions}:
   *
   *   - `'pmtiles'` \u2014 PMTiles archive. The renderer registers the
   *     `pmtiles://` protocol handler on first use (module-scoped)
   *     and creates a `type: "vector"` source with a `pmtiles://`-
   *     prefixed URL.
   *   - `'xyz-mvt'` \u2014 XYZ MVT tiles delivered over plain HTTP. No
   *     protocol handler; creates a `type: "vector"` source with a
   *     `tiles` array. Author-named tref variables must already be
   *     rewritten to MapLibre-native `{x}`/`{y}`/`{z}` by the URL-
   *     template engine.
   *
   * Both shapes add one MapLibre style layer per entry in
   * {@link VectorTileLayerCommonOptions.styleLayers}. See
   * {@link VectorTileLayerOptions} for the full contract.
   */
  createVectorTileLayer(options: VectorTileLayerOptions): RendererLayer;

  /**
   * Look up the handle previously stored by an id-keyed `add…Layer`
   * adapter. Used by transitional element shims (`<map-extent>.registerChildLayer`
   * etc.) to forward id-based inputs into the handle-based `LayerGroup`
   * API. Deleted in Stage 9 alongside the id-keyed adapters.
   */
  getHandle(id: string): RendererLayer | undefined;

  // ── legacy id-keyed API (element-side callers, Stages 0–7) ──────
  //
  // Kept during element migration so `<map-link>` / `<map-layer>` /
  // `<map-extent>` code can migrate one at a time. These are
  // implemented as thin adapters on top of the factory API in
  // MapLibreRenderer.ts. Stage 9 deletes them entirely.

  addRasterTileLayer(options: RasterTileLayerOptions): void;
  /**
   * Register a `<map-link rel="tile">` layer whose tref requires
   * per-tile bbox substitution (WMS `GetMap`-per-tile shape). See
   * {@link WmsTileLayerOptions} for the payload shape.
   *
   * The renderer registers a `mapmlwmstile://` protocol handler on
   * first use; subsequent calls reuse the same handler. `removeLayer(id)`
   * unregisters the per-id template so the protocol handler stops
   * receiving requests for the removed layer.
   */
  addWmsTileLayer(options: WmsTileLayerOptions): void;
  /**
   * Register (or update) a composite GeoJSON feature layer. Passing an
   * existing `id` replaces the underlying source data without tearing
   * down the sub-layers, so subsequent `<map-feature>` insertions /
   * mutations don't blink the map.
   */
  addOrUpdateFeatureCollection(options: FeatureCollectionLayerOptions): void;
  /**
   * Register a WMS-style single-image overlay. Backed by MapLibre's
   * native `type: "image"` source; the raster layer produced by this
   * call is torn down (source and all) by {@link removeLayer}. Passing
   * an existing `id` is a no-op — callers use {@link updateImageLayer}
   * to swap the URL + coordinates on subsequent `moveend`s.
   */
  addImageLayer(options: ImageLayerOptions): void;
  /**
   * Refresh the URL + corner coordinates of an image layer previously
   * registered via {@link addImageLayer}. No-op when the id isn't
   * registered. Called from the `<map-link rel="image">` moveend
   * listener.
   */
  updateImageLayer(id: string, update: ImageLayerUpdate): void;
  removeLayer(id: string): void;
  /**
   * Move the layer with `id` so it renders above the layer with
   * `beforeId`, or to the top of the stack when `beforeId` is omitted.
   * No-op when `id` isn't registered. Used to keep the renderer's z-order
   * in sync with `<map-layer>` / `<map-extent>` DOM order after
   * drag-to-reorder in the layer control.
   */
  moveLayer(id: string, beforeId?: string): void;
  setLayerVisibility(id: string, visible: boolean): void;
  /** Opacity in [0..1]. For raster layers this maps to `raster-opacity`. */
  setLayerOpacity(id: string, opacity: number): void;

  /**
   * Publish the feature-focus set for `sourceId` — the composite
   * GeoJSON source's `<map-feature>` descriptors used by the
   * keyboard-focus proxy pipeline. Passing an empty array clears
   * the set (matches `removeLayer` semantics for feature composites).
   *
   * The renderer maintains one focus proxy `<button>` per item,
   * anchored to each feature's centroid inside the map container.
   * Ordering / sorting / tabindex-juggling is renderer-internal;
   * callers only ever describe the *set* of items eligible for
   * keyboard focus. See {@link FeatureFocusItem} for the item shape.
   *
   * Not part of the initial renderer contract (Leaflet already
   * exposes SVG-path focus targets natively) — added when the
   * MapLibre canvas port needed to fabricate the missing DOM. Any
   * future renderer that inherits per-feature DOM focus from its
   * geometry backing may safely no-op this method.
   */
  setFeatureFocusItems(sourceId: string, items: readonly FeatureFocusItem[]): void;

  /**
   * Apply a bundle of paint-property overrides to the fill / line /
   * circle sub-layers of a composite feature source. Callers pass the
   * output of
   * {@link ../core/paintExpressions.compilePaintOverrides}; the
   * renderer forwards each entry to `map.setPaintProperty(subId,
   * prop, expr)`. Properties absent from the bundle are reset to the
   * renderer's baseline defaults (kept in sync with
   * `DEFAULT_FEATURE_PAINT` in
   * `../core/paintExpressions.ts`), so removing a `<map-style>` block
   * restores the pre-style look without teardown.
   *
   * No-op when `sourceId` has no registered feature sub-layers
   * (matches `setLayerOpacity` / `setLayerVisibility` semantics for
   * an unknown id). Registered layers acquired *after* this call
   * inherit the last-applied overrides via the same wiring.
   *
   * Not part of the initial renderer contract — added when
   * `<map-style>` landed. Non-MapLibre renderers can no-op this
   * method if their feature painting is driven by a different
   * mechanism (e.g. SVG-CSS in a hypothetical Leaflet port).
   */
  setFeatureStyle(sourceId: string, overrides: PaintOverrides): void;

  /**
   * Open a content popup at `lngLat` with a sequence of feature-shaped
   * property bags. Same shape used by `<map-feature>` click popups:
   * `caption` + `propertiesHtml` + optional `centerLng` / `centerLat` /
   * `zoom` for the "Zoom to here" link. Consumed by
   * `<map-link rel="query">` to surface server-returned identify
   * responses without the caller having to know MapLibre's popup API.
   *
   * When `features.length > 1` the popup's nav bar renders the
   * `1/N` counter with enabled prev/next buttons that cycle through
   * the array. Single-entry arrays render as `1/1` with prev/next
   * disabled (matching the static feature-click popup shape).
   *
   * `index` (defaults to 0) is the entry displayed on open. Callers
   * typically pass 0; MapML.js's `rel="query"` opener starts at 0
   * too. Values are clamped to `[0, features.length - 1]`.
   *
   * Passing an empty `features` array is a no-op \u2014 the caller
   * should suppress the popup when the server returned nothing
   * interpretable.
   */
  openContentPopup(options: {
    lngLat: [number, number];
    features: ReadonlyArray<Record<string, unknown>>;
    index?: number;
  }): void;

  /**
   * Dismiss the content popup when — and only when — it is currently
   * showing a `<map-link rel="query">` response. Used by the viewer to
   * retract a stale query result when a contributing layer / extent is
   * unchecked or removed, matching MapML.js (where the query popup is
   * bound to the queried layer and closes when that layer leaves the
   * map). Static `<map-feature>` click popups are left untouched.
   */
  closeQueryPopup(): void;
}
