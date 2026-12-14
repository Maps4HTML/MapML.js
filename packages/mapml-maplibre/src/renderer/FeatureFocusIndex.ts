import type { Map as MapLibreMap, LngLat } from 'maplibre-gl';
import type { Locale } from '../i18n/locale';
import type {
  FeatureIndexEntry,
  FeatureIndexHost
} from './FeatureIndexOverlay';
import { wholeMapmlZoom } from '../core/zoomScale';
import type { PcrsBounds } from '../core/crs';

/**
 * Descriptor for a single `<map-feature>` that participates in the
 * keyboard focus index. Populated by `<map-layer>` from its aggregated
 * FeatureCollection whenever features change, then handed to the
 * {@link FeatureFocusIndex} via
 * {@link import('./MapLibreRenderer').MapLibreRenderer.setFeatureFocusItems}.
 *
 * Fields mirror the properties baked into each GeoJSON `Feature` by
 * `MapFeature.toGeoJsonFeatures`, plus the source id and a handle
 * back to the `<map-feature>` element (so keyboard-triggered popups
 * and `zoomTo()` semantics can address the original element without
 * a DOM crawl at event time).
 */
export interface FeatureFocusItem {
  /** MapLibre GeoJSON source id (i.e. the `<map-layer>`'s composite id). */
  sourceId: string;
  /** Feature id inside `sourceId` — matches `feature.id` on the GeoJSON. */
  featureId: number;
  /**
   * Set on a sub-part's focus stop: its index among the feature's
   * focusable sub-parts — a `<map-a>` (or `<map-span tabindex>`) run
   * inside `<map-coordinates>`, or a `<map-a>`-wrapped
   * `<map-geometrycollection>` member. MapML.js indexes each as its own
   * SVG path (features/geometry.js `updateInteraction`). Absent on the
   * feature's own stop.
   */
  partIndex?: number;
  /**
   * A sub-part's coordinates, `[longitude, latitude]`, against which a
   * pointer click is hit-tested ({@link FeatureFocusIndex.linkedPartAt}):
   * MapML.js attaches the sub-part's link handler to its own path.
   */
  partCoordinates?: [number, number][];
  /** Handle back to the authoring `<map-feature>` element. */
  featureEl: HTMLElement;
  /** Feature accessible name (from `<map-featurecaption>`, may be empty). */
  caption: string;
  /**
   * True when the feature carries `<map-properties>` and no link of its
   * own, and so can open a popup.
   */
  hasPopup: boolean;
  /**
   * True when the feature (or, for a sub-part's stop, the sub-part)
   * links (`linkHref` present in `properties`); its proxy is then
   * exposed as a link, as MapML.js gives the linked `<g>` / path
   * `role="link"`. Keyboard Enter/Space
   * activation dispatches via
   * {@link import('../core/featureLinks').handleFeatureLink}
   * before falling through to any `<map-properties>` popup.
   */
  hasLink: boolean;
  /** Feature centroid — [longitude, latitude]. Used to project to screen. */
  centerLng: number;
  centerLat: number;
  /**
   * GCRS bounding box for the feature, in `[west, south, east, north]`
   * degrees. Drives the visible focus-ring outline drawn around the
   * feature when its proxy is focused (Points collapse to a small
   * square around the centroid; lines / polygons get their full
   * screen-space bbox). Computed once per rebuild in
   * `<map-layer>.#rebuildFeatures` from the feature's `pcrsBounds`.
   */
  bboxWest: number;
  bboxSouth: number;
  bboxEast: number;
  bboxNorth: number;
  /**
   * PCRS box of the feature's vertices (MapML.js's path `_bounds`), which
   * the feature index overlay tests against its reticle. Absent for items
   * that aren't `<map-feature>`s (e.g. `<area>`s), which fall back to
   * the GCRS box.
   */
  pcrsBounds?: PcrsBounds | null;
  /** Native render zoom (feature's `zoom`), used by keyboard-triggered zooms. */
  zoom: number;
  /** Zoom-visibility gate — feature is skipped in the index outside `[min, max]`. */
  min: number;
  max: number;
  /**
   * The exact `properties` object baked into the feature's GeoJSON.
   * Handed to the popup pipeline verbatim on keyboard activation so
   * mouse-click and keyboard-Enter paths converge on the same
   * `#buildFeatureContentDom` output (heading, propertiesHtml, zoom
   * link, nav bar).
   */
  properties: Record<string, unknown>;
}

/** Small internal record: an item paired with its live focus-proxy DOM. */
interface Entry {
  item: FeatureFocusItem;
  proxy: HTMLButtonElement;
  /** Screen-space distance² from the map centre; recomputed on refresh. */
  dist: number;
  /** True when the feature centroid sits inside the current pixel viewport. */
  inbound: boolean;
}

/**
 * Callback fired when a focus proxy asks the renderer to open the
 * feature-content popup for the underlying `<map-feature>`.
 *
 * `sourceProxy` is the proxy `<button>` that requested the popup —
 * the popup pipeline stores this so Escape / Tab-out semantics can
 * return focus to the proxy that originally opened it. Mirrors
 * MapML.js's `_attachSkipButtons` behaviour, where the popup keeps
 * a handle back to the focused SVG `<g>` so Escape returns focus
 * to it.
 */
export type OpenFeaturePopupHandler = (
  item: FeatureFocusItem,
  sourceProxy: HTMLElement,
  lngLat: LngLat
) => void;

/**
 * Callback fired when a focus proxy activates a `<map-a>` link via
 * Enter / Space. Semantic parity with MapML.js's per-`<map-a>`
 * `keypress`+`Enter/Space` branch in
 * `../MapML.js/src/mapml/features/path.js#attachLinkHandler`. The
 * renderer wires this up to
 * {@link import('../core/featureLinks').handleFeatureLink} so the
 * link dispatch shares its `<map-layer>` insertion / `window.open`
 * / `_top` navigation logic with the mouse-click path.
 */
export type ActivateFeatureLinkHandler = (
  item: FeatureFocusItem,
  sourceProxy: HTMLElement
) => void;

/**
 * Callback fired when a focus proxy gains focus (with a non-null
 * `item`) or when focus leaves the container entirely (with `null`).
 * Lets the renderer show the same `<map-featurecaption>` tooltip on
 * keyboard focus that it shows on mouse hover — screen-reader users
 * hear the caption via `aria-label`, but sighted keyboard users need
 * the visible label too. Mirrors MapML.js's `_showTooltip` behaviour,
 * where an SVG `<g>` gaining focus triggers Leaflet's `bindTooltip`
 * to open the same overlay a hover would.
 */
export type FocusCaptionHandler = (
  item: FeatureFocusItem | null,
  lngLat: LngLat | null
) => void;

/**
 * FeatureIndex-style keyboard-focus index for `<map-feature>`s, adapted
 * for a canvas-drawn map.
 *
 * MapML.js's upstream {@link https://github.com/Maps4HTML/MapML.js/blob/main/src/mapml/handlers/FeatureIndex.js FeatureIndex}
 * relies on Leaflet's per-geometry SVG `<path>` elements being focusable
 * (each `<g>` under the Leaflet SVG overlay gets `tabindex`). MapLibre
 * paints every feature onto a single `<canvas>`, so there are no
 * per-feature DOM handles to hang `tabindex` off of. This class
 * fabricates the missing DOM: for every `<map-feature>` in the current
 * viewport we mount a **1×1 invisible-but-focusable `<button>` proxy**
 * anchored to the feature's projected centroid.
 *
 * Behaviour parity with MapML.js:
 *   1. **First tab stop after the map canvas.** The proxy container
 *      sits between MapLibre's `.maplibregl-canvas-container` and
 *      `.maplibregl-control-container` inside the viewer's shadow
 *      root, so the natural tab order is canvas → nearest proxy →
 *      controls.
 *   2. **Only the nearest-to-centre inbound proxy holds `tabindex=0`.**
 *      All others use `tabindex=-1` so they only receive focus via
 *      arrow-key navigation. Matches MapML.js's `_sortIndex` output.
 *   3. **Arrow keys cycle through inbound features.** Up/Left = prev,
 *      Down/Right = next (matches
 *      `MapML.js/src/mapml/features/geometry.js:_handleFocus`). Cycling
 *      wraps at both ends.
 *   4. **Enter / Space open the feature-content popup** when the
 *      feature carries `<map-properties>`; otherwise the key is a
 *      no-op (matches MapML.js's `onEachFeature` guard).
 *   5. **Escape returns focus to the map canvas.**
 *
 * Refresh triggers (matches MapML.js's
 * `mapkeyboardfocused` / `moveend` hooks):
 *   - Every `moveend` / `zoomend` — feature positions and inbound
 *     membership change.
 *   - Focus into the container (`focusin`) — re-sorts eagerly so the
 *     first-focused proxy really is the current nearest one.
 *   - `setFeatureFocusItems` — item set changed (feature added /
 *     removed / attributes mutated).
 *
 * Popup interaction (kept in this module so the popup pipeline stays
 * decoupled from the DOM crawl for proxy elements):
 *   - {@link openPopupFromProxy} — invoked internally on Enter/Space.
 *     Forwards to the caller-supplied {@link OpenFeaturePopupHandler}
 *     with a stable reference to the proxy element so the popup can
 *     restore focus on close.
 *   - {@link focusProxyForItem} — public entry point used by the
 *     renderer's popup close handler to send focus back to a specific
 *     feature (regardless of intervening arrow-key nav).
 */
export class FeatureFocusIndex implements FeatureIndexHost {
  #map: MapLibreMap;
  /** The renderer's native → MapML zoom conversion (item min/max are MapML zooms). */
  #toMapmlZoom: (nativeZoom: number) => number;
  #locale: Locale;
  #openPopup: OpenFeaturePopupHandler;
  /**
   * Renderer-supplied callback that dismisses any open feature-content
   * popup. Invoked when the index activates a feature that has no popup,
   * so a popup left open by a previously-activated feature can't linger
   * over a different, popup-less one.
   */
  #closePopup: () => void;
  /**
   * Renderer-supplied callback for `<map-a>`-wrapped feature
   * activation via Enter / Space. Fires only when the focused item's
   * baked `properties` carry a `linkHref` string. See
   * {@link ActivateFeatureLinkHandler}.
   */
  #onActivateLink: ActivateFeatureLinkHandler;
  /**
   * Renderer-supplied callback for the on-focus caption tooltip.
   * Fires with the focused item (and its centroid `LngLat`) on
   * `focusin`; fires with `(null, null)` on container-wide
   * `focusout` so the renderer can retract its shared tooltip
   * popup. See {@link FocusCaptionHandler}.
   */
  #onFocusCaption: FocusCaptionHandler;
  /**
   * Renderer-supplied callback for the link preview: the linked item a
   * key was released on, or `null` when a key is pressed on a stop
   * (MapML.js path.js `attachLinkHandler`'s `keyup` / `keydown`).
   */
  #onLinkPreview: (item: FeatureFocusItem | null) => void;
  /** Host container appended between canvas + controls. */
  #container: HTMLDivElement;
  /**
   * Visible focus-ring overlay. Sits inside {@link #container} so it
   * inherits `pointer-events: none` from the parent and doesn't block
   * mouse hits on the canvas. Positioned + sized on `focusin` and
   * `moveend` to trace the projected screen-space bbox of the
   * currently focused feature; hidden (`display: none`) whenever no
   * proxy holds focus. One reused instance across every feature —
   * only one focus ring can ever be on screen at once, and rebuilding
   * per feature would thrash the DOM on arrow-key navigation.
   */
  #focusRing: HTMLDivElement;
  /**
   * All feature items across every source, keyed by
   * `"${sourceId}\0${featureId}"`. Every entry has its own proxy
   * `<button>`; the proxy is (re-)parented into {@link #container} on
   * every refresh so tab order matches distance-from-centre order.
   */
  #entries = new Map<string, Entry>();
  /** Cached items grouped by source, so `removeLayer` can drop just that source's set. */
  #bySource = new Map<string, FeatureFocusItem[]>();
  /** Ordered entries: inbound (by distance) then outbound. Refreshed on view change. */
  #sorted: Entry[] = [];
  /** Index in {@link #sorted} of the entry that currently holds `tabindex=0`. */
  #currentIndex = 0;

  /** Debounces refresh across coalesced move/zoom/data events. */
  #refreshScheduled = false;

  /** Listeners notified after each {@link #refresh} (the feature-index overlay). */
  #entriesChangedListeners = new Set<() => void>();

  constructor(
    map: MapLibreMap,
    locale: Locale,
    openPopup: OpenFeaturePopupHandler,
    onFocusCaption: FocusCaptionHandler = () => {},
    onActivateLink: ActivateFeatureLinkHandler = () => {},
    closePopup: () => void = () => {},
    toMapmlZoom: (nativeZoom: number) => number = (z) => z,
    onLinkPreview: (item: FeatureFocusItem | null) => void = () => {}
  ) {
    this.#map = map;
    this.#toMapmlZoom = toMapmlZoom;
    this.#locale = locale;
    this.#openPopup = openPopup;
    this.#onFocusCaption = onFocusCaption;
    this.#onLinkPreview = onLinkPreview;
    this.#onActivateLink = onActivateLink;
    this.#closePopup = closePopup;

    // Anchor the proxy container between the canvas and the control
    // container so the natural tab order is canvas → proxies →
    // controls. MapLibre wires the canvas + controls into the map
    // container in that document order, and moving our node between
    // them piggybacks on the browser's normal tab-order algorithm
    // (no `tabindex` juggling on the canvas itself).
    this.#container = document.createElement('div');
    this.#container.className = 'mapml-feature-focus-layer';
    // Hidden from the accessibility tree as a landmark — screen
    // readers should hear the individual proxy `aria-label`s (which
    // carry the caption), not "region: focus layer".
    this.#container.setAttribute('aria-hidden', 'false');

    // Focus ring overlay. Lives inside the same container so it
    // inherits `pointer-events: none` and its z-order sits above the
    // canvas but below the control container. Purely presentational
    // — the proxy `<button>` is the accessibility surface; the ring
    // is a sighted-keyboard user's "you are here" affordance.
    this.#focusRing = document.createElement('div');
    this.#focusRing.className = 'mapml-feature-focus-ring';
    this.#focusRing.setAttribute('aria-hidden', 'true');
    this.#focusRing.style.display = 'none';
    this.#container.appendChild(this.#focusRing);

    const mapContainer = map.getContainer();
    const canvasContainer = mapContainer.querySelector('.maplibregl-canvas-container');
    const controlContainer = mapContainer.querySelector('.maplibregl-control-container');
    if (controlContainer !== null) {
      mapContainer.insertBefore(this.#container, controlContainer);
    } else if (canvasContainer !== null && canvasContainer.nextSibling !== null) {
      mapContainer.insertBefore(this.#container, canvasContainer.nextSibling);
    } else {
      mapContainer.appendChild(this.#container);
    }

    // Refresh cadence. `moveend` covers pan + zoom + rotate + fitBounds;
    // `styledata` covers `setStyle` (rare in v1 but cheap). `focusin`
    // pulls a fresh sort forward so tabbing in from the canvas doesn't
    // land on a stale nearest-neighbour selection.
    map.on('moveend', this.#scheduleRefresh);
    map.on('styledata', this.#scheduleRefresh);
    // Keep the focus ring aligned to the focused feature across
    // every incremental map move — `move` fires continuously during
    // pans / zoom animations, so the ring tracks the feature's
    // screen position frame-by-frame rather than jumping only on
    // `moveend`.
    map.on('move', this.#reflowFocusRing);
    this.#container.addEventListener('focusin', this.#onFocusIn);
    this.#container.addEventListener('focusout', this.#onFocusOut);
    this.#container.addEventListener('keydown', this.#onKeyDown);
    this.#container.addEventListener('keyup', this.#onKeyUp);
  }

  /** Replace the focus set for `sourceId` (empty array clears it). */
  setFeatureFocusItems(sourceId: string, items: readonly FeatureFocusItem[]): void {
    // Drop entries under the old set for this source before re-adding.
    const existing = this.#bySource.get(sourceId);
    if (existing !== undefined) {
      for (const old of existing) {
        const key = FeatureFocusIndex.#keyOf(sourceId, old.featureId, old.partIndex);
        const entry = this.#entries.get(key);
        if (entry !== undefined) {
          entry.proxy.remove();
          this.#entries.delete(key);
        }
      }
    }
    if (items.length === 0) {
      this.#bySource.delete(sourceId);
    } else {
      this.#bySource.set(sourceId, items.slice());
      for (const item of items) {
        const key = FeatureFocusIndex.#keyOf(sourceId, item.featureId, item.partIndex);
        const proxy = this.#createProxy(item);
        this.#entries.set(key, { item, proxy, dist: Infinity, inbound: false });
      }
    }
    this.#scheduleRefresh();
  }

  /**
   * Send keyboard focus to the proxy for `(sourceId, featureId)` when
   * it exists and is currently inbound. Used by the popup pipeline to
   * return focus after Escape / Tab-out.
   *
   * Returns `true` when focus landed on a proxy; `false` when there
   * is no matching entry or it isn't focusable (out-of-view / removed).
   * Callers should fall back to focusing the map canvas.
   */
  focusProxyForItem(sourceId: string, featureId: number): boolean {
    const key = FeatureFocusIndex.#keyOf(sourceId, featureId);
    const entry = this.#entries.get(key);
    if (entry === undefined || !entry.inbound) return false;
    // Promote the target to the tab-stop slot so subsequent Tab
    // presses land back at controls rather than cycling through
    // other proxies with tabindex="-1". Matches MapML.js's
    // `inBoundFeatures[currentIndex].path.setAttribute('tabindex', 0)`
    // in `_previousFeature` / `_nextFeature`.
    const idx = this.#sorted.indexOf(entry);
    if (idx >= 0) this.#setCurrent(idx);
    entry.proxy.focus();
    return true;
  }

  /** The focus proxy registered for the given (source, feature) pair. */
  proxyForItem(sourceId: string, featureId: number): HTMLElement | undefined {
    return this.#entries.get(FeatureFocusIndex.#keyOf(sourceId, featureId))?.proxy;
  }

  /**
   * Look up the {@link FeatureFocusItem} registered for the given
   * (source, feature) pair. Returns `undefined` when nothing matches.
   * Used by the renderer's mouse-click path to resolve a
   * `MapGeoJSONFeature` hit back to the authoring `<map-feature>`
   * element so `handleFeatureLink` can address the owning
   * `<map-layer>` for `_self` / `_parent` link semantics.
   */
  getItem(sourceId: string, featureId: number): FeatureFocusItem | undefined {
    const key = FeatureFocusIndex.#keyOf(sourceId, featureId);
    return this.#entries.get(key)?.item;
  }

  /**
   * Focus the stop before (`delta` -1) or after (+1) `featureEl`'s own,
   * clamped to the first and last stop (MapML.js geometry.js
   * `_previousFeature` / `_nextFeature`). Returns whether a stop took focus.
   */
  focusAdjacentFeature(featureEl: HTMLElement, delta: number): boolean {
    const idx = this.#sorted.findIndex(
      (e) => e.item.featureEl === featureEl && e.item.partIndex === undefined
    );
    if (idx < 0) return false;
    const target = Math.min(Math.max(idx + delta, 0), this.#sorted.length - 1);
    this.#setCurrent(target);
    this.#sorted[target]!.proxy.focus();
    return true;
  }

  /**
   * Focus `featureEl`'s own stop (MapML.js `<map-feature>.focus()`).
   * Returns whether it was focused. As MapML.js focuses the feature's
   * rendering wherever it is, a stop out of view (but within its zoom
   * range) is put in place to take focus until the next refresh.
   */
  focusFeature(featureEl: HTMLElement, options?: FocusOptions): boolean {
    let entry: Entry | undefined;
    for (const e of this.#entries.values()) {
      if (e.item.featureEl === featureEl && e.item.partIndex === undefined) {
        entry = e;
        break;
      }
    }
    if (entry === undefined) return false;
    const idx = this.#sorted.indexOf(entry);
    if (idx >= 0) {
      this.#setCurrent(idx);
      entry.proxy.focus(options);
      return true;
    }
    const { item, proxy } = entry;
    const map = this.#map;
    const z = wholeMapmlZoom(this.#toMapmlZoom(map.getZoom()));
    if (z < item.min || z > item.max) return false;
    const p = map.project([item.centerLng, item.centerLat]);
    proxy.style.left = `${Math.round(p.x)}px`;
    proxy.style.top = `${Math.round(p.y)}px`;
    this.#container.appendChild(proxy);
    proxy.focus({ preventScroll: true, ...options });
    return true;
  }

  /**
   * While one of `featureEl`'s stops has focus, return focus to the map
   * (MapML.js `<map-feature>.blur()`).
   */
  blurFeature(featureEl: HTMLElement): void {
    const active = (this.#container.getRootNode() as ShadowRoot | Document).activeElement;
    for (const { item, proxy } of this.#entries.values()) {
      if (proxy === active && item.featureEl === featureEl) {
        this.#map.getCanvas().focus();
        return;
      }
    }
  }

  /** `featureEl`'s own item (not a sub-part's), whether in view or not. */
  getFeatureItem(featureEl: HTMLElement): FeatureFocusItem | undefined {
    for (const { item } of this.#entries.values()) {
      if (item.featureEl === featureEl && item.partIndex === undefined) return item;
    }
    return undefined;
  }

  /**
   * The `<map-feature>` that emitted the GeoJSON feature `featureId` of
   * `sourceId`: the one with the greatest first id not above it.
   */
  getFeatureEl(sourceId: string, featureId: number): HTMLElement | undefined {
    let owner: FeatureFocusItem | undefined;
    for (const item of this.getSourceItems(sourceId)) {
      if (item.partIndex === undefined && item.featureId <= featureId) {
        if (owner === undefined || item.featureId > owner.featureId) owner = item;
      }
    }
    return owner?.featureEl;
  }

  /** Every item registered for `sourceId` (one `<map-layer>`'s features). */
  getSourceItems(sourceId: string): readonly FeatureFocusItem[] {
    return this.#bySource.get(sourceId) ?? [];
  }

  /**
   * The linked sub-part stop drawn within `tolerance` pixels of `point`
   * (container-relative), nearest first, or `null`. MapML.js draws a
   * `<map-a>` run inside `<map-coordinates>` as its own SVG path and
   * attaches the link handler to it; the canvas has no such path, so
   * the click is hit-tested against the sub-part's coordinates.
   */
  linkedPartAt(point: { x: number; y: number }, tolerance = 8): FeatureFocusItem | null {
    const map = this.#map;
    const z = wholeMapmlZoom(this.#toMapmlZoom(map.getZoom()));
    let hit: FeatureFocusItem | null = null;
    let best = Infinity;
    for (const { item } of this.#entries.values()) {
      if (!item.hasLink || item.partCoordinates === undefined) continue;
      if (z < item.min || z > item.max) continue;
      const d = distanceToPolyline(
        point,
        item.partCoordinates.map((c) => map.project(c))
      );
      if (d <= tolerance && d < best) {
        best = d;
        hit = item;
      }
    }
    return hit;
  }

  /**
   * {@link FeatureIndexHost} implementation for the feature-index overlay.
   * Returns the current inbound features (centroid in viewport, within
   * their zoom range) nearest-to-centre first — {@link #sorted} already
   * holds exactly that set — each with its GCRS bbox and an `activate`
   * that opens the feature's popup when it has `<map-properties>`, else
   * moves keyboard focus to it. Mirrors MapML.js's
   * `FeatureIndexOverlay._onKeyDown` number-key branch
   * (`layer._popup ? openPopup() : group.focus()`).
   */
  getInboundEntries(): readonly FeatureIndexEntry[] {
    // Sub-parts are focus stops only, not features the overlay lists.
    return this.#sorted.filter((entry) => entry.item.partIndex === undefined).map((entry) => {
      const item = entry.item;
      return {
        label: item.caption !== '' ? item.caption : this.#locale.dfFeatureCaption,
        bboxWest: item.bboxWest,
        bboxSouth: item.bboxSouth,
        bboxEast: item.bboxEast,
        bboxNorth: item.bboxNorth,
        pcrsBounds: item.pcrsBounds ?? null,
        activate: () => {
          if (item.hasPopup) {
            this.#openPopup(
              item,
              entry.proxy,
              this.#map.unproject(
                this.#map.project([item.centerLng, item.centerLat])
              )
            );
          } else {
            // No popup: dismiss any popup a previously-activated feature
            // left open, then move keyboard focus to this feature so a
            // stale popup can't linger over a popup-less one.
            this.#closePopup();
            const idx = this.#sorted.indexOf(entry);
            if (idx >= 0) this.#setCurrent(idx);
            entry.proxy.focus();
          }
        }
      };
    });
  }

  /**
   * {@link FeatureIndexHost} subscription. The overlay registers here to be
   * told when {@link #sorted} changes (after every {@link #refresh}), since
   * the refresh runs asynchronously — a `moveend` read would be stale — and
   * feature loads (`setFeatureFocusItems`) fire no map event at all.
   */
  onEntriesChanged(listener: () => void): () => void {
    this.#entriesChangedListeners.add(listener);
    return () => {
      this.#entriesChangedListeners.delete(listener);
    };
  }

  destroy(): void {
    this.#map.off('moveend', this.#scheduleRefresh);
    this.#map.off('styledata', this.#scheduleRefresh);
    this.#map.off('move', this.#reflowFocusRing);
    this.#container.removeEventListener('focusin', this.#onFocusIn);
    this.#container.removeEventListener('focusout', this.#onFocusOut);
    this.#container.removeEventListener('keydown', this.#onKeyDown);
    this.#container.removeEventListener('keyup', this.#onKeyUp);
    this.#container.remove();
    this.#entries.clear();
    this.#bySource.clear();
    this.#sorted = [];
    this.#currentIndex = 0;
    this.#entriesChangedListeners.clear();
  }

  #createProxy(item: FeatureFocusItem): HTMLButtonElement {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'mapml-feature-focus-proxy';
    // Individually addressable id makes it easy to target from tests
    // and from the popup close handler without needing a WeakMap ref.
    btn.dataset.source = item.sourceId;
    btn.dataset.feature = String(item.featureId);
    // Accessible name comes from the caption when present; else the
    // localized default heading (parity with the popup's h3 fallback).
    const label = item.caption !== '' ? item.caption : this.#locale.dfFeatureCaption;
    btn.setAttribute('aria-label', label);
    // A feature with neither a link nor a popup is still a stop (MapML.js
    // geometry.js `updateInteraction` indexes every feature, `onEachFeature`
    // being always set), whose `<g>` has an aria-label and no role, which
    // Chromium exposes as a group.
    if (item.hasLink) btn.setAttribute('role', 'link');
    else if (item.partIndex === undefined && !item.hasPopup) btn.setAttribute('role', 'group');
    // Start non-tabbable; the refresh pass promotes the nearest
    // inbound entry to tabindex="0".
    btn.tabIndex = -1;
    // The feature's own stop stands for its `<map-feature>`, which gets
    // the stop's focus / blur (MapML.js `_setUpEvents`).
    if (item.partIndex === undefined) {
      for (const type of ['focus', 'blur'] as const) {
        btn.addEventListener(type, (e) => {
          item.featureEl.dispatchEvent(
            Object.assign(new FocusEvent(type, { cancelable: true }), { originalEvent: e })
          );
        });
      }
    }
    // Prevent the proxy from stealing pointer events — the whole
    // point is that it's invisible-but-focusable. Mouse hits still
    // hit the canvas / control container behind us via CSS
    // `pointer-events: none` on the container (see #installStyles).
    btn.style.pointerEvents = 'none';
    return btn;
  }

  static #keyOf(sourceId: string, featureId: number, partIndex?: number): string {
    return `${sourceId}\0${featureId}\0${partIndex ?? ''}`;
  }

  #scheduleRefresh = (): void => {
    if (this.#refreshScheduled) return;
    this.#refreshScheduled = true;
    // `queueMicrotask` batches back-to-back `moveend` +
    // `setFeatureFocusItems` calls (e.g. during a fitBounds that
    // pans + zooms in one animation frame) into a single reflow.
    queueMicrotask(() => {
      this.#refreshScheduled = false;
      this.#refresh();
    });
  };

  #refresh(): void {
    if (this.#entries.size === 0) {
      this.#container.replaceChildren();
      this.#sorted = [];
      this.#currentIndex = 0;
      this.#notifyEntriesChanged();
      return;
    }
    const map = this.#map;
    const canvas = map.getCanvas();
    // Screen-space (client-coord) rectangle of the map, used as the
    // inbound test. `queryRenderedFeatures` would also filter to
    // visible features, but we want the *centroid* to be visible
    // rather than just the geometry (Leaflet's FeatureIndex tests
    // `mapPCRSBounds.contains(featureCentre)`; screen-space is the
    // portable equivalent when we don't have a shared PCRS module).
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    const cx = w / 2;
    const cy = h / 2;

    // Recompute each entry's screen point, inbound flag, distance²,
    // and position its proxy. Then sort the inbound subset by
    // distance and re-parent proxies in that order so DOM (tab)
    // order matches distance order.
    const entries: Entry[] = [];
    for (const entry of this.#entries.values()) {
      const { item, proxy } = entry;
      // Zoom-visibility gate: mirrors the `featureZoomFilter` on the
      // MapLibre sub-layers so proxies for out-of-zoom features are
      // hidden as well.
      const z = wholeMapmlZoom(this.#toMapmlZoom(map.getZoom()));
      if (z < item.min || z > item.max) {
        proxy.remove();
        entry.inbound = false;
        entry.dist = Infinity;
        continue;
      }
      const p = map.project([item.centerLng, item.centerLat]);
      const inbound = p.x >= 0 && p.x <= w && p.y >= 0 && p.y <= h;
      entry.inbound = inbound;
      if (!inbound) {
        proxy.remove();
        entry.dist = Infinity;
        continue;
      }
      // Round to integers so the tab-order comparison is stable
      // across sub-pixel jitter from small map moves.
      const dx = p.x - cx;
      const dy = p.y - cy;
      entry.dist = dx * dx + dy * dy;
      // Position the proxy at the projected screen point. Coords
      // are container-relative because the proxy container has
      // `position: absolute; inset: 0` in the shipped stylesheet.
      proxy.style.left = `${Math.round(p.x)}px`;
      proxy.style.top = `${Math.round(p.y)}px`;
      entries.push(entry);
    }

    entries.sort((a, b) => a.dist - b.dist);

    // Re-parent all inbound proxies in sorted order, without moving the
    // focused one (orderChildren). The focus ring rides along as the
    // first child so it renders behind the proxy buttons in paint order
    // (no z-index gymnastics needed).
    //
    // Shadow-DOM caveat: `document.activeElement` returns the shadow
    // host (not the focused descendant) once the boundary is
    // crossed. Read from the closest root instead so we get the
    // real focused proxy.
    const root = this.#container.getRootNode() as ShadowRoot | Document;
    const activeElement = root.activeElement;
    const newChildren = entries.map((e) => e.proxy);
    orderChildren(this.#container, [this.#focusRing, ...newChildren]);

    // Every entry ends up as tabindex="-1" except the nearest one,
    // which becomes tabindex="0". Preserves the "one tab stop after
    // the canvas" invariant.
    for (const e of entries) e.proxy.tabIndex = -1;
    if (entries.length > 0) {
      entries[0]!.proxy.tabIndex = 0;
    }
    this.#sorted = entries;

    // If focus was inside our container before the refresh, keep it
    // aligned with `#currentIndex` — the sort might have shuffled
    // proxies underneath it. Otherwise reset the pointer to 0 so a
    // fresh tab-in lands on the nearest entry.
    if (activeElement instanceof HTMLElement && this.#container.contains(activeElement)) {
      const idx = entries.findIndex((e) => e.proxy === activeElement);
      this.#currentIndex = idx >= 0 ? idx : 0;
    } else {
      this.#currentIndex = 0;
    }
    this.#notifyEntriesChanged();
  }

  /** Fire the {@link onEntriesChanged} subscribers after a refresh. */
  #notifyEntriesChanged(): void {
    for (const listener of this.#entriesChangedListeners) listener();
  }

  #setCurrent(index: number): void {
    if (this.#sorted.length === 0) return;
    const bounded = ((index % this.#sorted.length) + this.#sorted.length) % this.#sorted.length;
    for (let i = 0; i < this.#sorted.length; i++) {
      this.#sorted[i]!.proxy.tabIndex = i === bounded ? 0 : -1;
    }
    this.#currentIndex = bounded;
  }

  #onFocusIn = (e: FocusEvent): void => {
    // Sync the "currently focused" pointer whenever the browser moves
    // focus into our container (either from the outside via Tab, or
    // between proxies via arrow keys / focus() calls). Also make sure
    // exactly one proxy carries tabindex="0" so a subsequent tab-out
    // + tab-in cycle returns to the same feature.
    const target = e.target;
    if (!(target instanceof HTMLButtonElement)) return;
    const idx = this.#sorted.findIndex((entry) => entry.proxy === target);
    if (idx >= 0) this.#setCurrent(idx);
    this.#reflowFocusRing();
    // Fire the caption-tooltip callback with the focused item at its
    // centroid so the renderer opens its shared `<map-featurecaption>`
    // popup. Renderer-side suppresses the tooltip when the content
    // popup is open (same suppression as hover). As in MapML.js, a
    // feature without a caption shows the locale's default, and a
    // linked sub-part or an `<area>` shows none (only the feature's SVG
    // group binds a Leaflet tooltip there).
    if (idx >= 0) {
      const entry = this.#sorted[idx]!;
      if (entry.item.partIndex !== undefined || entry.item.featureEl.localName === 'area') {
        this.#onFocusCaption(null, null);
        return;
      }
      // Build a MapLibre `LngLat` at the feature's centroid so the
      // renderer can hand it straight to `setLngLat`.
      const center = new (this.#map.getCenter().constructor as typeof LngLat)(
        entry.item.centerLng,
        entry.item.centerLat
      );
      const caption = entry.item.caption !== '' ? entry.item.caption : this.#locale.dfFeatureCaption;
      this.#onFocusCaption({ ...entry.item, caption }, center);
    }
  };

  #onFocusOut = (e: FocusEvent): void => {
    // Hide the focus ring when focus moves outside our container —
    // between proxies inside the container, the following `focusin`
    // re-shows it, so the ring only truly disappears when the user
    // tabs to the controls or Escape-returns to the canvas.
    // `relatedTarget` is the element receiving focus; when it's
    // still inside our container we leave the ring in place.
    const next = e.relatedTarget;
    if (next instanceof Node && this.#container.contains(next)) return;
    this.#focusRing.style.display = 'none';
    // Container fully lost focus \u2014 retract the caption tooltip.
    this.#onFocusCaption(null, null);
    // Reset the tab stop to the nearest-to-centre proxy so a
    // subsequent Tab-in lands on the "center" feature rather than
    // wherever arrow-key navigation left off. Matches MapML.js's
    // FeatureIndex `mapkeyboardfocused` recompute: each fresh
    // canvas \u2192 features tab-in starts at the closest feature to
    // the map centre, regardless of intervening arrow-key nav
    // during the previous tab-in. Also mirrors `#refresh`'s
    // "activeElement outside container \u2192 currentIndex = 0" branch
    // for the (common) case where no pan / zoom happens between
    // Tab-out and Tab-in.
    if (this.#sorted.length > 0) this.#setCurrent(0);
  };

  /**
   * Recompute the focus ring's screen-space rectangle from the
   * currently focused proxy's feature bbox. No-op when nothing in
   * the container has focus. Called on every `move` (so the ring
   * tracks the feature during pans + zooms) and whenever focus moves
   * between proxies.
   */
  #reflowFocusRing = (): void => {
    // `document.activeElement` piercing through a shadow boundary
    // returns the shadow *host*, not the actually focused element
    // inside the shadow tree. `getRootNode()` on our container hands
    // back the enclosing ShadowRoot (or Document, if the viewer is
    // ever detached from a shadow root — future non-shadow renders);
    // its own `activeElement` is the correct focused descendant.
    const root = this.#container.getRootNode() as ShadowRoot | Document;
    const active = root.activeElement;
    if (!(active instanceof HTMLButtonElement) || !this.#container.contains(active)) {
      this.#focusRing.style.display = 'none';
      return;
    }
    const entry = this.#sorted.find((e) => e.proxy === active);
    if (entry === undefined) {
      this.#focusRing.style.display = 'none';
      return;
    }
    const map = this.#map;
    const { bboxWest, bboxSouth, bboxEast, bboxNorth } = entry.item;
    // Project the bbox corners individually — the projection isn't
    // linear (Web Mercator especially at high latitude), so the
    // screen-space rectangle isn't necessarily aligned with
    // `project(west, north)` / `project(east, south)` at extreme
    // corners. Take the min/max of the four projected corners to be
    // robust across projections.
    const p1 = map.project([bboxWest, bboxNorth]);
    const p2 = map.project([bboxEast, bboxNorth]);
    const p3 = map.project([bboxWest, bboxSouth]);
    const p4 = map.project([bboxEast, bboxSouth]);
    const minX = Math.min(p1.x, p2.x, p3.x, p4.x);
    const maxX = Math.max(p1.x, p2.x, p3.x, p4.x);
    const minY = Math.min(p1.y, p2.y, p3.y, p4.y);
    const maxY = Math.max(p1.y, p2.y, p3.y, p4.y);
    // Enforce a minimum size so Point features (zero-area bbox)
    // still get a visible highlight around the centroid rather than
    // collapsing to a single-pixel dot the eye can't spot.
    const MIN_SIZE = 24;
    let w = maxX - minX;
    let h = maxY - minY;
    let x = minX;
    let y = minY;
    if (w < MIN_SIZE) {
      x -= (MIN_SIZE - w) / 2;
      w = MIN_SIZE;
    }
    if (h < MIN_SIZE) {
      y -= (MIN_SIZE - h) / 2;
      h = MIN_SIZE;
    }
    this.#focusRing.style.display = 'block';
    this.#focusRing.style.left = `${Math.round(x)}px`;
    this.#focusRing.style.top = `${Math.round(y)}px`;
    this.#focusRing.style.width = `${Math.round(w)}px`;
    this.#focusRing.style.height = `${Math.round(h)}px`;
  };

  #onKeyUp = (e: KeyboardEvent): void => {
    const entry = this.#sorted.find((entry) => entry.proxy === e.target);
    if (entry?.item.hasLink) this.#onLinkPreview(entry.item);
  };

  #onKeyDown = (e: KeyboardEvent): void => {
    const target = e.target;
    if (!(target instanceof HTMLButtonElement)) return;
    const idx = this.#sorted.findIndex((entry) => entry.proxy === target);
    if (idx < 0) return;
    this.#onLinkPreview(null);
    switch (e.key) {
      case 'ArrowLeft':
      case 'ArrowUp': {
        e.preventDefault();
        e.stopPropagation();
        const next = idx === 0 ? this.#sorted.length - 1 : idx - 1;
        this.#setCurrent(next);
        this.#sorted[next]!.proxy.focus();
        return;
      }
      case 'ArrowRight':
      case 'ArrowDown': {
        e.preventDefault();
        e.stopPropagation();
        const next = idx === this.#sorted.length - 1 ? 0 : idx + 1;
        this.#setCurrent(next);
        this.#sorted[next]!.proxy.focus();
        return;
      }
      case 'Enter':
      case ' ':
      case 'Spacebar': {
        // Precedence: `<map-a>` link wins over `<map-properties>`
        // popup on keyboard activation (matches MapML.js —
        // `attachLinkHandler`'s `keypress` branch fires
        // `Util._handleLink` and doesn't open the popup for the
        // same feature). A feature with neither is a no-op.
        const entry = this.#sorted[idx]!;
        if (entry.item.hasLink) {
          e.preventDefault();
          e.stopPropagation();
          this.#onActivateLink(entry.item, entry.proxy);
          return;
        }
        // Only open a popup for features that declared
        // `<map-properties>`. Keyboard activation of a caption-only
        // feature is a no-op (matches MapML.js's `onEachFeature`
        // guard: `if (options.properties) L.marker.bindPopup(...)`).
        if (!entry.item.hasPopup) return;
        e.preventDefault();
        e.stopPropagation();
        this.#openPopup(
          entry.item,
          entry.proxy,
          // Reuse MapLibre's own LngLat class via the map factory
          // so the caller doesn't have to pull it in as a top-level
          // dependency. `unproject` at the feature centroid gives
          // us the equivalent value `map.project` consumed.
          this.#map.unproject(
            this.#map.project([entry.item.centerLng, entry.item.centerLat])
          )
        );
        return;
      }
      case 'Escape': {
        // Return focus to the canvas so a subsequent Tab hits the
        // controls (MapML.js's parity behaviour).
        e.preventDefault();
        e.stopPropagation();
        this.#map.getCanvas().focus();
        return;
      }
      default:
        return;
    }
  };
}

/** Pixel distance from `p` to the polyline (or lone point) `pts`. */
function distanceToPolyline(
  p: { x: number; y: number },
  pts: ReadonlyArray<{ x: number; y: number }>
): number {
  if (pts.length === 0) return Infinity;
  if (pts.length === 1) return Math.hypot(p.x - pts[0]!.x, p.y - pts[0]!.y);
  let best = Infinity;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1]!;
    const b = pts[i]!;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len2 = dx * dx + dy * dy;
    const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2));
    best = Math.min(best, Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy)));
  }
  return best;
}

/**
 * Put `container`'s children in the order of `nodes`, without moving the
 * one that has focus: moving a node detaches it, which takes its focus away
 * (MapML.js re-sorts its index without moving the features' `<g>`s).
 */
function orderChildren(container: HTMLElement, nodes: Element[]): void {
  const root = container.getRootNode() as ShadowRoot | Document;
  const focused = root.activeElement;
  const at = focused ? nodes.indexOf(focused) : -1;
  if (!focused || at < 0 || focused.parentNode !== container) {
    container.replaceChildren(...nodes);
    return;
  }
  for (const child of [...container.children]) {
    if (!nodes.includes(child)) child.remove();
  }
  for (const node of nodes.slice(0, at)) container.insertBefore(node, focused);
  container.append(...nodes.slice(at + 1));
}

/**
 * Base stylesheet for the feature focus layer. Ships alongside the
 * viewer's shadow-root CSS so proxies stay invisible visually while
 * remaining keyboard-focusable. The container is
 * `pointer-events: none` (so mouse hits fall through to the canvas
 * behind) but proxies inside it retain individual focusability.
 *
 * The 1×1 clip is deliberate: `display: none` / `visibility: hidden`
 * would remove the button from the tab order entirely, defeating the
 * purpose. `clip: rect(0 0 0 0)` was the classic screen-reader-only
 * pattern, but breaks focus for keyboard sighted users because the
 * button ends up with zero focusable geometry. A 1px box that clips
 * its own content keeps the focus outline conceptually attached to
 * the feature's screen position (useful for future focus-ring
 * visualisation without another refactor).
 */
export const featureFocusCss = /* css */ `
.mapml-feature-focus-layer {
  position: absolute;
  inset: 0;
  pointer-events: none;
  overflow: hidden;
}
.mapml-feature-focus-layer .mapml-feature-focus-proxy {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: 0;
  border: 0;
  background: transparent;
  color: transparent;
  overflow: hidden;
  /* Nudge the button so its focus ring visually centres on the
     projected feature point rather than sitting to the bottom-right
     of it. Purely cosmetic for the (rare) case where the browser
     honours a custom focus outline width. */
  transform: translate(-50%, -50%);
  /* Suppress the browser's default focus outline on the 1×1 proxy —
     the outline hugs a 1-pixel box and reads as visual noise. The
     visible affordance is the sibling .mapml-feature-focus-ring
     rectangle, which is sized to the feature's screen-space bbox. */
  outline: none;
}
/*
 * Visible focus indicator drawn around the whole focused feature.
 * Positioned absolutely by JS on every focusin + move; hidden with
 * display:none the rest of the time. Not focusable itself (no
 * tabindex, aria-hidden) — the proxy button next to it owns the
 * accessibility surface. The dashed outline + halo mirror the
 * MapML.js Leaflet convention of a 2px focus ring around the SVG
 * path plus a soft outer shadow so it's visible against both dark
 * (satellite) and light (streetmap) basemaps.
 */
.mapml-feature-focus-layer .mapml-feature-focus-ring {
  position: absolute;
  box-sizing: border-box;
  border: 2px solid #005fcc;
  border-radius: 3px;
  outline: 2px solid rgba(255, 255, 255, 0.85);
  outline-offset: 0;
  box-shadow: 0 0 0 4px rgba(0, 95, 204, 0.25);
  pointer-events: none;
}
`;
