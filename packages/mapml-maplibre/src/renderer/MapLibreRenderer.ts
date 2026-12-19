import * as maplibregl from 'maplibre-gl';
import type { Map as MapLibreMap, IControl, ControlPosition } from 'maplibre-gl';

import type {
  FeatureCollectionLayerOptions,
  ImageLayerOptions,
  ImageLayerUpdate,
  MapmlTileLayerOptions,
  CustomTileLayerOptions,
  MapRenderer,
  MapTileRunLayerOptions,
  RasterTileLayerOptions,
  RendererInitOptions,
  VectorTileLayerOptions,
  WmsTileLayerOptions
} from './MapRenderer';
import { FeatureFocusIndex, type FeatureFocusItem } from './FeatureFocusIndex';
import type { FeatureIndexHost } from './FeatureIndexOverlay';
import type { Locale } from '../i18n/locale';
import { defaultLocale } from '../i18n/locale';
import { viewProfile, type MapmlView } from '../core/view';
import type { MapmlProjection } from '../core/projection';
import {
  gcrsToPcrs,
  pcrsToGcrs,
  pcrsToTcrs,
  projectionMaxZoom,
  tcrsToPcrs,
  type PcrsBounds
} from '../core/crs';
import {
  flatToGlobeZoom,
  globeToFlatZoom,
  mapLibreResolution,
  mapLibreZoomSnap,
  toMapLibreZoom,
  toMapmlZoom,
  wholeMapmlZoom
} from '../core/zoomScale';
import { installZoomSnap, type ZoomScale, type ZoomSnap } from './zoomSnap';
import {
  ensureMapLibreProjection,
  whenProjectionReady
} from './maplibreProjection';
import { LayerGroup, type RendererLayer } from '../core/LayerGroup';
import type {
  FeatureRendererLayer,
  ImageRendererLayer,
  MapmlTileRendererLayer,
  MapTileRunRendererLayer
} from '../core/RendererHandles';
import type { PaintOverrides } from '../core/paintExpressions';
import {
  MapLibreFeatureHandle,
  MapLibreImageHandle,
  MapLibreMapmlTileHandle,
  MapLibreMapTileRunHandle,
  MapLibreRasterTileHandle,
  MapLibreVectorTileHandle,
  MapLibreWmsTileHandle,
  MAPML_ZOOM_STATE,
  type FeatureHandleEnvironment
} from './MapLibreLayers';
import { MapLibreCustomTileHandle } from './MapLibreCustomTiles';

const isWholeLevel = (zoom: number): boolean => Math.abs(zoom - Math.round(zoom)) < 1e-6;

const EMPTY_STYLE = {
  version: 8 as const,
  sources: {},
  layers: []
};

/** Leaflet's `SphericalMercator.MAX_LATITUDE`. */
const MAX_MERCATOR_LATITUDE = 85.0511287798;

export class MapLibreRenderer implements MapRenderer {
  #map: MapLibreMap | undefined;
  /** The viewer's MapML projection; fixes the MapML ↔ MapLibre zoom scale. */
  #projection: MapmlProjection = 'OSMTILE';
  #ready: Promise<void> | undefined;
  /** Keeps the map on whole MapML zoom levels (see `zoomSnap.ts`). */
  #zoomSnap: ZoomSnap | undefined;
  /**
   * Whether the map is drawn on MapLibre's globe, where a MapML zoom is
   * the globe's size rather than MapLibre's zoom (see `core/zoomScale.ts`
   * {@link globeToFlatZoom}).
   */
  #globe = false;
  /**
   * Shared popup for `<map-featurecaption>` hover / focus tooltips.
   * One popup is reused across every composite feature layer — MapML.js
   * gets the same shape from Leaflet's per-geometry
   * `bindTooltip(title, { interactive: true, sticky: true })` in
   * `MapFeatureLayer._geometryToLayer`, which lazily mounts one
   * tooltip element per feature. We collapse to a single instance
   * here because MapLibre's event model is layer-scoped, not
   * feature-scoped, and a single hover surface is all we ever
   * expose to the user at a time.
   */
  #featurePopup: maplibregl.Popup | undefined;

  /**
   * MapML.js's link preview (path.js `attachLinkHandler`): a
   * `.mapml-link-preview` toast at the map's bottom left showing the
   * resolved `href` of the link under the pointer, or of the linked
   * stop a key was released on.
   */
  #linkPreview: HTMLDivElement | undefined;
  /**
   * Click-scoped popup for `<map-properties>` content. A separate
   * instance from {@link #featurePopup} so hover-caption + click-open
   * can coexist without stomping each other (MapLibre's `Popup` is
   * single-shot: `addTo` on one anchor point retracts a previous
   * anchor). Reused across clicks so a second feature-click replaces
   * the first popup rather than stacking.
   */
  #featureContentPopup: maplibregl.Popup | undefined;

  /**
   * Keyboard-focus index for `<map-feature>`s. Owns the invisible
   * proxy-button DOM that gives canvas-drawn features a place in the
   * tab order — the same role Leaflet's SVG paths play for MapML.js.
   * Instantiated on {@link init} and torn down in {@link destroy}.
   */
  #featureFocusIndex: FeatureFocusIndex | undefined;

  /**
   * Cached per-source paint overrides published by
   * {@link setFeatureStyle}. Retained so
   * {@link addOrUpdateFeatureCollection} can re-apply them on the
   * fill / line / circle sub-layers whenever the source is
   * (re-)registered — otherwise a `<map-feature>` mutation that
   * happens *after* the style was published would silently revert
   * the paint.
   *
   * Note: the composite `MapLibreFeatureHandle` also caches its own
   * style internally. We keep the renderer-side cache because
   * `setFeatureStyle` may be called BEFORE the source's handle is
   * created (element-order-dependent) — the cache then feeds the
   * initial `setStyle` in the `addOrUpdateFeatureCollection` adapter.
   */
  #featureStyleOverrides = new Map<string, PaintOverrides>();

  /**
   * Root of the renderer's `LayerGroup` tree. Populated in Stages 6–8
   * as `<map-layer>` / `<map-extent>` migrate off the id-keyed API
   * and start attaching their groups here. Empty during the
   * transitional period covered by the id-keyed adapters below.
   */
  readonly root = new LayerGroup('mapml-root');

  /**
   * Transitional bookkeeping for the legacy id-keyed `MapRenderer`
   * methods: element code that still calls `addRasterTileLayer` /
   * `setLayerVisibility` / `removeLayer` etc. by string id needs its
   * handles looked up somewhere. The adapters below store handles
   * here on `add…`, look them up on `set… / move… / remove…`, and
   * drop them on `remove…`. Deleted in Stage 9 alongside the id-keyed
   * methods themselves.
   */
  #legacyHandles = new Map<string, RendererLayer>();

  /**
   * Shared feature-handle environment. Built once on {@link init} from
   * the pre-bound `#onFeature*` handlers + the focus index + popup
   * cleanup. Passed to every `MapLibreFeatureHandle` on construction
   * so the handle can delegate cross-cutting concerns back here
   * without importing the renderer.
   */
  #featureEnv: FeatureHandleEnvironment | undefined;

  /**
   * The proxy element (if any) that opened the currently-visible
   * content popup. Cleared on popup close. When Escape / Tab-out
   * dismisses the popup this is the element we send focus back to
   * (matches MapML.js's `group.focus()` in `_attachSkipButtons`).
   * `null` when the popup was opened by mouse click — we return
   * focus to the map canvas instead.
   */
  #popupSourceProxy: HTMLElement | null = null;

  /**
   * Whether the viewer's feature index overlay is on; set by the viewer.
   * Decides where keyboard-closing a feature popup returns focus.
   */
  featureIndexOverlayActive = false;

  /**
   * The focus item paired with {@link #popupSourceProxy}. Retained so
   * we can re-focus the proxy through the index (which may have
   * re-mounted the proxy under a different sort position by the
   * time the popup closes). `null` when the popup was mouse-opened.
   */
  #popupSourceItem: FeatureFocusItem | null = null;

  /**
   * The full array of feature-property bags currently displayed by
   * the content popup. Length \u2265 2 when a `<map-link rel="query">`
   * response yielded multiple features and the nav bar's prev/next
   * buttons cycle through them. Length 1 for the ordinary static
   * `<map-feature>` click path. Empty between popups.
   */
  #popupFeatures: ReadonlyArray<Record<string, unknown>> = [];

  /**
   * Index into {@link #popupFeatures} currently shown in the popup.
   * The nav bar's `<` / `>` buttons decrement / increment this
   * (clamped at the array boundaries \u2014 no wrap-around, matching
   * MapML.js's disabled-at-endpoints prev/next behaviour).
   */
  #popupIndex = 0;

  /**
   * True while the open content popup shows a `<map-link rel="query">`
   * response rather than a static `<map-feature>` click. Query popups
   * are transient results tied to the queried layer(s), so the viewer
   * dismisses them via {@link closeQueryPopup} when a contributing
   * layer / extent is unchecked or removed \u2014 matching MapML.js, where
   * the query popup is bound to the queried layer and closes when that
   * layer leaves the map.
   */
  #contentPopupIsQuery = false;

  /**
   * True while a transient `<map-link rel="query">` highlight overlay
   * is mounted (source {@link #QUERY_HIGHLIGHT_SOURCE} + its paint
   * layers). Guards teardown so {@link #clearQueryHighlight} is a
   * cheap no-op when nothing is highlighted.
   */
  #queryHighlightActive = false;
  /**
   * The feature-collection source id that owns the open content popup
   * (a `<map-feature>` click / keyboard-activation popup), or `null`
   * for query popups (which have no single owning composite). When the
   * owning composite is hidden (`<map-layer>` unchecked) or removed,
   * the renderer retracts the popup so it can't linger over a layer
   * that has left the map \u2014 matching MapML.js, where the feature
   * popup is bound to its layer.
   */
  #contentPopupSourceId: string | null = null;

  /** The `<map-feature>` whose popup the content popup shows, if any. */
  #contentPopupFeatureEl: HTMLElement | null = null;

  /** The last DOM click handled by {@link #onFeatureClick}. */
  #lastFeatureClick: Event | null = null;

  /**
   * One-shot guard for the `close` handler: set while switching from
   * one open feature popup straight to another, where MapLibre's
   * `addTo` -> `remove()` fires a spurious `close` after the incoming
   * feature's source state is already in place. Swallows that single
   * close so the switch stays seamless. See {@link #openFeatureContentPopupAt}.
   */
  #suppressPopupCloseOnce = false;

  /**
   * MapML {@link Locale} bundle. Consumed by the click-popup pipeline
   * for the "Zoom to here" link label and the fallback heading when
   * a `<map-feature>` has no `<map-featurecaption>`. Set once in
   * {@link init}; changing the viewer's locale later doesn't relabel
   * already-open popups (matches MapML.js's once-per-install policy).
   */
  #mapmlLocale: Locale = defaultLocale;

  /**
   * Viewer-supplied callback for `<map-a>`-wrapped feature activation
   * via mouse click or keyboard Enter / Space. Undefined when the
   * embedding surface didn't wire feature links (e.g. tests that
   * instantiate the renderer directly).
   */
  #onFeatureLinkActivate: ((item: FeatureFocusItem) => void) | undefined;

  /** The element the map is drawn in (read before the map exists). */
  #mapContainer: HTMLElement | undefined;

  init({
    container,
    projection,
    view,
    center,
    zoom,
    bearing,
    pitch,
    minZoom,
    maxZoom,
    controls,
    locale,
    mapmlLocale,
    onFeatureLinkActivate
  }: RendererInitOptions): void {
    if (mapmlLocale) this.#mapmlLocale = mapmlLocale;
    this.#onFeatureLinkActivate = onFeatureLinkActivate;
    this.#projection = projection;
    this.#mapContainer = container;
    // Resolve the camera regime up front. `projection === 'GLOBE'` is a
    // deprecated alias the viewer already folds into `view`.
    const initialView = view ?? (projection === 'GLOBE' ? 'globe' : 'map');
    const profile = this.#profileFor(initialView);
    this.#globe = profile.projection === 'globe';
    const opts: maplibregl.MapOptions = {
      container,
      // Set the projection through the initial style — calling
      // `map.setProjection` before the style has loaded throws
      // "Style is not done loading".
      style: {
        ...EMPTY_STYLE,
        projection: { type: profile.projection },
        // Read by the per-feature zoom filters (MapLibreLayers.ts).
        state: { [MAPML_ZOOM_STATE]: { default: wholeMapmlZoom(zoom) } }
      },
      center,
      zoom: this.toNativeZoom(zoom, center[1]),
      // MapLibre's own defaults (0..22) cut the projection's zoom range
      // at both ends once it is shifted onto MapLibre's scale (OSMTILE's
      // zoom 0 is MapLibre's -1), so always bound it by the projection.
      minZoom: this.#toNativeZoomBound(minZoom ?? 0),
      maxZoom: this.#toNativeZoomBound(maxZoom ?? projectionMaxZoom(projection)),
      // Whole MapML levels, as Leaflet's default `zoomSnap: 1` (0 where
      // the levels aren't a uniform MapLibre grid; see installZoomSnap).
      zoomSnap: this.#zoomScale.uniform() ? 1 : 0,
      attributionControl: false,
      transformConstrain: this.#transformConstrainFor(profile)
    };
    if (bearing !== undefined) opts.bearing = bearing;
    if (pitch !== undefined) opts.pitch = pitch;
    // MapLibre-native locale map. Keys use MapLibre's internal
    // namespace (`NavigationControl.ZoomIn` etc.); values are the
    // MapML locale strings the viewer resolved for us. Passing this at
    // Map creation is the only supported hook — subsequent locale
    // changes don't propagate to already-mounted stock controls.
    if (locale) opts.locale = locale;
    const map = new maplibregl.Map(opts);

    // Disable MapLibre's stock keyboard handler so we can install a
    // MapML.js-parity replacement in the viewer. MapLibre's default
    // binds Shift+Arrow to pitch/bearing (rotate + tilt) and does
    // nothing on Ctrl+Arrow; MapML.js uses Shift+Arrow as a 3× pan
    // and Ctrl+Arrow as a 1/5 pan. The viewer's `#onCanvasKeyDown`
    // reimplements arrow-pan + `+`/`-` zoom on top of the stock
    // Space/Enter query trigger so all keyboard bindings live in
    // one place.
    map.keyboard.disable();

    this.#map = map;
    // Before anyone else listens for `zoomend`, so `isSettlingZoom()` is
    // current when they run.
    this.#zoomSnap = installZoomSnap(map, this.#zoomScale);
    this.#syncMapmlZoomState(map);
    // Projection is already set via the initial style; apply only the
    // interaction locks (drag-rotate / touch-pitch) for this view, which
    // don't require the style to be loaded.
    this.#applyViewInteraction(profile);
    const loaded = new Promise<void>((resolve) => {
      if (map.loaded()) {
        resolve();
      } else {
        map.once('load', () => resolve());
      }
    });
    // Under a registered projection, GeoJSON sources need the workers'
    // projection handler before they are tiled.
    this.#ready = Promise.all([loaded, whenProjectionReady(projection)]).then(() => {});

    // Stand up the keyboard-focus index alongside the map. The index
    // installs its DOM container immediately (between the canvas
    // container and the control container) so the tab order is set
    // correctly even before any `<map-feature>`s upload their
    // aggregated source.
    this.#featureFocusIndex = new FeatureFocusIndex(
      map,
      this.#mapmlLocale,
      (item, sourceProxy, lngLat) => {
        this.#openFeatureContentPopupAt(lngLat, [item.properties], 0, {
          sourceProxy,
          sourceItem: item
        });
      },
      // Caption tooltip on keyboard focus: mirror the mouse-hover
      // behaviour so sighted keyboard users see the same
      // `<map-featurecaption>` overlay screen-reader users get via
      // the proxy's `aria-label`. Renderer-side suppresses the
      // tooltip while the content popup is open (parity with the
      // hover path in `#updateFeaturePopupFromCursor`).
      (item, lngLat) => {
        if (item === null || lngLat === null) {
          this.#featurePopup?.remove();
          return;
        }
        if (this.#featureContentPopup?.isOpen()) return;
        if (item.caption === '') return;
        const currentMap = this.#map;
        if (!currentMap) return;
        this.#ensureFeaturePopup()
          .setLngLat(lngLat)
          .setText(item.caption)
          .addTo(currentMap);
      },
      // Enter / Space activation on a `<map-a>`-wrapped feature
      // dispatches through the viewer-supplied callback so the
      // renderer stays agnostic of `<mapml-viewer>` / `<map-layer>`.
      (item) => {
        this.#onFeatureLinkActivate?.(item);
      },
      // Close callback: the feature-index overlay activating a
      // popup-less feature dismisses any popup still open over the map.
      () => {
        this.#featureContentPopup?.remove();
      },
      (nativeZoom) => this.toMapmlZoom(nativeZoom),
      (item) => this.#setLinkPreview(item?.properties.linkHref)
    );
    this.#linkPreview = document.createElement('div');
    this.#linkPreview.className = 'mapml-link-preview';
    this.#linkPreview.hidden = true;
    this.#linkPreview.appendChild(document.createElement('p'));
    map.getContainer().appendChild(this.#linkPreview);

    // Build the FeatureHandle environment: bound event handlers, a
    // focus-items publisher, and a "last composite gone" callback
    // that retracts shared hover / content popups. Reused by every
    // feature handle the factory produces.
    this.#featureEnv = {
      onFeatureEnter: this.#onFeatureEnter,
      onFeatureMove: this.#onFeatureMove,
      onFeatureLeave: this.#onFeatureLeave,
      onFeatureClick: this.#onFeatureClick,
      publishFocusItems: (id, items) => {
        // FocusItemDraft is opaque at the handle-side contract; the
        // real payload is `FeatureFocusItem[]` in this renderer.
        this.#featureFocusIndex?.setFeatureFocusItems(
          id,
          items as readonly FeatureFocusItem[]
        );
      },
      onLastCompositeRemoved: () => {
        this.#featurePopup?.remove();
        this.#featureContentPopup?.remove();
      },
      // A single composite going hidden (`<map-layer>` unchecked) or
      // removed retracts the feature popup it owns, so it can't
      // linger over a layer that just left the map. Query popups
      // (`#contentPopupSourceId === null`) are unaffected here \u2014 they
      // close via `closeQueryPopup`.
      onCompositeHidden: (sourceId: string) => {
        if (this.#contentPopupSourceId !== sourceId) return;
        this.#featurePopup?.remove();
        this.#featureContentPopup?.remove();
      }
    };

    // Controls are installed by the viewer once the renderer is ready,
    // so that custom controls (LayerControl, ReloadButton) get a stable
    // handle. The bare `controls` flag is left here as a no-op marker
    // for parity with the previous behaviour.
    void controls;
  }

  addControl(control: IControl, position?: ControlPosition): void {
    this.#requireMap().addControl(control, position);
  }

  removeControl(control: IControl): void {
    if (this.#map?.hasControl(control)) {
      this.#map.removeControl(control);
    }
  }

  setView(center: [number, number], zoom: number): void {
    this.#map?.jumpTo({ center, zoom: this.toNativeZoom(zoom, center[1]) });
  }

  getZoom(): number {
    return this.#map ? this.toMapmlZoom(this.#map.getZoom()) : 0;
  }

  toNativeZoom(zoom: number, lat?: number): number {
    const flat = toMapLibreZoom(this.#projection, zoom);
    return this.#globe ? flatToGlobeZoom(flat, lat ?? this.#centerLat()) : flat;
  }

  toMapmlZoom(nativeZoom: number, lat?: number): number {
    const flat = this.#globe
      ? globeToFlatZoom(nativeZoom, lat ?? this.#centerLat())
      : nativeZoom;
    return toMapmlZoom(this.#projection, flat);
  }

  #centerLat(): number {
    return this.#map?.getCenter().lat ?? 0;
  }

  /**
   * The MapLibre zoom bounding a MapML zoom range. MapLibre's own range
   * is kept in a flat map's zooms; on a globe {@link #globeConstrain}
   * moves it with the latitude.
   */
  #toNativeZoomBound(zoom: number): number {
    return toMapLibreZoom(this.#projection, zoom);
  }

  getZoomRange(): { minZoom: number; maxZoom: number } {
    const map = this.#map;
    if (!map) return { minZoom: 0, maxZoom: projectionMaxZoom(this.#projection) };
    return {
      minZoom: toMapmlZoom(this.#projection, map.getMinZoom()),
      maxZoom: toMapmlZoom(this.#projection, map.getMaxZoom())
    };
  }

  setZoomRange(minZoom: number, maxZoom: number): void {
    const map = this.#map;
    if (!map) return;
    const min = this.#toNativeZoomBound(minZoom);
    const max = this.#toNativeZoomBound(maxZoom);
    // MapLibre refuses a max below the current min (or a min above the
    // current max), so the order depends on which way the range moves.
    if (max < map.getMinZoom()) {
      map.setMinZoom(min);
      map.setMaxZoom(max);
    } else {
      map.setMaxZoom(max);
      map.setMinZoom(min);
    }
  }

  /** The MapML-zoom conversions {@link installZoomSnap} snaps through. */
  #zoomScale: ZoomScale = {
    toMapml: (m, lat) => this.toMapmlZoom(m, lat),
    toNative: (z, lat) => this.toNativeZoom(z, lat),
    range: () => {
      const { minZoom, maxZoom } = this.getZoomRange();
      return { min: minZoom, max: maxZoom };
    },
    minNative: () => {
      const map = this.#map;
      if (!map) return -Infinity;
      return this.#globe
        ? flatToGlobeZoom(map.getMinZoom(), this.#centerLat())
        : map.getMinZoom(true);
    },
    uniform: () => !this.#globe && mapLibreZoomSnap(this.#projection) === 1
  };

  /**
   * Keep {@link MAPML_ZOOM_STATE} at the whole MapML level on screen,
   * as the zoom crosses levels. The style refuses global state until it
   * has loaded; its `state` default covers the initial zoom until then.
   */
  #syncMapmlZoomState(map: MapLibreMap): void {
    let styleLoaded = false;
    const sync = (): void => {
      if (!styleLoaded) return;
      const level = wholeMapmlZoom(this.toMapmlZoom(map.getZoom()));
      if (map.getGlobalState()[MAPML_ZOOM_STATE] !== level) {
        map.setGlobalStateProperty(MAPML_ZOOM_STATE, level);
      }
    };
    map.once('style.load', () => {
      styleLoaded = true;
      sync();
    });
    map.on('zoom', sync);
  }

  isSettlingZoom(): boolean {
    return this.#zoomSnap?.isSettling() ?? false;
  }

  /**
   * The viewport's PCRS bounds — MapML.js's
   * `Util.pixelToPCRSBounds(map.getPixelBounds(), zoom, projection)`:
   * the viewport in TCRS pixels at the current zoom, its top-left
   * rounded to a whole pixel as Leaflet rounds its pixel origin
   * (unless `round` is false, for the exact viewport). Ignores bearing
   * and pitch, which Leaflet doesn't have. On a globe, the viewport is
   * measured at the scale of its centre. With `zoom`, at that zoom's
   * scale instead (Leaflet's `getPixelBounds(center, zoom)`).
   */
  getViewPcrsBounds({
    round = true,
    zoom: at
  }: { round?: boolean; zoom?: number } = {}): PcrsBounds | null {
    const map = this.#map;
    if (!map) return null;
    const p = this.#projection;
    const fractional = toMapmlZoom(p, map.getZoom());
    // A whole level read back through MapLibre's zoom is a hair off it.
    const zoom = at ?? (isWholeLevel(fractional) ? Math.round(fractional) : fractional);
    const c = map.getCenter();
    const [x, y] = gcrsToPcrs(p, c.lng, c.lat);
    const center = pcrsToTcrs(p, x, y, zoom);
    const { clientWidth: w, clientHeight: h } = map.getContainer();
    const snap = round ? Math.round : (n: number): number => n;
    const left = snap(center.horizontal - w / 2);
    const top = snap(center.vertical - h / 2);
    const [minX, maxY] = tcrsToPcrs(p, left, top, zoom);
    const [maxX, minY] = tcrsToPcrs(p, left + w, top + h, zoom);
    return { min: [minX, minY], max: [maxX, maxY] };
  }

  /**
   * Centre the view on PCRS `bounds` at the deepest whole MapML level
   * that shows all of them, clamped to `minZoom` / `maxZoom` (MapML
   * zooms) — Leaflet's `fitBounds` with `zoomSnap: 1`. Fitting in PCRS
   * rather than through MapLibre's lng/lat `fitBounds` keeps the box a
   * box in a conic or polar CRS, where a lng/lat box bulges.
   */
  fitPcrsBounds(
    bounds: PcrsBounds,
    { minZoom, maxZoom }: { minZoom?: number; maxZoom?: number } = {}
  ): void {
    const map = this.#map;
    if (!map) return;
    let zoom = this.getFitZoom(bounds);
    if (maxZoom !== undefined) zoom = Math.min(zoom, maxZoom);
    if (minZoom !== undefined) zoom = Math.max(zoom, minZoom);
    const center = this.#boundsCenter(bounds);
    map.jumpTo({ center, zoom: this.toNativeZoom(zoom, center[1]) });
  }

  #boundsCenter(bounds: PcrsBounds): [number, number] {
    return pcrsToGcrs(
      this.#projection,
      (bounds.min[0] + bounds.max[0]) / 2,
      (bounds.min[1] + bounds.max[1]) / 2
    );
  }

  getFitZoom(bounds: PcrsBounds): number {
    const map = this.#map;
    if (!map) return 0;
    const width = bounds.max[0] - bounds.min[0];
    const height = bounds.max[1] - bounds.min[1];
    const { clientWidth: w, clientHeight: h } = map.getContainer();
    const res = Math.max(width / w, height / h);
    if (!(res > 0 && Number.isFinite(res))) return this.getZoom();
    // The MapLibre zoom that draws `res`, read where the view will be centred.
    const native = Math.log2(mapLibreResolution(this.#projection, 0) / res);
    return Math.floor(this.toMapmlZoom(native, this.#boundsCenter(bounds)[1]) + 1e-6);
  }

  getMaxZoom(bounds: PcrsBounds, minZoom: number, maxZoom: number): number {
    const map = this.#map;
    if (!map) return this.getZoom();
    const p = this.#projection;
    const { clientWidth: w, clientHeight: h } = map.getContainer();
    const cx = (bounds.min[0] + bounds.max[0]) / 2;
    const cy = (bounds.min[1] + bounds.max[1]) / 2;
    const lat = this.#boundsCenter(bounds)[1];
    // The viewport centred on `bounds` at `level`, its corners rounded to
    // whole TCRS pixels, contains `bounds`. A globe draws its centre at
    // the scale of another (fractional) level.
    const fits = (level: number): boolean => {
      const zoom = toMapmlZoom(p, this.toNativeZoom(level, lat));
      const c = pcrsToTcrs(p, cx, cy, zoom);
      const [minX, maxY] = tcrsToPcrs(
        p,
        Math.round(c.horizontal - w / 2),
        Math.round(c.vertical - h / 2),
        zoom
      );
      const [maxX, minY] = tcrsToPcrs(
        p,
        Math.round(c.horizontal + w / 2),
        Math.round(c.vertical + h / 2),
        zoom
      );
      return (
        minX <= bounds.min[0] &&
        minY <= bounds.min[1] &&
        maxX >= bounds.max[0] &&
        maxY >= bounds.max[1]
      );
    };
    let zoom = Math.round(this.getZoom());
    let contains = fits(zoom);
    const zoomIn = contains;
    while (
      (!zoomIn && !contains && zoom - 1 >= minZoom) ||
      (zoomIn && contains && zoom + 1 <= maxZoom)
    ) {
      zoom += zoomIn ? 1 : -1;
      contains = fits(zoom);
    }
    if (zoomIn && zoom - 1 >= 0 && !(zoom === maxZoom && contains)) zoom--;
    return zoom;
  }

  /**
   * The view's camera profile, drawn in the viewer's projection. OSMTILE
   * uses the view's MapLibre projection (`mercator` / `globe`); any other
   * MapML CRS is a projection registered with MapLibre, which is flat
   * only (MapLibre's globe draws Web Mercator tiles), so a `globe` view
   * of one is drawn as a flat map. A tilted `perspective` camera works
   * in every projection.
   */
  #profileFor(view: MapmlView): ReturnType<typeof viewProfile> {
    const registered = ensureMapLibreProjection(this.#projection);
    if (registered === 'mercator') return viewProfile(view);
    const profile = viewProfile(view === 'globe' ? 'map' : view);
    return { ...profile, projection: registered as typeof profile.projection };
  }

  applyViewMode(view: MapmlView): void {
    const map = this.#map;
    if (!map) return;
    const profile = this.#profileFor(view);
    // `setProjection` throws if the style isn't loaded yet (e.g. an
    // author calling `setView` synchronously on connect, before the
    // first `load`). Defer to the `load` event in that case; the
    // handler toggles (which don't need a loaded style) ride along.
    const apply = (): void => {
      this.#globe = profile.projection === 'globe';
      this.#zoomSnap?.update();
      map.setTransformConstrain(this.#transformConstrainFor(profile));
      map.setProjection({ type: profile.projection });
      this.#applyViewInteraction(profile);
    };
    if (map.isStyleLoaded()) apply();
    else map.once('load', apply);
  }

  /**
   * Draw the map in another MapML projection: MapLibre's projection, the
   * zoom scale and snapping, and the zoom range (the new projection's
   * whole range; the viewer narrows it to its layers'), with the camera
   * on `center` at MapML zoom `zoom` before anything is drawn. Layers
   * already on the map are not converted — the viewer re-attaches them,
   * as MapML.js does when it swaps Leaflet's CRS. Resolves when the map
   * can load sources in the new projection.
   */
  setProjection(
    projection: MapmlProjection,
    view: MapmlView,
    center: [number, number],
    zoom: number
  ): Promise<void> {
    const map = this.#map;
    if (!map || projection === this.#projection) return Promise.resolve();
    this.#projection = projection;
    const profile = this.#profileFor(view);
    this.#globe = profile.projection === 'globe';
    this.#zoomSnap?.update();
    // MapLibre refuses a minimum above the current maximum, so open the
    // range all the way (-2 is MapLibre's floor) before setting it.
    map.setMinZoom(-2);
    map.setMaxZoom(this.#toNativeZoomBound(projectionMaxZoom(projection)));
    map.setMinZoom(this.#toNativeZoomBound(0));
    map.setTransformConstrain(this.#transformConstrainFor(profile));
    map.setProjection({ type: profile.projection });
    map.jumpTo({ center, zoom: this.toNativeZoom(zoom, center[1]) });
    this.#applyViewInteraction(profile);
    map.setGlobalStateProperty(MAPML_ZOOM_STATE, wholeMapmlZoom(this.getZoom()));
    return whenProjectionReady(projection);
  }

  /**
   * How the camera is kept on the map. A flat Web Mercator `map` view
   * lets the viewport show past the poles, as Leaflet does for MapML.js's
   * OSMTILE map (e.g. when `<map-layer>.zoomTo()` fits a layer near
   * one): only its centre stays in the world. MapLibre's own constraint
   * keeps the whole viewport inside the world instead. Like MapLibre's,
   * it still zooms in until the world is as tall as the viewport. A
   * registered CRS's flat map already keeps just its centre in its world
   * square, and the tilted view keeps MapLibre's constraint (`null`). The
   * globe keeps it too, but with the zoom range moved with the latitude
   * ({@link #globeConstrain}).
   */
  #transformConstrainFor(
    profile: ReturnType<typeof viewProfile>
  ): maplibregl.TransformConstrainFunction | null {
    if (profile.projection === 'globe') return this.#globeConstrain;
    return profile.projection === 'mercator' && !profile.allowTilt
      ? this.#centerInWorld
      : null;
  }

  /**
   * MapLibre's globe constraint with the map's zoom range read as MapML
   * zooms, i.e. as globe sizes. MapLibre already holds the globe's
   * minimum size (its `minZoom` at the equator), but not its maximum:
   * a globe centred at 62°N could otherwise zoom a level past it.
   */
  #globeConstrain: maplibregl.TransformConstrainFunction = (lngLat, zoom) => {
    const map = this.#map;
    // MapLibre's own, for the centre (it keeps it off the poles once they
    // are larger than the viewport). Not public, so read off the camera.
    const defaultConstrain = (
      map as unknown as {
        _camera?: { transform?: { defaultConstrain?: maplibregl.TransformConstrainFunction } };
      } | undefined
    )?._camera?.transform?.defaultConstrain;
    const center = defaultConstrain?.(lngLat, zoom)?.center ?? lngLat;
    if (!map) return { center, zoom };
    const min = flatToGlobeZoom(map.getMinZoom(), center.lat);
    const max = flatToGlobeZoom(map.getMaxZoom(), center.lat);
    return { center, zoom: Math.min(Math.max(zoom, min), max) };
  };

  #centerInWorld: maplibregl.TransformConstrainFunction = (lngLat, zoom) => {
    const map = this.#map;
    let z = map ? Math.min(Math.max(zoom, map.getMinZoom()), map.getMaxZoom()) : zoom;
    // MapLibre's Web Mercator world is 512px wide at zoom 0.
    const worldHeight = 512 * 2 ** z;
    const screenHeight = this.#mapContainer?.clientHeight ?? 0;
    if (worldHeight < screenHeight) {
      z += Math.log2(screenHeight / worldHeight);
      return { center: new maplibregl.LngLat(lngLat.lng, 0), zoom: z };
    }
    // Leaflet's projection clamps latitude to ±85.0511287798°.
    const lat = Math.min(Math.max(lngLat.lat, -MAX_MERCATOR_LATITUDE), MAX_MERCATOR_LATITUDE);
    return { center: new maplibregl.LngLat(lngLat.lng, lat), zoom: z };
  };

  /**
   * Enable / disable interactive rotation + tilt for a view profile.
   * Split out from {@link applyViewMode} because these handlers (unlike
   * `setProjection`) don't require the style to be loaded, so `init` can
   * call them synchronously right after map construction.
   *
   * Snapping the camera flat for non-tilt (`map`) views is *not* done
   * here — the caller ({@link MapmlViewer.setView} /
   * `#applyHistoryEntry`) folds `bearing: 0` / `pitch: 0` into its single
   * `jumpTo`, so a view switch fires exactly one `moveend` (a separate
   * `setBearing` / `setPitch` here would fire spurious extra ones that
   * desync history traversal).
   */
  #applyViewInteraction(profile: ReturnType<typeof viewProfile>): void {
    const map = this.#map;
    if (!map) return;
    if (profile.allowTilt) {
      map.dragRotate.enable();
      map.touchZoomRotate.enableRotation();
      map.touchPitch?.enable();
    } else {
      // `map` view is a true 2-D map: forbid interactive rotation / tilt.
      map.dragRotate.disable();
      map.touchZoomRotate.disableRotation();
      map.touchPitch?.disable();
    }
  }

  destroy(): void {
    this.#zoomSnap?.destroy();
    this.#zoomSnap = undefined;
    this.#featurePopup?.remove();
    this.#featurePopup = undefined;
    this.#featureContentPopup?.remove();
    this.#featureContentPopup = undefined;
    this.#featureFocusIndex?.destroy();
    this.#featureFocusIndex = undefined;
    this.#linkPreview?.remove();
    this.#linkPreview = undefined;
    this.#popupSourceProxy = null;
    this.#popupSourceItem = null;
    this.#popupFeatures = [];
    this.#popupIndex = 0;
    this.#contentPopupIsQuery = false;
    this.#contentPopupSourceId = null;
    this.#map?.remove();
    this.#map = undefined;
    this.#ready = undefined;
  }

  whenReady(): Promise<void> {
    return this.#ready ?? Promise.reject(new Error('Renderer not initialised'));
  }

  // ── Factory API (returns handles) ─────────────────────────────────

  createRasterTileLayer(options: RasterTileLayerOptions): RendererLayer {
    return new MapLibreRasterTileHandle(this.#requireMap(), options);
  }

  createWmsTileLayer(options: WmsTileLayerOptions): RendererLayer {
    return new MapLibreWmsTileHandle(this.#requireMap(), options);
  }

  createMapTileRunLayer(
    options: MapTileRunLayerOptions
  ): MapTileRunRendererLayer {
    return new MapLibreMapTileRunHandle(this.#requireMap(), options);
  }

  createMapmlTileLayer(options: MapmlTileLayerOptions): MapmlTileRendererLayer {
    return new MapLibreMapmlTileHandle(this.#requireMap(), options);
  }

  createCustomTileLayer(options: CustomTileLayerOptions): RendererLayer {
    return new MapLibreCustomTileHandle(this.#requireMap(), this, options);
  }

  createImageLayer(options: ImageLayerOptions): ImageRendererLayer {
    return new MapLibreImageHandle(this.#requireMap(), options);
  }

  createVectorTileLayer(options: VectorTileLayerOptions): RendererLayer {
    return new MapLibreVectorTileHandle(this.#requireMap(), options);
  }

  createFeatureCollectionLayer(
    options: FeatureCollectionLayerOptions
  ): FeatureRendererLayer {
    const map = this.#requireMap();
    if (!this.#featureEnv) {
      throw new Error('createFeatureCollectionLayer called before init()');
    }
    const handle = new MapLibreFeatureHandle(map, this.#featureEnv, options);
    // Apply any style cached before the handle existed. `setFeatureStyle`
    // may be called *before* the source's handle exists (element order
    // races); the cache carries the overrides across that gap.
    const cached = this.#featureStyleOverrides.get(options.id);
    if (cached) handle.setStyle(cached);
    return handle;
  }

  // ── Legacy id-keyed adapters (deleted in Stage 9) ─────────────────

  /**
   * Look up the handle previously stored by an id-keyed `add…Layer`
   * adapter. Used by transitional element shims
   * (`<map-extent>.registerChildLayer`, `<map-layer>.registerChildLayer`)
   * to translate id-based inputs into the handle-based `LayerGroup` API.
   * Returns `undefined` for an unknown id, matching MapLibre's own
   * lookup semantics.
   */
  getHandle(id: string): RendererLayer | undefined {
    return this.#legacyHandles.get(id);
  }

  addRasterTileLayer(options: RasterTileLayerOptions): void {
    if (this.#legacyHandles.has(options.id)) return; // idempotent
    const handle = this.createRasterTileLayer(options);
    this.#legacyHandles.set(options.id, handle);
  }

  addWmsTileLayer(options: WmsTileLayerOptions): void {
    if (this.#legacyHandles.has(options.id)) return;
    const handle = this.createWmsTileLayer(options);
    this.#legacyHandles.set(options.id, handle);
  }

  addImageLayer(options: ImageLayerOptions): void {
    if (this.#legacyHandles.has(options.id)) return;
    const handle = this.createImageLayer(options);
    this.#legacyHandles.set(options.id, handle);
  }

  updateImageLayer(id: string, update: ImageLayerUpdate): void {
    const handle = this.#legacyHandles.get(id);
    if (!handle || handle.kind !== 'image') return;
    (handle as ImageRendererLayer).update(update);
  }

  addOrUpdateFeatureCollection(options: FeatureCollectionLayerOptions): void {
    const existing = this.#legacyHandles.get(options.id);
    if (existing && existing.kind === 'feature-collection') {
      (existing as FeatureRendererLayer).setData(options.data);
      return;
    }
    const handle = this.createFeatureCollectionLayer(options);
    this.#legacyHandles.set(options.id, handle);
  }

  removeLayer(id: string): void {
    const handle = this.#legacyHandles.get(id);
    if (!handle) return;
    handle.remove();
    this.#legacyHandles.delete(id);
    // Match old behaviour: clear the style cache for this id so a later
    // re-use of the same composite id doesn't inherit stale styles.
    this.#featureStyleOverrides.delete(id);
  }

  moveLayer(id: string, beforeId?: string): void {
    const handle = this.#legacyHandles.get(id);
    if (!handle) return;
    if (beforeId === undefined) {
      handle.moveAbove();
      return;
    }
    const beforeHandle = this.#legacyHandles.get(beforeId);
    if (!beforeHandle) {
      handle.moveAbove();
      return;
    }
    // Old semantic: put `id` BENEATH `beforeId`. No current caller
    // exercises this branch (both applyLayerReorder + applyExtentReorder
    // pass no beforeId); implement best-effort by placing `id` on top,
    // then `beforeId` above it. Deleted in Stage 9 with the whole
    // legacy API.
    handle.moveAbove();
    beforeHandle.moveAbove(handle);
  }

  setLayerVisibility(id: string, visible: boolean): void {
    this.#legacyHandles.get(id)?.setVisible(visible);
  }

  setLayerOpacity(id: string, opacity: number): void {
    this.#legacyHandles.get(id)?.setOpacity(opacity);
  }

  setFeatureFocusItems(
    sourceId: string,
    items: readonly FeatureFocusItem[]
  ): void {
    this.#featureFocusIndex?.setFeatureFocusItems(sourceId, items);
  }

  setFeatureStyle(sourceId: string, overrides: PaintOverrides): void {
    // Cache overrides so a follow-up createFeatureCollectionLayer can
    // re-apply them. Empty bundles clear the cache so the fall-back to
    // the renderer's baseline defaults becomes permanent (matching
    // MapML.js's "drop the `<map-style>` block → revert paint" flow).
    const isEmpty =
      Object.keys(overrides.fill).length === 0 &&
      Object.keys(overrides.line).length === 0 &&
      Object.keys(overrides.circle).length === 0;
    if (isEmpty) {
      this.#featureStyleOverrides.delete(sourceId);
    } else {
      this.#featureStyleOverrides.set(sourceId, overrides);
    }
    const handle = this.#legacyHandles.get(sourceId);
    if (handle && handle.kind === 'feature-collection') {
      (handle as FeatureRendererLayer).setStyle(overrides);
    }
  }
  openContentPopup({
    lngLat,
    features,
    index = 0
  }: {
    lngLat: [number, number];
    features: ReadonlyArray<Record<string, unknown>>;
    index?: number;
  }): void {
    if (features.length === 0) return;
    const clamped = Math.min(Math.max(index, 0), features.length - 1);
    // Route through the same private opener the feature-click
    // handler uses. `source = null` gives it the "mouse-opened"
    // treatment \u2014 Escape / Tab-out returns focus to the map
    // canvas, not to a feature-focus proxy (there is no source
    // proxy for a query response).
    this.#openFeatureContentPopupAt(lngLat, features, clamped, null);
    // Mark this as a query popup so the viewer can dismiss it when a
    // contributing layer / extent is unchecked or removed.
    this.#contentPopupIsQuery = true;
    // Highlight only the feature currently shown in the popup, not the
    // whole aggregated result set — so as the user steps through the
    // `1/N` nav bar the highlight tracks the visible feature one at a
    // time (matching MapML.js's per-feature focus highlight). Covers
    // both MapML-fragment and GeoJSON responses — geometry arrives
    // pre-projected to GCRS on each feature's `highlightGeometries`.
    this.#refreshQueryHighlight();
  }

  /**
   * Dismiss the content popup only when it is currently showing a
   * `<map-link rel="query">` response. Called by the viewer when a
   * layer / extent that could have contributed to the query result is
   * unchecked or removed, so a stale query popup doesn't linger over
   * a layer that is no longer on the map. Static `<map-feature>` click
   * popups are left untouched (they close via their own composite
   * teardown / user dismissal).
   */
  closeQueryPopup(): void {
    if (!this.#contentPopupIsQuery) return;
    this.#contentPopupIsQuery = false;
    this.#featureContentPopup?.remove();
    this.#clearQueryHighlight();
  }

  /**
   * Source id + paint-layer id prefix for the transient query-result
   * highlight overlay. One shared source is reused across queries;
   * {@link #setQueryHighlight} replaces its data each time.
   */
  static readonly #QUERY_HIGHLIGHT_SOURCE = 'mapml-query-highlight';

  /**
   * Highlight only the feature currently shown in the query popup
   * (`#popupFeatures[#popupIndex]`). Called on popup open and after
   * each nav-bar step so the on-map highlight tracks the visible
   * feature one at a time rather than painting the whole aggregated
   * set at once. Clears the overlay when the current feature carries
   * no geometry (HTML / plain-text responses).
   */
  #refreshQueryHighlight(): void {
    const feature = this.#popupFeatures[this.#popupIndex];
    if (!feature) {
      this.#clearQueryHighlight();
      return;
    }
    this.#setQueryHighlight([feature]);
  }

  /**
   * Mount (or refresh) the query-result highlight overlay from the
   * `highlightGeometries` carried on the given popup feature(s).
   * Flattens their geometries into a single GeoJSON
   * `FeatureCollection` and paints it via a fill / line / circle
   * layer triple so polygons, lines, and points all show. Replaces
   * any previous highlight. A no-op (and a teardown of any prior
   * overlay) when no feature carries geometry — e.g. HTML /
   * plain-text GetFeatureInfo responses, which live in the popup only.
   */
  #setQueryHighlight(features: ReadonlyArray<Record<string, unknown>>): void {
    const map = this.#map;
    if (!map) return;
    const collected: GeoJSON.Feature[] = [];
    for (const f of features) {
      const geoms = f.highlightGeometries;
      if (!Array.isArray(geoms)) continue;
      for (const g of geoms as GeoJSON.Geometry[]) {
        collected.push({ type: 'Feature', geometry: g, properties: {} });
      }
    }
    if (collected.length === 0) {
      this.#clearQueryHighlight();
      return;
    }
    const data: GeoJSON.FeatureCollection = {
      type: 'FeatureCollection',
      features: collected
    };
    const sourceId = MapLibreRenderer.#QUERY_HIGHLIGHT_SOURCE;
    const apply = (): void => {
      const existing = map.getSource(sourceId);
      if (existing) {
        (existing as maplibregl.GeoJSONSource).setData(data);
      } else {
        map.addSource(sourceId, { type: 'geojson', data });
        map.addLayer({
          id: `${sourceId}-fill`,
          type: 'fill',
          source: sourceId,
          filter: ['==', ['geometry-type'], 'Polygon'],
          paint: { 'fill-color': '#ffff00', 'fill-opacity': 0.25 }
        });
        map.addLayer({
          id: `${sourceId}-line`,
          type: 'line',
          source: sourceId,
          filter: ['in', ['geometry-type'], ['literal', ['LineString', 'Polygon']]],
          paint: { 'line-color': '#ffcc00', 'line-width': 3 }
        });
        map.addLayer({
          id: `${sourceId}-circle`,
          type: 'circle',
          source: sourceId,
          filter: ['==', ['geometry-type'], 'Point'],
          paint: {
            'circle-radius': 6,
            'circle-color': '#ffff00',
            'circle-opacity': 0.6,
            'circle-stroke-color': '#ffcc00',
            'circle-stroke-width': 2
          }
        });
      }
      this.#queryHighlightActive = true;
    };
    if (map.isStyleLoaded()) apply();
    else map.once('idle', apply);
  }

  /**
   * Tear down the query-result highlight overlay (paint layers +
   * source). Idempotent — safe to call when nothing is highlighted.
   */
  #clearQueryHighlight(): void {
    if (!this.#queryHighlightActive) return;
    this.#queryHighlightActive = false;
    const map = this.#map;
    if (!map) return;
    const sourceId = MapLibreRenderer.#QUERY_HIGHLIGHT_SOURCE;
    for (const suffix of ['-fill', '-line', '-circle']) {
      const id = `${sourceId}${suffix}`;
      if (map.getLayer(id)) map.removeLayer(id);
    }
    if (map.getSource(sourceId)) map.removeSource(sourceId);
  }

  #onFeatureEnter = (e: maplibregl.MapLayerMouseEvent): void => {
    const map = this.#map;
    if (!map) return;
    map.getCanvas().style.cursor = 'pointer';
    this.#updateLinkPreviewFromCursor(e);
    // Defer to the shared painter-order pick so the topmost feature
    // wins when concentric layers overlap (e.g. a point on top of a
    // polygon fill — MapLibre fires `mouseenter` per layer with no
    // ordering guarantee, so we can't just use `e.features[0]`).
    this.#updateFeaturePopupFromCursor(e);
  };

  #onFeatureMove = (e: maplibregl.MapLayerMouseEvent): void => {
    this.#updateLinkPreviewFromCursor(e);
    this.#updateFeaturePopupFromCursor(e);
  };

  #onFeatureLeave = (e: maplibregl.MapLayerMouseEvent): void => {
    const map = this.#map;
    if (!map) return;
    this.#updateLinkPreviewFromCursor(e);
    // The pointer may still be inside a lower-stacked feature layer
    // (e.g. leaving a Point but still hovering the underlying Polygon
    // fill). Re-query and keep the popup up on that feature's caption
    // rather than blindly retracting.
    const picked = this.#pickTopFeatureAtCursor(e);
    if (picked !== null) {
      this.#featurePopup?.setLngLat(e.lngLat).setText(picked);
      return;
    }
    map.getCanvas().style.cursor = '';
    this.#featurePopup?.remove();
  };

  /**
   * Click handler for feature sub-layers. Opens a
   * `<map-properties>` popup for the topmost feature under the cursor
   * that carries one; when the top hit has no `<map-properties>`, no
   * popup is shown (matches MapML.js's `MapFeatureLayer.createGeometry`
   * where popup binding is gated on `feature.querySelector('map-properties')`).
   *
   * Static-feature clicks always yield a single-entry popup (`1/1`
   * counter, disabled prev/next). Matches MapML.js, where prev/next
   * are only meaningful for a `<map-link rel="identify">` server
   * response that returns multiple features for a single click —
   * static inline features in the DOM are addressed one-at-a-time.
   * The nav infrastructure (prev/next buttons, counter) is still
   * rendered so `|<` / `>|` remain reachable and the DOM shape stays
   * stable across the future `rel="identify"` port.
   *
   * MapLibre re-fires `click` per layer, but a single click over
   * three sub-layers only surfaces at most three events — the pick
   * pass in {@link #pickTopFeature} normalises them to the top hit,
   * so the popup opens exactly once regardless of geometry-role
   * overlap.
   */
  #onFeatureClick = (e: maplibregl.MapLayerMouseEvent): void => {
    const map = this.#map;
    if (!map) return;
    // MapLibre calls this once per sub-layer hit by the same click.
    if (e.originalEvent === this.#lastFeatureClick) return;
    this.#lastFeatureClick = e.originalEvent;
    // Prefer a `<map-a>`-wrapped hit over a plain `<map-properties>`
    // hit when both are stacked under the cursor — matches MapML.js
    // where `attachLinkHandler`'s `mouseup` fires
    // `Util._handleLink` before the layer's own click-popup
    // binding (linked path is painted on top). When there's no
    // link under the cursor, fall through to the properties popup.
    // A linked sub-part (a `<map-a>` run inside `<map-coordinates>`)
    // sits on top of its feature, as its own path does in MapML.js.
    const part = this.#featureFocusIndex?.linkedPartAt(e.point) ?? null;
    const linkHit = part === null ? this.#pickTopFeature(e, 'linkHref') : null;
    if (part !== null) {
      this.#onFeatureLinkActivate?.(part);
    } else if (linkHit !== null) {
      // Follow the link of the shape that was hit (a collection member
      // may link elsewhere than its feature); the source's items give
      // the owning `<map-layer>`.
      const sourceId = String(linkHit.source ?? '');
      const owner =
        this.#featureFocusIndex?.getItem(sourceId, Number(linkHit.id ?? -1)) ??
        this.#featureFocusIndex?.getSourceItems(sourceId)[0];
      if (owner !== undefined) {
        this.#onFeatureLinkActivate?.({ ...owner, properties: { ...linkHit.properties } });
      }
    }
    // Then, as MapML.js's `<g>` click listener, the clicked
    // `<map-feature>` gets a `click`, whose handlers can keep the popup
    // closed with `originalEvent.stopPropagation()`. Only a feature with
    // `<map-properties>` or a link is interactive (MapML.js adds
    // `leaflet-interactive` only then): the pointer goes through any
    // other, so it gets no `click`.
    const top = part === null ? this.#pickTopFeature(e, ['propertiesHtml', 'linkHref']) : null;
    const featureEl =
      part?.featureEl ??
      (top !== null
        ? this.#featureFocusIndex?.getFeatureEl(String(top.source ?? ''), Number(top.id ?? -1))
        : undefined);
    if (featureEl !== undefined) dispatchFeatureClick(featureEl, e.originalEvent);
    if (part !== null || linkHit !== null || e.originalEvent.cancelBubble) return;
    const feature = this.#pickTopFeature(e, 'propertiesHtml');
    if (feature === null) return;
    this.#openFeatureContentPopupAt(
      e.lngLat,
      [feature.properties ?? {}],
      0,
      null,
      this.#featureFocusIndex?.getFeatureEl(
        String(feature.source ?? ''),
        Number(feature.id ?? -1)
      ) ?? null
    );
    // Bind the popup to the composite it was opened from so it
    // retracts when that `<map-layer>` is unchecked / removed.
    this.#contentPopupSourceId =
      typeof feature.source === 'string' ? feature.source : null;
    // Opening it retracted the tooltip; as MapML.js's sticky tooltip,
    // which reopens on click, show it again under the pointer.
    this.#updateFeaturePopupFromCursor(e);
  };

  /** Focus `featureEl`'s focus stop, if it is rendered. */
  focusFeature(featureEl: HTMLElement, options?: FocusOptions): void {
    this.#featureFocusIndex?.focusFeature(featureEl, options);
  }

  /** While `featureEl`'s focus stop has focus, focus the map instead. */
  blurFeature(featureEl: HTMLElement): void {
    this.#featureFocusIndex?.blurFeature(featureEl);
  }

  /**
   * Port of MapML.js `<map-feature>.click()`: follow the feature's link,
   * dispatch a `click` on it whose `originalEvent` is a synthetic
   * `MouseEvent` at its centre, then close its popup if open, else open
   * it unless a handler stopped the `originalEvent`'s propagation.
   */
  clickFeature(featureEl: HTMLElement): void {
    const map = this.#map;
    const item = this.#featureFocusIndex?.getFeatureItem(featureEl);
    let clientX = 0;
    let clientY = 0;
    if (map && item) {
      const p = map.project([item.centerLng, item.centerLat]);
      const rect = map.getCanvas().getBoundingClientRect();
      clientX = rect.left + p.x;
      clientY = rect.top + p.y;
    }
    const event = new MouseEvent('click', { clientX, clientY, button: 0 });
    if (item?.hasLink) this.#onFeatureLinkActivate?.(item);
    dispatchFeatureClick(featureEl, event);
    if (!map || !item?.hasPopup || !featureEl.isConnected) return;
    const popup = this.#featureContentPopup;
    if (popup?.isOpen() && this.#contentPopupFeatureEl === featureEl) {
      popup.remove();
    } else if (!event.cancelBubble) {
      this.#openFeatureContentPopupAt(
        [item.centerLng, item.centerLat],
        [item.properties],
        0,
        null,
        featureEl
      );
      this.#contentPopupSourceId = item.sourceId;
    }
  }

  /**
   * Open the content-popup at `lngLat`, displaying entry `index`
   * from `features`. When `features.length > 1` the nav bar's
   * prev/next buttons cycle through the array; single-entry arrays
   * render as `1/1` with prev/next disabled \u2014 matches
   * MapML.js's static-feature behaviour for the ordinary
   * `<map-feature>` click path and its multi-feature behaviour for
   * `<map-link rel="query">` server responses.
   *
   * `source` is `null` for mouse-opens (Escape returns focus to the
   * canvas) or a `{ sourceProxy, sourceItem }` pair for keyboard-opens
   * (Escape / Tab-out returns focus to the source proxy element via
   * the feature-focus index). Matches MapML.js's
   * `_attachSkipButtons` behaviour: mouse clicks land back at
   * `map._container`; keyboard opens land back at the source `<g>`.
   */
  #openFeatureContentPopupAt(
    lngLat: maplibregl.LngLatLike,
    features: ReadonlyArray<Record<string, unknown>>,
    index: number,
    source: { sourceProxy: HTMLElement; sourceItem: FeatureFocusItem } | null,
    featureEl: HTMLElement | null = source?.sourceItem.featureEl ?? null
  ): void {
    const map = this.#map;
    if (!map) return;
    if (features.length === 0) return;
    // Retract the hover popup so it doesn't sit on top of the
    // content popup for the same feature.
    this.#featurePopup?.remove();
    const popup = this.#ensureFeatureContentPopup();
    // Switching from one open feature popup to another (index number
    // keys): MapLibre's `addTo` calls `remove()` first, firing a
    // transient `close` that would wipe the source state set below and
    // bounce the reticle. Suppress that one close so the switch is
    // seamless and Escape / focus-return bind to the new feature.
    if (popup.isOpen()) this.#suppressPopupCloseOnce = true;
    this.#popupSourceProxy = source?.sourceProxy ?? null;
    this.#popupSourceItem = source?.sourceItem ?? null;
    this.#popupFeatures = features;
    // Default to a non-query popup; `openContentPopup` flips this
    // flag back on after the shared opener runs for query responses.
    this.#contentPopupIsQuery = false;
    // Keyboard-opened feature popups carry their owning composite's
    // source id; the mouse-click path sets it after this call, query
    // popups leave it null. The feature comes before the content is
    // built, whose "Zoom to here" link takes its destination from it.
    this.#contentPopupSourceId = source?.sourceItem.sourceId ?? null;
    this.#contentPopupFeatureEl = featureEl;
    this.#popupIndex = Math.min(Math.max(index, 0), features.length - 1);
    const content = this.#buildFeatureContentDom(
      features[this.#popupIndex]!,
      this.#popupIndex,
      features.length
    );
    popup.setLngLat(lngLat).setDOMContent(content).addTo(map);
  }

  /**
   * The popup's `<` / `>` buttons. A query popup pages through its
   * features ({@link #navigateFeaturePopup}); a feature's popup, as in
   * MapML.js (geometry.js `_previousFeature` / `_nextFeature`), closes
   * and focuses the previous or next feature's stop.
   */
  #stepFeaturePopup(delta: number): void {
    const featureEl = this.#contentPopupFeatureEl;
    if (this.#contentPopupIsQuery || !featureEl) {
      this.#navigateFeaturePopup(delta);
      return;
    }
    // Opt out of the popup-close focus-restore to the source feature.
    this.#popupSourceProxy = null;
    this.#popupSourceItem = null;
    this.#featureContentPopup?.remove();
    if (!this.#featureFocusIndex?.focusAdjacentFeature(featureEl, delta)) {
      this.#map?.getCanvas().focus();
    }
  }

  /**
   * Advance the popup to a new entry within {@link #popupFeatures}
   * by `delta` (typically \u00b11). Rebuilds the popup content in
   * place; the same popup instance stays anchored to the click point
   * across navigation. Clamped to the array boundaries so the
   * disabled state of the prev/next buttons is meaningful
   * (`<` disabled at index 0, `>` disabled at the last entry).
   *
   * Called from the nav bar's `<` / `>` button click handlers built
   * by {@link #buildFeatureNavBar}. Focus returns to the
   * `.mapml-popup-content` wrapper after each navigation so a screen
   * reader re-announces the new heading + properties.
   */
  #navigateFeaturePopup(delta: number): void {
    const total = this.#popupFeatures.length;
    if (total < 2) return;
    const next = this.#popupIndex + delta;
    if (next < 0 || next >= total) return;
    this.#popupIndex = next;
    const popup = this.#featureContentPopup;
    if (!popup || !popup.isOpen()) return;
    const content = this.#buildFeatureContentDom(
      this.#popupFeatures[next]!,
      next,
      total
    );
    const closeLabel = popup
      .getElement()
      ?.querySelector('.maplibregl-popup-close-button')
      ?.getAttribute('aria-label');
    popup.setDOMContent(content);
    // MapLibre labels its close button only when the popup is first
    // shown; the one setDOMContent rebuilds is just "×".
    if (closeLabel) {
      popup
        .getElement()
        ?.querySelector('.maplibregl-popup-close-button')
        ?.setAttribute('aria-label', closeLabel);
    }
    this.#autoPanContentPopup();
    // Move the on-map highlight to the newly-shown feature so the
    // overlay tracks the popup one feature at a time.
    if (this.#contentPopupIsQuery) this.#refreshQueryHighlight();
    // Re-focus the same-direction nav button so keyboard users can
    // rapidly advance / retreat through the aggregated set without
    // having to Tab back to the nav bar each time. If that button
    // becomes disabled at the endpoint, fall through to the
    // opposite-direction button so focus stays inside the nav bar.
    const el = popup.getElement();
    el?.setAttribute('role', 'dialog');
    this.#focusPopupNavButton(el, delta > 0 ? 'next' : 'prev');
  }

  /**
   * Focus the same-direction nav button (`prev` or `next`) inside
   * the popup after {@link #navigateFeaturePopup} rebuilds the DOM.
   * MapML.js parity: the Prev/Next buttons are always enabled, so
   * focus can stay on the same button across successive Enter
   * presses; even at the endpoint the button remains focusable (the
   * click just no-ops via {@link #navigateFeaturePopup}'s bounds
   * check). No fallback needed since neither button ever becomes
   * disabled.
   */
  #focusPopupNavButton(
    el: HTMLElement | null | undefined,
    role: 'prev' | 'next'
  ): void {
    if (!el) return;
    el.querySelector<HTMLButtonElement>(
      `nav.mapml-focus-buttons button.mapml-popup-button[data-nav-role="${role}"]`
    )?.focus();
  }

  /**
   * Build the DOM tree used inside the feature content-popup. Shape
   * mirrors MapML.js's `MapLayer._attachSkipButtons` output, where the
   * `.mapml-popup-content` holds the feature's content only and the
   * zoom link, divider and nav bar follow it in the popup's wrapper:
   *
   *   <div class="mapml-popup-content" role="document" tabindex="-1">
   *     {propertiesHtml — verbatim from <map-properties>}
   *   </div>
   *   <a class="mapml-zoom-link">Zoom to here</a>
   *   <hr class="mapml-popup-divider">
   *   <nav class="mapml-focus-buttons">
   *     <button>|&#10094;</button>   <!-- focus map -->
   *     <button>&#10094;</button>    <!-- previous feature -->
   *     <p>n/total</p>
   *     <button>&#10095;</button>    <!-- next feature -->
   *     <button>&#10095;|</button>   <!-- focus controls -->
   *   </nav>
   *
   * Returned as a fragment, so MapLibre's `setDOMContent` puts these
   * straight into its `.maplibregl-popup-content`, before its close
   * button (the last focus stop, as in MapML.js).
   *
   * The zoom-link calls the popup's `<map-feature>`'s `zoomTo()`, as
   * MapML.js does; a query popup, whose features have no element,
   * jumps to the `centerLng` / `centerLat` / `zoom` properties baked
   * in by {@link MapFeature.toGeoJsonFeatures}.
   *
   * `index` (0-based) + `total` drive the `n/total` counter. Prev /
   * next are always disabled today — MapML.js's parity behaviour is
   * that static inline features are addressed one-at-a-time, so
   * clicking a `<map-feature>` always yields `1/1`. Multi-feature
   * cycling is reserved for the future `<map-link rel="identify">`
   * response path where a single click legitimately produces N hits.
   */
  #buildFeatureContentDom(
    properties: Record<string, unknown>,
    index: number,
    total: number
  ): DocumentFragment {
    const map = this.#requireMap();
    const popupContent = document.createDocumentFragment();
    const wrapper = document.createElement('div');
    wrapper.className = 'mapml-popup-content';
    wrapper.setAttribute('role', 'document');
    wrapper.tabIndex = -1;

    // As MapML.js, the popup holds the `<map-properties>` content only:
    // the caption is the feature's tooltip and accessible name.
    // Properties HTML — insertAdjacentHTML matches MapML.js's
    // `options.properties.insertAdjacentHTML('afterbegin', ...)`.
    // The HTML is author-controlled inline markup; no sanitizer is
    // applied (same trust model as MapML.js).
    const html = properties.propertiesHtml;
    if (typeof html === 'string' && html !== '') {
      const props = document.createElement('div');
      props.className = 'mapml-popup-properties';
      props.insertAdjacentHTML('afterbegin', html);
      wrapper.appendChild(props);
    }
    popupContent.appendChild(wrapper);

    // Zoom-to-here link. Anchor `href` is a placeholder — clicks are
    // intercepted so the browser doesn't navigate.
    const centerLng = properties.centerLng;
    const centerLat = properties.centerLat;
    const zoom = properties.zoom;
    if (
      typeof centerLng === 'number' &&
      typeof centerLat === 'number' &&
      typeof zoom === 'number' &&
      Number.isFinite(centerLng) &&
      Number.isFinite(centerLat) &&
      Number.isFinite(zoom)
    ) {
      const zoomLink = document.createElement('a');
      zoomLink.className = 'mapml-zoom-link';
      zoomLink.href = `#${zoom},${centerLng},${centerLat}`;
      zoomLink.textContent = this.#mapmlLocale.popupZoom;
      // As MapML.js, a feature's popup zooms with the feature's own
      // `zoomTo()` (its `getZoomToZoom()`, within its layer's zoom
      // range); a query popup's features have no element. A templated
      // layer re-fetches when the popup pans the map into view,
      // replacing the feature, so the destination is taken now, as
      // MapML.js writes it into the link's href, for a feature gone by
      // the time the link is followed.
      const featureEl = this.#contentPopupIsQuery
        ? null
        : (this.#contentPopupFeatureEl as
            | (HTMLElement & {
                zoomTo?: () => void;
                zoomToTarget?: () => ZoomToTarget | null;
              })
            | null);
      const target = featureEl?.zoomToTarget?.() ?? null;
      const jump = (ev: Event): void => {
        ev.preventDefault();
        if (featureEl?.isConnected && typeof featureEl.zoomTo === 'function') {
          featureEl.zoomTo();
        } else if (target !== null) {
          this.fitPcrsBounds(target.bounds, { minZoom: target.zoom, maxZoom: target.zoom });
        } else {
          map.jumpTo({
            center: [centerLng, centerLat],
            zoom: this.toNativeZoom(zoom, centerLat)
          });
        }
        // Clear the source-proxy focus target so the popup's `close`
        // handler falls through to `map.getCanvas().focus()` instead
        // of returning focus to the feature that opened the popup.
        // After a jump the user's context is the new view, not the
        // original feature — and (for keyboard flow) the canvas
        // focus reveals the crosshair via the viewer's canvas
        // `focus` listener, matching the request in BEHAVIOURS.md
        // Q.23 that "when the user activates the zoom to here link
        // with the keyboard, the focus should remain on the map
        // with the crosshair displayed".
        this.#popupSourceProxy = null;
        this.#popupSourceItem = null;
        this.#featureContentPopup?.remove();
      };
      zoomLink.addEventListener('click', jump);
      zoomLink.addEventListener('keydown', (ev) => {
        if ((ev as KeyboardEvent).key === 'Enter') jump(ev);
      });
      popupContent.appendChild(zoomLink);
    }

    // Nav bar. Rendered even for a single-feature popup so the
    // "focus map" / "focus controls" affordances are always
    // reachable. Prev / next are disabled when total <= 1.
    const divider = document.createElement('hr');
    divider.className = 'mapml-popup-divider';
    popupContent.appendChild(divider);
    popupContent.appendChild(this.#buildFeatureNavBar(index, total));

    return popupContent;
  }

  /**
   * Build the `<nav class="mapml-focus-buttons">` element that sits at
   * the bottom of the feature-popup. Shape mirrors MapML.js's
   * `_attachSkipButtons`:
   *
   *   |<   <   n/total   >   >|
   *
   * `|<` closes the popup and focuses the map canvas.
   * `<` / `>` are disabled for static-feature popups (total === 1) —
   * MapML.js only enables cycling when a `<map-link rel="identify">`
   * response returns multiple features for a single click. Rendering
   * them (rather than omitting) keeps the popup DOM shape and layout
   * stable regardless of the popup source.
   * `>|` closes the popup and focuses the first control button.
   */
  #buildFeatureNavBar(index: number, total: number): HTMLElement {
    const map = this.#requireMap();
    const nav = document.createElement('nav');
    nav.className = 'mapml-focus-buttons';
    const safeTotal = total < 1 ? 1 : total;
    const current = Math.min(Math.max(index + 1, 1), safeTotal);

    const makeButton = (
      label: string,
      title: string,
      role: 'focus-map' | 'prev' | 'next' | 'focus-controls',
      onClick: () => void,
      disabled = false
    ): HTMLButtonElement => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'mapml-popup-button';
      btn.title = title;
      btn.setAttribute('aria-label', title);
      // `data-nav-role` is a portable hook for the popup 'open' focus
      // handler and {@link #navigateFeaturePopup} to re-focus the
      // correct nav button across DOM rebuilds without depending on
      // localised titles or DOM ordinal.
      btn.dataset.navRole = role;
      btn.disabled = disabled;
      const inner = document.createElement('span');
      inner.setAttribute('aria-hidden', 'true');
      inner.innerHTML = label;
      btn.appendChild(inner);
      btn.addEventListener('click', (ev) => {
        ev.preventDefault();
        onClick();
      });
      return btn;
    };

    nav.appendChild(
      makeButton('|&#10094;', this.#mapmlLocale.kbdFocusMap, 'focus-map', () => {
        // Opt out of the popup-close focus-restore (so the source
        // proxy isn't re-focused underneath us) and put focus on
        // the canvas.
        this.#popupSourceProxy = null;
        this.#popupSourceItem = null;
        this.#featureContentPopup?.remove();
        // MapLibre puts `tabindex="0"` on the canvas element (not its
        // container div), so that's the focusable target that restores
        // keyboard control to the map after popup interaction.
        map.getCanvas().focus();
      })
    );

    // Prev / next click handlers cycle through {@link #popupFeatures}.
    // MapML.js parity: the buttons are never `disabled`, at either
    // endpoint or when there's only one feature to view — the
    // clamping in {@link #navigateFeaturePopup} handles out-of-range
    // deltas as a no-op. Keeping the buttons focusable means a
    // keyboard user can hold Enter to walk to the endpoint and
    // focus stays on the same button when subsequent presses
    // become no-ops. See BEHAVIOURS.md Q.26.
    nav.appendChild(
      makeButton(
        '&#10094;',
        this.#mapmlLocale.kbdPrevFeature,
        'prev',
        () => this.#stepFeaturePopup(-1)
      )
    );

    const counter = document.createElement('p');
    counter.className = 'mapml-feature-count';
    counter.textContent = `${current}/${safeTotal}`;
    nav.appendChild(counter);

    nav.appendChild(
      makeButton(
        '&#10095;',
        this.#mapmlLocale.kbdNextFeature,
        'next',
        () => this.#stepFeaturePopup(1)
      )
    );

    nav.appendChild(
      makeButton('&#10095;|', this.#mapmlLocale.kbdFocusControls, 'focus-controls', () => {
        // Opt out of the popup-close focus-restore so the source
        // proxy isn't re-focused underneath us.
        this.#popupSourceProxy = null;
        this.#popupSourceItem = null;
        this.#featureContentPopup?.remove();
        // The controls' first focus stop, where Tab from the features
        // goes (MapML.js MapLayer.js): zoom in, or with the controls
        // off, the attribution's toggle. MapLibre's corners are in tab
        // order in the DOM.
        const firstControlStop = [
          ...map
            .getContainer()
            .querySelectorAll<HTMLElement>(
              '.maplibregl-control-container :is(a[href], button, summary, input, select, [tabindex])'
            )
        ].find((el) => el.tabIndex >= 0 && el.checkVisibility());
        firstControlStop?.focus();
      })
    );

    return nav;
  }

  #ensureFeatureContentPopup(): maplibregl.Popup {
    if (!this.#featureContentPopup) {
      this.#featureContentPopup = new maplibregl.Popup({
        closeButton: true,
        // MapML.js's popups close on Escape but stay open on a
        // map click that misses the feature; the closest MapLibre
        // opt-in is `closeOnClick: false` (author dismisses via the
        // close button or a subsequent feature click).
        closeOnClick: false,
        className: 'mapml-feature-content-popup',
        // Nudge the anchor up so a Point popup doesn't sit directly
        // on the cursor.
        offset: 12,
        // Cap popup width so a wide `<map-properties>` table (or a
        // WMS GetFeatureInfo iframe) can't push the popup past the
        // map bounds. MapLibre's stock default is 240px which is
        // too narrow to be readable; 340px matches MapML.js's
        // `map.getSize().x * 0.7` heuristic on a typical viewport.
        // The vertical bound is handled in featurePopup.css.ts so
        // the popup body scrolls internally, keeping the zoom-link
        // + nav bar always visible at the bottom.
        maxWidth: '340px',
        // Focus the popup on open so keyboard users don't have to
        // pan through the tab order to reach it. MapLibre focuses
        // the popup content wrapper (or the close button if that's
        // the first focusable), matching MapML.js's
        // `_attachSkipButtons` which calls `content.focus()`.
        focusAfterOpen: true
      });
      // The maplibregl popup container renders outside the shadow
      // root; role="dialog" on that container gives screen readers
      // the same landmark MapML.js sets in `_attachSkipButtons`.
      this.#featureContentPopup.on('open', () => {
        const el = this.#featureContentPopup?.getElement();
        if (!el) return;
        el.setAttribute('role', 'dialog');
        this.#autoPanContentPopup();
        // MapLibre's `focusAfterOpen: true` picks the first focusable
        // descendant, which — with `closeButton: true` — is the close
        // button. MapML.js instead focuses the popup *content
        // wrapper* (a tabindex="-1" `<div>`) so screen readers
        // announce the heading first and the user can then Tab
        // forward to the properties table / zoom-link / nav bar.
        // Match MapML.js: initial focus always lands on the wrapper,
        // even for multi-feature aggregated popups — the user then
        // Tabs to the nav bar and Enters on Next / Prev to cycle,
        // at which point {@link #navigateFeaturePopup} keeps focus
        // on the same-direction button for fast repeat traversal.
        el.querySelector<HTMLElement>('.mapml-popup-content')?.focus();
        // Attach popup-scoped keyboard handling. Escape / Shift+Tab
        // out of the content wrapper / Tab out of the close button
        // all dismiss the popup and return focus to whoever opened
        // it (proxy for keyboard opens, canvas for mouse opens).
        // Matches MapML.js's `focusFeature` handler in
        // `_attachSkipButtons`.
        el.addEventListener('keydown', this.#onPopupKeyDown);
        // Notify the feature-index overlay so it can hide its reticle
        // behind the popup (the container is the shared element both
        // live in; the overlay listens for these events).
        this.#map
          ?.getContainer()
          .dispatchEvent(new CustomEvent('mapml:contentpopupopen'));
      });
      this.#featureContentPopup.on('close', () => {
        // A switch between two open feature popups fires a transient
        // `close` from MapLibre's `addTo` -> `remove()`; swallow it so
        // the source state just set for the incoming feature survives
        // and the reticle doesn't flash back on mid-switch.
        if (this.#suppressPopupCloseOnce) {
          this.#suppressPopupCloseOnce = false;
          return;
        }
        // Only steal focus back to the source when the popup was
        // dismissed while our proxy/canvas still expects it. If
        // focus has already moved elsewhere (e.g. the |< or >|
        // button ran its own `focus()` call), respect that
        // decision — the button handlers clear `#popupSourceProxy`
        // to opt out of the automatic restore.
        this.#returnPopupFocus();
        this.#popupSourceProxy = null;
        this.#popupSourceItem = null;
        this.#popupFeatures = [];
        this.#popupIndex = 0;
        this.#contentPopupIsQuery = false;
        this.#contentPopupSourceId = null;
        // A query popup's highlight overlay is tied to the popup's
        // lifetime — drop it on any dismissal (Escape, close button,
        // or a switch to a static feature popup).
        this.#clearQueryHighlight();
        // Restore the feature-index reticle now the popup is gone.
        this.#map
          ?.getContainer()
          .dispatchEvent(new CustomEvent('mapml:contentpopupclose'));
      });
    }
    return this.#featureContentPopup;
  }

  /**
   * Pan the map so the content popup lies inside it, 5px clear of its
   * edges: MapML.js's Leaflet popups `autoPan` (`L.Popup._adjustPan`,
   * default `autoPanPadding` [5, 5]) on opening and on new content;
   * MapLibre's popups don't. Without it a popup opened over the lower
   * half of the map runs past the bottom edge, clipped, and its nav
   * bar (Focus Controls among it) can't be reached with a pointer. When
   * the popup is larger than the map, its top left wins, as in Leaflet.
   * Measured as if the map container were not scrolled: focusing
   * something the edge clips scrolls it (MapLibre then scrolls it back).
   */
  #autoPanContentPopup(): void {
    const map = this.#map;
    const el = this.#featureContentPopup?.getElement();
    if (!map || !el) return;
    const PADDING = 5;
    const container = map.getContainer();
    const view = container.getBoundingClientRect();
    const box = el.getBoundingClientRect();
    const left = box.left + container.scrollLeft;
    const right = box.right + container.scrollLeft;
    const top = box.top + container.scrollTop;
    const bottom = box.bottom + container.scrollTop;
    let dx = 0;
    let dy = 0;
    if (right + PADDING > view.right) dx = right + PADDING - view.right;
    if (left - dx - PADDING < view.left) dx = left - PADDING - view.left;
    if (bottom + PADDING > view.bottom) dy = bottom + PADDING - view.bottom;
    if (top - dy - PADDING < view.top) dy = top - PADDING - view.top;
    if (dx || dy) map.panBy([dx, dy]);
  }

  /**
   * Send focus back to whoever opened the popup. Keyboard opens go
   * to the source proxy (via the feature-focus index, so the sort
   * order can have shifted underneath us); mouse opens fall through
   * to the map canvas. No-op when neither is available (e.g. the
   * popup was dismissed programmatically after the map was destroyed).
   */
  #returnPopupFocus(): void {
    const map = this.#map;
    if (!map) return;
    const proxy = this.#popupSourceProxy;
    const item = this.#popupSourceItem;
    if (proxy !== null && item !== null && this.#featureFocusIndex) {
      const ok = this.#featureFocusIndex.focusProxyForItem(
        item.sourceId,
        item.featureId
      );
      if (ok) return;
      // Fallback: proxy no longer inbound after a pan/zoom while the
      // popup was open. Focus the canvas so the tab order keeps
      // ticking rather than dropping to `<body>`.
    }
    map.getCanvas().focus();
  }

  /**
   * Popup-scoped keydown handler. Wires the MapML.js-parity keyboard
   * dismiss semantics onto the MapLibre popup DOM:
   *
   *   - Escape          → close popup, return focus to opener.
   *   - Shift+Tab from  → close popup, return focus to opener (so
   *     the popup content   Shift+Tab out of the popup lands back at
   *     wrapper              the map/proxy, not at whatever precedes
   *                          the map in tab order).
   *   - Tab from the    → close popup, return focus to opener.
   *     close button       Matches MapML.js's `focusFeature` handler.
   *   - Enter on the    → close popup, return focus to opener (parity
   *     close button       with MapML.js).
   *
   * Any keys landing on internal focusable descendants (buttons,
   * zoom link) inside the popup are left alone — they need to
   * trigger their native activation (Enter fires click on buttons,
   * Space toggles buttons). The nav bar's `|<` / `>|` buttons
   * clear `#popupSourceProxy` themselves before running `focus()`
   * so the popup-close handler doesn't fight them for control.
   */
  #onPopupKeyDown = (ev: KeyboardEvent): void => {
    const key = ev.key;
    const target = ev.target;
    // While the feature index overlay is on, MapML.js binds `focusMap`
    // instead of `focusFeature`: closing the popup by keyboard returns
    // focus to the map, not the feature. Dropping the source proxy makes
    // the close handler focus the canvas.
    // A popup the pointer opened has no source stop; as MapML.js's
    // `focusFeature`, a key that closes it still focuses its feature's.
    const toFeature = (): void => {
      if (this.#popupSourceItem !== null || this.#contentPopupIsQuery) return;
      const featureEl = this.#contentPopupFeatureEl;
      const index = this.#featureFocusIndex;
      const item = featureEl && index ? index.getFeatureItem(featureEl) : undefined;
      const proxy = item ? index?.proxyForItem(item.sourceId, item.featureId) : undefined;
      if (item === undefined || proxy === undefined) return;
      this.#popupSourceItem = item;
      this.#popupSourceProxy = proxy;
    };
    const closeToMap = (): void => {
      toFeature();
      if (this.featureIndexOverlayActive) {
        this.#popupSourceProxy = null;
        this.#popupSourceItem = null;
      }
      this.#featureContentPopup?.remove();
    };
    // Escape from anywhere inside the popup closes.
    if (key === 'Escape') {
      ev.preventDefault();
      ev.stopPropagation();
      closeToMap();
      return;
    }
    if (!(target instanceof HTMLElement)) return;
    const isCloseButton = target.classList.contains('maplibregl-popup-close-button');
    // Shift+Tab out of the content wrapper leaves the popup — match
    // MapML.js which closes the popup and returns to the source.
    if (
      key === 'Tab' &&
      ev.shiftKey &&
      target.classList.contains('mapml-popup-content')
    ) {
      ev.preventDefault();
      ev.stopPropagation();
      closeToMap();
      return;
    }
    // Tab off the close button (forward) is the other side of the
    // popup boundary — same treatment.
    if (isCloseButton && key === 'Tab' && !ev.shiftKey) {
      ev.preventDefault();
      ev.stopPropagation();
      toFeature();
      this.#featureContentPopup?.remove();
      return;
    }
    // Enter on close button is parity with MapML.js (which
    // conditions on keycode 13 + close-button target).
    if (isCloseButton && key === 'Enter') {
      ev.preventDefault();
      ev.stopPropagation();
      closeToMap();
      return;
    }
  };

  /**
   * Show the link a click here would follow (a linked sub-part, else
   * the topmost linked feature) in the link preview, or hide it.
   */
  #updateLinkPreviewFromCursor(e: maplibregl.MapLayerMouseEvent): void {
    const part = this.#featureFocusIndex?.linkedPartAt(e.point) ?? null;
    const href =
      part?.properties.linkHref ?? this.#pickTopFeature(e, 'linkHref')?.properties?.linkHref;
    this.#setLinkPreview(href);
  }

  /** Show `href` (resolved, as MapML.js does with an `<a>`), or hide the preview. */
  #setLinkPreview(href: unknown): void {
    const preview = this.#linkPreview;
    if (!preview) return;
    if (typeof href !== 'string' || href === '') {
      preview.hidden = true;
      return;
    }
    const resolver = document.createElement('a');
    resolver.href = href;
    preview.firstElementChild!.textContent = resolver.href;
    preview.hidden = false;
  }

  /**
   * Update (or open) the feature-caption popup with the name of the
   * topmost interactive feature under the cursor. No-op when there is
   * none — MapLibre's own mouseleave will retract the popup once the
   * pointer clears every feature layer. As MapML.js's sticky Leaflet
   * tooltip, it stays while a popup the pointer opened is open.
   */
  #updateFeaturePopupFromCursor(e: maplibregl.MapLayerMouseEvent): void {
    const map = this.#map;
    if (!map) return;
    const caption = this.#pickTopFeatureAtCursor(e);
    if (caption === null) return;
    this.#ensureFeaturePopup().setLngLat(e.lngLat).setText(caption).addTo(map);
  }

  /**
   * Query every registered feature sub-layer at the cursor and return
   * the name of the topmost interactive feature (one with
   * `<map-properties>` or a link, as MapML.js binds a tooltip only to
   * those): its caption, else the locale's `dfFeatureCaption`.
   * Preference order is point (circle) → linestring (line) → polygon
   * (fill), matching MapML.js's Leaflet behaviour where marker DOM sits
   * above vector SVG and so wins the tooltip race even when a
   * background polygon covers the same pixel. Within each geometry
   * role, painter order still applies (later-added layer on top).
   * Returns `null` when no interactive feature is under the cursor.
   */
  #pickTopFeatureAtCursor(e: maplibregl.MapLayerMouseEvent): string | null {
    const feature = this.#pickTopFeature(e, ['propertiesHtml', 'linkHref']);
    if (feature === null) return null;
    const caption = feature.properties?.caption;
    return typeof caption === 'string' && caption !== ''
      ? caption
      : this.#mapmlLocale.dfFeatureCaption;
  }

  /**
   * Painter-order-aware feature pick at the given cursor point. Returns
   * the topmost hit whose `properties[requireProperty]` (or, given a
   * list, any of them) is a non-empty string, or (when `requireProperty`
   * is omitted) the first hit regardless of properties. Preference order between geometry roles
   * is point (circle) → linestring (line) → polygon (fill), so a
   * small hit target isn't masked by a large polygon underneath it.
   */
  #pickTopFeature(
    e: maplibregl.MapLayerMouseEvent,
    requireProperty?: PickProperty | PickProperty[]
  ): maplibregl.MapGeoJSONFeature | null {
    const map = this.#map;
    if (!map) return null;
    const roles: { circle: string[]; line: string[]; fill: string[] } = {
      circle: [],
      line: [],
      fill: []
    };
    // `getLayersOrder()`, not `getStyle()`: this runs on every pointer
    // move over a feature, and `getStyle()` serializes the whole style.
    for (const id of map.getLayersOrder()) {
      const m = /:(fill|line|circle)$/.exec(id);
      if (!m) continue;
      roles[m[1] as 'fill' | 'line' | 'circle'].push(id);
    }
    for (const bucket of [roles.circle, roles.line, roles.fill]) {
      if (bucket.length === 0) continue;
      const hits = map.queryRenderedFeatures(e.point, { layers: bucket });
      for (const hit of hits) {
        if (requireProperty === undefined) return hit;
        const required = Array.isArray(requireProperty) ? requireProperty : [requireProperty];
        for (const name of required) {
          const val = hit.properties?.[name];
          if (typeof val === 'string' && val !== '') return hit;
        }
      }
    }
    return null;
  }

  #ensureFeaturePopup(): maplibregl.Popup {
    if (!this.#featurePopup) {
      this.#featurePopup = new maplibregl.Popup({
        closeButton: false,
        closeOnClick: false,
        className: 'mapml-feature-caption-popup',
        // Nudge the anchor up a hair so a point's tooltip doesn't
        // sit directly on the cursor and steal `mouseleave`. Matches
        // Leaflet's default tooltip offset for the top anchor.
        offset: 8
      });
      // MapLibre rebuilds the popup's element each time it opens. Leaflet
      // gives its tooltips role="tooltip", and so do we.
      const popup = this.#featurePopup;
      popup.on('open', () => popup.getElement()?.setAttribute('role', 'tooltip'));
    }
    return this.#featurePopup;
  }

  /** Escape hatch for early development; will be replaced by typed APIs. */
  get map(): MapLibreMap | undefined {
    return this.#map;
  }

  /**
   * The live feature data source for the feature-index a11y overlay
   * ({@link import('./FeatureIndexOverlay').FeatureIndexOverlay}). The
   * {@link FeatureFocusIndex} already tracks the inbound, in-zoom feature
   * set and implements {@link import('./FeatureIndexOverlay').FeatureIndexHost}.
   * `undefined` before {@link init}.
   */
  get featureIndexHost(): FeatureIndexHost | undefined {
    return this.#featureFocusIndex;
  }

  #requireMap(): MapLibreMap {
    if (!this.#map) {
      throw new Error('MapLibreRenderer.init() has not been called');
    }
    return this.#map;
  }
}

/** Where a `<map-feature>`'s `zoomTo()` goes (its `zoomToTarget()`). */
type ZoomToTarget = {
  bounds: Parameters<MapLibreRenderer['fitPcrsBounds']>[0];
  zoom: number;
};

/** Feature properties {@link MapLibreRenderer} picks hits by. */
type PickProperty = 'caption' | 'propertiesHtml' | 'linkHref';

/**
 * Dispatch on `featureEl` the cancelable `click` MapML.js gives a
 * `<map-feature>`, with the event behind it as `originalEvent`.
 */
function dispatchFeatureClick(featureEl: HTMLElement, originalEvent: Event): void {
  featureEl.dispatchEvent(
    Object.assign(new PointerEvent('click', { cancelable: true }), { originalEvent })
  );
}
