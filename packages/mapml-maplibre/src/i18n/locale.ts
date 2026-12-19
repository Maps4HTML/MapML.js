/**
 * MapML locale strings.
 *
 * The JSON files under `_locales/{lang}/messages.json` are generated (not
 * committed) from the `mapml-extension` devDependency
 * (https://github.com/Maps4HTML/mapml-extension) by scripts/sync-locales.mjs
 * on install, build and typecheck, so MapML-MapLibre presents the same UI
 * text as MapML.js (whose build reads the same catalogues).
 *
 * Format: WebExtension messages.json — each entry is
 *   `{ "key": { "message": "...", "description": "..." } }`.
 * We flatten to `{ key: "..." }` at module load.
 *
 * Shortcut hints (e.g. `(Alt+Left Arrow)`) are *not* localized in
 * MapML.js — they stay in English so users see the same key in the
 * label and the keyboard. We follow the same policy.
 *
 * Locale resolution model (matches MapML.js's `_setLocale` in
 * `src/mapml-viewer.js` + `GlobalM.js`):
 *
 *   1. English and French are built in, as in MapML.js: frozen at
 *      module load and exposed on the {@link M} singleton as
 *      `M.options.localeEn` / `localeFr`. These never change after
 *      init.
 *   2. `M.options.locale` starts as English, whatever the browser's
 *      language (MapML.js doesn't read `navigator.language`). Any
 *      other language comes from a `<map-options>` element in
 *      `<head>` whose `innerHTML` is a JSON object with a `locale`
 *      field (what mapml-extension injects, standing in for a browser
 *      that implements MapML) — it replaces `M.options.locale` before
 *      any viewer connects.
 *   3. Per-viewer, {@link getViewerLocale} matches the viewer against
 *      the CSS `:lang()` selector (which respects the `lang`
 *      attribute inherited from `<html lang="…">` all the way down)
 *      and picks the corresponding bundle. Anything that doesn't
 *      match a bundled tag falls through to `M.options.locale`.
 *
 * `M` is also attached to `window` (browsers only) as a compatibility
 * escape hatch — `window.M.options.locale` is the same API MapML.js
 * pages use to inspect or override the active locale.
 */

import enRaw from './_locales/en/messages.json';
import frRaw from './_locales/fr/messages.json';

type RawLocale = Record<string, { message: string; description?: string }>;

/** Subset of locale keys consumed by MapML-MapLibre. Extend as porting progresses. */
export interface Locale {
  /**
   * The locale's language (a BCP 47 tag), which `<map-link hreflang>`
   * alternatives are chosen by: `en` and `fr` for the built-in
   * locales, a `<map-options>` locale's own, and none for the default
   * `M.options.locale`, whose language is unknown. Mirrors MapML.js's
   * `locale.lang`.
   */
  lang?: string;
  // Context-menu items
  cmBack: string;
  cmForward: string;
  cmReload: string;
  cmToggleControls: string;
  cmToggleDebug: string;
  cmCopyCoords: string;
  cmCopyMapML: string;
  cmCopyExtent: string;
  cmCopyLocation: string;
  cmPasteLayer: string;
  cmViewSource: string;
  // Button labels reused in the menu / on stock MapLibre controls
  btnFullScreen: string;
  btnExitFullScreen: string;
  btnZoomIn: string;
  btnZoomOut: string;
  btnAttribution: string;
  /** `title` / `aria-label` for the layer control's toggle. */
  btnLayers: string;
  /** `aria-label` of a feature popup's close button. */
  btnClosePopup: string;
  /** `aria-label` of the keyboard shortcuts dialog's close button. */
  btnClose: string;
  /** `alt` of the W3C Community and Business Groups logo in the attribution. */
  altCGLogo: string;
  /** Text of the attribution's link to the Maps for HTML Community Group. */
  attrCG: string;
  // Geolocate control — matches MapML.js `GeolocationButton`
  btnLocTrackOff: string;
  btnLocTrackOn: string;
  btnLocTrackLastKnown: string;
  btnMyLocTrackOn: string;
  btnMyLastKnownLocTrackOn: string;
  // Search control — matches MapML.js `SearchButton`
  /** `title` / `aria-label` for the search-open button. */
  btnSearch: string;
  /** `title` / `aria-label` for the search panel's close button. */
  btnSearchClose: string;
  /** `placeholder` for the search input. */
  searchPlaceholder: string;
  /** Fallback label when a search result feature has no name-like property. */
  searchResultWithNoName: string;
  // View control — toggles the `<mapml-viewer view>` presentation mode.
  // Opt-in via `controlslist="view"`.
  /** `title` / `aria-label` prefix for the view-toggle button. */
  btnView: string;
  /** Display name of the `map` (2-D) view. */
  viewMap: string;
  /** Display name of the `globe` view. */
  viewGlobe: string;
  /** Display name of the `perspective` (tilted) view. */
  viewPerspective: string;
  // Static control — toggles the `<mapml-viewer static>` attribute.
  // Opt-in via `controlslist="static"`.
  /** `title` / `aria-label` for the static-toggle button. */
  btnStatic: string;
  // Compass control — resets the camera to north-up. Opt-in via
  // `controlslist="compass"`.
  /** `title` / `aria-label` for the compass (reset-north) button. */
  btnCompass: string;
  // Feature-index overlay control — the numbered a11y list of features
  // overlapping the map-centre reticle. Opt-in via
  // `controlslist="featureindex"`.
  /** `title` / `aria-label` for the feature-index toggle button. */
  btnFeatureIndex: string;
  /** Overlay message when no feature overlaps the reticle. */
  fIndexNoFeatures: string;
  /** Overlay key `9` label — page to the next set of results. */
  fIndexMoreResults: string;
  /** Overlay key `8` label — page to the previous set of results. */
  fIndexPreviousResults: string;
  // Layer/extent right-click submenus
  lmZoomToLayer: string;
  lmCopyLayer: string;
  lmZoomToExtent: string;
  lmCopyExtent: string;
  // Layer-control fieldset controls (per-layer / per-extent)
  lmLayerSettings: string;
  lmRemoveLayer: string;
  lmExtentSettings: string;
  lmRemoveExtent: string;
  /**
   * Summary label for the `<details class="mapml-layer-item-style">`
   * radio group emitted per `<map-layer>` that advertises two or
   * more `rel="style"` links. Mirrors MapML.js's `locale.lmStyle`
   * (used by `layer.js#getAlternateStyles`).
   */
  lmStyle: string;
  /**
   * Summary label for the `<details class="mapml-layer-item-legend">`
   * emitted per `<map-layer>` with a `rel="legend"` link, and the end of
   * its image's `alt`. Mirrors MapML.js's `locale.lmLegend`.
   */
  lmLegend: string;
  /** Text of the legend link when its image fails to load. */
  lmOpenInNewTab: string;
  lcOpacity: string;
  /** `aria-label` of the group of a layer's extents in the layer control. */
  lcSublayers: string;
  // Default display labels
  dfLayer: string;
  dfExtent: string;
  /**
   * Label applied to the `<map-layer>` wrapper that the paste action
   * generates when the clipboard contains a `<map-feature>` snippet.
   * Mirrors MapML.js's `locale.dfPastedLayer`.
   */
  dfPastedLayer: string;
  /**
   * Heading text for a feature-popup that has no
   * `<map-featurecaption>`. Mirrors MapML.js's `locale.dfFeatureCaption`.
   */
  dfFeatureCaption: string;
  // Feature-popup surfaces
  /**
   * Link label rendered at the bottom of a `<map-feature>` popup that
   * pans + zooms the viewer to the feature. Mirrors MapML.js's
   * `locale.popupZoom` (used by `attachZoomLink` in `MapLayer.js`).
   */
  popupZoom: string;
  /**
   * Column header for the "property name" column of the default
   * `<map-properties>` table emitted by
   * {@link buildPropertiesTable}. Mirrors MapML.js's
   * `locale.popupPropName` (used by `Util._properties2Table`).
   */
  popupPropName: string;
  /**
   * Column header for the "property value" column of the default
   * `<map-properties>` table. Mirrors MapML.js's
   * `locale.popupPropValue`.
   */
  popupPropValue: string;
  /**
   * `title` / `aria-label` for the popup nav bar's `|<` button, which
   * closes the popup and focuses the map. Mirrors MapML.js's
   * `locale.kbdFocusMap` (used by `_attachSkipButtons`).
   */
  kbdFocusMap: string;
  /**
   * `title` / `aria-label` for the popup nav bar's `<` button, which
   * cycles to the previous popup-carrying feature. Mirrors MapML.js's
   * `locale.kbdPrevFeature`.
   */
  kbdPrevFeature: string;
  /**
   * `title` / `aria-label` for the popup nav bar's `>` button, which
   * cycles to the next popup-carrying feature. Mirrors MapML.js's
   * `locale.kbdNextFeature`.
   */
  kbdNextFeature: string;
  /**
   * `title` / `aria-label` for the popup nav bar's `>|` button, which
   * closes the popup and focuses the first control. Mirrors MapML.js's
   * `locale.kbdFocusControls`.
   */
  kbdFocusControls: string;
  // Keyboard-shortcuts dialog — opened from the attribution popover.
  // Mirrors MapML.js's `AttributionButton` `.shortcuts-dialog`.
  /** Dialog heading + attribution-popover opener button label. */
  kbdShortcuts: string;
  /** `<b>` heading for the movement-keys list. */
  kbdMovement: string;
  /** `<b>` heading for the feature-navigation-keys list. */
  kbdFeature: string;
  /** List item: pan up. */
  kbdPanUp: string;
  /** List item: pan down. */
  kbdPanDown: string;
  /** List item: pan left. */
  kbdPanLeft: string;
  /** List item: pan right. */
  kbdPanRight: string;
  /** List item suffix: pan increment (with Shift / Ctrl modifiers). */
  kbdPanIncrement: string;
  /** List item: zoom in/out three levels (with Shift + / -). */
  kbdZoom: string;
  // AnnounceMovement — screen-reader movement announcements (opt-in
  // via `M.options.announceMovement`). Ported from MapML.js's
  // `AnnounceMovement` handler + the `am*` block in
  // `src/mapml/_locales/*/messages.json`.
  amZoom: string;
  amMaxZoom: string;
  amMinZoom: string;
  amZoomedOut: string;
  amDraggedOut: string;
  amEastBound: string;
  amWestBound: string;
  amNorthBound: string;
  amSouthBound: string;
  // Scale bar description: "<paper distance> <scaleCentimetersTo>
  // <ground distance> <unit>", as MapML.js's ScaleBar.
  scaleCentimetersTo: string;
  scaleInchesTo: string;
  scaleMeters: string;
  scaleKilometers: string;
  scaleFeet: string;
  scaleMiles: string;
}

/**
 * Ordered list of every {@link Locale} key MapML-MapLibre consumes today.
 *
 * Exported so bundle-integrity tests (and future features) can iterate
 * without hard-coding the list. Used at module load to `flatten` the
 * WebExtension `messages.json` shape into a plain
 * `{ key: string }` record.
 */
export const LOCALE_KEYS: ReadonlyArray<keyof Locale> = [
  'cmBack',
  'cmForward',
  'cmReload',
  'cmToggleControls',
  'cmToggleDebug',
  'cmCopyCoords',
  'cmCopyMapML',
  'cmCopyExtent',
  'cmCopyLocation',
  'cmPasteLayer',
  'cmViewSource',
  'btnFullScreen',
  'btnExitFullScreen',
  'btnZoomIn',
  'btnZoomOut',
  'btnAttribution',
  'btnLayers',
  'btnClosePopup',
  'btnClose',
  'altCGLogo',
  'attrCG',
  'btnLocTrackOff',
  'btnLocTrackOn',
  'btnLocTrackLastKnown',
  'btnMyLocTrackOn',
  'btnMyLastKnownLocTrackOn',
  'btnSearch',
  'btnSearchClose',
  'searchPlaceholder',
  'searchResultWithNoName',
  'btnView',
  'viewMap',
  'viewGlobe',
  'viewPerspective',
  'btnStatic',
  'btnCompass',
  'btnFeatureIndex',
  'fIndexNoFeatures',
  'fIndexMoreResults',
  'fIndexPreviousResults',
  'lmZoomToLayer',
  'lmCopyLayer',
  'lmZoomToExtent',
  'lmCopyExtent',
  'lmLayerSettings',
  'lmRemoveLayer',
  'lmExtentSettings',
  'lmRemoveExtent',
  'lmStyle',
  'lmLegend',
  'lmOpenInNewTab',
  'lcOpacity',
  'lcSublayers',
  'dfLayer',
  'dfExtent',
  'dfPastedLayer',
  'dfFeatureCaption',
  'popupZoom',
  'popupPropName',
  'popupPropValue',
  'kbdFocusMap',
  'kbdPrevFeature',
  'kbdNextFeature',
  'kbdFocusControls',
  'kbdShortcuts',
  'kbdMovement',
  'kbdFeature',
  'kbdPanUp',
  'kbdPanDown',
  'kbdPanLeft',
  'kbdPanRight',
  'kbdPanIncrement',
  'kbdZoom',
  'amZoom',
  'amMaxZoom',
  'amMinZoom',
  'amZoomedOut',
  'amDraggedOut',
  'amEastBound',
  'amWestBound',
  'amNorthBound',
  'amSouthBound',
  'scaleCentimetersTo',
  'scaleInchesTo',
  'scaleMeters',
  'scaleKilometers',
  'scaleFeet',
  'scaleMiles'
];

/**
 * Flatten a WebExtension `messages.json` structure to a plain `Locale`
 * record. Missing keys fall back to `fallback` (typically English) so
 * per-language JSON files that lag behind the interface still yield a
 * complete object.
 */
function flatten(raw: RawLocale, fallback?: Locale): Locale {
  // The whole catalogue, as MapML.js's load-locales.js, then any key this
  // project reads that the catalogue lacks.
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw)) {
    if (k !== 'extName' && k !== 'extDescription') out[k] = v.message;
  }
  for (const k of LOCALE_KEYS) {
    out[k] ??= fallback?.[k] ?? k;
  }
  return out as unknown as Locale;
}

/**
 * The two built-in locales.
 *
 * `localeEn` is built first (no fallback); `localeFr` falls back to it
 * for keys the generated JSON lacks. Frozen
 * so authors can't accidentally mutate a shared object — mirrors
 * MapML.js's `M.options.localeEn` (a deep-copy taken at init time).
 * Each knows its language, which an extension catalogue may not say
 * (yet), as in MapML.js's load-locales.js.
 */
export const localeEn: Locale = Object.freeze({
  ...flatten(enRaw as RawLocale),
  lang: 'en'
});
export const localeFr: Locale = Object.freeze({
  ...flatten(frRaw as RawLocale, localeEn),
  lang: 'fr'
});

/**
 * Map of built-in locale tags → `Locale`, in MapML.js `_setLocale`'s
 * order. Used by {@link getViewerLocale} to match the viewer against
 * `:lang(fr)` then `:lang(en)`.
 */
export const BUNDLED_LOCALES: Readonly<Record<string, Locale>> = Object.freeze({
  fr: localeFr,
  en: localeEn
});

/** Default locale, used as a fallback when nothing better matches. */
export const defaultLocale: Locale = localeEn;

/**
 * The `M.options` singleton, MapML.js-parity.
 *
 * `locale` is a mutable, plain (unfrozen) object so `<map-options>`
 * runtime overrides can write into it via {@link applyMapOptionsOverride}.
 * `localeEn` and `localeFr` are frozen copies of the generated
 * strings and never change after module load.
 *
 * Note: authors can inspect or replace `M.options.locale` directly, but
 * doing so *after* controls have installed themselves will not relabel
 * the already-mounted DOM — matches MapML.js, which reads the locale
 * once per install.
 */
export interface MOptions {
  locale: Locale;
  localeEn: Locale;
  localeFr: Locale;
  /**
   * Default coordinate system used by the context menu's “Copy →
   * Extent” item. Mirrors MapML.js's `M.options.defaultExtCoor`
   * (`src/mapml/DefaultMapOptions.js`) — authors can mutate this at
   * runtime to change the shape of the copied `<map-meta name="extent">`.
   * Accepted values: `'pcrs'`, `'gcrs'`, `'tcrs'`, `'tilematrix'`.
   */
  defaultExtCoor: string;
  /**
   * Default coordinate system used by the context menu's “Copy →
   * Location” item. Mirrors MapML.js's `M.options.defaultLocCoor`.
   * Accepted values: `'gcrs'`, `'pcrs'`, `'tcrs'`, `'tilematrix'`,
   * `'tile'`, `'map'`.
   */
  defaultLocCoor: string;
  /**
   * Screen-reader movement announcements opt-in. Mirrors MapML.js's
   * `M.options.announceMovement` (`src/mapml/DefaultMapOptions.js`).
   *
   * When `true`, each `<mapml-viewer>` mounts a live `<output>`
   * element in its shadow root and updates it on every `moveend` with
   * the current zoom level or a bounds/zoom guard message (e.g.
   * "At minimum zoom level, zoom out disabled zoom level 0",
   * "Reached west bound, panning west disabled"). Out-of-bounds
   * pans and zooms are also bounced back to the previous history
   * entry, matching MapML.js's `AnnounceMovement` handler.
   *
   * Read once per viewer at `connectedCallback` time (matches
   * MapML.js, which enables/disables the handler per viewer on
   * construction). Authors typically enable it via a
   * `<map-options>{"announceMovement": true}</map-options>` element
   * in `<head>` before the MapML script tag.
   */
  announceMovement: boolean;
  /**
   * The scale bar's units. Mirrors MapML.js's `M.options.announceScale`
   * (`src/mapml/DefaultMapOptions.js`): `'metric'`, `'imperial'`, or
   * `{ metric, imperial }`. As in MapML.js, the bar and its spoken
   * description are metric unless `metric` is `false`. Read when a
   * viewer creates its controls.
   */
  announceScale: 'metric' | 'imperial' | { metric?: boolean; imperial?: boolean };
  /**
   * Feature-index accessibility overlay preference. Tri-state:
   *   - `'on'`  — force the overlay on, overriding author markup / UI.
   *   - `'off'` — force it off, overriding author markup / UI.
   *   - `undefined` — no preference (default); the viewer's
   *     `featureindex` attribute / `featureIndex` property decides.
   *
   * This is a user / UA preference (like `prefers-reduced-motion`): when
   * set to `'on'` or `'off'` it wins over the author's `featureindex`
   * attribute and the megaphone control, and that control renders
   * pressed-and-disabled to signal the preference can't be overridden
   * from map UI.
   *
   * BREAKING CHANGE vs MapML.js, whose `featureIndexOverlayOption` is a
   * boolean defaulting to `false`. For back-compat a legacy boolean in
   * `<map-options>` is migrated on read: `true` → `'on'`, `false` →
   * `undefined` (no-preference, so it doesn't suppress the new author
   * `featureindex` attribute). See {@link applyMapOptionsOverride}.
   */
  featureIndexOverlayOption?: 'on' | 'off' | undefined;
}

/**
 * Deep-copy so `M.options.locale` is mutable independent of the frozen
 * bundles; without their language, which the default locale doesn't know.
 */
function cloneLocale(src: Locale): Locale {
  const { lang: _lang, ...strings } = src;
  return strings;
}

/**
 * The `M` compatibility singleton. Mirrors MapML.js's `window.M` so
 * pages that inspect or override `M.options.locale` work here too.
 * Also attached to `window` (browsers only) as a side-effect below.
 *
 * Additional members are bolted on from other modules to avoid
 * circular imports — e.g. `M.geojson2mapml` is assigned in
 * `src/index.ts`. The type below lists them as optional so
 * consumers can call them without a cast.
 */
export interface MSingleton {
  /** Which implementation this is: all of them load as mapml.js. */
  implementation: 'maplibre';
  options: MOptions;
  /**
   * MapML.js-parity binding. Assigned in `src/index.ts`; call as
   * `M.geojson2mapml(json, options?)` to get back a detached
   * `<map-layer>` element to append. Mirrors
   * `M.geojson2mapml = Util.geojson2mapml` from MapML.js's
   * `src/mapml/GlobalM.js`.
   *
   * The signature is intentionally lax so this file can stay
   * independent of `src/core/geojson2mapml.ts` (avoiding the circular
   * import that would arise if the pure function imported `M` for
   * its locale default *and* this interface referenced the function's
   * exported type). See `src/index.ts` for the assignment site.
   */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  geojson2mapml?: (json: any, options?: any, locale?: Locale) => HTMLElement;
  /**
   * MapML.js-parity binding. Assigned in `src/index.ts`; call as
   * `M.mapml2geojson(layerEl, options?)` to get a GeoJSON
   * `FeatureCollection`. Mirrors `M.mapml2geojson =
   * Util.mapml2geojson` from `../MapML.js/src/mapml/GlobalM.js`.
   *
   * Signature intentionally lax for the same reason as
   * {@link geojson2mapml}.
   */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  mapml2geojson?: (layer: Element, options?: any) => any;
}

export const M: MSingleton = {
  implementation: 'maplibre',
  options: {
    locale: cloneLocale(defaultLocale),
    localeEn,
    localeFr,
    // MapML.js parity: `src/mapml/DefaultMapOptions.js` sets these to
    // `'pcrs'` and `'gcrs'` respectively. The context-menu Copy items
    // read the live value from `M.options` at click time so pages that
    // mutate these before opening the menu see the effect immediately.
    defaultExtCoor: 'pcrs',
    defaultLocCoor: 'gcrs',
    // MapML.js parity: `src/mapml/DefaultMapOptions.js#announceMovement`.
    // Off by default; authors opt in via `<map-options>` in `<head>`
    // (parsed by `applyMapOptionsOverride` at module load) or by
    // writing `M.options.announceMovement = true` before mounting a
    // `<mapml-viewer>`.
    announceMovement: false,
    // MapML.js parity: `src/mapml/DefaultMapOptions.js#announceScale`.
    announceScale: { metric: true, imperial: false },
    // Tri-state feature-index overlay preference; no preference by
    // default. Legacy boolean `<map-options>` values are migrated in
    // `applyMapOptionsOverride`.
    featureIndexOverlayOption: undefined
  }
};

/**
 * MapML.js-parity runtime override: if `<head>` contains a
 * `<map-options>` element with JSON in its `innerHTML`, merge its
 * top-level fields into {@link M.options} — mirrors
 * `Object.assign(M.options, JSON.parse(mapOptions.innerHTML))` in
 * `MapML.js/src/mapml/GlobalM.js`.
 *
 * Authors (or mapml-extension, for the user's language) use this to
 * supply a language other than English and French (e.g. Ukrainian for
 * `<mapml-viewer lang="browser-language">`). Its `locale` is laid over
 * English: a message it lacks keeps its English one.
 *
 * Called once from this module's top-level so pages that place
 * `<map-options>` in `<head>` before the MapML script tag get the
 * expected pre-connect behaviour.
 */
export function applyMapOptionsOverride(): void {
  if (typeof document === 'undefined') return;
  const el = document.head?.querySelector('map-options');
  if (!el) return;
  const raw = el.innerHTML.trim();
  if (!raw) return;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (err) {
    console.warn('MapML: <map-options> in <head> is not valid JSON; ignored.', err);
    return;
  }
  if (parsed === null || typeof parsed !== 'object') return;
  // Object.assign at the top level, matching MapML.js. Only `locale` is
  // consumed today, but future MapML.js-parity fields (e.g. defaultCS)
  // will land the same way.
  const options = parsed as Partial<MOptions>;
  // A message the page's locale lacks keeps its English one, but not its
  // language: the locale's is its own `lang`, if it has one.
  if (options.locale) options.locale = { ...cloneLocale(localeEn), ...options.locale };
  Object.assign(M.options, options);
  // Migrate the legacy boolean `featureIndexOverlayOption` (MapML.js) to
  // the tri-state model: `true` → 'on', `false` → undefined (no
  // preference, so it doesn't suppress an author `featureindex`
  // attribute). Anything other than 'on' / 'off' normalises to undefined.
  const fio = (M.options as { featureIndexOverlayOption?: unknown })
    .featureIndexOverlayOption;
  if (fio === true) M.options.featureIndexOverlayOption = 'on';
  else if (fio !== 'on' && fio !== 'off')
    M.options.featureIndexOverlayOption = undefined;
}

/**
 * Resolve a viewer's active `Locale` using MapML.js's `_setLocale`
 * semantics: match the element against `:lang(fr)` then `:lang(en)`,
 * and fall back to `M.options.locale` (English, or a
 * `<map-options>`-injected locale) when neither matches.
 *
 * `:lang()` matching automatically respects the ancestor `lang`
 * attribute chain, so `<html lang="fr"> ... <mapml-viewer>` picks
 * French even without a `lang` on the viewer itself. `<mapml-viewer
 * lang="browser-language">` intentionally doesn't match any bundled
 * `:lang()`, so it falls through to `M.options.locale` — the same
 * escape hatch MapML.js uses.
 */
export function getViewerLocale(viewer: Element): Locale {
  for (const [tag, bundle] of Object.entries(BUNDLED_LOCALES)) {
    try {
      if (viewer.matches(`:lang(${tag})`)) return bundle;
    } catch {
      // JSDOM / very old browsers may throw on unknown selectors; fall through.
    }
  }
  return M.options.locale;
}

// Attach `M` to `window` for author / test / debug convenience — matches
// MapML.js where `window.M = M`. Guarded so this module is safe to
// import in Node (build tools, unit tests).
if (typeof window !== 'undefined') {
  (window as unknown as { M?: MSingleton }).M = M;
}

// Apply any pre-existing `<map-options>` runtime override. Must run
// once at module load so viewers connected on `DOMContentLoaded` see
// the overridden `M.options.locale`.
applyMapOptionsOverride();

