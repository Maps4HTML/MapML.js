import {
  extentPcrsBounds,
  formatPcrsExtent,
  pcrsBoundsOverlap,
  pcrsToGcrs,
  projectionMaxZoom,
  projectionPcrsBounds,
  tilematrixToPcrs,
  unionPcrsBounds,
  type MapmlExtent,
  type PcrsBounds
} from '../core/crs';
import { resolvedOuterHTML } from '../core/outerHTML';
import { isMapmlProjection, whenProjectionDefined } from '../core/projection';
import {
  isLayerLanguageExcluded,
  languageOf,
  languageTag,
  layerLanguage,
  operatingLanguage,
  selectByLanguage,
  selectHreflang,
  setRemoteLanguage
} from '../core/hreflang';
import { wholeMapmlZoom } from '../core/zoomScale';
import {
  parseExtentMeta,
  parseZoomMeta,
  type ExtentMeta,
  type ZoomMeta
} from '../core/mapMeta';
import {
  mapml2geojson,
  type Mapml2GeojsonFeatureCollection,
  type Mapml2GeojsonOptions
} from '../core/mapml2geojson';
import {
  compareShadowIncludingTreeOrder,
  directChildMeta,
  isFallbackMap,
  shadowCrossingClosestByTag,
  shadowCrossingClosestViewer,
  VIEWER_SELECTOR,
  type ContentRoot
} from '../core/shadow';
import { MapExtent } from './map-extent';
import { MapFeature } from './map-feature';
import { MapLink } from './map-link';
import { MapTitle } from './map-title';
import type { MapMeta } from './map-meta';
import type { MapTile, MapTileRunOwner } from './map-tile';
import type { MapmlViewer } from './mapml-viewer';
import { nextControlId, settingsGearSvg } from '../controls/layerControlDom';
import { installDragToReorder } from '../controls/layerControlDrag';
import type { Locale } from '../i18n/locale';
import type { FeatureFocusItem } from '../renderer/FeatureFocusIndex';
import { featureIndexStops, shapesToVertexPcrsBounds } from '../core/feature';
import { featureLinkFromElement } from '../core/featureLinks';
// Explicit `import type * as GeoJSON` (rather than relying on the
// UMD `export as namespace GeoJSON` global) so VS Code's TS server
// with `verbatimModuleSyntax: true` reliably resolves the namespace
// inside this module. CLI tsc succeeds either way; the editor is
// stricter about ambient globals inside modules.
import type * as GeoJSON from 'geojson';
import {
  compileMapStyle,
  type CompiledRule
} from '../core/mapStyleCompiler';
import { compilePaintOverrides } from '../core/paintExpressions';
import type { PaintOverrides } from '../core/paintExpressions';
import { MapmlLayerGroup } from '../core/mapml/MapmlLayerGroup';
import type { GroupChild, LayerGroup } from '../core/LayerGroup';
import type {
  FeatureRendererLayer,
  MapTileRunRendererLayer
} from '../core/RendererHandles';
/** Monotonic id source for `<map-layer>`'s internal `MapmlLayerGroup`. */
let nextLayerGroupId = 0;

/**
 * Contract satisfied by every element that contributes CSS text to
 * a `<map-layer>`'s aggregated style: `<map-style>` (the element
 * itself) and `<map-link rel="stylesheet">` (an object standing in
 * for it, whose `node` is the link).
 */
export interface StyleContributor {
  readonly cssText: string;
  readonly isActive: boolean;
  /**
   * The element whose place in the document places the contribution
   * in the cascade, when the contributor isn't that element itself.
   */
  readonly node?: Node;
}

/**
 * Extent surface for `<map-layer>` \u2014 the same multi-CRS envelope
 * MapML.js exposes on `<map-layer>.extent`. See {@link MapmlExtent} in
 * `src/core/crs.ts` for the field layout. Kept as a re-export under
 * the historical `LayerExtent` name for backward compatibility with
 * existing callers.
 */
export type LayerExtent = MapmlExtent;

/** Monotonic id source for per-layer GeoJSON feature-collection sources. */
let nextFeatureLayerId = 0;
/** Monotonic id source for a `<map-layer>`'s inline `<map-tile>` raster source. */
let nextLayerTileRunId = 0;

/**
 * `<map-layer>` — author-visible toggleable layer in the map.
 *
 * Acts as a logical grouping for `<map-extent>` children (and, later,
 * `<map-style>`, `<map-meta>`, …). Visibility of any renderer layers
 * registered by descendant `<map-link>` elements follows
 * `checked && !hidden` on this element ANDed with the same on the
 * owning `<map-extent>`.
 *
 * The `<mapml-viewer controls>` LayerControl reads the `label` attribute
 * and the `checked` state, and toggles `checked` when the user clicks.
 */
export class MapLayer extends HTMLElement implements MapTileRunOwner {
  static readonly observedAttributes = ['checked', 'label', 'hidden', 'opacity', 'disabled', 'src', 'media'] as const;

  /**
   * Internal {@link MapmlLayerGroup} that owns:
   *   - direct-child renderer leaves registered via {@link registerChildLayer}
   *     (the `<map-link>`s directly under this `<map-layer>` with no
   *     `<map-extent>` ancestor — a rare / legacy authoring path);
   *   - each child `<map-extent>`'s own group (attached in
   *     `MapExtent.connectedCallback`), so opacity + rendered-state
   *     compose multiplicatively through the tree;
   *   - the feature-collection composite handles ({@link #featureRuns})
   *     of its own `<map-feature>`s (an extent's templated features'
   *     are in the extent's group) and the `<map-tile>` run handles
   *     ({@link #tileRuns}),
   *     kept among the extents' groups in DOM order by
   *     {@link reassertExtentOrder}.
   *
   * `MapmlLayerGroup.effectiveRendered()` ANDs `checked && !disabled`
   * against every ancestor's own `checked && !disabled`. This layer
   * only ever calls `setChecked` (its own `disabled` axis is
   * intentionally left at the group's default `false`): a layer
   * being disabled marks the fieldset stylistically but doesn't
   * suppress rendering — matches MapML.js's `map-layer._validateDisabled`,
   * where `disabled` is a control-side badge rather than a render gate.
   */
  #group = new MapmlLayerGroup(`map-layer-${++nextLayerGroupId}`);

  /**
   * This layer's GeoJSON feature composites, in DOM order: one per run
   * of adjacent `<map-feature>` children, anchored by the run's first
   * feature, and one per run of adjacent `<map-feature>`s a `<map-link
   * rel="features">` grafted into its shadow root, anchored likewise.
   * MapML.js draws a layer's content, and a response's, in DOM order,
   * each run in its own `MapFeatureLayer`, so a `<map-tile>` run or
   * `<map-extent>` between two features draws between them. Built by
   * {@link #rebuildFeatures}; owned directly (bypasses
   * `renderer.#legacyHandles`). `group` is the one the handle is in
   * (see {@link #featureRunGroup}).
   */
  #featureRuns: { anchor: Element; handle: FeatureRendererLayer; group: LayerGroup }[] = [];
  /** The registered `<map-feature>`s that are children of {@link contentRoot}. */
  #inlineFeatures = new WeakSet<MapFeature>();
  /**
   * Whether the layer-control settings drawer is expanded. Persisted
   * on the element so a mid-interaction rebuild (e.g. `<map-select>`
   * change firing `notifyLayersChanged`) doesn't slam the drawer
   * shut. Same rationale as `MapExtent.#settingsExpanded`.
   */
  #settingsExpanded = false;
  /**
   * The layer-control checkbox from the latest rebuild, so a scripted
   * `checked` change can update it in place (MapML.js layer.js
   * `_layerControlCheckbox`).
   */
  #layerControlCheckbox: HTMLInputElement | null = null;
  /**
   * The layer-control opacity slider from the latest rebuild, so an
   * opacity change can update it in place (MapML.js MapLayer.js
   * `changeOpacity` sets `_opacitySlider.value`).
   */
  #opacitySlider: HTMLInputElement | null = null;

  /**
   * Bound listener for the `changestyle` `CustomEvent` dispatched by
   * a descendant `<map-link rel="style">`'s layer-control radio
   * button (see `MapLink.#applyStyle`). Sets this layer's `src`
   * attribute to the chosen URL, which triggers
   * `attributeChangedCallback` → {@link #loadRemote}. Matches
   * MapML.js's `_onAdd` handler in `src/layer.js` that pipes the
   * same event into `this.src = e.detail.src`.
   *
   * Retained as a bound function so `disconnectedCallback` can
   * `removeEventListener` with the exact same identity.
   */
  #changeStyleListener = (e: Event): void => {
    const detail = (e as CustomEvent<{ src?: string }>).detail;
    const src = detail?.src;
    if (typeof src !== 'string' || src === '') return;
    e.stopPropagation();
    this.setAttribute('src', src);
  };
  /**
   * Cached at connect-time. Once `disconnectedCallback` runs the element
   * is already detached from the DOM, so `this.closest('mapml-viewer')`
   * returns `null` — we'd otherwise silently fail to unregister.
   */
  #owningViewer: MapmlViewer | null = null;
  /**
   * Set while `validateDisabled` is writing the `disabled` attribute
   * so the observer doesn't re-enter the tally. External writes still
   * fall through to the observer, where they get overwritten by the
   * next validation pass — the attribute is a read-only reflection of
   * `validateDisabled`, matching MapML.js.
   */
  #writingDisabled = false;

  /**
   * Live matcher returned by {@link MapmlViewer.matchMedia} while the
   * `media` attribute is populated. `null` when the attribute is
   * absent / empty / whitespace-only, or before the initial async
   * registration completes. Owned by this layer; disposed in
   * {@link #teardownMediaQuery}.
   */
  #mql: MediaQueryList | null = null;
  /**
   * Bound change handler shared across the `#mql` lifetime. Retained
   * so `removeEventListener` sees the same identity used at
   * registration time — MediaQueryList keys listeners by identity.
   */
  #mqlChangeHandler: (() => void) | null = null;
  /**
   * Monotonic token bumped on every {@link #registerMediaQuery} call.
   * When {@link MapmlViewer.whenReady} resolves we bail if the token
   * has since moved — protects against a stale async registration
   * clobbering a fresher `media` value or a disconnect.
   */
  #mqlRegisterToken = 0;
  /**
   * Whether the `media` query currently matches. Default `true` when
   * the attribute is absent / empty / whitespace-only (matches
   * unconditionally, mirroring MapML.js's "no / empty media
   * attribute matches" branch). When `false`, the layer is REALLY
   * disabled — unregistered from the viewer (out of the layer
   * control) and detached from `renderer.root` (nothing paints) —
   * matching MapML.js's `<map-layer>._registerMediaQuery` +
   * `_onRemove` / `_onAdd` cycle.
   */
  #mediaMatches = true;
  /**
   * `true` while {@link #deactivateForMedia} has torn the layer off
   * the viewer + renderer root. Guards against
   * `#activateForMedia` doing redundant work when the layer is
   * already active, and vice versa. Distinct from `#mediaMatches`
   * so a fresh (never-activated) element doesn't run the
   * activate branch spuriously.
   */
  #mediaDeactivated = false;

  /**
   * `true` while a layer in a language (`srclang`, or an inline
   * layer's own `lang`) waits for its viewer to be ready, to be chosen
   * or not ({@link connectedCallback}); `#languageExcluded` once it
   * isn't: it then never registers, loads or paints, whatever its
   * attributes, until it connects again. `#languageToken` drops a
   * decision that a disconnect overtook.
   */
  #languagePending = false;
  #languageExcluded = false;
  #languageToken = 0;

  /**
   * Direct `<map-feature>` children currently tracked for the layer's
   * aggregated GeoJSON source. `<map-feature>` calls
   * {@link registerFeature} on connect and {@link unregisterFeature}
   * on disconnect. All features under this layer share a single
   * MapLibre GeoJSON source + fill / line / circle sub-layers, matching
   * MapML.js's `MapFeatureLayer` (one Leaflet layer per `<map-layer>`).
   */
  #features = new Set<MapFeature>();
  /** Microtask coalescing flag for {@link notifyFeaturesChanged}. */
  #featuresChangeScheduled = false;
  /**
   * Set by the first `connectedCallback`, which loads `src` itself
   * (MapML.js layer.js `#hasConnected`): until then a `src` change is
   * the upgrade's initial attribute, not a new value to load.
   */
  #hasConnected = false;

  /**
   * `<map-tile>` children (inline, or grafted from a `src` document)
   * registered via {@link registerMapTile}, rendered as one raster
   * source by {@link #rebuildTiles} and counted in {@link extent}.
   */
  #mapTiles = new Set<MapTile>();
  /** Microtask coalescing flag for {@link notifyMapTilesChanged}. */
  #mapTilesChangeScheduled = false;
  /**
   * Handles rendering {@link #mapTiles}, one per run of adjacent
   * `<map-tile>`s (as MapML.js's `MapTileLayer`s), anchored by the run's
   * first tile, in DOM order.
   */
  #tileRuns: { anchor: Element; handle: MapTileRunRendererLayer }[] = [];

  /**
   * `<map-style>` (and future `<map-link rel="stylesheet">`)
   * contributors under this layer's subtree. Each contributor
   * registers on connect and unregisters on disconnect; the layer
   * aggregates their compiled rules and pushes a
   * {@link PaintOverrides} bundle to the renderer via
   * {@link ../renderer/MapRenderer.setFeatureStyle}.
   *
   * Registration order is NOT cascade order: a stylesheet link
   * registers when it has fetched its CSS, after `<map-style>`s that
   * follow it. {@link featureStyleRules} sorts them back into
   * (shadow-including) document order, so CSS's "later wins for equal
   * specificity" holds.
   */
  #styles = new Set<StyleContributor>();
  /** Microtask coalescing flag for {@link notifyStylesChanged}. */
  #stylesChangeScheduled = false;

  /**
   * Monotonic token for the current in-flight remote fetch. Every new
   * `#loadRemote` bumps this and captures the value; when the fetch
   * resolves, we bail out if the layer has since started a newer
   * load. Prevents stale grafts when `src` is thrashed in quick
   * succession.
   */
  #remoteLoadToken = 0;

  /**
   * `true` when the last `#loadRemote` failed (network error, non-2xx,
   * parse error, or missing `<mapml->` root). Exposed only so tests
   * and callers can detect the error state without listening for the
   * `error` event.
   */
  #fetchError = false;

  /**
   * `true` once the current `src` document has been fetched and grafted
   * (after any projection-alternate redirect). Read by {@link whenReady}.
   */
  #remoteLoaded = false;

  /**
   * Counter for consecutive projection-alternate re-fetches during
   * one `#loadRemote` chain. Reset on any successful non-alternate
   * load. Bumped by {@link #selectAlternate}; aborts with a
   * `console.warn` when it exceeds `#MAX_ALT_REDIRECTS`.
   */
  #altRedirects = 0;
  static readonly #MAX_ALT_REDIRECTS = 3;

  /**
   * Pending re-arm of the inline negotiation pass (see
   * {@link #scheduleProjectionNegotiation}), or `null` when none is
   * scheduled.
   */
  #negotiationTimer: ReturnType<typeof setTimeout> | null = null;

  /**
   * `true` once the inline negotiation pass has run with content to
   * judge, so later `validateDisabled` calls (every map move makes
   * some) stop re-arming it. Reset on disconnect.
   */
  #negotiationDone = false;

  /**
   * Bumped by each inline negotiation pass and on disconnect, so a pass
   * still waiting for its viewer's projection to be defined can tell
   * whether it is still current.
   */
  #negotiationToken = 0;

  /**
   * Attach the shadow root lazily on the first `src` load rather
   * than eagerly in the constructor. `<map-layer>` without `src`
   * keeps its light-DOM authoring model unchanged — no shadow root
   * means no compositional surprises for surrounding controls (an
   * always-attached empty shadow root subtly disturbs some
   * MapLibre-native re-render paths). Once `src` is set,
   * {@link #loadRemote} attaches the shadow root before grafting
   * and never detaches it (attachShadow is one-shot); subsequent
   * `src` removals just clear the shadow content.
   *
   * `mode: 'open'` so external JS / tests can inspect the grafted
   * content via `layer.shadowRoot`.
   */
  #ensureShadowRoot(): ShadowRoot {
    return this.shadowRoot ?? this.attachShadow({ mode: 'open' });
  }

  get viewer(): MapmlViewer | null {
    return (
      this.#owningViewer ??
      (shadowCrossingClosestViewer(this) as MapmlViewer | null)
    );
  }

  /**
   * The DOM subtree hosting this layer's MapML children.
   *
   *   * When the layer carries a `src` attribute (remote-content
   *     mode), returns the shadow root — which is where a fetched
   *     MapML doc's `<map-head>` / `<map-body>` children are
   *     grafted (see {@link src}). The shadow root is attached
   *     lazily on the first fetch (see {@link #ensureShadowRoot});
   *     during the pre-fetch window this getter returns the
   *     element itself (which has no children yet).
   *   * Otherwise returns the element itself — the light-DOM case
   *     used by inline authoring.
   *
   * Matches MapML.js's `this.src ? this.shadowRoot : this` idiom in
   * `src/layer.js`. All child-walking code paths (extent iteration,
   * own-`<map-meta>` lookup, layer-scoped `<map-link>` traversal,
   * license attribution extraction, …) go through this getter so
   * remote and inline content behave identically.
   */
  get contentRoot(): ContentRoot {
    if (this.hasAttribute('src') && this.shadowRoot) return this.shadowRoot;
    return this;
  }

  /**
   * `src` URL of the remote MapML document, or `null` when the layer
   * carries inline `<map-extent>` / `<map-feature>` children.
   *
   * Setting `src` clears any grafted content, then fetches the given
   * URL with `Accept: text/mapml`, parses the response as XML, and
   * adopts every direct child of `<map-head>` / `<map-body>` into the
   * layer's shadow root. Errors (non-2xx, network, parse, missing
   * `<mapml->` root) suppress the graft and dispatch an `error` event
   * on the layer; other layers keep rendering.
   *
   * Setting `src` to `null` removes the attribute and tears down any
   * previously grafted content.
   */
  get src(): string | null {
    return this.getAttribute('src');
  }
  set src(value: string | null) {
    if (value === null) this.removeAttribute('src');
    else this.setAttribute('src', value);
  }

  /**
   * Read-only reflection: `true` when the last remote fetch failed.
   * Cleared to `false` on the next successful load. Test-only surface.
   */
  get fetchError(): boolean {
    return this.#fetchError;
  }

  get checked(): boolean {
    return this.hasAttribute('checked');
  }

  set checked(value: boolean) {
    if (value) this.setAttribute('checked', '');
    else this.removeAttribute('checked');
  }

  /**
   * Read-only reflection of the `disabled` attribute. Set only by
   * {@link MapLayer.validateDisabled}; author writes get overwritten
   * on the next validation pass. Matches MapML.js's
   * `map-layer.disabled` semantics: `true` when every non-hidden
   * `<map-extent>` child is disabled (and the layer has at least one
   * such extent).
   */
  get disabled(): boolean {
    return this.hasAttribute('disabled');
  }

  /**
   * The current `media` attribute value, or empty string when absent.
   * When non-empty, the layer is gated by a {@link MediaQueryList}
   * the viewer builds via {@link MapmlViewer.matchMedia}: whenever
   * the query does not match, the layer is REALLY disabled — the
   * `disabled` attribute is set (as a state marker), the layer is
   * removed from the layer control (via
   * `viewer.unregisterLayer`), and its group is detached from
   * `renderer.root` (so nothing paints). `src=` fetches are aborted
   * via the standard `#remoteLoadToken` bump. Mirrors MapML.js's
   * `<map-layer>._registerMediaQuery` / `_onRemove` / `_onAdd`.
   *
   * Setting the empty string / null / undefined removes the
   * attribute — matches the setter used by `<map-link>` and
   * `<map-style>`.
   */
  get media(): string {
    return this.getAttribute('media') ?? '';
  }
  set media(value: string) {
    if (value === '' || value === null || value === undefined) {
      this.removeAttribute('media');
    } else {
      this.setAttribute('media', value);
    }
  }

  /**
   * The language of the document at `src`, as `<track srclang>`: of
   * the viewer's layers in different languages, only those in the one
   * that suits the map's are used ({@link isLayerLanguageExcluded}).
   * Reflects the attribute, `''` without it. MapML.js layer.js.
   */
  get srclang(): string {
    return this.getAttribute('srclang') ?? '';
  }
  set srclang(value: string) {
    this.setAttribute('srclang', value);
  }

  get label(): string {
    // `<map-title>` inside the layer's content root wins over the
    // author's `label` attribute — matches MapML.js's precedence:
    // remote-doc `<map-title>` → `label` attr → locale default.
    // Applies uniformly to inline authoring (unusual) and to remote
    // content (typical). Of several, the one in the language that
    // best suits the viewer's (MapML.js `setLayerTitle`).
    //
    // Walk children directly instead of using `:scope > map-title`;
    // `ShadowRoot.querySelector(':scope > …')` isn't universally
    // supported (the spec's `:scope` reference-node semantics for
    // shadow roots are underspecified in some engines) whereas
    // `.children` iteration is safe.
    //
    // Read `textContent` directly in the pre-upgrade window, which is
    // rare (customElement upgrade normally beats the first `label`
    // read) but the guard is cheap.
    const titleOf = (child: Element): string | null =>
      child instanceof MapTitle
        ? child.value
        : child.textContent?.trim() || null;
    const titles = Array.from(this.contentRoot.children).filter(
      (child) =>
        child.tagName.toLowerCase() === 'map-title' && titleOf(child) !== null
    );
    const title = selectByLanguage(
      titles,
      (child) => languageOf(child),
      this.viewer ? operatingLanguage(this.viewer) : 'en'
    );
    if (title) return titleOf(title) as string;
    // Fall back to the localized default (`dfLayer`) so authors who omit
    // `label` see the same string MapML.js would show. `viewer` is null
    // between construction and connectedCallback, in which case we
    // return the English literal — matches the pre-locale behaviour.
    return this.getAttribute('label') ?? this.viewer?.locale.dfLayer ?? 'Layer';
  }

  /**
   * Ports MapML.js's `set label(val)` (`src/layer.js`): reflects to the
   * `label` attribute, which names the layer unless a `<map-title>`
   * does (see the getter). Empty values are ignored, as upstream.
   */
  set label(val: string) {
    if (val) {
      this.setAttribute('label', val);
    }
  }

  /**
   * Absolute URL of a legend document advertised by a `<map-link
   * rel="legend">` inside this layer's {@link contentRoot}, or
   * `null` when none is present (or the declared href fails
   * sanitization).
   *
   * Mirrors MapML.js's `parseLicenseAndLegend()` in
   * `src/mapml/layers/MapLayer.js`: pick the first
   * `<map-link rel="legend">` under the layer, take its `href`
   * attribute, and expose it as the destination for the
   * layer-control row's title anchor
   * (see {@link getLayerControlHTML}). The link may be authored
   * inline as a direct child of `<map-layer>` (light-DOM) or
   * grafted into the layer's shadow root from a fetched MapML
   * doc's `<map-head>` (remote mode) — {@link contentRoot} unifies
   * both cases.
   *
   * Base-URL resolution matches `<map-link>#getBaseUrl`: when the
   * layer is in remote mode (`src` attribute present) relative
   * hrefs resolve against the fetched doc's URL; otherwise against
   * the host page's `baseURI`. Only `http:` / `https:` (or
   * relatives that resolve to one of those) survive
   * sanitization — `javascript:`, `data:`, `blob:`, `file:` and
   * any other scheme are rejected at parse time so the layer-
   * control row cannot become a script injection vector.
   */
  get legendUrl(): string | null {
    // Walk direct children of `contentRoot` for the first
    // `<map-link rel="legend">`. Iteration (rather than a
    // `:scope > map-link[rel="legend"]` selector) mirrors the
    // {@link label} getter's compatibility guard: `ShadowRoot`'s
    // `querySelector(':scope > …')` isn't universally supported
    // because `:scope`'s reference-node semantics for shadow roots
    // are under-specified. `.children` iteration is safe on both
    // the remote-content shape (children of the shadow root grafted
    // from `<map-head>`) and the inline shape (light-DOM children
    // of `<map-layer>`). Deeper links (inside a `<map-extent>`,
    // say) are intentionally ignored — they're not the layer's
    // legend.
    for (const child of this.contentRoot.children) {
      if (child.tagName.toLowerCase() !== 'map-link') continue;
      if (child.getAttribute('rel') !== 'legend') continue;
      const rawHref = child.getAttribute('href');
      if (rawHref === null || rawHref === '') return null;
      return sanitizeLegendHref(rawHref, this.#legendBaseUrl());
    }
    return null;
  }

  /**
   * Base URL for resolving a `<map-link rel="legend">`'s `href`.
   * Mirrors `<map-link>#getBaseUrl` for the layer scope: when this
   * layer is running in remote mode, resolve against the fetched
   * doc's URL (so a relative legend href in the remote doc points
   * at the remote server); otherwise resolve against the host
   * page's `baseURI`. Kept private — external callers should
   * consume {@link legendUrl} which returns an already-resolved,
   * already-sanitized URL.
   */
  #legendBaseUrl(): string {
    const src = this.getAttribute('src');
    if (src !== null && src !== '') {
      try {
        return new URL(src, this.baseURI).href;
      } catch {
        // Fall through to the page baseURI on a malformed src.
      }
    }
    return this.baseURI;
  }

  /**
   * Parsed `<map-meta name="extent">` content as PCRS bounds (already
   * reprojected from whichever CS the author used) plus an optional
   * pinned zoom, or `null` when no such direct-child meta exists.
   *
   * Looks only at *direct-child* `<map-meta>` of this layer, never the
   * viewer's nor a `<map-extent>`'s. Reprojection uses the viewer's
   * projection when the layer is attached; before connect (or when a
   * projection isn't yet resolvable) the parser is called with a
   * safe `OSMTILE` default.
   */
  get extentMeta(): ExtentMeta | null {
    const m = directChildMeta(this.contentRoot, 'extent') as MapMeta | null;
    if (m === null) return null;
    return parseExtentMeta(m.content, this.viewer?.projection ?? 'OSMTILE');
  }

  /**
   * Parsed `<map-meta name="zoom">` content (`{ min, max }`), or `null`
   * when absent / malformed. Used by descendant `<map-link rel="tile">`
   * to constrain the renderer source's `minzoom` / `maxzoom`.
   */
  get zoomMeta(): ZoomMeta | null {
    const m = directChildMeta(this.contentRoot, 'zoom') as MapMeta | null;
    if (m === null) return null;
    return parseZoomMeta(m.content);
  }

  /**
   * The multi-CRS extent envelope for this layer (matches MapML.js's
   * `<map-layer>.extent`).
   *
   * Derivation:
   *   - **bounds**: seeded from this layer's own
   *     `<map-meta name="extent">` (decoded in whichever CS the
   *     author wrote), then extended with each child `<map-extent>`'s
   *     PCRS bounds and each direct-child `<map-feature>`'s PCRS
   *     bbox. When nothing contributes at all, the whole projection
   *     extent is used \u2014 matching MapML.js's `_calculateBounds`,
   *     which starts from `Util.getBoundsFromMeta(...)` and calls
   *     `bnds.extend(...)` for each `<map-extent>` and each
   *     `MapFeatureLayer`.
   *   - **zoom**: seeded from own `<map-meta name="zoom">`, then
   *     extended by each `<map-extent>`'s zoom range, each own
   *     `<map-feature>`'s `min`/`max` and each `<map-tile>`'s zoom, with
   *     the native zooms (`minNativeZoom` / `maxNativeZoom`) alongside.
   *     A bound nothing sets is `0` / the projection's maximum zoom, and
   *     a native zoom nothing sets equals the bound.
   *
   * Returns `null` only when the layer isn't yet attached to a viewer
   * (mirrors MapML.js's `<map-layer>.extent` return of `null` when
   * `this._layer` is unset).
   */
  get extent(): LayerExtent | null {
    const projection = this.viewer?.projection;
    if (projection === undefined) return null;

    // Seed from own `<map-meta name="extent">` / `<map-meta name="zoom">`
    // so child `<map-extent>` and `<map-feature>` contributions
    // *extend* the meta bounds instead of masking them. Matches
    // `Util.getBoundsFromMeta` seeding in MapML.js's `_calculateBounds`.
    const em = this.extentMeta;
    const zm = this.zoomMeta;
    let pcrs: PcrsBounds | null = em?.bounds ?? null;
    // Zoom bounds as MapML.js `_calculateBounds`: seeded from the layer's
    // own `<map-meta name="zoom">` (whose `value` is a native zoom), then
    // widened by each extent's, feature's and tile's, native zooms included.
    let minZoom = zm?.min ?? Infinity;
    let maxZoom = zm?.max ?? -Infinity;
    let minNativeZoom = zm?.value ?? Infinity;
    let maxNativeZoom = zm?.value ?? -Infinity;
    const widenZoom = (z: MapmlExtent['zoom']): void => {
      minZoom = Math.min(minZoom, z.minZoom);
      maxZoom = Math.max(maxZoom, z.maxZoom);
      minNativeZoom = Math.min(minNativeZoom, z.minNativeZoom ?? z.minZoom);
      maxNativeZoom = Math.max(maxNativeZoom, z.maxNativeZoom ?? z.maxZoom);
    };
    for (const ext of this.#extents()) {
      const contribPcrs = (ext as MapExtent).pcrsBounds;
      if (contribPcrs !== null) {
        pcrs = pcrs === null ? contribPcrs : unionPcrsBounds(pcrs, contribPcrs);
      }
      const contribZoom = (ext as MapExtent).zoomRange;
      if (contribZoom !== null) widenZoom(contribZoom);
    }
    // Fold in the layer's own `<map-feature>`s (MapML.js unions its
    // `MapFeatureLayer`'s bounds and zoom bounds). Features a `<map-link>`
    // fetched are its extent's content, already counted above.
    for (const feature of this.#features) {
      const root = feature.getRootNode();
      if (root instanceof ShadowRoot && root.host.nodeName === 'MAP-LINK') continue;
      const fpcrs = feature.pcrsBounds;
      if (fpcrs === null) continue;
      pcrs = pcrs === null ? fpcrs : unionPcrsBounds(pcrs, fpcrs);
      widenZoom({
        minZoom: feature.min,
        maxZoom: feature.max,
        minNativeZoom: feature.zoom,
        maxNativeZoom: feature.zoom
      });
    }
    // Fold in each `<map-tile>`'s footprint, and widen the zoom range to
    // the tiles' zooms. Matches MapML.js's `_calculateBounds`, which
    // extends the bounds and zoom bounds with its `MapTileLayer`'s
    // (`_computeLayerBounds`, `_computeZoomBounds`).
    for (const tile of this.#mapTiles) {
      const [west, north] = tilematrixToPcrs(projection, tile.col, tile.row, tile.zoom);
      const [east, south] = tilematrixToPcrs(projection, tile.col + 1, tile.row + 1, tile.zoom);
      const tpcrs: PcrsBounds = {
        min: [Math.min(west, east), Math.min(south, north)],
        max: [Math.max(west, east), Math.max(south, north)]
      };
      pcrs = pcrs === null ? tpcrs : unionPcrsBounds(pcrs, tpcrs);
      widenZoom({ minZoom: tile.zoom, maxZoom: tile.zoom });
    }
    if (pcrs === null) pcrs = projectionPcrsBounds(projection);
    if (minZoom === Infinity) minZoom = 0;
    if (maxZoom === -Infinity) maxZoom = projectionMaxZoom(projection);
    const zoom = {
      minZoom,
      maxZoom,
      minNativeZoom: minNativeZoom === Infinity ? minZoom : minNativeZoom,
      maxNativeZoom: maxNativeZoom === -Infinity ? maxZoom : maxNativeZoom
    };
    return formatPcrsExtent(pcrs, projection, zoom);
  }

  get opacity(): number {
    return this.#group.getOpacity();
  }

  /**
   * Reflect the numeric opacity back to the `opacity` attribute so
   * `element.opacity = 0.5` and `element.setAttribute('opacity', '0.5')`
   * both round-trip through the same code path. Out-of-range values are
   * ignored to match MapML.js's setter contract.
   */
  set opacity(value: number) {
    const n = Number(value);
    if (!Number.isFinite(n) || n < 0 || n > 1) return;
    this.setAttribute('opacity', String(n));
  }

  /**
   * Set opacity (0..1) for every renderer layer registered under this
   * `<map-layer>`. Under the tree-native cascade, extent groups are
   * children of this layer's group, so a single `#group.setOpacity`
   * multiplies through each extent's own opacity (and each extent's
   * own leaves) — matching MapML.js Leaflet's DOM-CSS opacity
   * nesting behaviour (layer=0.5, extent=0.5 → 0.25 effective).
   */
  setOpacity(value: number): void {
    const clamped = Math.max(0, Math.min(1, Number.isFinite(value) ? value : 1));
    this.#group.setOpacity(clamped);
    if (this.#opacitySlider) this.#opacitySlider.value = String(clamped);
  }

  /**
   * Public getter for this layer's internal {@link MapmlLayerGroup}.
   * Exposed so `MapmlViewer.applyLayerReorder` can restack renderer
   * layers by reordering group children, and `MapExtent` can attach
   * its own group under this one. Return type is widened to the
   * subclass so callers who need the MapML-shape `setChecked` /
   * `setDisabled` / `setHidden` axes can reach them without a
   * downcast. Prefer this over the transitional `renderedLayerIds()`
   * iterator for new code.
   */
  get group(): MapmlLayerGroup {
    return this.#group;
  }

  /**
   * Register a `<map-link>` child that lives directly under this
   * `<map-layer>` (no `<map-extent>` ancestor — rare / legacy path).
   * Looks up the handle stored by the renderer's id-keyed adapter
   * and adds it to {@link #group}. `<map-extent>` also calls this
   * for legacy compatibility, but its own extent-scoped group is
   * the primary storage for extent-scoped links; see Stage 8.
   */
  registerChildLayer(id: string): void {
    const handle = this.viewer?.renderer.getHandle(id);
    if (handle === undefined) return;
    if (this.#group.hasLayer(handle)) return;
    this.#group.addLayer(handle);
  }

  unregisterChildLayer(id: string): void {
    for (const leaf of this.#group.children()) {
      if (leaf.id === id) {
        this.#group.removeLayer(leaf);
        break;
      }
    }
  }

  /**
   * Register a `<map-feature>` child so its geometry contributes to
   * this layer's aggregated GeoJSON source. Called by
   * `<map-feature>.connectedCallback`. Schedules a rebuild via
   * {@link notifyFeaturesChanged}.
   */
  registerFeature(feature: MapFeature): void {
    if (this.#features.has(feature)) return;
    this.#features.add(feature);
    this.notifyFeaturesChanged();
    // An inline feature can split or join a run of `<map-tile>`s.
    if (feature.parentNode === this.contentRoot) {
      this.#inlineFeatures.add(feature);
      this.notifyMapTilesChanged();
    }
  }

  /**
   * Unregister a `<map-feature>` child. Called by
   * `<map-feature>.disconnectedCallback`. When the last feature leaves
   * the layer, the composite MapLibre feature layer is torn down.
   */
  unregisterFeature(feature: MapFeature): void {
    if (!this.#features.delete(feature)) return;
    this.notifyFeaturesChanged();
    if (this.#inlineFeatures.delete(feature)) this.notifyMapTilesChanged();
  }

  /**
   * Regroup this layer's runs of `<map-feature>`s and `<map-tile>`s,
   * after content that splits or joins them (a `<map-extent>`) connected
   * or disconnected. Called by `<map-extent>`.
   */
  notifyContentChanged(): void {
    this.notifyFeaturesChanged();
    this.notifyMapTilesChanged();
  }

  /**
   * {@link MapTileRunOwner} — a `<map-tile>` child (inline, or grafted
   * from this layer's `src` document) registers on connect. MapML.js
   * renders these with its `MapTileLayer`.
   */
  registerMapTile(tile: MapTile): void {
    if (this.#mapTiles.has(tile)) return;
    this.#mapTiles.add(tile);
    this.notifyMapTilesChanged();
    // and can split or join a run of `<map-feature>`s
    this.notifyFeaturesChanged();
  }

  /** {@link MapTileRunOwner} — a `<map-tile>` child unregisters on disconnect. */
  unregisterMapTile(tile: MapTile): void {
    if (!this.#mapTiles.delete(tile)) return;
    this.notifyMapTilesChanged();
    this.notifyFeaturesChanged();
  }

  /**
   * {@link MapTileRunOwner} — coalesced rebuild trigger, so a parse's
   * worth of `<map-tile>` connects folds into one source upload.
   */
  notifyMapTilesChanged(): void {
    if (this.#mapTilesChangeScheduled) return;
    this.#mapTilesChangeScheduled = true;
    queueMicrotask(() => {
      this.#mapTilesChangeScheduled = false;
      // The tiles count toward `disabled`, as in MapML.js.
      void this.#rebuildTiles().then(() => this.validateDisabled());
    });
  }

  /**
   * Render the registered `<map-tile>`s as one raster source per run of
   * adjacent `<map-tile>`s (the `mapmltile://` tile-run handle
   * `<map-link rel="features">` also uses), as MapML.js gives each run
   * its own `MapTileLayer`; {@link reassertExtentOrder} slots each among
   * the layer's other content in DOM order. A source has no zoom range
   * or bounds: the tile table holds only the `<map-tile>`s' own cells,
   * so, as with MapML.js's `MapTileLayer`, they show at their own zoom
   * and nowhere else.
   */
  async #rebuildTiles(): Promise<void> {
    const viewer = this.viewer;
    if (!viewer) return;
    await viewer.whenReady();
    if (!this.isConnected || this.viewer !== viewer) return;

    const base = this.#legendBaseUrl();
    const resolve = (tile: MapTile): string | null => {
      if (tile.src === '') return null;
      try {
        return new URL(tile.src, base).href;
      } catch {
        return null;
      }
    };
    const runs: { anchor: Element; tiles: Map<string, string> }[] = [];
    const placed = new Set<MapTile>();
    let run: (typeof runs)[number] | null = null;
    for (const child of this.contentRoot.children) {
      if (child.localName === 'map-tile') {
        if (run === null) {
          run = { anchor: child, tiles: new Map() };
          runs.push(run);
        }
        const tile = child as MapTile;
        if (!this.#mapTiles.has(tile)) continue;
        placed.add(tile);
        const src = resolve(tile);
        // DOM order: a later duplicate cell wins.
        if (src !== null) run.tiles.set(tile.tileKey, src);
      } else if (child instanceof MapFeature || child instanceof MapExtent) {
        run = null;
      }
    }
    // A registered tile that isn't a child of the content root draws on top.
    for (const tile of this.#mapTiles) {
      if (placed.has(tile)) continue;
      const src = resolve(tile);
      if (src === null) continue;
      if (run === null) {
        run = { anchor: tile, tiles: new Map() };
        runs.push(run);
      }
      run.tiles.set(tile.tileKey, src);
    }

    if (this.#tileRuns.length > 0) {
      this.#removeTileRuns();
      viewer.notifyLayersChanged();
    }
    for (const { anchor, tiles } of runs) {
      if (tiles.size === 0) continue;
      const handle = viewer.renderer.createMapTileRunLayer({
        id: `map-layer-tiles-${++nextLayerTileRunId}`,
        tiles,
        visible: this.checked,
        projection: viewer.projection
      });
      this.#group.addLayer(handle);
      this.#tileRuns.push({ anchor, handle });
    }
    if (this.#tileRuns.length > 0) viewer.notifyLayersChanged();
  }

  #removeFeatureRuns(): void {
    for (const { handle, group } of this.#featureRuns) {
      group.removeLayer(handle);
      handle.remove();
    }
    this.#featureRuns = [];
  }

  /**
   * The group a feature composite belongs in: the features a `<map-link
   * rel="features">` fetched are drawn by its `<map-extent>`, so they
   * take its opacity and place (MapML.js adds them to the extent's
   * container); a run of this layer's own `<map-feature>`s belongs to
   * `#group`.
   */
  #featureRunGroup(anchor: Element): LayerGroup {
    const root = anchor.getRootNode();
    const extent =
      root instanceof ShadowRoot && root.host instanceof MapLink
        ? root.host.parentExtent
        : null;
    return extent?.group ?? this.#group;
  }

  #removeTileRuns(): void {
    for (const { handle } of this.#tileRuns) {
      this.#group.removeLayer(handle);
      handle.remove();
    }
    this.#tileRuns = [];
  }

  /**
   * Register a `<map-style>` (or other {@link StyleContributor})
   * whose rules should feed this layer's aggregated paint. Called
   * from the contributor's `connectedCallback`. Schedules a
   * paint-only rebuild via {@link notifyStylesChanged}.
   */
  registerStyle(style: StyleContributor): void {
    if (this.#styles.has(style)) return;
    this.#styles.add(style);
    this.notifyStylesChanged();
  }

  /**
   * Unregister a style contributor. Called from the contributor's
   * `disconnectedCallback`. Schedules a paint-only rebuild so the
   * layer drops the contribution.
   */
  unregisterStyle(style: StyleContributor): void {
    if (!this.#styles.delete(style)) return;
    this.notifyStylesChanged();
  }

  /**
   * Coalesced style-rebuild trigger. Any `<map-style>` register /
   * unregister / textContent-mutation calls this; multiple calls in
   * the same synchronous block fold into one paint-property push on
   * the next microtask. Matches the shape of
   * {@link notifyFeaturesChanged}.
   */
  notifyStylesChanged(): void {
    if (this.#stylesChangeScheduled) return;
    this.#stylesChangeScheduled = true;
    queueMicrotask(() => {
      this.#stylesChangeScheduled = false;
      void this.#rebuildStyles();
    });
  }

  /**
   * Compile every active style contributor and push the aggregated
   * paint overrides to the renderer. Runs at most once per
   * microtask (see {@link notifyStylesChanged}).
   *
   * No-op until the aggregated feature source exists — an author
   * `<map-style>` block that lands before any `<map-feature>` still
   * gets remembered here and will be re-applied on the next
   * `#rebuildFeatures` because the renderer caches the last
   * `setFeatureStyle` bundle per source id.
   */
  async #rebuildStyles(): Promise<void> {
    const viewer = this.viewer;
    if (!viewer) return;
    await viewer.whenReady();
    // Layer may have disconnected while we awaited the initial load.
    if (!this.isConnected || this.viewer !== viewer) return;
    if (this.#featureRuns.length === 0) return;
    const rules = this.featureStyleRules({ warn: true });
    const overrides = compilePaintOverrides(rules);
    for (const { handle } of this.#featureRuns) handle.setStyle(overrides);
  }

  /**
   * Compile this layer's active style contributors, in cascade order,
   * into the rules `#rebuildStyles` turns into paint overrides for the
   * layer's aggregated feature source.
   *
   * Exposed for `<map-link rel="tile" type="text/mapml">`, whose
   * harvested `<map-feature>`s render on a *link-owned* GeoJSON source
   * (not the layer's aggregated source) yet must paint identically:
   * the link re-reads this on each tile flush so late-loading
   * `<map-style>` blocks are picked up without a subscription, and
   * follows it with the rules of the tiles' own styles.
   *
   * @internal
   */
  featureStyleRules({ warn = false } = {}): CompiledRule[] {
    const placed: [StyleContributor, Node][] = [];
    const unplaced: StyleContributor[] = [];
    for (const style of this.#styles) {
      if (!style.isActive) continue;
      const node = style instanceof Node ? style : style.node;
      if (node?.isConnected) placed.push([style, node]);
      else unplaced.push(style);
    }
    placed.sort(([, a], [, b]) => compareShadowIncludingTreeOrder(a, b));
    const rules: CompiledRule[] = [];
    for (const style of [...placed.map(([s]) => s), ...unplaced]) {
      const compiled = compileMapStyle(style.cssText);
      if (warn) for (const w of compiled.warnings) console.warn(w);
      rules.push(...compiled.rules);
    }
    return rules;
  }

  /**
   * Coalesced rebuild trigger. Any feature register / unregister /
   * mutation calls this; multiple calls in the same synchronous block
   * (e.g. HTML-parser insertion of a `<map-layer>` with many
   * `<map-feature>` children) fold into one source upload on the next
   * microtask.
   */
  notifyFeaturesChanged(): void {
    if (this.#featuresChangeScheduled) return;
    this.#featuresChangeScheduled = true;
    queueMicrotask(() => {
      this.#featuresChangeScheduled = false;
      // The features count toward `disabled`, as in MapML.js.
      void this.#rebuildFeatures().then(() => this.validateDisabled());
    });
  }

  /**
   * Build a FeatureCollection for each run of adjacent direct-child
   * `<map-feature>`s, and one for each checked `<map-extent>`'s
   * `<map-link rel="features">` content, and push each to its own
   * composite handle ({@link #featureRuns}), lazily created and slotted
   * into `#group` so opacity / rendered-state cascade from
   * `<map-layer>`'s own attribute handlers reaches it via the group.
   * Tears down the composites that have nothing left to draw.
   *
   * `whenReady()` guards the initial upload against the "Style is not
   * done loading" MapLibre error: `<map-feature>`s attached during
   * parser insertion register before the renderer's first `load`
   * fires, and `map.addSource` on an unloaded style throws.
   */
  async #rebuildFeatures(): Promise<void> {
    const viewer = this.viewer;
    if (!viewer) return;
    await viewer.whenReady();
    // Abort if the layer disconnected (or got re-hosted to a
    // different viewer) while we were awaiting the initial style load.
    if (!this.isConnected || this.viewer !== viewer) return;
    const renderer = viewer.renderer;
    // One per composite: its features, and a parallel array of
    // focus-index items. One item per `<map-feature>` (not per emitted
    // GeoJSON feature) so arrow-key navigation lands on whole features,
    // not on individual parts of a `Multi*` geometry. The featureId is
    // the id assigned to the *first* GeoJSON feature the element emits —
    // stable across rebuilds because we walk children in DOM order.
    type Run = {
      anchor: Element;
      features: GeoJSON.Feature[];
      focusItems: FeatureFocusItem[];
    };
    const runs: Run[] = [];
    /**
     * Fold one `<map-feature>` into the accumulating arrays. Extracted
     * so the direct-children walk and the deeper walk into
     * `<map-link rel="features">` subtrees share the same shape.
     */
    const consumeFeature = (child: MapFeature, run: Run): void => {
      const { features, focusItems } = run;
      const emitted = child.toGeoJsonFeatures();
      if (emitted.length === 0) return;
      const firstId = features.length;
      features.push(...emitted);
      const props = emitted[0]!.properties ?? {};
      const projection = viewer.projection;
      // Where the feature and its focusable sub-parts sit in the
      // feature index, and what each links with (MapML.js indexes a
      // feature at its member shapes' centre, and each linked or
      // tabindexed sub-part on its own).
      const geometryEl = child.geometryEl;
      const stops =
        geometryEl !== null
          ? featureIndexStops(geometryEl, child.cs, projection, child.zoom)
          : null;
      let centerLng = props.centerLng;
      let centerLat = props.centerLat;
      if (stops?.center) [centerLng, centerLat] = pcrsToGcrs(projection, ...stops.center);
      // No centroid → no meaningful proxy anchor; skip. Only
      // happens for a `<map-feature>` with an empty
      // `<map-geometry>`, which also wouldn't render.
      if (
        typeof centerLng !== 'number' ||
        typeof centerLat !== 'number' ||
        !Number.isFinite(centerLng) ||
        !Number.isFinite(centerLat)
      ) {
        return;
      }
      // GCRS bounding box for the focus-ring overlay: the box of the
      // feature's vertices, which is what MapML.js's outline around the
      // drawn <g> frames. Not `.extent`: a lone point's extent is a tile
      // at its zoom, so the ring framed a 256px square around a point.
      // Falls back to a degenerate box at the centroid.
      const vertexPcrs = shapesToVertexPcrsBounds(
        child.shapes,
        child.cs,
        projection,
        child.zoom
      );
      const [bboxWest, bboxNorth] = vertexPcrs
        ? pcrsToGcrs(projection, vertexPcrs.min[0], vertexPcrs.max[1])
        : [centerLng, centerLat];
      const [bboxEast, bboxSouth] = vertexPcrs
        ? pcrsToGcrs(projection, vertexPcrs.max[0], vertexPcrs.min[1])
        : [centerLng, centerLat];
      const caption = typeof props.caption === 'string' ? props.caption : '';
      const zoom = typeof props.zoom === 'number' ? props.zoom : 0;
      const min = typeof props.min === 'number' ? props.min : 0;
      const max = typeof props.max === 'number' ? props.max : Number.POSITIVE_INFINITY;
      // The feature's own link is the one wrapping its geometry as a
      // whole, not whichever its first shape has.
      const featureProps: Record<string, unknown> = { ...props };
      for (const key of ['linkHref', 'linkTarget', 'linkType', 'linkInplace', 'linkVisited']) {
        delete featureProps[key];
      }
      const featureLink = stops !== null ? featureLinkFromElement(stops.link) : null;
      Object.assign(featureProps, featureLink);
      focusItems.push({
        sourceId: '', // filled in below once the id is known
        featureId: firstId,
        featureEl: child,
        caption,
        // A linked feature has no popup, even with <map-properties>: MapML.js
        // binds one (`onEachFeature`) only to a geometry without a link.
        hasPopup:
          featureLink === null &&
          typeof props.propertiesHtml === 'string' &&
          props.propertiesHtml !== '',
        hasLink: featureLink !== null,
        centerLng,
        centerLat,
        bboxWest,
        bboxSouth,
        bboxEast,
        bboxNorth,
        pcrsBounds: vertexPcrs,
        zoom,
        min,
        max,
        properties: featureProps
      });
      stops?.parts.forEach((part, partIndex) => {
        const lngLats = part.points.map(([x, y]) => pcrsToGcrs(projection, x, y));
        const [lng, lat] = pcrsToGcrs(projection, ...part.center);
        const lngs = lngLats.map((p) => p[0]);
        const lats = lngLats.map((p) => p[1]);
        const xs = part.points.map((p) => p[0]);
        const ys = part.points.map((p) => p[1]);
        const link = featureLinkFromElement(part.link);
        const label = part.label ?? caption;
        focusItems.push({
          sourceId: '',
          featureId: firstId,
          partIndex,
          partCoordinates: lngLats,
          featureEl: child,
          caption: label,
          hasPopup: false,
          hasLink: link !== null,
          centerLng: lng,
          centerLat: lat,
          bboxWest: Math.min(...lngs),
          bboxSouth: Math.min(...lats),
          bboxEast: Math.max(...lngs),
          bboxNorth: Math.max(...lats),
          pcrsBounds: {
            min: [Math.min(...xs), Math.min(...ys)],
            max: [Math.max(...xs), Math.max(...ys)]
          },
          zoom,
          min,
          max,
          properties: { ...(label !== '' ? { caption: label } : {}), ...link }
        });
      });
    };
    // Walk direct children in DOM order so downstream event handlers
    // (once popups land) can rely on painter order matching source
    // order. `contentRoot` handles both the inline (light DOM) and
    // remote (Slice B: shadow root) cases uniformly.
    //
    // Also dive one level into `<map-extent> > <map-link rel="features">`
    // to pick up the features that a templated link has grafted into
    // its shadow root, in a composite of this layer's own per run,
    // drawn by the extent (in its group, see `#featureRunGroup`). A
    // features link without a `tref` has no shadow root, and its
    // light-DOM children draw nothing, as in MapML.js (no template, no
    // `_templatedLayer`).
    //
    // Adjacent `<map-feature>`s share a composite, as they share a
    // `MapFeatureLayer` in MapML.js; a `<map-tile>` or `<map-extent>`
    // between them starts a new one.
    let run: Run | null = null;
    for (const child of this.contentRoot.children) {
      if (child instanceof MapFeature) {
        if (run === null) {
          run = { anchor: child, features: [], focusItems: [] };
          runs.push(run);
        }
        consumeFeature(child, run);
      } else if (child.localName === 'map-tile') {
        run = null;
      } else if (child instanceof MapExtent) {
        run = null;
        // Skip features under an unchecked / disabled extent so the
        // aggregated source respects the extent-level visibility
        // toggle. `<map-link rel="features">` doesn't register a
        // renderer-layer id, so the normal `refreshVisibility` fan-
        // out from `MapExtent.attributeChangedCallback('checked')`
        // doesn't reach it \u2014 filtering here is the single choke-
        // point for the features of every link of the extent.
        //
        // Filter on extent-level state only (`checked` + `disabled`),
        // NOT on the full `renders` cascade: layer-level `checked`
        // is honoured via composite-source visibility fan-out
        // downstream, so unchecking the whole `<map-layer>` hides
        // its sub-layers rather than tearing down the composite \u2014
        // matches the direct-under-layer `<map-feature>` model.
        if (!child.checked || child.disabled) continue;
        for (const grand of child.children) {
          // Author-set `<map-link rel="features" disabled>`: `#teardown`
          // also wipes the shadow root when the disabled attribute is
          // added, so the shadow tree is empty here.
          if (!(grand instanceof MapLink) || grand.rel !== 'features' || grand.disabled) {
            continue;
          }
          // The response's runs, each in its place among its runs of
          // `<map-tile>`s (`reassertExtentOrder`).
          let linkRun: Run | null = null;
          for (const inner of grand.shadowRoot?.children ?? []) {
            if (inner instanceof MapFeature) {
              if (linkRun === null) {
                linkRun = { anchor: inner, features: [], focusItems: [] };
                runs.push(linkRun);
              }
              consumeFeature(inner, linkRun);
            } else if (inner.localName === 'map-tile') {
              linkRun = null;
            }
          }
        }
      }
    }
    // Assign a stable, monotonically-increasing numeric `id` to every
    // emitted feature, per composite. MapLibre preserves these on
    // `queryRenderedFeatures` hits, and the popup pipeline uses
    // `(hit.source, hit.id)` to locate the clicked feature inside the
    // pop-up navigation list (see `#buildFeatureNavList` in the renderer).
    const drawn = runs.filter((r) => r.features.length > 0);
    for (const r of drawn) r.features.forEach((f, i) => (f.id = i));
    // Keep a composite's handle while there is a run in its place, so a
    // change of content re-uploads it instead of re-creating it.
    const previous = this.#featureRuns;
    const changed =
      previous.length !== drawn.length ||
      previous.some(({ anchor }, i) => anchor !== drawn[i]!.anchor);
    for (const { handle, group } of previous.slice(drawn.length)) {
      // Detach from the group first so we don't leak a dead handle
      // reference; `handle.remove()` tears down the MapLibre
      // sources / layers.
      group.removeLayer(handle);
      handle.remove();
    }
    let created = false;
    this.#featureRuns = drawn.map(({ anchor }, i) => {
      const group = this.#featureRunGroup(anchor);
      const kept = previous[i];
      if (kept) {
        // A kept composite now in another's place moves to its group.
        if (kept.group !== group) kept.group.removeLayer(kept.handle);
        if (!group.hasLayer(kept.handle)) group.addLayer(kept.handle);
        return { anchor, handle: kept.handle, group };
      }
      // A new composite: create its handle via the renderer factory and
      // slot it into its group. The group's `#pushEffectiveToChild`
      // then applies the effective opacity + rendered-state to it.
      created = true;
      const handle = renderer.createFeatureCollectionLayer({
        id: `map-features-${++nextFeatureLayerId}`,
        data: { type: 'FeatureCollection', features: [] },
        visible: this.checked
      });
      group.addLayer(handle);
      return { anchor, handle, group };
    });
    // New, gone or regrouped composites: restack in DOM order, and let
    // the layer control know an otherwise-empty layer has content.
    if (changed) this.viewer?.notifyLayersChanged();
    // `<map-style>` blocks that registered before these composites
    // existed now have a source to target. Schedule a paint-only
    // rebuild so the upload lands with the author's styles applied on
    // the same frame — otherwise the map would flash the default
    // `#3388ff` before the follow-up microtask painted over it.
    if (created && this.#styles.size > 0) this.notifyStylesChanged();
    drawn.forEach(({ features, focusItems }, i) => {
      const { handle } = this.#featureRuns[i]!;
      for (const item of focusItems) item.sourceId = handle.id;
      handle.setData({ type: 'FeatureCollection', features });
      // Publish focus proxies for the keyboard-index pipeline. Empty
      // when the layer is currently unchecked (`visible: false`); the
      // proxies come back on toggle-on via a follow-up rebuild.
      handle.setFocusItems(this.checked ? focusItems : []);
    });
    // Opacity is already applied by the group's cascade on addLayer;
    // no explicit setOpacity call needed here.
  }

  /** True if the layer has at least one registered renderer leaf (anywhere in the tree). */
  get hasRenderableContent(): boolean {
    return !this.#group.isEmpty();
  }

  /**
   * Iterate every renderer layer id owned by this `<map-layer>`, in
   * DOM order. Under the tree-native cascade, `#group.leaves()`
   * recurses through extent sub-groups automatically, so a single
   * walk suffices. Consumed by {@link MapmlViewer.applyLayerReorder}
   * to re-stack MapLibre layers after a drag-to-reorder.
   */
  *renderedLayerIds(): IterableIterator<string> {
    for (const leaf of this.#group.leaves()) yield leaf.id;
  }

  /**
   * Re-sort this layer's group children to match current DOM order —
   * the guard that keeps the layer's content drawn in DOM order, as
   * MapML.js draws it, when the DOM is mutated at runtime (script,
   * paste, drag-drop) after the initial parse. `<map-extent>`'s group,
   * and each run of `<map-feature>`s or `<map-tile>`s at its first
   * element; `#group` otherwise holds them in connection order. Any
   * legacy direct-child handles keep their relative order after them.
   * In each extent's group, the runs of `<map-tile>`s and
   * `<map-feature>`s a `<map-link rel="features">` response grafted
   * are put in the response's DOM order, link after link, in the
   * places they hold among the extent's other handles.
   *
   * Called from {@link MapmlViewer.notifyLayersChanged}'s coalesced
   * restack; the viewer runs the global leaf cascade afterwards.
   */
  reassertExtentOrder(): void {
    const anchored = new Map<Element, GroupChild[]>();
    for (const { anchor, handle } of [...this.#featureRuns, ...this.#tileRuns]) {
      anchored.set(anchor, [...(anchored.get(anchor) ?? []), handle]);
    }
    const desired: GroupChild[] = [];
    for (const el of this.contentRoot.children) {
      if (el instanceof MapExtent && this.#group.hasLayer(el.group)) {
        desired.push(el.group);
        this.#orderResponses(el, anchored);
      }
      desired.push(...(anchored.get(el) ?? []));
    }
    for (const child of this.#group.children()) {
      if (!desired.includes(child)) desired.push(child);
    }
    if (desired.length === this.#group.size) this.#group.reorder(desired);
  }

  /** {@link reassertExtentOrder} for one extent's `features` links. */
  #orderResponses(extent: MapExtent, anchored: Map<Element, GroupChild[]>): void {
    const group = extent.group;
    const sequence: GroupChild[] = [];
    for (const link of extent.children) {
      if (!(link instanceof MapLink) || link.rel !== 'features') continue;
      const tiles = new Map(link.tileRuns.map(({ anchor, handle }) => [anchor, handle]));
      const ordered: GroupChild[] = [];
      for (const el of link.shadowRoot?.children ?? []) {
        for (const handle of [...(anchored.get(el) ?? []), tiles.get(el)]) {
          if (handle !== undefined && group.hasLayer(handle)) ordered.push(handle);
        }
      }
      for (const { handle } of link.tileRuns) {
        if (group.hasLayer(handle) && !ordered.includes(handle)) ordered.push(handle);
      }
      sequence.push(...ordered);
    }
    if (sequence.length < 2) return;
    const members = new Set(sequence);
    const children = [...group.children()];
    let next = 0;
    const desired = children.map((child) => (members.has(child) ? sequence[next++]! : child));
    if (desired.some((child, i) => child !== children[i])) group.reorder(desired);
  }

  /**
   * Pan + zoom the viewer to this layer's extent.
   *
   * Fits the PCRS box of the layer's own {@link MapLayer.extent} at the
   * deepest whole level that shows it, clamped to its zoom range
   * (`renderer.fitPcrsBounds`). Matches MapML.js's `<map-layer>.zoomTo`:
   * `Util.getMaxZoom(bounds, map, minZoom, maxZoom)`.
   */
  /**
   * Resolves once the layer is attached to a viewer and, for a remote
   * (`src`) layer, its document has been fetched and grafted. Rejects if
   * that fetch fails, or after 5 seconds. Ported from MapML.js
   * `<map-layer>.whenReady()` (`src/layer.js`), polling included.
   */
  whenReady(): Promise<void> {
    const ready = (): boolean =>
      this.isConnected &&
      this.viewer !== null &&
      !this.#languagePending &&
      !this.#languageExcluded &&
      (!this.hasAttribute('src') || this.#remoteLoaded);
    const notInLanguage = (): Error =>
      new Error("Layer not in the map's language");
    return new Promise((resolve, reject) => {
      if (this.#languageExcluded) {
        reject(notInLanguage());
        return;
      }
      if (ready()) {
        resolve();
        return;
      }
      const done = (): void => {
        clearInterval(interval);
        clearTimeout(timer);
      };
      const interval = setInterval(() => {
        if (ready()) {
          done();
          resolve();
        } else if (this.#fetchError) {
          done();
          reject(new Error('Error fetching layer content'));
        } else if (this.#languageExcluded) {
          done();
          reject(notInLanguage());
        }
      }, 200);
      const timer = setTimeout(() => {
        done();
        reject(new Error('Timeout reached waiting for layer to be ready'));
      }, 5000);
    });
  }

  zoomTo(): void {
    const renderer = this.viewer?.renderer;
    const map = renderer?.map;
    if (!renderer || !map) return;
    const ext = this.extent;
    if (ext === null) return;
    renderer.fitPcrsBounds(extentPcrsBounds(ext), {
      minZoom: ext.zoom.minZoom,
      maxZoom: ext.zoom.maxZoom
    });
  }

  /**
   * Outer HTML for this layer, with its URLs made absolute, for the
   * layer context menu's “Copy Layer” action (see {@link resolvedOuterHTML}).
   */
  getOuterHTML(): string {
    return resolvedOuterHTML(this, this.baseURI);
  }

  /**
   * Serialise this `<map-layer>` and every direct-descendant
   * `<map-feature>` as a GeoJSON `FeatureCollection`. Mirrors
   * MapML.js's `<map-layer>.mapml2geojson(options)`.
   *
   * @see {@link mapml2geojson} for the option shape.
   */
  mapml2geojson(options: Mapml2GeojsonOptions = {}): Mapml2GeojsonFeatureCollection {
    return mapml2geojson(this, options);
  }

  connectedCallback(): void {
    // `data-moving` on this element (or any ancestor, though for
    // <map-layer> only self ever carries it) signals that the parent
    // is being re-parented by the layer-control drag-to-reorder
    // machinery. Skip register/validate churn so the underlying
    // renderer layers stay attached across the DOM move — matches the
    // MapML.js `data-moving` contract in `src/layer.js`.
    if (this.hasAttribute('data-moving')) return;
    const viewer = this.closest(VIEWER_SELECTOR) as MapmlViewer | null;
    if (isFallbackMap(viewer)) return;
    if (viewer === null || layerLanguage(this) === '') {
      this.#connect();
      return;
    }
    // Of the viewer's layers in different languages (`srclang`, or an
    // inline layer's own `lang`), only those in the one that suits the
    // map's are used: chosen once the viewer is ready, when all the
    // page's layers have connected, and for good. Until then the layer
    // neither registers nor loads, and its content, which connects
    // meanwhile, doesn't paint. MapML.js layer.js connectedCallback.
    this.#languagePending = true;
    this.#group.setRendered(false);
    const token = ++this.#languageToken;
    viewer
      .whenReady()
      .then(() => {
        if (token !== this.#languageToken || !this.isConnected) return;
        this.#languagePending = false;
        if (isLayerLanguageExcluded(this, viewer)) {
          this.#languageExcluded = true;
          return;
        }
        this.#group.setRendered(true);
        this.#connect();
      })
      .catch(() => undefined);
  }

  #connect(): void {
    this.#hasConnected = true;
    this.#owningViewer = this.closest(VIEWER_SELECTOR) as MapmlViewer | null;
    this.#owningViewer?.registerLayer(this);
    // Listen for `changestyle` events bubbled up from a descendant
    // `<map-link rel="style">`'s layer-control radio. See
    // `#changeStyleListener` for the src-rewriting semantics.
    this.addEventListener('changestyle', this.#changeStyleListener);
    // Attach this layer's group as a child of `renderer.root`.
    // Child extent groups attach themselves under this group (see
    // `MapExtent.connectedCallback`) so opacity + rendered-state
    // compose multiplicatively through the tree — matches MapML.js
    // Leaflet's DOM/CSS opacity nesting semantic.
    const root = this.#owningViewer?.renderer.root;
    if (root && !root.hasLayer(this.#group)) {
      root.addLayer(this.#group);
    }
    // Sync the group's `checked` axis with our own so any handles
    // that get added later inherit the correct visibility. The
    // group's `#pushEffectiveToChild` will do the right thing.
    // `disabled` is deliberately left at the group's default `false`
    // — a disabled layer marks its fieldset stylistically but
    // doesn't suppress rendering (matches MapML.js).
    this.#group.setChecked(this.checked);
    // Extents that upgraded before this layer already called
    // validateDisabled on us during their own connect; run one more
    // pass now that we're fully wired so a layer with no extents
    // (yet) still lands in a defined state.
    this.validateDisabled();
    // Kick off the remote fetch if `src` is already set. The
    // attribute-observer path also fires for the initial `src`: when
    // the element is upgraded already in the document (parsed
    // markup), `attributeChangedCallback` runs before this, while
    // `isConnected` is already true, so it is gated on
    // `#hasConnected` instead. Handling it here covers both paths.
    if (this.hasAttribute('src')) {
      void this.#loadRemote();
    } else {
      // Inline content negotiates its projection too; the pass is
      // deferred because this layer's children have not connected yet.
      this.#scheduleProjectionNegotiation();
      const viewer = this.#owningViewer;
      // A viewer that never gets ready (removed first) never readies its
      // layers either.
      viewer
        ?.whenReady()
        .then(() => {
          if (this.isConnected && this.#owningViewer === viewer) {
            this.#dispatchLoadedMetadata();
          }
        })
        .catch(() => undefined);
    }
    // Register the `media` gate after the initial setup. If the
    // query doesn't match, `#registerMediaQuery` will call
    // `#deactivateForMedia` — a small wasted round-trip (register,
    // then immediately unregister) but keeps the "matches from the
    // start" fast path allocation-free. Matches MapML.js's
    // `<map-layer>.connectedCallback` ordering, which does the
    // same "apply then media-gate" dance.
    const mq = this.getAttribute('media') ?? '';
    if (mq !== '') {
      void this.#registerMediaQuery(mq);
    }
  }

  disconnectedCallback(): void {
    // See connectedCallback: skip unregister when the layer is only
    // being re-parented as part of a drag-to-reorder DOM shuffle.
    if (this.hasAttribute('data-moving')) return;
    // Chosen again, against the layers then, if it connects again.
    this.#languageToken += 1;
    this.#languagePending = false;
    this.#languageExcluded = false;
    // Drop the media-query subscription first so a resolving async
    // registration can't race the rest of the teardown.
    this.#teardownMediaQuery();
    // Symmetric with the connectedCallback bind — remove with the
    // exact same function identity so the listener actually detaches.
    this.removeEventListener('changestyle', this.#changeStyleListener);
    // Bump the in-flight token so any pending remote fetch aborts
    // its graft when it resolves.
    this.#remoteLoadToken++;
    if (this.#negotiationTimer !== null) {
      clearTimeout(this.#negotiationTimer);
      this.#negotiationTimer = null;
    }
    this.#negotiationDone = false;
    this.#negotiationToken++;
    // Clear the shadow root so a subsequent reconnect starts from
    // a clean slate. Matches MapML.js's `_onRemove` at
    // `src/layer.js:225` which likewise clears the shadowRoot.
    if (this.shadowRoot) this.shadowRoot.replaceChildren();
    // Tear down the aggregated feature layer. Individual
    // `<map-feature>` disconnects call `unregisterFeature` first,
    // which schedules a rebuild that will now see an empty layer
    // (feature children have all disconnected in DOM order before
    // this layer); the microtask, however, aborts on `!isConnected`.
    // Handle the cleanup here so the composite doesn't leak in the
    // renderer.
    this.#removeFeatureRuns();
    this.#features.clear();
    // Likewise the `<map-tile>` raster source: the tiles' unregister
    // rebuild aborts on `!isConnected`.
    this.#removeTileRuns();
    this.#mapTiles.clear();
    // Detach this layer's group from `renderer.root` before we lose
    // the viewer reference. Any remaining handles in the group are
    // torn down by their `<map-link>` disconnect (which fires before
    // this callback since links are descendants), so the group is
    // typically empty here.
    this.#owningViewer?.renderer.root.removeLayer(this.#group);
    this.#owningViewer?.unregisterLayer(this);
    this.#owningViewer = null;
    // Reset media-query state so a possible future reconnection
    // (re-parenting during layer-control drag, or JS-driven
    // append after detach) starts from the same "matches
    // unconditionally" state a fresh element would have.
    this.#mediaMatches = true;
    this.#mediaDeactivated = false;
    this.#group.setRendered(true);
  }

  attributeChangedCallback(
    name: string,
    _oldValue: string | null,
    newValue: string | null
  ): void {
    // A layer left out for its language stays out (connectedCallback).
    if (this.#languageExcluded) return;
    if (name === 'media') {
      // Media changes route through the media-query pipeline. The
      // pre-connect burst is a no-op — `connectedCallback` runs the
      // initial registration itself.
      if (!this.isConnected || this.#languagePending) return;
      void this.#registerMediaQuery(newValue ?? '');
      return;
    }
    if (name === 'src') {
      // Attribute observer fires both for the initial parse-time
      // attribute (before `connectedCallback`, connected or not when
      // the element upgrades) and for later mutations. The initial
      // one is a no-op: `connectedCallback` runs the initial load.
      if (!this.isConnected || !this.#hasConnected || this.#languagePending)
        return;
      // Media-deactivated: don't spin up a fetch while the layer is
      // supposed to be REALLY disabled. The pending `src` value is
      // preserved as an attribute; the `#activateForMedia` path
      // will pick it up on re-enable.
      if (this.#mediaDeactivated) return;
      if (newValue === null) {
        // `src` removed: tear down remote content and revert to
        // light-DOM authoring (the shadow root remains attached,
        // just empty; `contentRoot` now returns `this`).
        this.#teardownRemote();
      } else {
        // `src` set / changed: re-fetch. `#loadRemote` bumps the
        // token so any in-flight prior load's graft is skipped.
        void this.#loadRemote();
      }
      return;
    }
    if (name === 'checked') {
      // Single group.setChecked call cascades through this layer's
      // group → each child extent's group → each extent's leaves,
      // AND to this layer's own direct-child leaves + feature
      // composite. No manual per-extent fan-out needed under the
      // tree-native cascade.
      this.#group.setChecked(this.checked);
      // A visibility change on this layer can strand an open query
      // popup whose result came from a `<map-link rel="query">` under
      // it. Dismiss it (no-op for a static feature-click popup) so
      // unchecking the layer clears the popup — matching MapML.js.
      this.viewer?.renderer.closeQueryPopup();
      // A checked layer's license shows in the attribution, an unchecked
      // one's doesn't (MapML.js).
      this.viewer?.syncLayerAttributions();
      // Keep the focus-index in sync with `checked`. Rebuilding the
      // aggregated GeoJSON is a no-op reupload (features haven't
      // changed), but the rebuild also republishes the focus items
      // gated on `this.checked` so unchecked layers drop out of the
      // tab order entirely — matches MapML.js, where a hidden
      // `FeatureLayer` has no focusable SVG paths.
      if (this.#features.size > 0) {
        this.notifyFeaturesChanged();
      }
      // Deliberately do NOT rebuild the layer control: that would
      // discard the panel's expanded-settings state, focus, and
      // in-progress opacity drags. Update the checkbox in place
      // instead, so a scripted `checked` change shows in the control
      // (MapML.js layer.js `_layerControlCheckbox.checked = this.checked`).
      if (this.#layerControlCheckbox) {
        this.#layerControlCheckbox.checked = this.checked;
      }
    } else if (name === 'hidden') {
      // `hidden` controls only whether the layer appears in the
      // layer control — it must NOT gate rendering. Per the MapML
      // spec (map-layer-markup skill: "the layer is hidden in the
      // layer control"), rendering follows `checked` only. Rebuild
      // the control so the layer's fieldset shows / hides, but skip
      // any renderer visibility fan-out.
      this.viewer?.notifyLayersChanged();
    } else if (name === 'label') {
      this.viewer?.notifyLayersChanged();
    } else if (name === 'disabled') {
      if (this.#writingDisabled) return;
      // Author writes to `disabled` don't stick — recompute from the
      // extents. If the author-written value matches the computed
      // value the recomputation is a no-op; if not, it snaps back on
      // the next microtask.
      this.validateDisabled();
      this.viewer?.notifyLayersChanged();
    } else if (name === 'opacity') {
      // Parse the attribute; missing/blank/non-numeric falls back to 1.
      const parsed = newValue === null ? 1 : Number(newValue);
      // setOpacity updates the slider in place: rebuilding the layer
      // control would close the settings the user has open.
      this.setOpacity(Number.isFinite(parsed) ? parsed : 1);
    }
  }

  /**
   * Tally direct-child `<map-extent>` elements, and the runs of inline
   * `<map-feature>`s and `<map-tile>`s, to derive this layer's own
   * `disabled` state and reflect it to the attribute. Matches MapML.js's
   * `map-layer._validateDisabled`: the layer becomes disabled when it
   * has at least one of them and every extent is disabled and every run
   * out of view.
   *
   * Called by each `<map-extent>` after its own `#validateDisabled`
   * flips state, after its features or tiles change, on every map move,
   * and by `connectedCallback` so a layer with no content lands in a
   * defined state.
   */
  validateDisabled(): boolean {
    // Not yet chosen for its language, or left out: nothing to tally,
    // and no projection to negotiate (connectedCallback).
    if (this.#languagePending || this.#languageExcluded) return false;
    // Every `<map-extent>` calls this as it connects, which makes it
    // the point at which inline content is known to have grown a new
    // child; re-arm the negotiation pass so it runs once, after the
    // last of them.
    if (!this.hasAttribute('src')) this.#scheduleProjectionNegotiation();
    // Media-forced disabled overrides the extent tally. The
    // `disabled` attribute has already been written by
    // {@link #deactivateForMedia}; short-circuit so a subsequent
    // extent tally doesn't clear it. Matches MapML.js's semantic:
    // a media-mismatched layer is disabled regardless of what its
    // extents say (there's nothing to render either way).
    if (!this.#mediaMatches) return true;
    let total = 0;
    let disabled = 0;
    for (const ext of this.#extents()) {
      // Every extent counts, `hidden` ones included (hidden only keeps
      // an extent out of the layer control), as in MapML.js's tally.
      total += 1;
      if (ext.disabled) disabled += 1;
    }
    // So does each run of inline `<map-feature>`s or `<map-tile>`s, as
    // MapML.js counts its `MapFeatureLayer`s and `MapTileLayer`s.
    for (const inView of this.#inlineRunsInView()) {
      total += 1;
      if (!inView) disabled += 1;
    }
    const shouldBeDisabled = total > 0 && disabled === total;
    const isDisabled = this.hasAttribute('disabled');
    if (shouldBeDisabled === isDisabled) return shouldBeDisabled;
    this.#writingDisabled = true;
    try {
      if (shouldBeDisabled) this.setAttribute('disabled', '');
      else this.removeAttribute('disabled');
    } finally {
      this.#writingDisabled = false;
    }
    this.viewer?.notifyLayersChanged();
    return shouldBeDisabled;
  }

  /**
   * For each run of adjacent `<map-feature>`s or `<map-tile>`s among this
   * layer's content (as MapML.js's `calculatePosition` groups them into
   * one `MapFeatureLayer` or `MapTileLayer`), whether it is in view: the
   * map's zoom is within the run's zoom range and the run's bounds
   * overlap the map's (MapML.js `isVisible()`). Nothing while the map
   * isn't there yet.
   */
  *#inlineRunsInView(): IterableIterator<boolean> {
    const viewer = this.viewer;
    const view = viewer?.viewPcrsBounds() ?? null;
    if (!viewer || view === null) return;
    const zoom = wholeMapmlZoom(viewer.renderer.getZoom());
    for (const r of this.#inlineRuns(viewer.projection)) {
      yield r.pcrs !== null &&
        zoom >= r.minZoom &&
        zoom <= r.maxZoom &&
        pcrsBoundsOverlap(r.pcrs, view);
    }
  }

  /**
   * The PCRS bounds of what this layer draws, for debug mode, as MapML.js
   * draws a rectangle for each map layer with `layerBounds` or
   * `extentBounds`: each run of its own `<map-feature>`s or `<map-tile>`s,
   * and each `tile`, `image` or `features` link that isn't disabled in each
   * of its `<map-extent>`s that is checked and not disabled (MapML.js only
   * puts those extents on the map, `map-extent._handleChange`).
   */
  drawnPcrsBounds(): PcrsBounds[] {
    const projection = this.viewer?.projection;
    if (projection === undefined) return [];
    const out: PcrsBounds[] = [];
    for (const run of this.#inlineRuns(projection)) {
      if (run.pcrs !== null) out.push(run.pcrs);
    }
    for (const ext of this.#extents()) {
      if (!ext.checked || ext.disabled) continue;
      for (const link of ext.children) {
        if (!(link instanceof MapLink) || link.disabled) continue;
        if (!['tile', 'image', 'features'].includes(link.rel)) continue;
        const extent = link.extent;
        if (extent !== null) out.push(extentPcrsBounds(extent));
      }
    }
    return out;
  }

  /**
   * Each run of adjacent `<map-feature>`s or `<map-tile>`s among this
   * layer's content (as MapML.js's `calculatePosition` groups them into
   * one `MapFeatureLayer` or `MapTileLayer`), with its bounds and zoom
   * range.
   */
  *#inlineRuns(
    projection: string
  ): IterableIterator<{ tag: string; pcrs: PcrsBounds | null; minZoom: number; maxZoom: number }> {
    let run: { tag: string; pcrs: PcrsBounds | null; minZoom: number; maxZoom: number } | null =
      null;
    for (const child of this.contentRoot.children) {
      const tag = child.localName;
      if (tag !== 'map-feature' && tag !== 'map-tile' && tag !== 'map-extent') continue;
      if (run !== null && run.tag !== tag) {
        yield run;
        run = null;
      }
      let pcrs: PcrsBounds | null = null;
      let minZoom: number;
      let maxZoom: number;
      if (tag === 'map-feature' && this.#features.has(child as MapFeature)) {
        const feature = child as MapFeature;
        pcrs = feature.pcrsBounds;
        minZoom = feature.min;
        maxZoom = feature.max;
      } else if (tag === 'map-tile' && this.#mapTiles.has(child as MapTile)) {
        const tile = child as MapTile;
        const [west, north] = tilematrixToPcrs(projection, tile.col, tile.row, tile.zoom);
        const [east, south] = tilematrixToPcrs(projection, tile.col + 1, tile.row + 1, tile.zoom);
        pcrs = {
          min: [Math.min(west, east), Math.min(south, north)],
          max: [Math.max(west, east), Math.max(south, north)]
        };
        minZoom = maxZoom = tile.zoom;
      } else {
        continue;
      }
      if (run === null) {
        run = { tag, pcrs, minZoom, maxZoom };
      } else {
        if (pcrs !== null) run.pcrs = run.pcrs === null ? pcrs : unionPcrsBounds(run.pcrs, pcrs);
        run.minZoom = Math.min(run.minZoom, minZoom);
        run.maxZoom = Math.max(run.maxZoom, maxZoom);
      }
    }
    if (run !== null) yield run;
  }

  *#extents(): IterableIterator<MapExtent> {
    // `contentRoot` transparently handles the remote-content case:
    // for a `<map-layer src="…">` (Slice B onwards) the extents live
    // in the shadow root; for inline authoring they live in the
    // light DOM. Either way `.children` gives us the direct kids.
    for (const child of this.contentRoot.children) {
      // Filter by `instanceof` rather than tagName so that we never
      // hand out a not-yet-upgraded child (which can happen briefly
      // during HTML-parser insertion when the parent's callbacks fire
      // before the children's customElements upgrade reactions run).
      if (child instanceof MapExtent) {
        yield child;
      }
    }
  }

  /**
   * Build the MapML.js-style layer-control fieldset for this `<map-layer>`.
   * Mirrors the DOM shape produced by `createLayerControlForLayer.js`:
   *
   *   fieldset.mapml-layer-item
   *     div.mapml-layer-item-properties
   *       label.mapml-layer-item-toggle  →  checkbox + span.mapml-layer-item-name
   *       div.mapml-layer-item-controls  →  remove button + settings button
   *     div.mapml-layer-item-settings (hidden)
   *       details.mapml-layer-item-opacity.mapml-control-layers
   *         summary + range input
   *       fieldset.mapml-layer-grouped-extents
   *         (each <map-extent>.getLayerControlHTML())
   *
   * `locale` is passed in by the {@link LayerControl} so all UI strings
   * (button titles, opacity summary) come from the same {@link Locale}
   * object that drives the rest of the viewer's chrome.
   */
  getLayerControlHTML(locale: Locale): HTMLFieldSetElement {
    const fieldset = document.createElement('fieldset');
    fieldset.className = 'mapml-layer-item';
    fieldset.setAttribute('aria-grabbed', 'false');

    const properties = document.createElement('div');
    properties.className = 'mapml-layer-item-properties';
    fieldset.appendChild(properties);

    const settings = document.createElement('div');
    settings.className = 'mapml-layer-item-settings';
    settings.hidden = !this.#settingsExpanded;
    fieldset.appendChild(settings);

    // Toggle: checkbox + name
    const toggleLabel = document.createElement('label');
    toggleLabel.className = 'mapml-layer-item-toggle';
    properties.appendChild(toggleLabel);

    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.className = 'leaflet-control-layers-selector';
    checkbox.checked = this.checked;
    checkbox.addEventListener('change', () => {
      this.checked = checkbox.checked;
      // `map-change` fires ONLY from user-driven layer-control
      // interaction (mouse click on the checkbox, or keyboard
      // Space/Enter which natively dispatches `change`). Programmatic
      // `layer.checked = …` writes and direct `setAttribute` /
      // `removeAttribute('checked')` calls do NOT fire it — the event
      // is dispatched here, not from the `checked` setter or
      // `attributeChangedCallback`, so authors have a UI-only signal
      // distinct from any layer-state mutation. Matches MapML.js's
      // `createLayerControlForLayer.js#changeCheck` contract.
      this.dispatchEvent(new CustomEvent('map-change'));
    });
    toggleLabel.appendChild(checkbox);
    this.#layerControlCheckbox = checkbox;

    const nameSpan = document.createElement('span');
    nameSpan.className = 'mapml-layer-item-name';
    const nameId = `mapml-layer-item-name-${nextControlId()}`;
    nameSpan.id = nameId;
    nameSpan.textContent = this.label;
    fieldset.setAttribute('aria-labelledby', nameId);
    toggleLabel.appendChild(nameSpan);

    // Controls: remove + settings buttons
    const controls = document.createElement('div');
    controls.className = 'mapml-layer-item-controls';
    properties.appendChild(controls);

    const removeBtn = document.createElement('button');
    removeBtn.type = 'button';
    removeBtn.className = 'mapml-layer-item-remove-control mapml-button';
    removeBtn.title = locale.lmRemoveLayer;
    removeBtn.innerHTML = "<span aria-hidden='true'>&#10005;</span>";
    removeBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.remove();
    });
    controls.appendChild(removeBtn);

    const settingsBtn = document.createElement('button');
    settingsBtn.type = 'button';
    settingsBtn.className = 'mapml-layer-item-settings-control mapml-button';
    settingsBtn.title = locale.lmLayerSettings;
    settingsBtn.setAttribute('aria-expanded', String(this.#settingsExpanded));
    const settingsIconHost = document.createElement('span');
    settingsIconHost.className = 'mapml-button-icon';
    settingsIconHost.setAttribute('aria-hidden', 'true');
    settingsIconHost.appendChild(settingsGearSvg());
    settingsBtn.appendChild(settingsIconHost);
    settingsBtn.addEventListener('click', () => {
      // Coerce to `boolean` — newer DOM lib.d.ts types `hidden` as
      // `boolean | 'until-found'`; we only ever set it to `true` /
      // `false` here so this is safe.
      const willOpen = !!settings.hidden;
      settings.hidden = !willOpen;
      this.#settingsExpanded = willOpen;
      settingsBtn.setAttribute('aria-expanded', String(willOpen));
    });
    controls.appendChild(settingsBtn);

    // Opacity control
    const opacityDetails = document.createElement('details');
    opacityDetails.className = 'mapml-layer-item-opacity mapml-control-layers';
    settings.appendChild(opacityDetails);

    const opacitySummary = document.createElement('summary');
    opacitySummary.textContent = locale.lcOpacity;
    const summaryId = `mapml-layer-item-opacity-${nextControlId()}`;
    opacitySummary.id = summaryId;
    opacityDetails.appendChild(opacitySummary);

    const opacitySlider = document.createElement('input');
    opacitySlider.type = 'range';
    opacitySlider.min = '0';
    opacitySlider.max = '1';
    opacitySlider.step = '0.1';
    opacitySlider.value = String(this.#group.getOpacity());
    opacitySlider.setAttribute('aria-labelledby', summaryId);
    opacitySlider.addEventListener('input', () => {
      this.setOpacity(Number(opacitySlider.value));
    });
    opacityDetails.appendChild(opacitySlider);
    this.#opacitySlider = opacitySlider;

    // Legend, after the opacity. Matches MapML.js's
    // `createLayerControlForLayer.js`: a `<map-link rel="legend">` under
    // this layer's contentRoot gets its own disclosure, holding a link to
    // the legend (opens in a new tab) that shows it as an image, or, when
    // the image fails to load, the locale's `lmOpenInNewTab`. `legendUrl`
    // is http(s) only (see `sanitizeLegendHref`).
    const legendUrl = this.legendUrl;
    if (legendUrl !== null) {
      const legendDetails = document.createElement('details');
      legendDetails.className = 'mapml-layer-item-legend mapml-control-layers';
      const legendSummary = document.createElement('summary');
      legendSummary.textContent = locale.lmLegend;
      legendDetails.appendChild(legendSummary);

      const legendLink = document.createElement('a');
      legendLink.href = legendUrl;
      legendLink.target = '_blank';
      legendLink.rel = 'noopener noreferrer';
      legendLink.draggable = false;
      legendLink.className = 'mapml-layer-item-legend-link';

      const legendImage = document.createElement('img');
      legendImage.alt = `${this.label} ${locale.lmLegend}`;
      // as the link's `noreferrer`: loading the image doesn't tell the
      // author-supplied host which page it is shown on
      legendImage.referrerPolicy = 'no-referrer';
      legendImage.loading = 'lazy';
      legendImage.decoding = 'async';
      legendImage.className = 'mapml-layer-item-legend-image';
      // last, once the policy and lazy loading are in place
      legendImage.src = legendUrl;
      legendImage.addEventListener('error', () => {
        legendLink.textContent = locale.lmOpenInNewTab;
        legendImage.remove();
      });

      legendLink.appendChild(legendImage);
      legendDetails.appendChild(legendLink);
      settings.appendChild(legendDetails);
    }

    // Alternate-style radio group. Every descendant `<map-link>` with
    // `rel="style"` / `rel="self style"` / `rel="style self"` (looked
    // up on `contentRoot` so remote-content layers work too) has
    // already built a `<div>` radio option in its `#applyStyle`; we
    // gather them here into a shared `<details
    // class="mapml-layer-item-style mapml-control-layers">`.
    // MapML.js's `layer.js#getAlternateStyles` only emits the details
    // when there are *at least two* style links (a single style is
    // just the currently-loaded stylesheet; no alternative to
    // switch to). Port that behaviour.
    const styleLinks = this.contentRoot.querySelectorAll<MapLink>(
      'map-link[rel="style"], map-link[rel="self style"], map-link[rel="style self"]'
    );
    if (styleLinks.length > 1) {
      const styleDetails = document.createElement('details');
      styleDetails.className =
        'mapml-layer-item-style mapml-control-layers';
      const styleSummary = document.createElement('summary');
      styleSummary.textContent = locale.lmStyle;
      styleDetails.appendChild(styleSummary);
      let appended = 0;
      for (const link of styleLinks) {
        const opt = link.getLayerControlOption();
        if (opt) {
          styleDetails.appendChild(opt);
          appended += 1;
        }
      }
      // Only append the fieldset if at least one link had a
      // realised option — a link may still be mid-connect when the
      // control renders.
      if (appended > 0) {
        settings.appendChild(styleDetails);
      }
    }

    // Grouped extents (sublayers) fieldset
    const extentsFieldset = document.createElement('fieldset');
    extentsFieldset.className = 'mapml-layer-grouped-extents';
    extentsFieldset.setAttribute('aria-label', locale.lcSublayers);

    let visibleExtentCount = 0;
    for (const ext of this.#extents()) {
      if (ext.hasAttribute('hidden')) continue;
      extentsFieldset.appendChild(ext.getLayerControlHTML(locale));
      visibleExtentCount += 1;
    }
    if (visibleExtentCount === 0) {
      extentsFieldset.setAttribute('hidden', '');
    }
    settings.appendChild(extentsFieldset);

    // Reflect the current `disabled` state onto the freshly-built
    // fieldset. Matches MapML.js's `toggleLayerControlDisabled`:
    // disable the checkbox + opacity slider and italicise the label
    // and opacity summary. Buttons stay enabled so the context menu
    // remains reachable. See the equivalent block in
    // MapExtent.getLayerControlHTML for why we use a class instead of
    // aria-disabled on the outer fieldset.
    if (this.disabled) {
      fieldset.classList.add('mapml-layer-item-disabled');
      checkbox.disabled = true;
      checkbox.setAttribute('aria-disabled', 'true');
      opacitySlider.disabled = true;
      opacitySlider.setAttribute('aria-disabled', 'true');
      toggleLabel.style.fontStyle = 'italic';
      opacitySummary.style.fontStyle = 'italic';
    }

    // Wire drag-to-reorder. The fieldset carries a back-reference to
    // its `<map-layer>` so the drop callback can translate the new
    // fieldset order into the corresponding `<map-layer>` DOM order.
    // Ports the pointer/touch handler from MapML.js's
    // `createLayerControlForLayer.js`.
    (fieldset as HTMLFieldSetElement & { _mapLayer?: MapLayer })._mapLayer = this;
    const viewer = this.viewer;
    // The layer control is in the viewer's renderRoot: <map is="web-map">
    // has no shadowRoot of its own (it's on an inner div).
    const hitTestRoot = viewer?.renderRoot ?? null;
    if (viewer && hitTestRoot) {
      installDragToReorder({
        fieldset,
        hitTestRoot,
        siblingSelector: 'fieldset.mapml-layer-item',
        onDrop: (newOrder) => {
          const orderedLayers: MapLayer[] = [];
          for (const fs of newOrder) {
            const l = (fs as HTMLFieldSetElement & { _mapLayer?: MapLayer })
              ._mapLayer;
            if (l) orderedLayers.push(l);
          }
          viewer.applyLayerReorder(orderedLayers);
        }
      });
    }

    return fieldset;
  }

  /**
   * Fetch the remote MapML document at `this.src`, parse it, and
   * graft its `<map-head>` / `<map-body>` children into this layer's
   * shadow root. Errors (non-2xx, network, parse, missing `<mapml->`
   * root, non-XML body) dispatch an `error` event on the layer and
   * leave the shadow root empty; other layers keep rendering.
   *
   * Concurrency: every call bumps `#remoteLoadToken`; when the
   * fetch resolves we bail out if the token has moved (another
   * `src` change kicked off a newer load). Adopted content only
   * gets committed to the shadow root on the winning token.
   *
   * Custom-element upgrade is a **contract of the MapML document
   * format**: the `<mapml-` root MUST declare
   * `xmlns="http://www.w3.org/1999/xhtml"` (all upstream fixtures
   * and this port's demo fixtures do). That makes parsed elements
   * HTML-namespaced, so the DOM's implicit "adopting steps" +
   * "insertion steps" upgrade any `<map-*>` tag that's in the
   * customElements registry as soon as it lands in the shadow
   * root — exactly the same "it just happens" path MapML.js relies
   * on. XML documents in *other* namespaces (or with no `xmlns`)
   * won't upgrade; that's an author error surfaced by the
   * behaviour being wrong rather than a diagnostic here.
   */
  async #loadRemote(): Promise<void> {
    this.#remoteLoaded = false;
    const url = this.getAttribute('src');
    if (!url) {
      this.#teardownRemote();
      return;
    }
    // Attach a shadow root on first fetch so we have a stable
    // grafting target. Idempotent — subsequent calls reuse the
    // existing root.
    const shadow = this.#ensureShadowRoot();
    // Clear any previously grafted content up-front so the layer is
    // observably empty during the in-flight fetch. Matches upstream's
    // `_onRemove` + `_onAdd` flow.
    shadow.replaceChildren();
    // A remote layer's content is its document, so any light-DOM content
    // (e.g. left by an inline layer that was just given a src) goes too.
    // MapML.js: `if (this.src) this.innerHTML = ''` in `_onRemove`.
    this.replaceChildren();
    // Feature-layer teardown mirrors `disconnectedCallback` for the
    // pieces that don't require the element to actually detach —
    // shadow content that included `<map-feature>` won't clean up
    // via its own `disconnectedCallback` because we've already
    // replaced the shadow children (mutation observer batches this).
    this.#removeFeatureRuns();
    this.#features.clear();
    // Rebuild the layer control (the fieldset now shows no extents).
    this.viewer?.notifyLayersChanged();

    const token = ++this.#remoteLoadToken;
    this.#fetchError = false;

    let text: string;
    try {
      const response = await fetch(url, {
        headers: { Accept: 'text/mapml' }
      });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status} fetching ${url}`);
      }
      text = await response.text();
    } catch (err) {
      // Bail if a newer load has since started (or the layer was
      // detached).
      if (token !== this.#remoteLoadToken) return;
      this.#reportRemoteError(err);
      return;
    }
    if (token !== this.#remoteLoadToken) return;

    // Parse as XML (matches upstream). Any well-formed XML body works
    // — the mapml payload uses `xmlns="http://www.w3.org/1999/xhtml"`
    // so adopted elements end up HTML-namespaced and can upgrade as
    // custom elements.
    const parser = new DOMParser();
    let doc: XMLDocument;
    try {
      doc = parser.parseFromString(text, 'text/xml');
    } catch (err) {
      this.#reportRemoteError(err);
      return;
    }
    if (doc.querySelector('parsererror')) {
      this.#reportRemoteError(new Error(`XML parse error in ${url}`));
      return;
    }
    const mapmlRoot = doc.querySelector('mapml-');
    if (!mapmlRoot) {
      this.#reportRemoteError(
        new Error(`No <mapml-> root in ${url}`)
      );
      return;
    }

    // Graft every direct child of `<map-head>` / `<map-body>` into
    // the shadow root. Matches MapML.js's
    // `copyRemoteContentToShadowRoot` selector at `src/layer.js:441`.
    const nodes = doc.querySelectorAll(
      'map-head > *, map-body > *'
    );
    const frag = document.createDocumentFragment();
    for (const node of nodes) {
      // Move the element from the XML doc into the host document
      // without cloning; identity is preserved. Because the source
      // doc's `<mapml->` root carries `xmlns="…/1999/xhtml"`, each
      // adopted node arrives in the HTML namespace and will upgrade
      // to its customElement class automatically when the fragment
      // is inserted below (see method docblock).
      frag.appendChild(document.adoptNode(node));
    }
    // the language of the content, which leaves its <mapml-> behind
    setRemoteLanguage(shadow, mapmlRoot.getAttribute('lang'));
    shadow.appendChild(frag);

    // Projection negotiation (Rm.10): if the remote doc declares a
    // native projection that doesn't match the viewer's, walk its
    // <map-link rel="alternate" projection="…"> children for a
    // compatible URL and re-fetch. `#selectAlternate` returns true
    // when it kicked off a re-fetch, in which case bail out so the
    // rest of this pass doesn't run — the alternate load will run
    // its own notify + validate on completion.
    if (this.#selectAlternate(url)) return;

    // Force the layer control (and, indirectly, the LayerControl
    // fieldset for this layer) to redraw with the new label / extent
    // count. `mapml:layerschanged` also propagates so downstream
    // listeners (attribution, extent tallies) update.
    this.viewer?.notifyLayersChanged();
    // Re-tally disabled state now that extents may have arrived.
    this.validateDisabled();
    // Successful non-alternate load: reset the redirect counter so a
    // *subsequent* author-driven `src` change starts from zero.
    this.#altRedirects = 0;
    this.#remoteLoaded = true;
    this.#dispatchLoadedMetadata();
  }

  /**
   * MapML.js `layer.js` fires `loadedmetadata` (the HTMLMediaElement event
   * name) at the end of a layer's initialisation, once it is ready (web-map-doc
   * layer-api "Events").
   */
  #dispatchLoadedMetadata(): void {
    this.dispatchEvent(
      new CustomEvent('loadedmetadata', { detail: { target: this } })
    );
  }

  /**
   * Teardown the shadow content, without dispatching an error. Called
   * when `src` is removed at runtime or during disconnect.
   */
  #teardownRemote(): void {
    // Bump the token so any in-flight fetch bails out on resolve.
    this.#remoteLoadToken++;
    if (this.shadowRoot) this.shadowRoot.replaceChildren();
    this.#removeFeatureRuns();
    this.#features.clear();
    this.#fetchError = false;
    this.viewer?.notifyLayersChanged();
    this.validateDisabled();
  }

  /**
   * Wire (or rewire) this layer's `media` gate.
   *
   * Ports MapML.js's `<map-layer>._registerMediaQuery` in
   * `src/layer.js`. Idempotent per attribute value; the change
   * handler is bound lazily on the first call so
   * `removeEventListener` sees the same identity across
   * re-registrations.
   *
   * - When `mq` is a non-empty / non-whitespace-only string, we
   *   await `viewer.whenReady()` (matchMedia reads
   *   `viewer.extent` for the bbox features), build a fresh
   *   `MediaQueryList`, seed `#mediaMatches` from the initial
   *   verdict via {@link #applyMediaMatch}, then subscribe to the
   *   `change` event.
   * - When `mq` is empty / whitespace-only, we tear the matcher
   *   down and force `#mediaMatches = true` — mirroring
   *   MapML.js's "no / empty media attribute matches" branch. Also
   *   mirrors upstream's `_registerMediaQuery(newValue)` where
   *   `newValue` is `null`.
   *
   * When the query stops matching, {@link #deactivateForMedia}
   * fully unregisters the layer from the viewer (layer control),
   * detaches its group from `renderer.root` (nothing paints), and
   * aborts any in-flight remote fetch. When it starts matching
   * again, {@link #activateForMedia} restores all three.
   */
  async #registerMediaQuery(mq: string): Promise<void> {
    if (this.#mqlChangeHandler === null) {
      this.#mqlChangeHandler = (): void => {
        if (this.#mql === null) return;
        this.#applyMediaMatch(this.#mql.matches);
      };
    }
    this.#teardownMediaQuery();

    // Whitespace-only or empty is equivalent to no media attribute —
    // matches MapML.js's `<map-layer>` media-media test which uses
    // `l.setAttribute('media', ' ')` to expect an "enabled" outcome.
    const trimmed = mq.trim();
    if (trimmed === '') {
      this.#applyMediaMatch(true);
      return;
    }

    const viewer = this.#owningViewer;
    if (viewer === null) return;

    this.#mqlRegisterToken += 1;
    const token = this.#mqlRegisterToken;
    await viewer.whenReady();
    if (
      token !== this.#mqlRegisterToken ||
      !this.isConnected ||
      (this.getAttribute('media') ?? '') !== mq
    ) {
      return;
    }
    this.#mql = viewer.matchMedia(mq);
    this.#applyMediaMatch(this.#mql.matches);
    this.#mql.addEventListener('change', this.#mqlChangeHandler);
  }

  /**
   * Tear down the current `#mql` subscription, if any. Idempotent.
   * Retains `#mqlChangeHandler` across calls so a subsequent
   * registration reuses the same bound identity.
   */
  #teardownMediaQuery(): void {
    if (this.#mql !== null && this.#mqlChangeHandler !== null) {
      this.#mql.removeEventListener('change', this.#mqlChangeHandler);
    }
    this.#mql = null;
  }

  /**
   * Sync `#mediaMatches` + activation state with the current
   * media-query verdict. Called from every
   * {@link #registerMediaQuery} entry point and from the `change`
   * handler. Idempotent when the verdict hasn't flipped.
   */
  #applyMediaMatch(matches: boolean): void {
    if (matches === this.#mediaMatches) {
      // No verdict change, but the initial pass may still have
      // pending activation work (e.g. connectedCallback registered
      // us then `#registerMediaQuery` fires with matches=true).
      // Both cases where `matches === this.#mediaMatches`:
      //   - initial matches=true, deactivated=false: no-op.
      //   - initial matches=false, deactivated=false: still need
      //     to deactivate (handled below).
      if (matches || this.#mediaDeactivated) return;
    }
    this.#mediaMatches = matches;
    if (matches) {
      this.#activateForMedia();
    } else {
      this.#deactivateForMedia();
    }
  }

  /**
   * REALLY disable the layer — unregister from the viewer (drops
   * the fieldset from the layer control), detach its group from
   * `renderer.root` (nothing paints), bump the remote-load token
   * to abort any in-flight fetch, and set `disabled=""` as a
   * user-visible state marker.
   *
   * Idempotent. Guarded by `#mediaDeactivated` so a spurious
   * repeated call is cheap. Ports MapML.js's `_onRemove` slice used
   * inside the media change handler.
   */
  #deactivateForMedia(): void {
    if (this.#mediaDeactivated) return;
    this.#mediaDeactivated = true;

    // Abort any in-flight remote fetch. `#loadRemote` compares the
    // token after each `await`; a bump here causes it to bail.
    this.#remoteLoadToken++;
    // For remote (`src=`) layers, drop the grafted shadow content
    // so features / extents / links inside disconnect and clean up
    // their own state via their own `disconnectedCallback`s.
    // Inline (light-DOM) authoring is left alone — those elements
    // are not part of the shadow, and MapML.js also doesn't touch
    // light-DOM children unless `src` is set (`if (this.src)
    // this.innerHTML = ''` in `src/layer.js`).
    if (this.hasAttribute('src') && this.shadowRoot) {
      this.shadowRoot.replaceChildren();
    }
    // Tear down the aggregated feature composite; inline features
    // still exist in the DOM but their handle is gone. On re-enable
    // we rebuild via `notifyFeaturesChanged`.
    this.#removeFeatureRuns();

    // Stop the layer painting: the group's own `rendered` axis
    // cascades `setVisible(false)` to every leaf below it, inline
    // `<map-extent>` / `<map-link>` handles included. Detaching the
    // group from `renderer.root` alone hides nothing (no listener
    // acts on it). The handles stay in the group, so re-enabling
    // shows them again without walking them individually.
    this.#group.setRendered(false);
    this.#owningViewer?.renderer.root.removeLayer(this.#group);
    // Unregister from the viewer's layer list — this is what drops
    // the fieldset from the layer control.
    this.#owningViewer?.unregisterLayer(this);

    // Set the `disabled` state marker. Guard the observer so
    // `attributeChangedCallback('disabled', …)` doesn't re-enter
    // `validateDisabled`.
    this.#writingDisabled = true;
    try {
      this.setAttribute('disabled', '');
    } finally {
      this.#writingDisabled = false;
    }

    this.#owningViewer?.notifyLayersChanged();
  }

  /**
   * Undo {@link #deactivateForMedia}. Restores the viewer + renderer
   * registration and, for `src=` layers, kicks off a fresh
   * `#loadRemote`. Removes the `disabled` state marker (subsequent
   * `validateDisabled` calls may re-add it based on the extent tally).
   *
   * Idempotent. Guarded by `#mediaDeactivated` so a spurious call
   * is cheap.
   */
  #activateForMedia(): void {
    if (!this.#mediaDeactivated) {
      // The layer was never deactivated (media matched from the
      // start) — no work to do beyond ensuring the disabled
      // attribute reflects the extent tally.
      this.validateDisabled();
      return;
    }
    this.#mediaDeactivated = false;

    // Restore renderer + layer-control registration in the same
    // order as `connectedCallback`.
    this.#owningViewer?.registerLayer(this);
    const root = this.#owningViewer?.renderer.root;
    if (root && !root.hasLayer(this.#group)) {
      root.addLayer(this.#group);
    }
    this.#group.setRendered(true);
    this.#group.setChecked(this.checked);

    // Clear the media-forced `disabled` state marker before
    // re-tallying. `validateDisabled` may set it again if every
    // extent is disabled, but that's the correct semantic.
    this.#writingDisabled = true;
    try {
      this.removeAttribute('disabled');
    } finally {
      this.#writingDisabled = false;
    }

    // Restart the remote fetch (for `<map-layer src=…>`) so the
    // shadow content re-grafts and its extents / features register.
    // For inline (light-DOM) layers, re-run the aggregate rebuild
    // so any registered features paint again.
    if (this.hasAttribute('src')) {
      void this.#loadRemote();
    } else if (this.#features.size > 0) {
      this.notifyFeaturesChanged();
    }

    this.validateDisabled();
    this.#owningViewer?.notifyLayersChanged();
  }

  /**
   * Mark the fetch as failed and dispatch a bubbling `error` event so
   * authors can observe the failure. The layer stays in the map with
   * an empty shadow root; other layers keep rendering.
   */
  #reportRemoteError(cause: unknown): void {
    this.#fetchError = true;
    // Localised console warning \u2014 matches upstream's
    // `console.log(err)` at `src/layer.js:394`.
    console.warn('<map-layer src>: failed to load remote content', cause);
    this.dispatchEvent(
      new CustomEvent('error', {
        detail: { target: this, src: this.getAttribute('src'), cause },
        bubbles: false,
        cancelable: false
      })
    );
  }

  /**
   * Read the layer's declared projection from its content.
   * Precedence mirrors MapML.js:
   *   1. `<map-meta name="projection" content="...">`.
   *   2. Fallback: the `units` of its `<map-extent>`s, when they all
   *      agree. Extents in several projections offer content for each,
   *      so the layer matches any of them: `null`, as MapML.js's
   *      `getProjection()` gives the map's own projection then.
   *
   * Reads through {@link contentRoot}, so a fetched document is read
   * from the shadow root and inline authoring from the light DOM -
   * the `this.src ? this.shadowRoot : this` idiom upstream
   * negotiation uses.
   *
   * Returns `null` when neither exists - no projection declared,
   * no mismatch to detect, negotiation is skipped.
   */
  #getContentProjection(): string | null {
    const root = this.contentRoot;
    for (const child of root.children) {
      if (
        child.tagName.toLowerCase() === 'map-meta' &&
        (child.getAttribute('name') ?? '').toLowerCase() === 'projection'
      ) {
        const content = child.getAttribute('content');
        if (content) return content.trim();
      }
    }
    // Fallback to the `<map-extent units>`, if they all agree.
    let extentProjection: string | null = null;
    for (const child of root.children) {
      if (child.tagName.toLowerCase() === 'map-extent') {
        const units = child.getAttribute('units')?.trim();
        if (!units) continue;
        if (extentProjection !== null && units !== extentProjection) return null;
        extentProjection = units;
      }
    }
    return extentProjection;
  }

  /**
   * Re-arm the inline projection-negotiation pass.
   *
   * Inline children connect *after* their `<map-layer>`, so the check
   * cannot run in `connectedCallback` the way the fetched case runs
   * at the end of `#loadRemote`. Every `<map-extent>` connect re-arms
   * the timer, so the pass lands once, after the subtree has settled
   * - the analog of MapML.js awaiting its children's `whenReady()`
   * before calling `selectAlternateOrChangeProjection()`.
   */
  #scheduleProjectionNegotiation(): void {
    if (this.#negotiationDone) return;
    if (this.#negotiationTimer !== null) clearTimeout(this.#negotiationTimer);
    this.#negotiationTimer = setTimeout(() => {
      this.#negotiationTimer = null;
      if (!this.isConnected || this.hasAttribute('src')) return;
      // Nothing declares a projection yet, so there is nothing to
      // judge: stay un-run and let the next child re-arm the pass.
      if (this.#getContentProjection() === null) return;
      this.#negotiationDone = true;
      // A custom projection is often defined by a script that runs
      // after the page has loaded; until then the viewer reports
      // OSMTILE, so judge the content against the projection it names
      // once that is defined, as the viewer waits for it before it
      // draws. A disconnect in the meantime (which re-arms the pass)
      // drops this one.
      const token = ++this.#negotiationToken;
      const projection = this.viewer?.getAttribute('projection');
      const defined = projection
        ? whenProjectionDefined(projection).catch(() => undefined)
        : Promise.resolve();
      void defined.then(() => {
        if (token !== this.#negotiationToken) return;
        if (!this.isConnected || this.hasAttribute('src')) return;
        this.#selectAlternate(null);
      });
    }, 0);
  }

  /**
   * Projection negotiation. Called by {@link #loadRemote} after the
   * initial graft, and by {@link #scheduleProjectionNegotiation} once
   * inline content has settled. If the layer's declared projection
   * differs from the viewer's projection AND its content declares a
   * `<map-link rel="alternate" projection="\u2026" href="\u2026">` matching
   * the viewer's projection, this:
   *
   *   1. Resolves the alternate's `href` against `currentSrc` (the
   *      URL that was just fetched \u2014 matches MapML.js: alternates
   *      are relative to the current remote doc, not the host page),
   *      or against the host page for inline content, which has no
   *      document URL of its own.
   *   2. Bumps `#altRedirects`; aborts with a warn when the count
   *      exceeds `#MAX_ALT_REDIRECTS` (guards against a chain of
   *      alternates each mismatched with no viable target).
   *   3. Sets `this.src = absoluteAlternateUrl`, which fires
   *      `attributeChangedCallback('src', \u2026)` and triggers a fresh
   *      `#loadRemote()` pass.
   *
   * With no matching alternate, a layer that is its map's only one
   * switches the map to its own projection instead (MapML.js "Path B").
   *
   * Returns `true` when a re-fetch or a projection switch was kicked
   * off (caller bails); `false` when the projection matches, or no
   * matching alternate exists on a map with other layers (a fetched doc
   * then finalises its load with a console warn and the layer is
   * disabled). Matches
   * MapML.js's `selectAlternateOrChangeProjection` at
   * `src/layer.js:409-433`.
   *
   * @param currentSrc URL the content was fetched from, or `null`
   *   when the content is written in the host page.
   */
  #selectAlternate(currentSrc: string | null): boolean {
    const mapProj = this.viewer?.projection;
    const layerProj = this.#getContentProjection();
    if (!mapProj) return false;
    if (!layerProj || sameProjection(layerProj, mapProj)) {
      return this.#selectAlternateLanguage(currentSrc, mapProj);
    }
    // Look for a matching alternate directly under the content root
    // \u2014 the fetched doc's `<map-head>` shape, or the
    // `<map-layer>`'s own children when it is authored inline. Of
    // several, the one in the language that best suits the viewer's.
    const alternates = this.#alternateLinks().filter(
      (link) => sameProjection(link.getAttribute('projection'), mapProj)
    );
    const lang = selectHreflang(
      alternates.map((link) => link.getAttribute('hreflang')),
      this.viewer ? operatingLanguage(this.viewer) : 'en'
    );
    const alternate: Element | null =
      alternates.find(
        (link) => !lang || languageTag(link.getAttribute('hreflang')) === lang
      ) ?? null;
    if (alternate === null) {
      // MapML.js "Path B": the map's only layer, in another projection,
      // switches the map to its own (a link traversal that replaces every
      // layer relies on it). The viewer's switch re-attaches this layer,
      // which then loads in the matching projection; until then a fetched
      // doc stays unloaded, so `whenReady()` settles after the switch, as
      // MapML.js's does.
      const viewer = this.viewer;
      if (viewer && viewer.layers.length === 1 && isMapmlProjection(layerProj)) {
        console.log(`Changing map projection to match layer: ${layerProj}`);
        viewer.projection = layerProj;
        return true;
      }
      // Only a fetched doc warns: it asked for a resource that turned
      // out to be unusable. Inline content stays put and is left
      // disabled by the usual extent tally.
      if (currentSrc !== null) {
        console.warn(
          `<map-layer src>: projection mismatch ` +
            `(map=${mapProj}, layer=${layerProj}) with no matching ` +
            `<map-link rel="alternate" projection="${mapProj}">; ` +
            `rendering in the native projection may produce garbage`
        );
      }
      return false;
    }
    this.#altRedirects += 1;
    if (this.#altRedirects > MapLayer.#MAX_ALT_REDIRECTS) {
      console.warn(
        `<map-layer src>: alternate re-fetch loop aborted after ` +
          `${MapLayer.#MAX_ALT_REDIRECTS} redirects starting from ${currentSrc}`
      );
      this.#altRedirects = 0;
      return false;
    }
    const href = alternate.getAttribute('href')!;
    // `currentSrc` may be relative (matches whatever the author put
    // in the `src` attribute); `new URL(rel, rel)` throws, so
    // absolutize against `this.baseURI` first.
    const base =
      currentSrc === null
        ? this.baseURI
        : new URL(currentSrc, this.baseURI).href;
    const absoluteUrl = new URL(href, base).href;
    // Setting the attribute triggers `attributeChangedCallback`,
    // which calls `#loadRemote()` for the alternate URL. Do this
    // *after* incrementing the counter so a same-projection loop
    // (mismatched alternate → same doc → same mismatch → …)
    // hits the ceiling.
    this.setAttribute('src', absoluteUrl);
    return true;
  }

  /**
   * The `<map-link rel="alternate" href>`s directly under the content
   * root. MapML uses space-separated rel token lists; upstream's
   * selector is `[rel~="alternate"]`.
   */
  #alternateLinks(): Element[] {
    return Array.from(this.contentRoot.children).filter(
      (child) =>
        child.tagName.toLowerCase() === 'map-link' &&
        (child.getAttribute('rel') ?? '')
          .toLowerCase()
          .split(/\s+/)
          .includes('alternate') &&
        !!child.getAttribute('href')
    );
  }

  /**
   * Documents visited while choosing an alternate by language, so
   * documents that don't link to themselves can't lead back to one
   * another; `null` once a choice is made.
   */
  #visitedAlternates: Set<string> | null = null;

  /**
   * Load the `rel="alternate"` document in the language that best
   * suits the viewer's, if the content isn't in it. The content's
   * language is that of the alternate that links to it, else the
   * layer's `srclang` or, inline, its `lang` attribute. Content in an
   * unknown language may
   * be the default: it is only left for an alternate in the viewer's
   * language, not for x-default or English. Ported from MapML.js
   * layer.js `_selectAlternateLanguage`. Returns `true` when a
   * re-fetch was kicked off.
   */
  #selectAlternateLanguage(currentSrc: string | null, mapProj: string): boolean {
    const viewer = this.viewer;
    if (!viewer) return false;
    const language = operatingLanguage(viewer);
    const contentUrl =
      currentSrc === null ? null : new URL(currentSrc, this.baseURI).href;
    const base = contentUrl ?? this.baseURI;
    const url = (link: Element): string =>
      new URL(link.getAttribute('href')!, base).href;
    const alternates = this.#alternateLinks().filter(
      (link) =>
        link.hasAttribute('hreflang') &&
        (!link.hasAttribute('projection') ||
          sameProjection(link.getAttribute('projection'), mapProj))
    );
    const self = alternates.find((link) => url(link) === contentUrl);
    const contentLang = self
      ? self.getAttribute('hreflang')
      : currentSrc === null
        ? this.getAttribute('lang')
        : this.getAttribute('srclang') || null;
    const lang = selectHreflang(
      [contentLang, ...alternates.map((link) => link.getAttribute('hreflang'))],
      language,
      false
    );
    const inLanguage =
      lang !== null &&
      (lang.split('-')[0] ?? '') === (languageTag(language).split('-')[0] ?? '');
    const visited = this.#visitedAlternates ?? new Set<string>();
    if (contentUrl) visited.add(contentUrl);
    const selected =
      lang !== null && (contentLang || inLanguage) && languageTag(contentLang) !== lang
        ? alternates.find(
            (link) =>
              languageTag(link.getAttribute('hreflang')) === lang &&
              !visited.has(url(link))
          )
        : undefined;
    if (!selected) {
      this.#visitedAlternates = null;
      return false;
    }
    this.#visitedAlternates = visited;
    // Setting the attribute triggers `attributeChangedCallback`, which
    // calls `#loadRemote()` for the alternate URL, as for an alternate
    // in the map's projection.
    this.setAttribute('src', url(selected));
    return true;
  }
}

/**
 * Whether two projection names name the same projection. Names are
 * case-insensitive, as in the projection registry (a custom projection
 * is defined under its name as given and in upper case), so a server may
 * write `<map-extent units="MY_TCRS">` for a viewer in `My_TCRS`.
 */
function sameProjection(a: string | null, b: string): boolean {
  return a !== null && a.toUpperCase() === b.toUpperCase();
}

/**
 * Resolve a `<map-link rel="legend">`'s raw `href` against the
 * owning layer's base URL and reject any scheme that could turn
 * the layer-control row's title anchor into a script-execution
 * or data-URL vector. Only `http:` and `https:` (and relatives
 * that resolve to one of those) survive.
 *
 * Matches MapML.js's `parseLicenseAndLegend()` shape but adds the
 * scheme allow-list — MapML.js relies on trusting the fetched
 * doc's contents; the port is stricter about untrusted input
 * because the same code path serves both inline authoring and
 * remote content.
 *
 * Returns `null` on:
 *   - unparseable URL (malformed relative / absolute reference);
 *   - non-http(s) scheme (e.g. `javascript:`, `data:`, `blob:`,
 *     `file:`, `ftp:`, `mailto:`, …).
 */
function sanitizeLegendHref(rawHref: string, base: string): string | null {
  let resolved: URL;
  try {
    resolved = new URL(rawHref, base);
  } catch {
    return null;
  }
  if (resolved.protocol !== 'http:' && resolved.protocol !== 'https:') {
    return null;
  }
  return resolved.href;
}
