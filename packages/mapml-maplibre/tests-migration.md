# MapML.js → MapML-MapLibre — Test triage

Living checklist of the 134 Playwright test files under
[`../MapML.js/test/`](../MapML.js/test/), bucketed by relevance to the
MapLibre port and tracked as they're addressed.

## Status correction (2026-08)

Several rows previously marked `DEFER`/`pending` had in fact shipped;
they've been flipped to `PORT`/`done` (debug overlay, `<map-feature>`
interactivity / rendering / extent, `<map-span>`, popup tab navigation,
keyboard-shortcuts attribution dialog, `<map-tile>`, templated-MapML
tile layers, static attribute, programmatic `viewer.locate()`).

**Actually-remaining feature work** (everything else is either done,
SKIP, or a documented polish gap):

1. **Feature-index a11y overlay** — *done.* Shipped as a control
   (bullhorn icon, top-right, after the ViewControl) gated by the
   `featureindex` `controlslist` token. See `core/featureIndexOverlay*`
   rows.
2. **Step layers** — *skip (out of scope for v1).* `featureStep` /
   `imageStep` / `tileStep` multi-zoom-level scaling. See
   `layers/step/*` rows.
3. **Touch-device layer-control expand** — status *unverified*; not yet
   tested on a real touch device.

(Programmatic `viewer.locate()` — item 3 in the old list — is now done.)

## Buckets

| Bucket | Meaning |
|---|---|
| **DONE** | Behaviour already covered by [tests/smoke.spec.ts](tests/smoke.spec.ts). |
| **PORT** | Relevant; rewrite for the MapLibre codebase as the matching feature lands. These are the TDD-target list. |
| **DEFER** | Relevant but behind a feature area not yet scheduled (context menu, search, drag/drop, i18n, debug, fullscreen integration, popup tab nav, feature index overlay, paste API). |
| **SKIP** | Out of scope for v1 of the port (web-map element, matchMedia, snapshot rendering that's Leaflet-shape specific). |

Status column values: `pending`, `in progress`, `done`, `n/a`. Notes column
records the v1 disposition or any nuance.

When a row moves to `done`, link the relevant test in `tests/` from the
**Target** column.

---

## test/utils/ + test/projections/ (4 files)

Per user decision **not migrating `*.spec.js`** — these are Jest unit
tests of pure-math utilities that the user found impractical to maintain.
Functionality is re-tested through the e2e Playwright suite instead.

| Source | Bucket | Status | Notes |
|---|---|---|---|
| utils/util.spec.js | SKIP | n/a | Per user direction. |
| utils/options.spec.js | SKIP | n/a | Per user direction. |
| utils/boundsUtils.spec.js | SKIP | n/a | Per user direction. |
| projections/tcrs.spec.js | SKIP | n/a | Per user direction. |

---

## test/e2e/api/ — DOM API (12 files)

The public custom-element API surface — element creation, attribute
toggling, event firing. Highest-value port target after we have feature
parity for the underlying behaviour.

| Source | Bucket | Status | Target | Notes |
|---|---|---|---|---|
| api/domApi-HTMLLayerElement.test.js | SKIP | n/a | | `<layer->` is the legacy alias; we ship `<map-layer>` only. |
| api/domApi-mapml-viewer.test.js | PORT | partially done | [tests/controls-list.spec.ts](tests/controls-list.spec.ts) | 18 tests covering createElement, attach/detach, controls attr toggle, controlslist. The `controlslist` / `controlsList` DOMTokenList slice (add/remove/replace/toggle/supports + attribute reflection + `controls` toggle round-trip) is now covered end-to-end; the createElement / attach-detach / matchMedia rows remain. |
| api/domApi-web-map.test.js | SKIP | n/a | | `<web-map>` element not shipped. |
| api/events/map-change-event.test.js | PORT | done | [tests/map-change-event.spec.ts](tests/map-change-event.spec.ts) | `map-change` fires on `<map-layer>` / `<map-extent>` **only** from user-driven layer-control checkbox toggles (mouse click or keyboard Space via the native `change` event). Programmatic `.checked = …` writes and `setAttribute` / `removeAttribute('checked')` calls do NOT fire, matching MapML.js's `createLayerControlForLayer.js#changeCheck` / `createLayerControlForExtent.js#changeCheck` contract. Dispatch lives in the checkbox `change` handler in [src/elements/map-layer.ts](src/elements/map-layer.ts) + [src/elements/map-extent.ts](src/elements/map-extent.ts), not in the `checked` setter or `attributeChangedCallback`, so authors have a UI-only signal distinct from any layer-state mutation. |
| api/events/map-projectionchange.test.js | PORT | done | mapml-test `test/e2e/api/events/map-projectionchange.test.js` | Live projection switching (TODO.md Phase 6): setting `projection` redraws the map in the new CRS, re-attaches the layers and dispatches `map-projectionchange` once each extent's `disabled` has settled. Tested in the cross-port suite. |
| api/locateApi.test.js | PORT | done | mapml-test `test/e2e/api/locateApi.test.js` | Programmatic `viewer.locate(options)` shipped in [src/elements/mapml-viewer.ts](src/elements/mapml-viewer.ts). MapLibre has no `map.locate`, so it calls `navigator.geolocation.getCurrentPosition` and dispatches `maplocationfound` (`detail: { latlng, accuracy }`) / `locationerror` (`detail: { error }`), recentring on the fix when `setView` (default true; `zoomTo` alias honoured). Tested in the cross-port suite, as is the geolocate button (mapml-test `test/e2e/mapml-viewer/locateButton.test.js`). |
| api/matchMedia/combined-matchMedia.test.js | PORT | partially done | [tests/match-media.spec.ts](tests/match-media.spec.ts) | `<mapml-viewer>` half ported as `viewer.matchMedia — compound queries` (projection + zoom + bbox + prefers-color-scheme in one query). The `<web-map>` half is n/a. The projection-flip half runs in the mapml-test cross-port suite (`test/e2e/api/matchMedia/combined-matchMedia.test.js`), since live projection switching landed (TODO.md Phase 6). |
| api/matchMedia/map-bounding-box.test.js | PORT | done | [tests/match-media.spec.ts](tests/match-media.spec.ts) | Bbox-overlap query re-evaluates on pan; `matches` flips from true \u2192 false when the view drifts away and back \u2192 true on return. |
| api/matchMedia/map-projection.test.js | PORT | done | mapml-test `test/e2e/api/matchMedia/map-projection.test.js` | The `(map-projection: …)` matcher follows a live projection switch (TODO.md Phase 6). Tested in the cross-port suite. |
| api/matchMedia/map-zoom.test.js | PORT | done | [tests/match-media.spec.ts](tests/match-media.spec.ts) | Current zoom is exposed via `(map-zoom: N)` and range operators; a change listener fires on `viewer.zoomTo(...)`. |
| api/matchMedia/prefers-color-scheme.test.js | PORT | done | [tests/match-media.spec.ts](tests/match-media.spec.ts) | Light + dark + change-on-flip covered via `page.emulateMedia({ colorScheme })`. |
| api/matchMedia/prefers-lang.test.js | PORT | done | [tests/match-media.spec.ts](tests/match-media.spec.ts) | Two contexts (`en-CA` / `fr-CA`) drive the primary-subtag check via `chromium.launch()` + `browser.newContext({ locale })`. |

---

## test/e2e/core/ — cross-cutting behaviour (41 files)

| Source | Bucket | Status | Target | Notes |
|---|---|---|---|---|
| core/ArrowKeyNavContextMenu.test.js | PORT | done | [tests/context-menu.spec.ts](tests/context-menu.spec.ts), [tests/layer-context-menu.spec.ts](tests/layer-context-menu.spec.ts) | All 5 upstream tests covered. Map menu: 3 new tests in `context-menu.spec.ts` \u2014 (a) `ArrowDown`/`ArrowUp` cycle through enabled items on a mouse-opened menu with wrap (upstream test 3), (b) full `ArrowDown`/`ArrowUp` cycle after two history pushes visits every enabled item in order (upstream test 5), (c) `ArrowRight` on the Copy item opens the submenu with focus on Map, `ArrowDown` wraps `Map \u2192 Extent \u2192 Location \u2192 Map`, `ArrowLeft` closes returning focus to the Copy parent (upstream test 4). Layer + extent menus: 2 new tests in `layer-context-menu.spec.ts` \u2014 layer menu wraps between `Zoom To Layer` and `Copy Layer` (`ArrowDown`/`ArrowUp`/`Tab`/`Shift+Tab`; upstream test 1); extent menu wraps between `Zoom To Sub-layer` and `Copy Sub-layer` and closes on `Escape` (upstream test 2). Source fixes that landed: (i) new `NAV_KEY_CODES` route in [src/controls/ContextMenu.ts](src/controls/ContextMenu.ts) \u2014 `#handleDocumentKeyDown` now forwards arrow / Tab / Home / End / Enter / Space to `#onMenuKeyDown` (or `#onCopySubmenuKeyDown` when the submenu is up) whenever the menu is visible, matching MapML.js's `_mapMenuVisible`-gated document-level handler; the composedPath guard is lifted while the menu is open so mouse-opened menus (canvas keeps focus) still route arrow keys; new public `ContextMenu.isOpen` getter; (ii) `MapmlViewer.#onCanvasKeyDown` short-circuits when `#contextMenu?.isOpen` so the canvas pan / query handler stops swallowing arrow keys while the menu is up. Divergences from upstream numbers: our `toggle-debug` item is permanently disabled (debug mode is a DEFER feature), so a fresh-history cycle visits 5 enabled items and a seeded-history cycle visits 8, both one fewer than upstream. The wrap-around invariant is the same. |
| core/announceMovement.test.js | PORT | done | [tests/announce-movement.spec.ts](tests/announce-movement.spec.ts) | Opt-in screen-reader movement announcements. Source: new `M.options.announceMovement: boolean` (default `false`) in [src/i18n/locale.ts](src/i18n/locale.ts); [src/elements/mapml-viewer.ts](src/elements/mapml-viewer.ts) gains `#installAnnounceMovement` / `#uninstallAnnounceMovement` (creates a visually-hidden `<output class="mapml-screen-reader-output" role="status" aria-live="polite" aria-atomic="true">` `insertBefore`'d as the first child of the shadow root so `shadowRoot.querySelector('output')` finds it ahead of `MapmlScaleControl`'s own hidden output) plus `#announceMovement(isDuplicate)` \u2014 called from `#onMoveEnd` on every non-traversal moveend when the flag is on. Bounce-back path: compute total layer PCRS bounds via `#totalLayerPcrsBounds` (union of `<map-layer>.extent` \u2192 `PcrsBounds`), compare with `#currentViewPcrsBounds` (map view PCRS from `map.getBounds()` \u2192 `gcrsCornersToPcrsBounds`); when the view falls outside or the current zoom exits [min, max], `back()` + trim tail + announce `amWestBound` / `amEastBound` / `amNorthBound` / `amSouthBound` / `amZoomedOut` based on center + zoom deltas between the popped and restored history entries (matches MapML.js's `AnnounceMovement.announceBounds` dispatch ordering). In-bounds announcement is `"{amZoom} N"` with an `amMinZoom` / `amMaxZoom` prefix when the current zoom just entered the boundary (relative to the previous history entry; matches MapML.js's `mapZoom !== prevZoom` gate). Locale keys `amZoom` / `amMinZoom` / `amMaxZoom` / `amZoomedOut` / `amDraggedOut` / `amEastBound` / `amWestBound` / `amNorthBound` / `amSouthBound` promoted from JSON-only to `Locale` interface + `LOCALE_KEYS`. New `.mapml-screen-reader-output` CSS rule in [src/controls/layerControl.css.ts](src/controls/layerControl.css.ts) mirrors the existing scale-control clip-path visually-hidden shape. Also fixed a latent bug: `#findViewerZoomMeta` now reads `getAttribute('content')` instead of `MapMeta.content` so the getter tolerates unupgraded `<map-meta>` children (custom-element upgrade order is not guaranteed \u2014 `mapml-viewer` upgrades before `map-meta` under our `customElements.define` order in [src/index.ts](src/index.ts)). Fixture: [demo/announce-movement.html](demo/announce-movement.html) (UK-shaped `<map-meta name="extent">` inside an OSMTILE `<map-layer>` so a single Shift+ArrowLeft pans out of west bounds). 7 tests: output ARIA shape, regular pan / zoom-in announcement, amMinZoom prefix on reaching min, tolerant follow-up-Minus behaviour (moveend either fires as `isDuplicate` with plain "zoom level 0" or is suppressed by MapLibre \u2014 both are acceptable), amWestBound + bounce-back on Shift+ArrowLeft, and amZoomedOut on programmatic `jumpTo` to a zoom+center that leaves the layer bounds. `<web-map>` half of the upstream file is SKIP (element not shipped); `amDraggedOut` (mouse-drag out of bounds) not covered \u2014 not exercised by upstream test either. Focus-time aria-roledescription (upstream's `focusAnnouncement`) deferred; not exercised by upstream test. |
| core/axisInferring.test.js | PORT | done | [tests/extent-derivation.spec.ts](tests/extent-derivation.spec.ts) | Upstream is a CBMTILE fixture with 4 `<map-layer>`s (TILEMATRIX / TCRS / PCRS / GCRS) each carrying an Arizona `<map-feature>`; ported behaviourally to OSMTILE via 4 new tests in `extent-derivation.spec.ts` (in-page `build(page, viewerHtml)` fixtures, no new demo HTML). TILEMATRIX + TCRS tests pin axis inference from `<map-meta name="extent">` (`top-left-column`/`top-left-row` and `top-left-x`/`top-left-y`) with the correct per-zoom `tilematrix[z]` / `tcrs[z]` slots. PCRS + GCRS tests pin the "meta wins for the top-left it declares, `<map-feature>` bbox contributes to the bottom-right" union semantic. Envelope shape (`topLeft.pcrs.horizontal`, `topLeft.gcrs.vertical`, `topLeft.tilematrix[z]`, `topLeft.tcrs[z]`) matches MapML.js field-for-field. **Source fix that landed alongside**: `<map-layer>.extent` in [src/elements/map-layer.ts](src/elements/map-layer.ts) now *seeds* pcrs/zoom from the layer's own `<map-meta name="extent">` / `<map-meta name="zoom">` **before** unioning `<map-extent>` and `<map-feature>` bounds, matching MapML.js's `MapLayer._calculateBounds` which starts from `Util.getBoundsFromMeta(...)` then calls `bnds.extend(...)` for each `<map-extent>` and each `MapFeatureLayer`. Previously meta was only a fallback when no extents/features existed, so a `<map-feature>` on a meta-only layer erased the meta contribution — the PCRS + GCRS tests caught this and drove the fix. Literal CBMTILE port of the upstream fixture is SKIP-equivalent for v1: MapLibre GL JS is Web-Mercator-only and cannot render CBMTILE / APSTILE / WGS84 without upstream MapLibre changes (proj4 alone does not unblock this — the upstream MapLibre renderer itself is single-projection). |
| core/debugMode.test.js | PORT | done | [tests/context-menu.spec.ts](tests/context-menu.spec.ts) | Debug overlay shipped ([src/controls/DebugOverlay.ts](src/controls/DebugOverlay.ts) + [src/controls/debugOverlay.css.ts](src/controls/debugOverlay.css.ts)), toggled via `viewer.toggleDebug()` and the context menu's Toggle Debug item (D shortcut). |
| core/drag.test.js | PORT | done | mapml-test `test/e2e/core/drag.test.js` | Dragging a layer in the layer control re-orders the `<map-layer>`s and the drawing order (judged by the map's pixels), also after unchecking and re-checking the moved layer (Maps4HTML/MapML.js#955); dropping it outside the control changes nothing; dropping the URL of a page that isn't MapML on the map leaves no layer. In CBMTILE and OSMTILE, on `<map is="web-map">` as upstream. Fixed alongside: the layer and extent drag handlers were installed only when `viewer.shadowRoot` existed, which `<map is="web-map">` never has, so nothing in its layer control could be dragged (now `viewer.renderRoot`); a dropped or pasted URL whose content isn't a MapML layer left a broken layer behind (now removed when its `whenReady()` rejects, as MapML.js does). Moving a `<map-layer src>` in the layer control doesn't reload it (the `data-moving` guard), added from tests/layer-reorder.spec.ts, which was then deleted. |
| core/dragDrop.test.js | PORT | done | mapml-test `test/e2e/core/dragDrop.test.js` | Dropping a MapML URL, GeoJSON, `<map-layer>` markup or invalid text on the viewer (the shapes `pasteToViewer` routes, shared with Ctrl+V and the context menu's Paste), in CBMTILE and OSMTILE; dragover is cancelled so a real drop reaches the viewer. |
| core/dragDropMap.test.js | PORT | done | mapml-test `test/e2e/core/dragDropMap.test.js` | `dragDrop.test.js` on `<map is="web-map">`. |
| core/featureIndexOverlayFocus.test.js | DEFER | pending | | Feature index a11y overlay — NOT yet shipped. Planned as a MapML-MapLibre control (bullhorn icon, top-right after the ViewControl) gated by a new `featureindex` `controlslist` token. Distinct from the already-shipped [FeatureFocusIndex](src/renderer/FeatureFocusIndex.ts) (arrow-key focus proxies). |
| core/featureIndexOverlayResults.test.js | DEFER | pending | | as above — the results-list half of the planned `featureindex` overlay control. |
| core/featureLinks.test.js | DEFER | pending | | `<map-a>` link handling. |
| core/featureNavigation.test.js | PORT | done | mapml-test `test/e2e/core/featureNavigation.test.js` | Tab onto the nearest feature, arrow keys through the rest in distance order with wrap-around, fetched (`<map-layer src>` and `<map-link rel="features">`) features alike, the caption tooltip on keyboard focus, and Shift+Tab out / Tab back in landing on the nearest feature again. Tested in the cross-port suite, in CBMTILE and OSMTILE. |
| core/focusControls.test.js | PORT | done | mapml-test `test/e2e/core/focusControls.test.js` | The `>|` (Focus controls) popup button closes the popup and focuses the zoom-in control, for a `<map-link rel="query">` response's popup and an inline feature's popup alike. Tested in the cross-port suite, in CBMTILE and OSMTILE. |
| core/fullscreenControl.test.js | PORT | done | mapml-test `test/e2e/core/fullscreenControl.test.js` | The fullscreen button makes its own viewer the fullscreen element and a second click exits; with two viewers, the second's button takes the second fullscreen and the first's is covered and can't steal it; the button's title and the context menu item's label follow the state; the menu item (Shift+F10, F) enters and exits. Tested in the cross-port suite, with real fullscreen, for `<mapml-viewer>` and `<map is="web-map">`, in CBMTILE and OSMTILE. |
| core/history.test.js | DONE | done | [tests/smoke.spec.ts](tests/smoke.spec.ts), [tests/context-menu.spec.ts](tests/context-menu.spec.ts) | All five upstream slices covered: initial-disabled / enabled-after-jump, reload click rewinds, `back()`/`forward()` navigate the ring, no-op moveend dedup, and context-menu integration (menu Back/Forward/Reload items and the ReloadButton toggle in lockstep off `mapml:historychanged`). |
| core/kbdAttribution.test.js | PORT | done | | Keyboard-shortcuts `<dialog class="shortcuts-dialog">` shipped in [src/controls/MapmlAttributionControl.ts](src/controls/MapmlAttributionControl.ts) (opener button in the attribution popover, `kbdShortcuts` / `kbdMovement` / `kbd*` locale keys wired through [src/i18n/locale.ts](src/i18n/locale.ts)). |
| core/layerAttributes.test.js | PORT | done | mapml-test `test/e2e/core/layerAttributes.test.js`, [tests/disabled-layers.spec.ts](tests/disabled-layers.spec.ts) | 7 upstream tests. `checked` add/remove reflection on the layer-control checkbox is covered indirectly by [tests/map-change-event.spec.ts](tests/map-change-event.spec.ts) (which asserts the same set/remove pathway). Layer/extent `opacity` setter → slider `value` + drawing covered in mapml-test `test/e2e/layers/layerOpacityAttribute.test.js` and `test/e2e/layers/multipleExtentsOpacity.test.js`. Two remaining upstream tests newly ported to `smoke.spec.ts`: (a) "Control panel hidden when no layers/all layers hidden" + its "unhidden when at least one layer is unhidden" companion — a single describe pinning both directions of `LayerControl.#rebuild`'s `hidden` attribute on the outer `.mapml-layer-control` container when the only `<map-layer>` toggles its `hidden` attribute; (b) "Setting disabled, attribute reset on update/move" — author writes to `<map-layer disabled>` snap back to unset on the next microtask via `attributeChangedCallback` → `validateDisabled` (matches upstream MapML.js's `_validateDisabled` guard). Extent-side analogue already covered in `disabled-layers.spec.ts` ("author-set disabled attribute is overwritten by validation"). |
| core/layerContextMenu.test.js | PORT | done | [tests/layer-context-menu.spec.ts](tests/layer-context-menu.spec.ts) | All 9 upstream tests covered. Covered: right-click shows layer menu, right-click on extent shows extent menu (precedence over layer), Z shortcut zooms to layer/extent, L shortcut copies outerHTML to clipboard (inline layer + `<map-layer src="…">` remote layer — the latter serialises to the minimal host tag pair because shadow-root grafted children are excluded from `outerHTML`, matching upstream's `<map-layer src="…" label="…"></map-layer>` result; uses [demo/remote-layer.html](demo/remote-layer.html) as fixture and rides on Slice B remote-content support), Escape closes, mouse-click parity with keyboard, right-click outside is a no-op. Per-extent Zoom-To fidelity from `<map-input>`-declared bounds now covered too — a "London" sub-extent under the UK layer in [demo/layer-context-menu.html](demo/layer-context-menu.html) declares its own tight GCRS bbox via `<map-input axis="longitude"|"latitude">` min/max plus a `<map-meta name="zoom" content="min=2,max=12">` to lift the parent-layer zoom ceiling, and the new test asserts Z on the London extent lands at a strictly higher zoom (natural fit ~5.94–8) centred on London (-2.5, 52.5) — impossible under the layer-meta fallback path. The sibling "extent menu Z falls back to the owning layer's `<map-meta name="extent">` when the extent's own `<map-input>`s are unbounded" test pins the fallback code path via the Australia extent (which contributes no input-declared bounds). Fixture side-note: the UK OSM extent now duplicates the UK layer's GCRS bbox as `<map-input>` bounds so `MapLayer.extent`'s union stays whole-UK when the sibling London extent contributes its own tighter bounds — matches MapML.js's `_calculateBounds` union semantics without narrowing the layer to its tightest child. |
| core/layerContextMenuKeyboard.test.js | PORT | done | [tests/layer-context-menu.spec.ts](tests/layer-context-menu.spec.ts) | 4 upstream tests: with focus inside a layer fieldset (upstream tab-walks the Leaflet `<a>` control chain to reach the checkbox), `Shift+F10` opens the layer context menu, then `Enter` / `Space` activates the currently focused item and `Tab` / `Shift+Tab` cycle before activation. New `layer menu \u2014 Shift+F10 keyboard open + Enter/Space activation` describe block in `layer-context-menu.spec.ts` pins all four legs: (1) Shift+F10 opens with `zoom-to-layer` focused, Enter activates \u2192 map fitBounds to the Australia layer bbox; (2) Shift+F10 + ArrowDown + Space activates `copy-layer` \u2192 clipboard contains the layer's outerHTML; (3) Shift+F10 + Tab + Enter activates Copy Layer; (4) Shift+F10 + Shift+Tab + Enter activates Copy Layer (two-item menu wraps upward). The port focuses the layer-control checkbox directly via evaluate (`fieldset.mapml-layer-item input.leaflet-control-layers-selector`) instead of tab-walking the MapLibre-specific control chain \u2014 the chain itself is covered by [tests/controls-list.spec.ts](tests/controls-list.spec.ts). Source already ships the behaviour: [src/controls/LayerContextMenu.ts](src/controls/LayerContextMenu.ts) `#openFromKeyboard` handles `Shift+F10` / `ContextMenu` when focus is inside a `fieldset.mapml-layer-item` (or nested `.mapml-layer-extent`, with extent taking precedence), and the document keydown handler treats `Enter` + `' '` identically as `#activeItems[#activeIndex]?.el.click()`. |
| core/linkTypes.test.js | PORT | done | mapml-test `test/e2e/core/linkTypes.test.js` | `_self` / `_blank` / `_top` / `_parent` target handling for `<map-a>`, covered alongside the `<map-a>` element port. |
| core/mapContextMenu.test.js | PORT | done | [tests/context-menu.spec.ts](tests/context-menu.spec.ts) | 21 upstream tests. Covered by our map-menu tests: open/close, labels, disabled-state, Back/Forward/Reload items, Toggle Controls, Shift+F10 / ContextMenu key toggle, fullscreen label flip + fullscreen target, Copy submenu (Map / Extent / Location + PCRS/GCRS CS switch), Paste of `<map-layer>` / `<map-feature>` / GeoJSON Feature / GeoJSON FeatureCollection / absolute URL (JSON content-type routed through `geojson2mapml`, non-JSON falls back to `<map-layer src>`), View Source (snapshotted at connect time), plus the paste-then-not-disabled regression. |
| core/mapContextMenuKeyboard.test.js | PORT | done | [tests/context-menu.spec.ts](tests/context-menu.spec.ts) | Menu keyboard-nav: `C` opens Copy submenu with focus on first item, `ArrowLeft` returns to Copy parent, single-letter shortcuts (P / F / T / C) work whenever the menu is visible (matches MapML.js's `_mapMenuVisible` gate), arrow-key + Tab cycling covered by the `core/ArrowKeyNavContextMenu.test.js` port. |
| core/mapElement.test.js | PORT | done (viewer equivalent; web-map not ported) | mapml-test `test/e2e/core/mapElement.test.js`, [tests/extent-derivation.spec.ts](tests/extent-derivation.spec.ts) | "Default projection OSMTILE" + reload-to-initial + attribution role/aria-label covered. `<mapml-viewer>.extent` exposes the multi-CRS envelope (`topLeft`/`bottomRight` × `pcrs`/`gcrs`/`tcrs[]`/`tilematrix[]`, `zoom.minZoom`/`maxZoom`, `projection`) matching MapML.js. Not porting the remainder: `mapElement.test.js` targets the legacy `<map is="web-map">` element, which this project does not implement; the equivalent behaviour (including the initial `lat`/`lon`/`zoom` view) is already covered against `<mapml-viewer>` in the specs above. |
| core/mapFeature.test.js | PORT | done | mapml-test `test/e2e/core/mapFeature.test.js`, `core/featureNavigation.test.js`, `core/popupTabNavigation.test.js` | `<map-feature>` interactivity shipped: hover caption popup, click → `<map-properties>` content popup (caption + properties table + zoom-to-here link, `role="dialog"`), keyboard focus + arrow-nav, `>|` focus-controls button. |
| core/mapSpan.test.js | PORT | done | | `<map-span>` is a class-annotation wrapper (as in MapML.js — not a standalone element). Handled in feature parsing: [src/core/feature.ts](src/core/feature.ts) unwraps `<map-span>` and turns `<map-span class="…">` boundary runs into `className` segments; [src/core/mapml2geojson.ts](src/core/mapml2geojson.ts) unwraps it too. |
| core/metaDefault.test.js | PORT | done | [tests/smoke.spec.ts](tests/smoke.spec.ts), [tests/extent-derivation.spec.ts](tests/extent-derivation.spec.ts), [src/core/mapMeta.test.ts](src/core/mapMeta.test.ts) | `<map-meta>` element + CS-neutral `parseExtentMeta` (dispatches on axis via `axisToCS` and returns PCRS regardless of author-written GCRS / PCRS / TCRS / TILEMATRIX flavour) + zoom parser landed. Viewer applies viewer-level `<map-meta name="extent">` as initial view via `fitBounds`, viewer-level `<map-meta name="zoom">` sets renderer min/max zoom, and `<map-layer>.extent`/`.zoomMeta` are author-readable (with layer-level zoom forwarded to the raster source). `<map-extent>.extent` / `<map-layer>.extent` / `<mapml-viewer>.extent` derive simple-shape `{ bounds, zoom }` from `<map-input>` min/max (GCRS + PCRS + TILEMATRIX at OSMTILE) with the MapML.js fallback chain (extent meta → layer meta → input for zoom). |
| core/mismatchedLayerWithMap.test.js | DEFER | pending | | Both cases involve CBMTILE, which the viewer now draws (projections plan, TODO.md Phases 3–5): portable, not yet ported. Belongs in the mapml-test cross-port suite. |
| core/missingMetaParameters.test.js | PORT | partially done | [tests/smoke.spec.ts](tests/smoke.spec.ts) | "Explicit lat/lon/zoom wins over `<map-meta>`" + "PCRS-flavoured meta ignored with warning" covered. Layer-level fallback (min/maxNativeZoom inference) deferred. |
| core/popupTabNavigation.test.js | PORT | done | mapml-test `test/e2e/core/popupTabNavigation.test.js` | Popup/feature focus order shipped: Tab / Shift+Tab boundary handling and Escape (also in a popup the pointer opened) are covered there. |
| core/projectionChange.test.js | DEFER | pending | | Portable since live projection switching landed (TODO.md Phase 6). Belongs in the mapml-test cross-port suite. |
| core/projectionDefault.test.js | DONE | done | mapml-test `test/e2e/core/projectionDefault.test.js` | "Viewer defaults to OSMTILE" + "layer renders" effectively covered by our smoke tests. |
| core/reticle.test.js | PORT | covered | mapml-test `test/e2e/core/reticle.test.js` | Crosshair reticle + keyboard-triggered query at map centre (Space / Enter), and the edge cases this port added (mouse press, blur, parent-layer un-check, Space with no queryable layer, no page scroll), are covered there on every implementation. See [.github/BEHAVIOURS.md](.github/BEHAVIOURS.md) Q.28.1\u2013Q.28.10 for the behavioural contract. |
| core/scroll.test.js | PORT | done | [tests/scroll.spec.ts](tests/scroll.spec.ts) | ArrowRight over the focused map + wheel over the canvas both leave `window.scrollX`/`scrollY` at 0 (upstream parity + MapLibre's stock `preventDefault` on wheel). Includes a spacer-element control case proving the page is scrollable so the zero-scroll assertions aren't vacuous. |
| core/searchCustomHandler.test.js | PORT | done | [tests/search-control.spec.ts](tests/search-control.spec.ts) | Phase 5 — `mapsuggestions` + `mapsearch` events with `preventDefault` + `setResults` author override; event listeners without `preventDefault` fall through to the default renderer. |
| core/searchDefault.test.js | PORT | done | [tests/search-control.spec.ts](tests/search-control.spec.ts) | Phase 2 — button appears on `controlslist="search"`, panel open/close, Enter → GeoJSON search → navigate + render, point-only fallback zoom, click a result re-issues, no-op when no checked layer advertises `rel="search"`. |
| core/searchDisabled.test.js | PORT | done | [tests/search-control.spec.ts](tests/search-control.spec.ts) | Phase 4 — aria-disabled observer flips the button when the last `rel="search"` layer is unchecked / removed, re-enables on re-check / add, auto-closes an open panel when the observer flips disabled. |
| core/searchI18n.test.js | PORT | done | [tests/search-control.spec.ts](tests/search-control.spec.ts) | Phase 6 — button title + input placeholder + close-button title come from `viewer.locale` (en / fr / uk). |
| core/searchMultiLayer.test.js | PORT | done | [tests/search-control.spec.ts](tests/search-control.spec.ts) | Phase 6 — two checked layers each advertising `rel="search"` both contribute; results are merged in DOM order. |
| core/styleParsing.test.js | PORT | done | [tests/map-style.spec.ts](tests/map-style.spec.ts), [tests/map-link-stylesheet.spec.ts](tests/map-link-stylesheet.spec.ts) (its dev-server fetch only); mapml-test `test/e2e/elements/map-link/map-link-style.test.js`, `map-link-stylesheet.test.js`, `layers/mixedLayer-zindex-rendering.test.js` | `<map-style>` and `<map-link rel="style">` — alternate stylesheet radio group + author-facing labelled details block, self-style initially checked, clicking an alternate rewrites src and fires `changestyle`, single-style docs collapse the details block, mirrored `<style>` in the viewer shadow root reflects DOM order, sibling tile links' order in mapml-test mixedLayer-zindex-rendering. |
| core/tms.test.js | PORT | done | [tests/raster-tiles.spec.ts](tests/raster-tiles.spec.ts) | TMS scheme tile ordering. `tms` attribute inverts the y row at the URL level: (a) the pre-existing z=3 asymmetric-viewport test proves the row is actually flipped (the raw XYZ and TMS URL sets differ, and their canonical-row-set match reconciles under `y' = (2^z - 1) - y`); (b) the new zoom-1 world-covering test asserts the exact four TMS tile URLs `1/0/0, 1/0/1, 1/1/0, 1/1/1` are requested — the URL-space equivalent of upstream's DOM tile-group paint-order assertion (`1/0/1, 1/0/0, 1/1/1, 1/1/0`). Uses map zoom 0 because MapLibre offsets requested tile zoom by +log2(512/tileSize) for 256px raster sources; upstream's Leaflet fixture has no such offset. Renderer supports `scheme: 'tms'` in [src/renderer/MapLibreLayers.ts](src/renderer/MapLibreLayers.ts). |
| core/touchDevice.test.js | PARTIAL | partially done | [tests/context-menu.spec.ts](tests/context-menu.spec.ts) | Two touch concerns share this upstream file. **(1) Long-press → map context menu — DONE.** MapLibre only fires its `contextmenu` map event from a native DOM `contextmenu`, which the browser suppresses on the canvas during touch gestures, so [src/controls/ContextMenu.ts](src/controls/ContextMenu.ts) `#bindToCanvas` now detects the long-press itself (600ms single-finger press, cancelled by a >10px move or a second finger) and opens the menu at the touch point, suppressing the browser's compatibility mouse events on `touchend` so the just-opened menu isn't immediately dismissed. This mirrors the long-press the layer control already gets for free (a plain DOM element whose long-press yields a native `contextmenu`). Covered by the `ContextMenu long-press (touch)` describe (`hasTouch` context, synthetic `TouchEvent` dispatch): opens on hold, cancels on pan. **(2) Tap / long-press expands the layer control — still open.** MapML.js gets this from Leaflet's default touch handlers; not yet ported. Tracked as a gap in [TODO.md](TODO.md). |
| core/zoomChangeProjection.test.js | DEFER | pending | | Portable since live projection switching landed (TODO.md Phase 6); the zoom hand-off still needs checking. Belongs in the mapml-test cross-port suite. |

---

## test/e2e/elements/ — element-level (29 files)

| Source | Bucket | Status | Target | Notes |
|---|---|---|---|---|
| elements/layer-/layer-dash-extent.test.js | SKIP | n/a | | `<layer->` legacy alias not shipped. |
| elements/layer-/layer-dash-src.test.js | SKIP | n/a | | as above. |
| elements/map-a/map-a-inline-or-remote-templated.test.js | PORT | done | mapml-test `test/e2e/elements/map-a/*`, `core/featureLinks.test.js`; [tests/map-a.spec.ts](tests/map-a.spec.ts) (the GeoJSON link properties only) | `<map-a>` element shipped. Attribute reflection, `linkHref` / `linkTarget` / `linkType` emitted into aggregated GeoJSON properties, keyboard Enter drives pan-only navigation / `_blank` opens window / `_top` navigates top-window / non-linked feature opens properties popup / `_blank` non-html appends `<map-layer src=…>` / `_parent` replaces sibling layers / `_self` replaces the owning layer in place. |
| elements/map-extent/handleChange-bug.test.js | PORT | done | [tests/map-extent.spec.ts](tests/map-extent.spec.ts) | Remove + re-insert a `<map-layer>` via `outerHTML` no longer throws (HTML-parser upgrade order; `#extents()` now filters by `instanceof`, `notifyLayersChanged` coalesces via microtask). |
| elements/map-extent/map-extent-api.test.js | PORT | done | mapml-test `test/e2e/elements/map-extent/map-extent-api.test.js` | `zoomTo()` centres the map on the extent at the deepest zoom that shows all of it (MapML.js `Util.getMaxZoom`, ported as `renderer.getMaxZoom`), even below the extent's zoom range; `getMapEl()` / `getLayerEl()` for inline and remote extents; `getMeta(name)` walks extent-direct → layer-direct (the layer's shadow root for `<map-layer src>`), case-insensitive, only `zoom` / `extent` / `cs`. Tested in the cross-port suite, for `<mapml-viewer>` and `<map is="web-map">`, in CBMTILE and OSMTILE. |
| elements/map-extent/map-extent-checked-ordering.test.js | PORT | done | mapml-test `test/e2e/elements/map-extent/map-extent-checked-ordering.test.js` | Upstream regression from Maps4HTML/MapML.js#935: unchecking and re-checking a `<map-extent>` in the layer control keeps its place in the drawing order and in the layer control, also after re-ordering the extents by dragging them in the layer control; for a remote (`<map-layer src>`) and an inline layer. The drop of a dragged extent of a remote layer appended the extents to the `<map-layer>`'s light DOM instead of its shadow root, so they disappeared from the layer control; `applyExtentReorder` now appends to the layer's `contentRoot` (MapML.js `layerEl.src ? layerEl.shadowRoot : layerEl`). |
| elements/map-extent/map-extent-in-shadow-root.test.js | PORT | done | mapml-test `test/e2e/elements/map-extent/map-extent-in-shadow-root.test.js` | `<map-extent>.getMapEl()` / `.getLayerEl()` resolve the enclosing viewer / layer, for inline and remote extents, even when the viewer is inside another custom element's shadow root (the shadow-crossing walkers in [src/core/shadow.ts](src/core/shadow.ts) route through `ShadowRoot.host`). Tested in the cross-port suite, for `<mapml-viewer>` and `<map is="web-map">`, in CBMTILE and OSMTILE. |
| elements/map-extent/map-extent.test.js | PORT | partially done | mapml-test `test/e2e/elements/map-extent/map-extent.test.js`, [tests/map-extent.spec.ts](tests/map-extent.spec.ts) | `checked` toggles visibility (renderer + control), `hidden` unhide rebuilds the settings panel, `label` reflects to `.mapml-extent-item-name` with `units` fallback, programmatic `remove()` removes the renderer layer, dynamic append via `<template>` registers a renderer layer, `<map-link rel="tile">` outside a `<map-extent>` warns and registers nothing. Remaining (port fixtures to OSMTILE): "Undefined projection throws" (needs `whenProjectionDefined`-style API), "Empty layer's extent equals projection extent", "extent set by map-meta and/or map-inputs" — all projection-agnostic assertions upstream authored against CBMTILE. |
| elements/map-feature/feature-in-shadow-root.test.js | PORT | done | mapml-test `test/e2e/elements/map-feature/feature-in-shadow-root.test.js` | `<map-feature>.getMapEl()` / `.getLayerEl()`, as for `<map-extent>`, for inline and remote features. Tested in the cross-port suite, for `<mapml-viewer>` and `<map is="web-map">`, in CBMTILE and OSMTILE. |
| elements/map-feature/map-feature-extent.test.js | PORT | done | mapml-test `test/e2e/elements/map-feature/map-feature-extent.test.js`, [tests/extent-derivation.spec.ts](tests/extent-derivation.spec.ts) | `<map-feature>` bounds unioning shipped and feeds `<map-layer>.extent`; covered by the bounds blocks in map-feature.spec.ts + extent-derivation.spec.ts. |
| elements/map-feature/map-feature-rendering.test.js | PORT | done | mapml-test `test/e2e/elements/map-feature/map-feature-rendering.test.js`; [tests/map-feature.spec.ts](tests/map-feature.spec.ts) (the GeoJSON source and style layers) | `<map-feature>` rendering shipped (aggregated GeoJSON source + fill/line/circle sub-layers). Behaviour pinned structurally; the upstream image-snapshot baselines themselves remain a deliberate gap (see [TODO.md](TODO.md) screenshot-baseline note). |
| elements/map-input/map-input-in-shadow-root.test.js | PORT | done | mapml-test `test/e2e/elements/map-input/map-input-in-shadow-root.test.js` | `<map-input>.getMapEl()` / `.getLayerEl()` ([src/elements/map-input.ts](src/elements/map-input.ts), via {@link shadowCrossingClosestByTag}), as for `<map-extent>`, for inline and remote inputs. Tested in the cross-port suite, for `<mapml-viewer>` and `<map is="web-map">`, in CBMTILE and OSMTILE. |
| elements/map-layer/layer-extent.test.js | PORT | partially done | [tests/extent-derivation.spec.ts](tests/extent-derivation.spec.ts), mapml-test `test/e2e/elements/map-layer/layer-extent.test.js` | `<map-layer>.extent` derivation covered via child `<map-extent>` PCRS unioning + own-meta fallback + whole-projection default. Envelope shape matches MapML.js. |
| elements/map-layer/layer-src.test.js | PORT | done | [tests/remote-layer.spec.ts](tests/remote-layer.spec.ts), [tests/remote-alternate.spec.ts](tests/remote-alternate.spec.ts) | Slices B + C: `<map-layer src="…">` fetch + parse + shadow-graft + `<map-title>` label precedence + license attribution + tile install + `.extent` from shadow + fetch-failure error event + dynamic-`src` re-fetch (8 tests) plus projection alternate re-fetch + loop-abort guard + shadow-hosted `tref` base-URL resolution for tile and query links (4 tests). |
| elements/map-layer/map-layer-media.test.js | PORT | done | mapml-test `test/e2e/elements/map-layer/map-layer-media.test.js` | `<map-layer media="...">`: while the query doesn't match, the layer is `disabled`, draws nothing and isn't in the layer control; it comes back, in its own place, when the query matches again (the map's zoom, or the attribute changing or going); an empty query matches, an invalid one doesn't. In CBMTILE and OSMTILE. Fixed alongside: an inline `<map-extent>`'s tiles kept painting while the query didn't match (detaching the layer's group from `renderer.root` hides nothing; its `rendered` axis is now switched off, which cascades to every leaf). |
| elements/map-link/map-link-api.test.js | PORT | partially done | [tests/extent-derivation.spec.ts](tests/extent-derivation.spec.ts) | `<map-link>.extent` covered via 6 tests: null for tref-less / orphaned links, referenced-input subsetting, bounds cascade (extent-meta \u2192 layer-meta \u2192 whole projection), zoom cascade (extent-meta \u2192 layer-meta \u2192 referenced input min/max), full envelope shape. `<map-link>.zoomTo()` covered via 2 tests: fits the link\u2019s bbox within its declared zoom range, is a no-op for tref-less links. |
| elements/map-link/map-link-disabled.test.js | PORT | done | mapml-test `test/e2e/elements/map-link/map-link-disabled.test.js` | Tile, image, features, stylesheet and query links toggled by `disabled`, a link disabled when it connects, and the `disabled` setter reflecting to the attribute, judged by pixels, the query popup and `extent`, in OSMTILE and CBMTILE. Tested in the cross-port suite. Fixed alongside: a `disabled` link had an `extent` (now `null`, as MapML.js has no template for a link disabled since it connected, nor for a disabled query link); and a stylesheet colour MapLibre can't parse (`burgundy` in the test's restaurants.css) made MapLibre reject the whole paint expression, so no rule of the stylesheet coloured anything (now that declaration is dropped, as in CSS). A tref-less `rel="features"` link no longer draws its inline features, as MapML.js (mapml-test `elements/map-link/map-link-api.test.js`). |
| elements/map-link/map-link-in-shadow-root.test.js | PORT | done | mapml-test `test/e2e/elements/map-link/map-link-in-shadow-root.test.js` | `<map-link>.getMapEl()` / `.getLayerEl()` ([src/elements/map-link.ts](src/elements/map-link.ts), aliases of the shadow-crossing {@link MapLink.viewer} / `.parentLayer`), as for `<map-extent>`, for inline and remote links, in a `<map-extent>` or not. Tested in the cross-port suite, for `<mapml-viewer>` and `<map is="web-map">`, in CBMTILE and OSMTILE. |
| elements/map-link/map-link-media.test.js | PORT | done | mapml-test `test/e2e/elements/map-link/map-link-media.test.js` | `<map-link media="...">`: while the query doesn't match, the link (and a layer with no other link) is `disabled`, draws nothing and fetches nothing; it draws again when the query matches again (the map's zoom, or the attribute set, changed or removed); an invalid query never matches. Upstream's double-range queries (`(11 < map-zoom <= 18)`). In CBMTILE and OSMTILE. |
| elements/map-link/map-link-stylesheet-media.test.js | PORT | done | mapml-test `test/e2e/elements/map-link/map-link-stylesheet-media.test.js` | `<map-link rel="stylesheet" media="...">`: while the query doesn't match, the link is `disabled` and its stylesheet styles nothing; removing `media` or `disabled` styles again. `media` and `disabled` write the same state, so removing `disabled` styles again even while a non-matching `media` is present, until the query's result next changes. The styles follow the query as the map zooms. In CBMTILE and OSMTILE. |
| elements/map-link/map-link.test.js | PORT | partially done | mapml-test `test/e2e/elements/map-link/map-link.test.js` | "Extent bounds set by associated map-inputs min/max" partially covered (we install a layer at all). Other bounds-derivation tests pending the meta/bounds work. |
| elements/map-link/pmtiles/map-link-pmtiles-styles.test.js | PORT | partially done | [tests/pmtiles.spec.ts](tests/pmtiles.spec.ts) | Vector-tile pipeline shipped (PMTiles + XYZ MVT under `<map-link rel="tile" type="application/(pmtiles|vnd.mapbox-vector-tile)">` paired with `<map-link rel="stylesheet" type="application/vnd.maplibre-style+json">`). Covered: source + style-layer install, light/dark stylesheet-switch smoke via sibling `disabled` toggle, MVT XYZ variant, `<map-input>` min/max → source bounds / minzoom / maxzoom / zoom-input value binding. Deferred: remote-layer parity smoke test for shadow-hosted stylesheet discovery, visual snapshot vs Leaflet baseline, `heatmap` / `hillshade` opacity coverage, attribution from pmtiles archive metadata (see TODO.md). |
| elements/map-style/map-style-media.test.js | PORT | done | mapml-test `test/e2e/elements/map-style/map-style-media.test.js` | `<map-style media="...">`: while the query doesn't match, the style styles nothing; when it matches again, or `media` is removed, it applies in its place in document order. Set at load, changed, removed, made invalid, connected after the map is ready, followed as the map zooms, in a `<map-extent>` and in a `<map-layer>` with inline features, judged by pixels. In CBMTILE and OSMTILE. |
| elements/map-style/map-style.test.js | PORT | done | [tests/map-style.spec.ts](tests/map-style.spec.ts) | `<map-style>` element shipped. Inline `<map-style>` feeds paint expressions to the layer's sub-layers; `classNames` bake into GeoJSON properties; class on the geometry-child element is honoured (MapML.js parity); mutating `textContent` re-emits paint; removing `<map-style>` reverts to baseline defaults; mirrored `<style>` appears in the viewer shadow root; adding a `<map-style>` after load registers with the layer; non-class selectors warn and skip. See also mapml-test `test/e2e/elements/map-style/map-style-media.test.js` for the media-gated cascade. |
| elements/map-tile/map-tile-row-col-zoom-immutable.test.js | PORT | done | mapml-test `test/e2e/elements/map-tile/map-tile-row-col-zoom-immutable.test.js` | `<map-tile>` element shipped ([src/elements/map-tile.ts](src/elements/map-tile.ts)). It renders via the fetch pipeline (`<map-link rel="features">` / MapML tile responses graft a `<map-tile>` run into the link shadow root, folded into one raster source) rather than as a standalone light-DOM child — the only author-reachable path in the port. Fetched runs are covered by link-tile-mapml + wms-tile-mapml specs. |
| elements/map-tile/map-tile.test.js | PORT | done | mapml-test `test/e2e/elements/map-tile/map-tile.test.js`, `test/e2e/layers/templatedFeaturesOrTilesLayer.test.js` | as above — `<map-tile>` runs render through the fetch/graft pipeline. |
| elements/map/map-in-shadow-root.test.js | PORT | done | mapml-test `test/e2e/elements/map/map-in-shadow-root.test.js` | The fullscreen button and the map menu's Fullscreen item fullscreen a `<map is="web-map">` inside another element's shadow root, and exit again; the button's title and the item's label follow the state. Tested in the cross-port suite, in CBMTILE and OSMTILE, with real fullscreen. |
| elements/mapml-viewer/mapml-viewer-in-shadow-root.test.js | PORT | done | mapml-test `test/e2e/elements/mapml-viewer/mapml-viewer-in-shadow-root.test.js` | As above, for `<mapml-viewer>`. [src/controls/ContextMenu.ts](src/controls/ContextMenu.ts) `#isFullscreen()` walks up from the viewer through `ShadowRoot.host` chains, since the real Fullscreen API exposes the outermost shadow host at the top document. Tested in the cross-port suite, in CBMTILE and OSMTILE, with real fullscreen (tests/mapml-viewer-in-shadow-root.spec.ts, which mocked the API, was deleted). |
| elements/mapml-viewer/mapml-viewer-unknown-projection.test.js | PORT | done | mapml-test `test/e2e/elements/mapml-viewer/mapml-viewer-unknown-projection.test.js` | As MapML.js, `viewer.projection = 'unknown'` waits 5 s for the projection to be defined, then reports the uncaught error `Undefined projection: unknown` and leaves the viewer as it was ([src/elements/mapml-viewer.ts](src/elements/mapml-viewer.ts) `set projection`). Tested in the cross-port suite, in CBMTILE and OSMTILE. |

---

## test/e2e/features/ (1 file)

| Source | Bucket | Status | Notes |
|---|---|---|---|
| features/mapFeature.test.js | PORT | done | mapml-test `test/e2e/features/mapFeature.test.js` | Clicking a linked polygon follows its link to a place; clicking a point opens its popup, whose "Zoom to here" calls the feature's `zoomTo()` (its `getZoomToZoom()`, kept within the layer's `<map-meta name="zoom">` min). As MapML.js, the popup holds the `<map-properties>` content only (no caption `<h3>`). Tested in the cross-port suite, in OSMTILE and CBMTILE. |

---

## test/e2e/geojson/ (2 files)

| Source | Bucket | Status | Notes |
|---|---|---|---|
| geojson/geojson2mapml.test.js | PORT | done | mapml-test `test/e2e/geojson/geojson2mapml.test.js` | `M.geojson2mapml(json, options?)` and `viewer.geojson2mapml(json, options?)` ([src/core/geojson2mapml.ts](src/core/geojson2mapml.ts)) with `label` / `projection` / `caption` / `properties` / `geometryFunction` options matching MapML.js, tested in the cross-port suite. A `<map-layer>` whose inline `<map-feature>`s (or `<map-tile>`s) are all out of view is `disabled`, as MapML.js ([src/elements/map-layer.ts](src/elements/map-layer.ts) `validateDisabled`). Also exercised via the paste path ([tests/context-menu.spec.ts](tests/context-menu.spec.ts)) and the `application/geo+json` query-response branch. |
| geojson/mapml2geojson.test.js | PORT | done | mapml-test `test/e2e/geojson/mapml2geojson.test.js` | `M.mapml2geojson(layer)` / `layer.mapml2geojson()` / `feature.mapml2geojson()` shipped ([src/core/mapml2geojson.ts](src/core/mapml2geojson.ts)) with `propertyFunction` / `transform` / `projection` options. Handles Point / LineString / Polygon (with holes) / MultiPoint / MultiLineString / MultiPolygon / GeometryCollection, unwraps `<map-a>` / `<map-span>` wrappers, reads `<map-meta name="extent">` into `bbox`. Non-OSMTILE projections deferred alongside proj4 + CRS tables (see TODO.md). |

---

## test/e2e/layers/ (27 files)

| Source | Bucket | Status | Target | Notes |
|---|---|---|---|---|
| layers/CustomProjectionLayers.test.js | PORT | done | mapml-test `test/e2e/layers/CustomProjectionLayers.test.js` | `defineCustomProjection` shipped (TODO.md Phase 7); the spec runs here from the cross-port suite. |
| layers/clientTemplatedTileLayer.test.js | PORT | partially done | [tests/raster-tiles.spec.ts](tests/raster-tiles.spec.ts) | Upstream uses `<map-link rel="tile" type="text/mapml">` + the `tileloadstart`/`appendTile` event API (deferred; v1 raster-only). Covered for v1: author-named `tref` variables (e.g. `{level}/{col}/{row}`) rewrite correctly to `{z}/{x}/{y}` and produce the expected URLs at the network layer; unsupported `type` warns and installs no layer.
| layers/featureLayer.test.js | PORT | done | mapml-test `test/e2e/layers/featureLayer.test.js` | Static `<map-feature>` rendering shipped (per-layer aggregated GeoJSON source). |
| layers/layerControl.test.js | DONE | done | mapml-test `test/e2e/layers/layerControl.test.js` | Hidden when no layers, shown when on, focus stays on checkbox — all covered by smoke (control collapse/expand, fieldset shape, layer + extent checkbox regressions). |
| layers/layerLabel.test.js | PORT | done | mapml-test `test/e2e/layers/layerLabel.test.js` | Unnamed `<map-layer>.label` returns `'Layer'`; control renders that. |
| layers/layerOpacityAttribute.test.js | PORT | done | mapml-test `test/e2e/layers/layerOpacityAttribute.test.js` | A `<map-layer>`'s `opacity` attribute and property reach its layer-control slider in place (no rebuild, so open settings stay open) and its drawing, tested in the cross-port suite. |
| layers/mixedLayer-zindex-rendering.test.js | PORT | pending | | z-index ordering across mixed `<map-extent>` + inline `<map-feature>` content. DOM-order-is-paint-order invariant itself ships (covered structurally by mapml-test `test/e2e/elements/map-extent/map-extent-checked-ordering.test.js` for extents, by the rendered pixels); an image-snapshot baseline via Playwright's `toHaveScreenshot` is tracked as a gap in [TODO.md](TODO.md). |
| layers/multipleExtents.test.js | PORT | partially done | mapml-test `test/e2e/layers/multipleExtents.test.js` | 12 tests; basic "multiple extents display in layer control" covered (demo proves the path). Opacity per extent, retain-state-on-toggle, debug-mode bounds, out-of-bounds disable, reorder — all pending. |
| layers/multipleExtentsOpacity.test.js | PORT | done | mapml-test `test/e2e/layers/multipleExtentsOpacity.test.js` | A `<map-extent>`'s `opacity` attribute and property reach its layer-control slider in place (no rebuild, so open settings stay open) and its drawing, composed with its layer's; hidden extents stay out of the layer control. Tested in the cross-port suite. |
| layers/multipleHeterogeneousQueryExtents.test.js | PORT | in progress | mapml-test `test/e2e/layers/multipleHeterogeneousQueryExtents.test.js` | Two overlapping queryable extents returning different Content-Types (text/mapml + text/html); popup aggregates into one `1/N` counter. Covered by our "two overlapping queryable links → popup aggregates features from BOTH into a single 1/N counter" test (MapML + GeoJSON pair — same aggregation shape, different response type mix). Pending: the upstream test also asserts "re-ordering queryable extents via drag-drop in the LayerControl changes the popup feature order"; ours doesn't yet re-tally after a drag reorder. Iframe-per-response-type layout is v1-different from upstream (each feature gets its own iframe when needed, rather than one iframe swapped per feature); the *count* + *nav* + *aggregation* behaviours match. |
| layers/multipleQueryExtents.test.js | PORT | in progress | mapml-test `test/e2e/layers/multipleQueryExtents.test.js` | "Query on overlapping extents returns features from both extents" (upstream asserts `1/12` for a two-extent overlap) covered structurally by our aggregation test. Pending: "Turning layer off then on restores query links" (needs an integration test that toggles `checked` on the parent `<map-layer>`); cross-boundary nav (our test navigates 1→5 which crosses the two-response boundary at 4/5, so the essence is covered); "Popup comes up when non-overlapping bounds clicked" (single-extent baseline covered by other tests). |
| layers/queryFeatureCSFallback.test.js | PORT | done | [tests/remote-alternate.spec.ts](tests/remote-alternate.spec.ts), mapml-test `test/e2e/layers/queryFeatureCSFallback.test.js` | Slice C shipped the shadow-hosted `tref` base-URL resolution ([Rm.11](.github/BEHAVIOURS.md#rm11-query-link-tref-resolves-against-the-remote-docs-url)) — relative query trefs in a remote MapML doc now fire against the doc's URL, not the host page. The `<map-meta name="cs">` fallback for query responses that don't declare their own CS (the "CS-fallback" half of the upstream test name) is now shipped for inline query layers and covered by the body-level `cs` meta tests in [tests/wms-query.spec.ts](tests/wms-query.spec.ts) (pcrs meta applied, explicit `cs="gcrs"` on `<map-geometry>` overrides it, default `gcrs` when neither declared). Still blocked on CBMTILE support to port the upstream fixture literally, but the behavioural coverage stands. |
| layers/queryGeoJSON.test.js | PORT | covered | mapml-test `test/e2e/layers/queryGeoJSON.test.js`, [src/core/queryResponse.test.ts](src/core/queryResponse.test.ts) | 6 upstream behaviours: (1) *Query returns features from all four GeoJSON extents* → aggregation, covered; (2) *Standard CRS:84 GeoJSON feature has cs meta set to gcrs* → default CS behaviour, covered by "GeoJSON response derives a centroid" (GCRS assumed when no `crs` member and coords are in-range); (3) *GeoJSON with explicit `crs` member has cs meta set to pcrs* → covered by "projected GeoJSON (crs=EPSG:3857) → zoom-link jumps to the correct GCRS lng/lat"; (4) *GeoJSON with projected coordinates but no `crs` member has cs meta set to pcrs via magnitude heuristic* → covered by `hasProjectedCoordinates` vitest cases; (5) *GeoJSON with null geometry is processed via geojson2mapml with synthesized click-point geometry* → covered by "application/geo+json response opens a popup with one entry per feature and cycling nav" (which includes a null-geometry feature); (6) *erroneous `application/geojson` media type is handled as GeoJSON* → covered by the Content-Type sniff which accepts `application/json`, `application/geo+json`, and `application/geojson`. |
| layers/queryLink.test.js | PORT | done | mapml-test `test/e2e/layers/queryLink.test.js`; [tests/wms-query.spec.ts](tests/wms-query.spec.ts) (its warnings for a missing `tref` or an unrecognised input only) | `<map-link rel="query">` shipped for text/html, text/plain, `text/mapml`, and `application/geo+json` response paths on OSMTILE. Multi-feature responses (MapML and GeoJSON) render each `<map-feature>` as a popup entry cycled by the `|< < N/total > >|` nav bar. Upstream fixture uses CBMTILE (out of v1); behaviour ports cleanly. Covered: cursor i/j, cursor GCRS, HTML iframe popup, text/plain pre popup, two-listener independence, teardown on layer removal, missing tref warn, bad axis/units warn, MapML 3-feature cycling, GeoJSON 2-feature cycling with null-geometry fallback, single-feature 1/1 regression, empty-response no-popup, per-feature centroid \u2192 "Zoom to here" link (MapML + GeoJSON), keyboard-triggered query at map centre, `<map-meta name="cs">` fallback, transient feature-geometry highlight overlay on the map (MapML + GeoJSON, clears on popup close), and query-only-layer license attribution. **Intentional divergence** from MapML.js: aggregates queries across every visible queryable layer/extent rather than only the DOM-top layer (`QueryHandler._getTopQueryableLayer`) \u2014 see TODO.md's `rel="query"` section. |
| layers/queryableMapExtent.test.js | PORT | pending | | Remote `<map-layer src=…>` whose fetched doc contains a `<map-extent>` with a `<map-link rel="query">`. Each piece is independently covered by [tests/remote-layer.spec.ts](tests/remote-layer.spec.ts) + mapml-test `test/e2e/layers/queryableMapExtent.test.js`; combination smoke test tracked as a gap in [TODO.md](TODO.md). |
| layers/staticTileLayer.test.js | PORT | done (intentional divergence) | mapml-test `test/e2e/layers/staticTileLayer.test.js`, `test/e2e/layers/templatedFeaturesOrTilesLayer.test.js` | Upstream marks `<map-tile>` up as **direct light-DOM children of `<map-layer>`**. That authoring shape does **not** render in this port by design: `MapTileRunOwner` is implemented only by `<map-link>` ([src/elements/map-tile.ts](src/elements/map-tile.ts) `isMapTileRunOwner`, [src/elements/map-link.ts](src/elements/map-link.ts)), so a `<map-tile>` only renders once grafted into a `<map-link rel="features">` shadow root (the GeoServer MapML-tile output shape). That dynamic `<map-tile>` path — contiguous runs rendered as one `mapmltile://` raster mosaic keyed by `z/x/y`, with the returned tile's `col`/`row`/`zoom` matching the request — is fully covered by the specs above. |
| layers/step/featureStep.test.js | SKIP | n/a | | Step layers (multi-zoom-level scaling) — out of scope for v1. |
| layers/step/imageStep.test.js | SKIP | n/a | | as above. |
| layers/step/tileStep.test.js | SKIP | n/a | | as above. |
| layers/templatedFeatures.test.js | PORT | done | mapml-test `test/e2e/layers/templatedFeatures.test.js`, `test/e2e/layers/templatedFeaturesOrTilesLayer.test.js`; mapml-test `test/e2e/layers/gcrsLocationInputs.test.js` (longitude/latitude location inputs) | `<map-link rel="features">` with a `tref`: every `moveend` resolves the template against a fresh `ViewSnapshot`, fetches `text/mapml`, and grafts `<map-feature>` / `<map-tile>` / `<map-link>` / `<map-meta>` / `<map-style>` (but NOT `<map-extent>` — see the recursion guard row below) into the link's own shadow root via `document.adoptNode` so custom-element upgrade kicks in on insertion. The response draws in its DOM order: `MapLayer.#rebuildFeatures` makes a composite per run of grafted `<map-feature>`s, `MapLink.#rebuildTiles` a raster source per run of `<map-tile>`s, and `MapLayer.reassertExtentOrder` stacks them (mapml-test `core/featureNavigation.test.js` covers the focus-index side). A link without a `tref` draws nothing, its light-DOM `<map-feature>`s included, as in MapML.js (mapml-test `elements/map-link/map-link-api.test.js`). Tested in the cross-port suite. | 'pcrs'` only; extending it to `'tcrs'` / `'tilematrix'` requires per-zoom tile-space math but is projection-agnostic (OSMTILE fixture works fine). (b) "templated features disabled when panned out of bounds" — **done**: the `bounded-features` `<template>` in [demo/link-features.html](demo/link-features.html) declares a `rel="features"` layer constrained to an eastern-Canada bbox (via bounded `<map-input>`s + `<map-meta name="extent">`); the new test clones it, confirms it is enabled at the fixture's initial view, then `jumpTo`s Sydney and asserts `layer.disabled === true` plus the inert layer-control checkbox. |
| layers/templatedFeaturesCleanup.test.js | PORT | done | mapml-test `test/e2e/layers/templatedFeaturesCleanup.test.js` | Upstream regression: after a zoom sequence exactly one templated-layer SVG stays alive (no stacking of transient renders). Our port aggregates features per-`<map-layer>` into a single MapLibre GeoJSON source, so the invariant maps to: across arbitrarily many moveend-driven refetches the count + identity of `map-features-N` composite source ids on the map style stays stable (a regression to `addSource(new-id, …)` per fetch would grow the set). New "renderer cleanup fidelity" test drives three moveend cycles (zoom in, pan east, zoom out) via `map.jumpTo` and asserts the source-id set collected via `featureSourceIds(page)` is byte-identical before and after. |
| layers/templatedFeaturesFilter.test.js | PORT | done | [tests/map-select.spec.ts](tests/map-select.spec.ts) | `<map-select>` shipped and wired to `<map-link rel="features">` via `MapExtent.refreshLinks()`. Source: [src/elements/map-select.ts](src/elements/map-select.ts) transcribes `<map-option>` children into a live `<select>` (all attributes copied), renders as `<details><summary><label>{name}</label></summary><select>…</select></details>` inside the layer-control fieldset, and the change handler walks up to the enclosing `<map-extent>` and tears down + re-applies every child `<map-link>`. `MapSelect.toDefinition()` returns a `type: 'hidden'` `MapInputDef` so the template engine's `imageValueFor` fallback picks up the current value — no special-casing for `<map-select>` in the tref evaluator. Persistent `<details>` + `<select>` node identity across LayerControl rebuilds (focus retention parity with MapML.js's `_createLayerControlForSelect`). 7 tests: initial fetch uses `selected="…"` option, `<details><summary><label></label></summary><select>` DOM shape, changing the select refetches with new value, programmatic `.value` setter synthesises `change`, `getInputs()` surfaces the current value as a hidden input def, `<select>` node identity + drawer state survive a rebuild, and the new upstream-parity test that `<map-option label + value>` attributes reflect verbatim onto the transcribed `<option>` elements (both attribute values and derived `.label` / `.value` DOM properties, plus option order + `selected` reflection). |
| layers/templatedFeaturesOrTilesLayer.test.js | PORT | done | mapml-test `test/e2e/layers/templatedFeaturesOrTilesLayer.test.js` | Recursion guard: when a `rel="features"` remote response includes a stray `<map-extent>` alongside features (author copy-paste of a full doc, upstream-server oversight, etc.), the extent must NOT be grafted into the link's shadow root — grafting would recursively install its own templated layer and fire further fetches ad infinitum. Our graft selector in `MapLink.#fetchFeaturesForView` mirrors MapML.js's `TemplatedFeaturesOrTilesLayer._onMoveEnd` verbatim: `map-head > map-link, map-body > map-link, map-head > map-meta, map-body > map-meta, map-head > map-style, map-body > map-style, map-tile, map-feature` — no `map-extent` anywhere. New test stubs a fake response that includes both a `<map-extent>` sibling and three `<map-feature>` siblings; asserts the link's shadow root ends up with 3 features + 0 extents. Companion upstream test 1 (whole-doc graft on `<map-layer src>` including extents) is already covered by [tests/remote-layer.spec.ts](tests/remote-layer.spec.ts). |
| layers/templatedImageLayer.test.js | PORT | in progress | [tests/wms-image.spec.ts](tests/wms-image.spec.ts); mapml-test `test/e2e/layers/gcrsLocationInputs.test.js` (the GCRS variant) | `<map-link rel="image">` — single-image overlay (WMS-shaped). Upstream uses CBMTILE (now drawn, see TODO.md Phases 3–5) + `.mapml-image-container` DOM (Leaflet-specific). Covered for v1 by fake-WMS-host network interception: initial request fires on `moveend` after connect, `bbox` / `width` / `height` template vars resolve from the current viewport, PCRS and GCRS variants substitute their expected coordinate ranges, `moveend` triggers a fresh request with new bbox, removing the `<map-layer>` tears down the MapLibre image source, and unsupported `<map-input>` axis/units warn-and-skip. |
| layers/templatedMapMLTileLayer.test.js | PORT | done | mapml-test `test/e2e/layers/templatedMapMLTileLayer.test.js`, `test/e2e/layers/templatedTileLayer.test.js`, `test/e2e/layers/templatedFeaturesOrTilesLayer.test.js` | Tiles whose response body is MapML markup (a `<map-tile>` + `<map-feature>` payload — GeoServer's MapML output shape) now render via the `<map-tile>` element port. |
| layers/templatedPMTilesMVTLayer.test.js | PORT | partially done | [tests/pmtiles.spec.ts](tests/pmtiles.spec.ts), [tests/mvt-tiles.spec.ts](tests/mvt-tiles.spec.ts) | Vector-tile pipeline shipped (PMTiles archive + XYZ MVT template variants). Structural coverage (source + style-layer install + tile URL shape + input-derived source bounds + zoom-to-layer regression). See the sibling `map-link-pmtiles-styles` row for the specific remaining gaps. |
| layers/templatedTileLayer.test.js | PORT | done | [tests/raster-tiles.spec.ts](tests/raster-tiles.spec.ts) | Covered: each `<map-link rel="tile">` installs its own raster source/layer; `tms` attribute inverts the y row at the URL level; missing `tref` and unsupported axis/units warn-and-skip; and (new, upstream #669 parity) a **bbox-per-tile layer that declares no `<map-input type="zoom">`** still installs a `map-link-*` layer and fetches tiles (zoom is derived from each tile's bbox) — cloned from the `no-zoom-input` `<template>` in [demo/raster-tiles.html](demo/raster-tiles.html). The **WMS-GetMap-per-tile bbox-tref variant** (viewport-corner tilematrix inputs → `bbox={txmin},{tymin},{txmax},{tymax}` in the tref, common GeoServer output) already shipped — see [tests/wms-tile.spec.ts](tests/wms-tile.spec.ts). |

---

## test/e2e/mapml-viewer/ (11 files)

| Source | Bucket | Status | Target | Notes |
|---|---|---|---|---|
| mapml-viewer/cssDomination.test.js | PORT | partially done | mapml-test `test/e2e/mapml-viewer/cssDomination.test.js` | `width` / `height` attribute support has shipped (`mapml-viewer.#applySizeAttribute`) and is tested (smoke.spec.ts). Remaining: the specific upstream assertion that **inline/host CSS dominates the element attribute** (CSS `width`/`height` overrides the `width=`/`height=` attributes) is not yet ported. |
| mapml-viewer/customTCRS.test.js | DEFER | pending | | Custom TCRS: `defineCustomProjection` shipped (TODO.md Phase 7); to be converted in mapml-test. |
| mapml-viewer/localization.test.js | PORT | done | [tests/i18n.spec.ts](tests/i18n.spec.ts) | Full MapML.js localisation model ported. Five locale bundles (`localeEn` / `localeFr` / `localeJa` / `localeSv` / `localeUk`); `M.options.locale` initialised from `navigator.language`; per-viewer resolution via `:lang()` matching; `<map-options>` in `<head>` overrides. Custom controls read `viewer.locale` at install time (context menu, LayerContextMenu, LayerControl, ReloadButton, `dfLayer` / `dfExtent` defaults); MapLibre-native controls receive strings via the `locale` MapOption. Geolocate button + user-location dot flip through the three-state `btnLocTrackOff` / `btnLocTrackOn` / `btnLocTrackLastKnown` contract. |
| mapml-viewer/locateButton.test.js | PORT | done | mapml-test `test/e2e/mapml-viewer/locateButton.test.js` | The geolocate button behaves as MapML.js's (leaflet.locatecontrol's defaults): it fits the location at MapML zoom 16 (MapLibre's `fitBoundsOptions.maxZoom` follows the projection), a pan or a zoom stops following (BACKGROUND), and a click stops tracking while the location is on the map, or goes back to it when it is off the map. Tested in the cross-port suite, in OSMTILE and CBMTILE. The user-location dot's tab stop stays in [tests/i18n.spec.ts](tests/i18n.spec.ts). |
| mapml-viewer/mapml-viewer.test.js | PORT | done | [tests/controls-list.spec.ts](tests/controls-list.spec.ts), [tests/context-menu.spec.ts](tests/context-menu.spec.ts), [tests/crosshair.spec.ts](tests/crosshair.spec.ts), mapml-test `test/e2e/mapml-viewer/mapml-viewer.test.js` | 21 upstream tests. Controls / controlslist surface + attribution role / aria-label + Maps4HTML prefix + sacred-lifecycle covered by controls-list + attribution specs. Initial extent + `zoomToExtent` covered by smoke. Paste family (ctrl+V of GeoJSON / URL / MapML / invalid text — including Content-Type sniff on URL paste) covered by context-menu Paste describe. Spacebar-at-map-centre → query fires covered by crosshair spec (Space / Enter with the reticle visible). |
| mapml-viewer/mapml-viewerCaption.test.js | PORT | done | [tests/map-caption.spec.ts](tests/map-caption.spec.ts) | `<map-caption>` shipped. First-caption text mirrored onto viewer `aria-label`; author-set aria-label wins; text edits sync; non-first captions ignored; removal of the tracked caption clears aria-label; nested captions inside `<map-layer>` don't relabel the layer. Adds 7 tests. |
| mapml-viewer/mapml-viewerControls.test.js | PORT | partially done | [tests/controls-list.spec.ts](tests/controls-list.spec.ts) | The `controlslist` visibility gating (subtractive tokens + `geolocation` opt-in + `controls` on/off round-trip) is covered. Remaining: single upstream assertion that the context menu is disabled when the viewer is created with no `controls` attribute at all — quick observation test on `#uninstallControls`. |
| mapml-viewer/mapml-viewerHeightAndWidthAttributes.test.js | PORT | done | mapml-test `test/e2e/mapml-viewer/mapml-viewerHeightAndWidthAttributes.test.js` | `width`/`height` attributes set host inline style and resize the map; numeric getter/setter reflects to attribute. |
| mapml-viewer/mapml-viewerScale.test.js | PORT | done | mapml-test `test/e2e/mapml-viewer/mapml-viewerScale.test.js` | The scale bar is measured and rounded as Leaflet's `Control.Scale` (MapML.js): across 100 px from the map's left edge, at half its height, where MapLibre's `ScaleControl` measured 100 px centred on the map (in CBMTILE at zoom 0 it read 3000 km where MapML.js reads 2000 km). `M.options.announceScale` (`'imperial'`, or `{ metric: false }`) gives inches and miles. Tested in the cross-port suite, with exact text, in CBMTILE and OSMTILE; tests/scale.spec.ts and tests/viewer-scale-values.spec.ts were deleted. |
| mapml-viewer/staticAttribute.test.js | PORT | done | [tests/static-attribute.spec.ts](tests/static-attribute.spec.ts) | `<mapml-viewer static>` freezes pan / zoom / drag / keyboard nav (server-rendered MapML thumbnails). Shipped via `#toggleStatic` in [src/elements/mapml-viewer.ts](src/elements/mapml-viewer.ts) + the `static` attribute/property. |
| mapml-viewer/viewerContextMenu.test.js | PORT | done | [tests/context-menu.spec.ts](tests/context-menu.spec.ts) | Same upstream shape as `core/mapContextMenu.test.js` but scoped to `<mapml-viewer>`. Covered end-to-end alongside the map-context row above (GeoJSON paste + View Source both shipped). |

---

## test/e2e/web-map/ (7 files)

All SKIP — we do not ship the `<web-map>` (`<map is="web-map">`) element.

| Source | Bucket | Status | Notes |
|---|---|---|---|
| web-map/map.test.js | SKIP | n/a | `<web-map>` not shipped. |
| web-map/mapCaption.test.js | SKIP | n/a | as above |
| web-map/mapControls.test.js | SKIP | n/a | as above |
| web-map/mapCssNoDomination.test.js | SKIP | n/a | as above |
| web-map/mapHeightAndWidthAttributes.test.js | SKIP | n/a | as above |
| web-map/mapScale.test.js | SKIP | n/a | as above |
| web-map/mapStatic.test.js | SKIP | n/a | as above |

---

## Roll-up

| Bucket | Files | % |
|---|---:|---:|
| DONE (covered by smoke) | 5 (full) + several partial | ~4% full, ~11% partial |
| PORT (TDD targets) | 37 | ~28% |
| DEFER (behind a deferred feature) | 64 | ~48% |
| SKIP (out of scope v1) | 28 | ~21% |
| **Total** | **134** | |

The "PORT" column is the working roadmap; everything else is either
already covered, already on a known feature backlog (DEFER), or
intentionally out of scope (SKIP).

## Suggested next slices (smallest-effort, highest-value first)

Recent slices that landed (with tests in `tests/`, currently
227/227 Playwright green; Vitest 99/99):

- unknown-projection warning + WGS84/CBMTILE/APSTILE distinction
- layerLabel default `'Layer'`
- width/height attributes + numeric getter/setters
- attribution aria + `viewer.zoomTo()`
- history `back()` / `forward()` + dedup on no-op moveend
- `<map-meta>` element + `parseExtentMeta` / `parseZoomMeta`; viewer
  applies viewer-level `<map-meta name="extent">` via `fitBounds`
- viewer-level `<map-meta name="zoom">` forwards `min`/`max` into the
  renderer's `minZoom`/`maxZoom` at init time (out-of-range author
  zooms get clamped by MapLibre).
- layer-level `<map-meta name="extent">` + `<map-meta name="zoom">`:
  exposed via `<map-layer>.extent` / `.extentMeta` / `.zoomMeta`, and
  per-layer zoom range forwarded to the raster source's `minzoom`/
  `maxzoom` (descendant `<map-link rel="tile">` reads it through
  `parentLayer.zoomMeta` at `setup()` time).
- `<map-extent>` element-level coverage:
  [tests/map-extent.spec.ts](tests/map-extent.spec.ts) covers initial
  visibility mapping to MapLibre `visibility`, `checked`/`hidden`
  toggles, label reflection with `units` fallback, programmatic
  `remove()`, dynamic append via `<template>`, the `outerHTML`
  re-insertion regression (HTML-parser upgrade order), and the
  "`<map-link rel="tile">` outside `<map-extent>`" warning path.
  Source fixes that landed alongside: `MapLayer.#extents()` now
  filters by `instanceof MapExtent` (no more handing out un-upgraded
  children), `MapmlViewer.notifyLayersChanged()` coalesces via
  `queueMicrotask` so rapid mutations rebuild the control once, and
  `<map-extent hidden>` toggles now rebuild the panel (`checked` still
  doesn't, by design).

Recent slice that landed (raster pipeline hardening):

- **Raster tile pipeline** — [tests/raster-tiles.spec.ts](tests/raster-tiles.spec.ts) +
  [demo/raster-tiles.html](demo/raster-tiles.html). Seven tests via fake-host
  network interception (`page.route` + `page.on('request')`): author-named
  template variables produce correctly-rewritten URLs, `tms` attribute
  inverts the y row at the URL level (verified by tuple-set equality
  against an asymmetric viewport), two `<map-link rel="tile">` links
  install two distinct raster sources/layers, unsupported `type`
  (`text/mapml`) warns and installs no layer, missing `tref` warns and
  installs no layer, unsupported axis/units (`gcrs` lon/lat) warns and
  installs no layer, and — matching MapML.js's `get type()` default —
  a `<map-link rel="tile">` with **no** `type` attribute installs a
  raster layer (the getter returns `image/*` when the attribute is
  absent; the `type` regex accepts any `image/*` subtype).

Recent slice that landed (context menu, first pass):

- **ContextMenu (map-level)** — [src/controls/ContextMenu.ts](src/controls/ContextMenu.ts)
  + [tests/context-menu.spec.ts](tests/context-menu.spec.ts) (14 tests).
  MVP shell with Back / Forward / Reload / Fullscreen / Toggle Controls;
  MapML.js-exact keyboard shortcuts (Alt+Left/Right, Ctrl+R, F, T,
  Shift+F10, ContextMenu key); fullscreen label flips via
  `fullscreenchange` and the control + menu both fullscreen the viewer
  host so the shadow-DOM menu remains rendered.
- **LayerContextMenu (layer + extent)** — [src/controls/LayerContextMenu.ts](src/controls/LayerContextMenu.ts)
  + [tests/layer-context-menu.spec.ts](tests/layer-context-menu.spec.ts) (9 tests).
  Right-click on a `fieldset.mapml-layer-item` opens `.mapml-layer-menu`;
  right-click on `fieldset.mapml-layer-extent` opens `.mapml-extent-menu`
  (extent takes precedence when nested). Z / L shortcuts drive Zoom-To /
  Copy actions; `MapLayer.zoomTo()` reads the layer's own
  `<map-meta name="extent"|"zoom">` and calls `map.fitBounds` +
  `map.setZoom`; `MapExtent.zoomTo()` falls back to the owning layer's
  meta until per-extent inference lands. [demo/layer-context-menu.html](demo/layer-context-menu.html)
  is the OSMTILE fixture with declared GCRS extents for two layers.

Recent slice that landed (`controlslist` / `controlsList` DOMTokenList):

- **ControlsTokenList** — [src/core/controlsList.ts](src/core/controlsList.ts)
  + [tests/controls-list.spec.ts](tests/controls-list.spec.ts) (8 tests).
  Typed port of the MapML.js `DOMTokenList` shim; supports the same 7
  tokens (`noreload`, `nofullscreen`, `nozoom`, `nolayer`, `noscale`
  additive-subtractive; `geolocation`, `search` opt-in). Wired into
  `<mapml-viewer>` as `controlsList` (attribute + property). Fixes a bug
  where `GeolocateControl` was rendered by default — it is now opt-in
  via `controlslist="geolocation"`, matching MapML.js. `search` token is
  accepted (with a one-shot console warning) until SearchButton lands.
  [demo/controls-list.html](demo/controls-list.html) is the fixture.

Recent slice that landed (attribution is *sacred*):

- **Sacred attribution** — the attribution control is installed
  unconditionally on `connectedCallback` (dedicated `#attribution` field
  + `#installAttribution` method in
  [src/elements/mapml-viewer.ts](src/elements/mapml-viewer.ts)), so the
  `controls` attribute and every `controlslist` token are ignored.
  Removing `controls` at runtime leaves attribution in place. Injected
  content: the Maps4HTML W3C Community and Business Groups icon + link
  (`MAPS4HTML_W3CCG_ICON` + `MAPS4HTML_ATTRIBUTION_HTML` constants;
  icon base64 mirrored from upstream `AttributionButton.js`). Ordering
  and sanitize handled by
  [src/controls/MapmlAttributionControl.ts](src/controls/MapmlAttributionControl.ts),
  a subclass of `maplibregl.AttributionControl` that overrides
  `_updateAttributions` to (a) force the Maps4HTML prefix left-most
  (stock MapLibre length-sorts, pushing the long HTML right), (b)
  preserve source insertion order for the rest (= `<map-layer>` DOM
  order), and (c) bypass `DOM.sanitize` — which strips `src` attributes
  containing `data:` URLs and would otherwise render the W3C-CG badge as
  a broken image. Inputs are trusted (hardcoded prefix + HTML-escaped
  license text). Its tests (sacred install, prefix icon `src` present
  + decodes, prefix left-most, layer order after the prefix, surviving
  `removeAttribute('controls')` and every `controlslist` token) and their
  demos are now in mapml-test (port tests batch 10):
  `mapml-viewer/general/mapml-viewer.js` and `api/general/domApi.js`
  ("Attribution" in its CONTRACT.md). Flips more of
  `mapml-viewer.test.js` from PORT-pending to PORT-partial (attribution role/aria-label + Maps4HTML prefix + order
  now covered; keyboard-shortcuts dialog link remains — see TODO).

Recent slice that landed (`<map-caption>` → `aria-label`):

- **MapCaption** — [src/elements/map-caption.ts](src/elements/map-caption.ts)
  is a bare custom-element tag; all observation lives on the viewer in
  [src/elements/mapml-viewer.ts](src/elements/mapml-viewer.ts)
  (`#installCaptionObserver` + `#syncCaptionAriaLabel`). A single
  `MutationObserver` on the viewer subtree tracks caption additions,
  removals, and `characterData` edits, and mirrors the first
  `<map-caption>` descendant's `textContent` onto the viewer's
  `aria-label`. Locks onto the caption element identity (matches
  MapML.js's `mapCaptionObserver`), so removing the tracked caption
  clears `aria-label` rather than falling through to a sibling.
  Author-set `aria-label` is respected (never clobbered). Nested
  captions inside `<map-layer>` don't relabel the layer.
  [demo/map-caption.html](demo/map-caption.html) +
  [demo/map-caption-author-label.html](demo/map-caption-author-label.html)
  are the fixtures; [tests/map-caption.spec.ts](tests/map-caption.spec.ts)
  is the 7-test port of MapML.js's
  `test/e2e/mapml-viewer/mapml-viewerCaption.test.js`.

Remaining low-hanging:

*(none right now — the previous "PCRS `<map-meta name="extent">`" item
was rolled into the unified CS-dispatch slice below.)*

Recent slice that landed (`<map-meta name="extent">` CS-neutral parse):

- **Unified `parseExtentMeta`** — [src/core/mapMeta.ts](src/core/mapMeta.ts)
  now matches MapML.js's `Util.getBoundsFromMeta` field-for-field:
  dispatches on the axis in the first `top-left-<axis>` /
  `bottom-right-<axis>` key via {@link axisToCS} and returns PCRS
  bounds regardless of whether the author wrote GCRS
  (`longitude`/`latitude`), PCRS (`easting`/`northing`), TCRS (`x`/`y`),
  or TILEMATRIX (`column`/`row`). `zoom=N` is required for
  TCRS/TILEMATRIX (matches upstream's "zoom required for tile-level
  CSes" invariant). Return type is now the CS-neutral
  `{ bounds: PcrsBounds; zoom?: number }` \u2014 the previously public
  `GcrsExtentMeta` (with `southWest`/`northEast`) is gone; consumers
  (`<map-extent>` / `<map-layer>` / `<map-link>` / `<mapml-viewer>`)
  now read `em.bounds` directly instead of routing through
  `gcrsCornersToPcrsBounds`. 21 vitest tests in
  [src/core/mapMeta.test.ts](src/core/mapMeta.test.ts) cover all four
  CSes plus the "TCRS/TILEMATRIX without zoom returns null" invariant.
  Smoke's "PCRS-flavoured meta is ignored" test flips to "PCRS is
  honoured (upstream-parity CS dispatch)".

Recent slice that landed (`<map-link>.extent`):

- **`.extent` on `<map-link>`** \u2014 returns the same
  {@link MapmlExtent} envelope shape as the other elements when the
  link carries a `tref`, else `null`. Derivation only considers the
  `<map-input>` elements whose *names appear in the tref* (via
  {@link trefTokens} in `src/core/template.ts`), so a link can be
  more specific than its enclosing `<map-extent>`. Bounds fallback:
  referenced `<map-input type="location">` pair \u2192 parent extent's
  `<map-meta name="extent">` \u2192 parent layer's
  `<map-meta name="extent">` \u2192 whole projection extent. Zoom
  fallback: extent's `<map-meta name="zoom">` \u2192 layer's
  `<map-meta name="zoom">` \u2192 referenced
  `<map-input type="zoom">` min/max \u2192 projection native range.
  Mirrors MapML.js's `<map-link>.getBounds()` + `_getZoomBounds`.
  6 new Playwright tests in
  [tests/extent-derivation.spec.ts](tests/extent-derivation.spec.ts):
  null for tref-less / orphaned, referenced-input subsetting, two
  cascade paths, full envelope shape.

Recent slice that landed (extent derivation, MapML.js-parity envelope shape):

- **`.extent` on `<map-extent>` / `<map-layer>` / `<mapml-viewer>`** —
  [src/core/crs.ts](src/core/crs.ts) (closed-form OSMTILE Web Mercator
  math, `OSMTILE_RESOLUTIONS`, `formatPcrsExtent` matching MapML.js's
  `_convertAndFormatPCRS` field-for-field, `axisToCS` / `csToAxes` /
  `axisToXY` helpers, `projectionPcrsBounds` / `projectionMaxZoom` /
  `gcrsCornersToPcrsBounds` / `unionPcrsBounds`; 24 vitest tests) +
  [src/core/inputBounds.ts](src/core/inputBounds.ts)
  (`inputsToPcrsBounds` + `inputsToZoomRange`, 12 vitest tests). All
  three getters emit the multi-CRS envelope
  `{ topLeft: { pcrs, gcrs, tcrs[], tilematrix[] }, bottomRight: {…},
  zoom: { minZoom, maxZoom }, projection }`. `<map-extent>.pcrsBounds`
  and `<map-extent>.zoomRange` are exposed as intermediate values so
  `<map-layer>.extent` can union them without re-formatting. Bounds
  fallback chain: `<map-input type="location">` pair \u2192
  `<map-meta name="extent">` \u2192 projection whole extent. Zoom
  fallback: `<map-meta name="zoom">` (extent, then parent layer) \u2192
  `<map-input type="zoom">` min/max \u2192 projection native range
  (0..24 for OSMTILE). `<map-extent>.extent` is never null once
  connected; `<map-layer>.extent` is null only before connect;
  `<mapml-viewer>.extent` is null only before map init \u2014 all
  matching MapML.js semantics. `MapExtent.zoomTo()` reads its own
  envelope's `topLeft.gcrs` / `bottomRight.gcrs` (fidelity gap from
  TODO.md closed). 10 new Playwright tests in
  [tests/extent-derivation.spec.ts](tests/extent-derivation.spec.ts);
  smoke's `layer.extent` test updated to the envelope shape.

After that small win, the next concentrated TDD push is
**proj4 + non-OSMTILE CRS tables** to unblock CBMTILE / APSTILE /
WGS84 renderers. *(Since done: WGS84, CBMTILE and APSTILE are drawn —
TODO.md, projections Phases 1–5.)* Most of what we need for OSMTILE already lives in
[src/core/crs.ts](src/core/crs.ts); the Copy submenu already routes
its non-OSMTILE cases through MapML.js's own `(not implemented yet)`
placeholder so string-diff tests stay green through the transition.

Recent slice that landed (`<map-feature>` popups):

- **`<map-properties>` click-popups** —
  [src/renderer/MapLibreRenderer.ts](src/renderer/MapLibreRenderer.ts)
  now opens a `.maplibregl-popup.mapml-feature-content-popup` when
  the user clicks a `<map-feature>` that carries a `<map-properties>`
  child. Content shape mirrors MapML.js's
  `MapLayer._attachSkipButtons` — a `.mapml-popup-content` wrapper
  (`role="document"`, `tabindex="-1"`) with an `<h3>` heading
  (`<map-featurecaption>` text, falling back to the localized
  `dfFeatureCaption` when absent), a `.mapml-popup-properties`
  container holding the author's `<map-properties>` `innerHTML`
  verbatim (via `insertAdjacentHTML`, same trust model as MapML.js —
  no sanitizer), and a `.mapml-zoom-link` at the bottom driven by
  the localized `popupZoom` string. The zoom-link calls
  `map.jumpTo({ center: [centerLng, centerLat], zoom })` using the
  per-feature centroid + native zoom baked in by
  {@link MapFeature.toGeoJsonFeatures} (`centerLng` / `centerLat` /
  `zoom` properties on each GeoJSON feature), and dismisses the
  popup on click. The popup container gets `role="dialog"` on
  `open` so ATs land the correct landmark. A single reused
  [`maplibregl.Popup`](https://maplibre.org/maplibre-gl-js/docs/API/classes/Popup/)
  instance is stored on `#featureContentPopup` so a second click
  replaces the first popup rather than stacking. Painter-order-aware
  pick (circle → line → fill) is shared with the hover-caption
  pipeline via {@link MapLibreRenderer.#pickTopFeature}, gated on a
  `requireProperty` argument so hover picks on `caption` and click
  picks on `propertiesHtml`. Locale bundle is piped through
  {@link RendererInitOptions.mapmlLocale} at map init — matches
  MapML.js's once-per-install locale contract. Four new tests in
  [tests/map-feature.spec.ts](tests/map-feature.spec.ts) cover the
  popup opens with caption + properties + zoom-link, does NOT open
  for features without `<map-properties>`, the zoom-link jumps and
  dismisses, and the fallback heading when no `<map-featurecaption>`.
  `MapFeature.zoomTo()` shipped alongside for parity with
  `<map-layer>.zoomTo` / `<map-extent>.zoomTo` (Point-degenerate
  geometries jump to the centroid + native zoom instead of collapsing
  `fitBounds` to level 0).

Recent slice that landed (View Source + `geojson2mapml`):

- **View Source menu item** \u2014 last entry in the map-level
  ContextMenu (`V` shortcut), matches MapML.js's `cmViewSource` slot.
  Wires to a new [`MapmlViewer.viewSource()`](src/elements/mapml-viewer.ts)
  method that opens a `blob:` URL in a new tab. The tab content is
  the viewer's markup pretty-printed via
  [src/core/prettyPrintMapml.ts](src/core/prettyPrintMapml.ts) \u2014
  a small DOM-walking indenter that classifies each element as
  `empty` / `textOnly` / `block` / `mixed` and formats accordingly
  (void elements like `<map-input>` / `<map-meta>` / `<map-link>`
  self-close; `<script>` / `<style>` keep their bodies verbatim;
  mixed prose falls back to raw `outerHTML` so we never reflow it).
  MapML-MapLibre extension over MapML.js's raw `outerHTML` dump. The
  source is snapshotted in `connectedCallback` (matches
  `this._source = this.outerHTML`) so post-connect pastes /
  drag-drop don't drift the tab's contents. New menu-order test
  updated to include `view-source`; 3 new View Source tests in
  [tests/context-menu.spec.ts](tests/context-menu.spec.ts) cover
  presence + shortcut, popup-open + pretty-print, and snapshot
  immutability under paste.
- **`geojson2mapml` port** \u2014
  [src/core/geojson2mapml.ts](src/core/geojson2mapml.ts) is a
  renderer-agnostic TypeScript port of
  `../MapML.js/src/mapml/utils/Util.js#geojson2mapml` +
  `_properties2Table`. Produces a `<map-layer label=\"\u2026\" checked>`
  with the same `[extent, projection, cs]` `<map-meta>` scaffold
  MapML.js emits (extent meta uses the exact whitespace quirk so
  string-diff tests match). Supports Feature, FeatureCollection, and
  bare Geometry inputs; all seven geometry types (Point / MultiPoint /
  LineString / MultiLineString / Polygon / MultiPolygon /
  GeometryCollection) including polygon holes and multipolygon
  wrapping; explicit and derived `bbox` (`insertAdjacentHTML`'d as
  the first child); `caption` / `properties` / `geometryFunction`
  options with the same shape as upstream. Default
  `<map-properties>` table headers use new `popupPropName` /
  `popupPropValue` locale keys. Exposed via
  [`MapmlViewer.geojson2mapml(json, options)`](src/elements/mapml-viewer.ts),
  matching MapML.js's `mapEl.geojson2mapml`. Wired into
  [`pasteToViewer`](src/controls/contextMenuCopyPaste.ts) so a
  GeoJSON blob on the clipboard produces a real `<map-layer>` (was
  previously log-and-noop). 2 new GeoJSON paste tests in
  [tests/context-menu.spec.ts](tests/context-menu.spec.ts) cover
  Feature (asserts geometry, properties table, meta scaffold) and
  FeatureCollection (asserts one `<map-feature>` per feature).

Recent slice that landed (`mapml2geojson` — reverse direction):

- **`M.mapml2geojson` port** —
  [src/core/mapml2geojson.ts](src/core/mapml2geojson.ts) is the
  reverse-direction port of `Util.mapml2geojson` +
  `_geometry2geojson` + `_table2properties` +
  `_breakArray` from
  `../MapML.js/src/mapml/utils/Util.js`. Reads a `<map-layer>` (or a
  single `<map-feature>`) and emits a plain GeoJSON
  `FeatureCollection` (or `Feature`) with the exact field ordering
  MapML.js emits (`{ title, type, bbox?, features }` at the top
  level, `{ type, geometry, properties }` per feature). All seven
  geometry shapes plus `GeometryCollection`; polygons carry inner
  rings; `<map-a>` / `<map-span>` wrappers unwrap into their
  contained geometry. Property extraction path matches MapML.js:
  `null` when `<map-properties>` is absent → `propertyFunction`
  option if provided → `<table>` parsed via `table2properties`
  (drops `<thead>`, uses cell `innerHTML` verbatim as key / value)
  → fallback strips HTML tags from the properties element's
  `innerHTML` into `{ prop0: … }`. Coordinate transform:
  `transform: true` (default) reprojects `pcrs` coordinates to
  GCRS via `osmtilePcrsToGcrs`; `transform: false` emits raw source
  values. Exposed via `M.mapml2geojson`, `MapLayer.mapml2geojson`,
  and `MapFeature.mapml2geojson` — mirrors upstream's three entry
  points. 12 new tests in tests/mapml2geojson.spec.ts (since moved to
  mapml-test geojson/mapml2geojson.test.js) cover
  every geometry type, both property paths, both `transform` modes,
  bbox extraction, and a round-trip (`M.geojson2mapml` →
  `M.mapml2geojson`) that confirms the two directions are
  symmetric. Puts the GeoJSON API at parity with MapML.js for the
  OSMTILE happy-path; non-OSMTILE PCRS transformation is the same
  gate as elsewhere (proj4 + CRS tables).

Recent slice that landed (`<map-link rel="image">` — WMS-shaped):

- **rel="image" one-image-per-viewport overlay** —
  [tests/wms-image.spec.ts](tests/wms-image.spec.ts) (9 tests) +
  [demo/wms-image.html](demo/wms-image.html) + 8 new vitest cases in
  [src/core/template.test.ts](src/core/template.test.ts). MapLibre's
  native `type: "image"` source is used as the primitive — one
  `map.addSource(id, {type:"image", url, coordinates:[TL,TR,BR,BL]})`
  per `<map-link rel="image">`, then per `moveend` we resolve the
  template against a fresh {@link ViewSnapshot} and call
  `source.updateImage({ url, coordinates })`. `raster-fade-duration: 0`
  keeps the previous frame from cross-fading with the fresh request,
  matching the MapML.js `TemplatedImageLayer` "replace on load" feel.
  {@link evaluateImageTemplate} in
  [src/core/template.ts](src/core/template.ts) recognises the new
  MapML-vocabulary shapes: `type="width"` / `type="height"` (viewport
  CSS pixels); `type="location" units="pcrs|gcrs"
  position="top-left|top-right|bottom-left|bottom-right"
  axis="easting|northing|longitude|latitude"` (the corresponding
  viewport edge coordinate in the declared CS, with position/axis
  pairs matched via MapML.js's own loose `.*-left` / `.*-right` /
  `top-.*` / `bottom-.*` regex tests); `type="hidden"` + `value`
  (literal substitution, matching MapML.js's fallback branch).
  `MapLink` gained a `#applyImage` code path + `#moveendListener`
  field; both `#apply()` and `#teardown()` route on `rel`. Attribution
  is routed through the layer's `metadata['mapml:attribution']` slot
  because `ImageSourceSpecification` doesn't declare an `attribution`
  field (unlike raster/vector/geojson), and
  [src/controls/MapmlAttributionControl.ts](src/controls/MapmlAttributionControl.ts)
  gained a third walker (`map.getStyle().layers` → `metadata['mapml:attribution']`)
  alongside its `customAttribution` + `style.tileManagers` walks so
  `<map-link rel="license">` on a WMS layer still surfaces in the
  popover.
  Fixture uses two fake-host layers (`wms-pcrs.example.test` +
  `wms-gcrs.example.test`) with distinct CRSes to catch bugs that
  mix up which CS lands in which BBOX. `<map-input>` now parses
  `position` as a first-class attribute.
  Flips `layers/templatedImageLayer.test.js` from DEFER → PORT in
  progress: upstream's tests bind to CBMTILE + `.mapml-image-container`
  DOM (both out of v1 scope); the *behaviour* (URL substitution,
  per-moveend refetch, PCRS/GCRS handling) is covered here.
  **Deferred to a follow-on slice**: `step` attribute (skip N zoom
  levels between refetches; MapLibre stretches for free during zooms
  so v1 refetches every moveend), non-OSMTILE projections (same
  blocker as everything else; since unblocked, TODO.md Phases 3–5).
  **Next slice**: `<map-link rel="query">` — reuses the template-var
  recognition + viewport bbox math added here; adds cursor-pixel
  inputs (`axis="i|j"` for image-space, `type="location" units="map|tile"`
  for map/tile-space) + click-driven URL resolution feeding into the
  existing `<map-feature>` popup pipeline.

Recent slice that landed (`<map-link rel="query">` — click identify):

- **rel="query" click-driven identify** —
  [tests/wms-query.spec.ts](tests/wms-query.spec.ts) (8 tests) +
  [demo/wms-query.html](demo/wms-query.html) + 12 new vitest cases
  in [src/core/template.test.ts](src/core/template.test.ts). Click
  on the map \u2192 resolve the tref against a `ClickSnapshot`
  (cursor iPx/jPx, click GCRS lng/lat, PCRS easting/northing, TCRS
  x/y at current zoom, integer tilematrix column/row, cursor pixel
  within its tile) plus the reused `ViewSnapshot` (viewport bbox +
  width/height/zoom) \u2192 fetch \u2192 open popup at the click point.
  {@link evaluateQueryTemplate} in
  [src/core/template.ts](src/core/template.ts) layers cursor-relative
  recognition on top of the rel="image" viewport-corner branch: the
  presence of a `position` attribute is what routes `pcrs`/`gcrs`
  location inputs to the viewport-corner value vs the click-point
  value. `MapLink.#applyQuery` +
  `MapLink.#fetchAndDisplayQueryResponse` in
  [src/elements/map-link.ts](src/elements/map-link.ts) register a
  MapLibre `click` listener that self-scopes via
  {@link MapLink.isVisible} \u2014 same predicate the extent
  disabled-cascade uses \u2014 so a click outside the link's declared
  bounds is a no-op. Renderer exposes a new
  `openContentPopup({ lngLat, properties })` public method in
  [src/renderer/MapRenderer.ts](src/renderer/MapRenderer.ts),
  implemented as a thin wrapper around the existing
  `#openFeatureContentPopupAt` so the popup DOM / keyboard behaviour
  / styling matches `<map-feature>` click popups. Content-type
  sniff: `text/html` \u2192 sandboxed `<iframe srcdoc>`
  (`sandbox="allow-same-origin allow-forms"` \u2014 no
  `allow-scripts`, matches MapML.js's iframe shape); `text/plain`
  (and unknown types) \u2192 escaped `<pre>`; `text/mapml` /
  `application/vnd.mapml-mime-type` \u2192 placeholder popup
  announcing the fragment path isn't parsed yet. Two overlapping
  rel="query" links each register their own listener and both fire
  on a click (last popup wins visually because the renderer reuses
  a single popup instance) \u2014 MapML.js's
  `QueryHandler._getTopQueryableLayer` disambiguation is deferred.
  Flips `layers/queryLink.test.js` from DEFER \u2192 PORT in progress.
  **Deferred to follow-on slices**: MapML-fragment response parsing
  (needs the fragment-materialisation path, shared with remote
  `<map-layer src="…">` and the future `rel="features"`); GeoJSON
  response \u2192 geojson2mapml \u2192 multi-feature popup opener; top-
  queryable-layer disambiguation; keyboard-triggered query at map
  centre; per-query attribution registration.
  **Next slice**: remote content (`<map-layer src="…">` shadow root).
  See TODO.md \u2014 the fragment parser this slice needs is the same
  one the MapML-fragment response path for `rel="query"` will
  eventually reuse.

Recent slice that landed (`rel="query"` multi-feature response handling):

- **MapML + GeoJSON responses with `1/N` popup cycling** \u2014
  [src/core/queryResponse.ts](src/core/queryResponse.ts) is the new
  {@link parseQueryResponse} module (Content-Type sniff \u2192 array of
  `QueryFeatureProperties` bags). Content-Type routing:
  `text/mapml` / `application/vnd.mapml-mime-type` /
  `application/mapml+xml` \u2192 `DOMParser.parseFromString` XML \u2192
  one entry per `<map-feature>`; `application/json` /
  `application/geo+json` / `application/geojson` \u2192 `JSON.parse` \u2192
  {@link geojson2mapml} \u2192 one entry per feature (null geometries
  get a Point at the click location before conversion, matching
  MapML.js's WMS GetFeatureInfo fallback); `text/html` /
  `application/xhtml+xml` \u2192 single entry with sandboxed
  `<iframe srcdoc>`; anything else \u2192 escaped `<pre>`. Empty body
  \u2192 empty array \u2192 no popup opens (parity with MapML.js's
  `features.length > 0` guard). Malformed XML / malformed JSON
  falls through to the plain-text branch.
- **Renderer**: `MapRenderer.openContentPopup` signature widened from
  `{ properties }` to `{ features, index? }` in
  [src/renderer/MapRenderer.ts](src/renderer/MapRenderer.ts).
  `MapLibreRenderer.#openFeatureContentPopupAt` accepts the array +
  starting index and stashes them on new `#popupFeatures` /
  `#popupIndex` state fields. A new `#navigateFeaturePopup(delta)`
  method cycles the index and rebuilds the popup content in place,
  re-focusing `.mapml-popup-content` after each hop so ATs
  re-announce the new heading. `#buildFeatureNavBar` now wires the
  `<` / `>` buttons: prev is disabled at index 0, next at the last
  entry, both disabled when `total < 2` (parity with MapML.js's
  endpoint-clamped `_previousFeature` / `_nextFeature`). Feature-
  click path unchanged in shape \u2014 it passes `[properties]` to the
  same opener and renders as `1/1`. Popup close clears the state.
  See
  [src/renderer/MapLibreRenderer.ts](src/renderer/MapLibreRenderer.ts).
- **`<map-link>`**: `#fetchAndDisplayQueryResponse` now calls
  `parseQueryResponse(contentType, body, clickLng, clickLat,
  projection, locale)` and hands the resulting features array to
  `openContentPopup`. Empty arrays skip the popup entirely. See
  [src/elements/map-link.ts](src/elements/map-link.ts). The
  local `renderQueryResponseHtml` helper from the first slice was
  removed (its logic lives in `queryResponse.ts`).
- Tests: 4 new Playwright cases in
  [tests/wms-query.spec.ts](tests/wms-query.spec.ts) (MapML 3-
  feature cycling with per-step nav-button disabled-state
  assertions, GeoJSON 2-feature cycling with null-geometry
  fallback, single-feature `1/1` regression, empty-response
  no-popup) + 12 vitest cases in
  [src/core/queryResponse.test.ts](src/core/queryResponse.test.ts)
  covering Content-Type sniff, iframe escaping (& / < / > / "),
  plain-text escaping (no double-encoding), unrecognised
  Content-Type fallback, empty body handling. DOM-dependent
  paths (MapML XML, GeoJSON \u2192 geojson2mapml) run through
  Playwright, matching the project's existing "node vitest,
  DOM behaviour via Playwright" convention.
- **Full regression**: 131/131 vitest + 248/248 Playwright. Zero
  regressions in the pre-existing `<map-feature>` click-popup
  path or the popup-keyboard suite \u2014 the refactor kept the
  static single-feature shape byte-compatible.
- Flips upstream `layers/queryLink.test.js`'s MapML-fragment +
  GeoJSON deferred rows into covered.

Query-link work — final status (all initial-slice deferrals now
resolved):

- **Feature geometry highlight on the map** — *done.* Returned
  features paint a transient highlight overlay (fill / line / circle
  over a shared `mapml-query-highlight` GeoJSON source) for the
  popup's lifetime, matching MapML.js's transient `MapFeatureLayer`.
  For an aggregated result set (multiple queryable layers/extents) the
  overlay highlights **one feature at a time**, tracking the popup's
  `<` / `>` nav bar rather than painting the whole set at once. Both
  `text/mapml` and `application/geo+json` responses funnel through
  `mapFeatureElementToQueryProperties` → `highlightGeometries`, so
  GeoJSON results are highlighted too. Clears on any popup dismissal.
  See `#refreshQueryHighlight` / `#setQueryHighlight` /
  `#clearQueryHighlight` in
  [src/renderer/MapLibreRenderer.ts](src/renderer/MapLibreRenderer.ts)
  + the highlight tests in
  [tests/wms-query.spec.ts](tests/wms-query.spec.ts).
- **Per-feature centroid → "Zoom to here" link** — *done.* Centroid
  derived from the feature's `<map-geometry>` PCRS bbox, reprojected
  to GCRS (both MapML and GeoJSON paths).
- **Keyboard-triggered query at map centre (Enter / Space)** — *done.*
  Crosshair reticle + synthetic centre click.
- **`<map-meta name="cs">` fallback** — *done.* Document-level default
  CS, overridden by explicit `cs` on `<map-geometry>`.
- **Per-query attribution registration** — *done.* Query-only layers
  surface their `<map-link rel="license">` via the viewer's
  `#syncQueryAttributions` → `MapmlAttributionControl.setExtraAttributions`.
- **Top-queryable-layer disambiguation** — *intentional divergence,
  not deferred.* MapML-MapLibre aggregates features across every
  visible queryable layer/extent into a single popup rather than
  querying only the DOM-top layer (as MapML.js's
  `QueryHandler._getTopQueryableLayer` does). This is the shipped,
  test-encoded behaviour; the aggregation rule may be revisited later
  (the UX tradeoff is that it's unclear which layer a result came
  from). See TODO.md's `rel="query"` section.
