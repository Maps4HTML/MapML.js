---
description: MapML-OpenLayers codebase conventions and verified practices (the committed, cross-machine copy of repo memory). Read before editing.
applyTo: 'packages/mapml-openlayers/**'
---

# MapML-OpenLayers conventions

This is the durable, committed copy of the AI "repo memory" for this project.
Copilot's per-machine repo memory lives outside git (in VS Code
workspaceStorage) and does NOT travel between machines — this file does. Keep
stable, verified facts here; use scratch repo memory for in-progress notes and
promote anything worth keeping into this file.

## Workspace layout (to recreate on another machine)

This is a **multi-root** workspace of three sibling git repos, all on branch
`main`:

| Folder | Branch | Origin remote |
|---|---|---|
| `MapML-OpenLayers` (this repo, the OpenLayers port) | `main` | https://github.com/prushforth/MapML-OpenLayers.git |
| `mapml.js` (the Leaflet reference implementation) | `main` | https://github.com/prushforth/MapML.js.git |
| `MapML-MapLibre` (the MapLibre port) | `main` | https://github.com/prushforth/MapML-MapLibre.git |

To recreate: clone the three repos as sibling folders, check out `main` in each,
and open the multi-root workspace (`*.code-workspace`) that lists all three.
`mapml.js` is the reference — port it faithfully so the trees diff ~1:1.

## Port, don't rewrite
- MapML.js (Leaflet) is the reference implementation; mirror file names and
  structure so the two trees diff ~1:1. Prefer porting upstream tests/fixtures
  over writing new ones, asserting against native OpenLayers state.

## Test fixtures
- NO `document.write` — author `<mapml-viewer>` and its MapML as static HTML in
  `<body>` (`/src/index.js` is a deferred module, so static custom-element markup
  is already in the DOM when it upgrades). If a fixture must vary at load time,
  use a classic `<script>` AFTER the markup that sets attributes on the already
  parsed elements.
- Every fixture with `<map-layer>` needs a `map-layer{display:none}` style (the
  elements are otherwise visible before upgrade). HTML is excluded from Prettier.
- Source must stay ESLint-clean without blanket disables. Prefer smaller files.

## Viewer host sizing (default object size)
- Ported from MapML.js mapml-viewer.js host CSS: the viewer shadow root has a
  DEDICATED `<style>` (`this._sizeStyle`) whose FIRST rule is
  `:host{display:inline-block; contain:layout size; width:300px; height:150px;
  border-width:2px; border-style:inset}`, followed by
  `:host([frameborder="0"]){border-width:0}` (the iframe-like default border,
  as MapML.js; cross-port mapml-viewer/mapml-viewerHeightAndWidthAttributes).
  It's separate from the big joined shadow `<style>` so `_changeWidth`/
  `_changeHeight` can mutate `this._sizeStyle.sheet.cssRules[0].style` (the OL
  analog of MapML.js poking `styleSheets[0].cssRules[0]`; MapML.js's
  `invalidateSize` → OL `map.updateSize()`).
- `contain: layout size` (NOT `contain: content`) is REQUIRED: size containment
  decouples host size from contents so a percentage/`min-height` child
  (`.mapml-container{height:100%}`) resolves and the map is never a 0-height
  box. WHY the bug: with `contain:content` + no default height, an author
  `min-height:Nvh` (no definite `height`) can't resolve `.mapml-container`'s
  `height:100%` → 0 → OL logs "No map visible because the map container's width
  or height are 0." Size containment ALSO zeroes any UNSPECIFIED dimension, so
  the width:300px/height:150px defaults are mandatory (a bare `<mapml-viewer>`
  with inline-block shrink-to-fit would collapse to 0 wide otherwise).
- `width`/`height` ARE observed attributes (img-like presentation attrs, ported
  1:1): `get width/height` return `parseInt(getComputedStyle)`, setters reflect
  to the attribute; `connectedCallback` applies them AFTER `_createMap`;
  `attributeChangedCallback` routes to `_changeWidth`/`_changeHeight`. Author
  page CSS (outer tree) and the attributes override the `:host` default.
- FIXTURE GOTCHA: the width:300px default means a fixture that wants a
  full-window map via `mapml-viewer{display:block; height:100vh}` now renders
  300px WIDE (the `:host` rule specifies width, so block auto-width doesn't
  apply). Add an explicit `width:100%` (or a width attr) when a test hovers/
  clicks by pixel. Most
  centre-of-map tests are robust at 300px so they didn't need it.

## Shadow-root styles (`*.css.js`)
- Control CSS lives in `*.css.js` template-literal modules injected into the
  viewer shadow root. NEVER put backticks in CSS comments there — they terminate
  the JS template literal and the viewer silently fails to upgrade (no shadowRoot).- `.ol-control`-tagged custom controls inherit ol.css (`padding:2px`, translucent
  bg, `button{margin:1px}`, gray hover/focus outline). To match the non-.ol-control
  layer control: `padding:0; background:#fff; border:1px solid #e3e3e3;
  border-radius:4px; box-shadow:rgb(0 0 0/30%) 0 1px 4px -1px; font-size:12px;`
  and button `margin:0`. `right:.5em` resolves against the element's OWN
  font-size — set font-size:12px to align (else 16px inherited → 2px off).
- Shadow-root `<style>` is injected once at element upgrade, so Vite HMR of a
  `*.css.js` module does NOT restyle an already-upgraded viewer — RELOAD the page
  to see CSS changes on the dev server.
- Feature-index results menu responsiveness uses CSS container queries ported 1:1
  from MapML.js: container declared on `.mapml-container` (MapML.js uses
  `.leaflet-container`); `@container (max-width:650px){width:70cqw}` and
  `(max-width:390px){bottom:100px}`. Without a declared container it sticks at 450px.
- Reticle (`.mapml-feature-index-box` z-index 10000) draws OVER the menu
  (`.mapml-feature-index` z-index 1000) — identical to MapML.js; overlap on
  short/narrow maps is upstream behaviour, kept 1:1.

## Keyboard focus / OL-vs-Leaflet parity
- OL does NOT move DOM focus into the map on mouse drag/click (Leaflet DOES focus
  its container). After a mouse pan, focus sits on `<body>` and map-focused
  keyboard features (MapKeyboard pan/zoom, feature-index number keys `1`-`9`) go
  dead. FIX in `src/mapml-viewer.js`: right after `new Map(...)`, give the
  viewport `tabindex=-1` and on `pointerdown` (excluding `.ol-control` targets)
  call `viewport.focus({preventScroll:true})`. Pointer focus is NOT :focus-visible
  so it doesn't trip the focus ring. Regression test: cross-port mapml-test
  core/featureIndexOverlayResults.test.js ("After a mouse drag on the map, a
  number key opens a popup"); test/feature-index.test.js was deleted.
- OL's FIRST `movestart` (+`moveend`) comes on the map's SECOND frame (when
  tiles arrive, ~250-500ms after `whenLayersReady()`), with nothing moved;
  Leaflet's is synchronous at map creation. LayerControl therefore subscribes
  its `movestart` collapse only after `map.once('moveend')`, else a layer
  control opened during load snaps shut (flaked cross-port
  map-change-event.test.js under load). Any new "collapse/close on movestart"
  must do the same. Likewise TemplatedFeaturesOrTilesLayer `_onMoveEnd`
  skips a moveend whose view (centre, resolution, rotation, size) is the one
  it last loaded for, else a `rel=features` link fetched its tref twice at
  load (cross-port layers/templatedFeaturesFilter). Anything that refetches
  on moveend needs the same guard.
- Number-key handler is on `this._map.getViewport()` (FeatureIndexOverlay.enable)
  PLUS the viewer host, filtered to `e.composedPath()[0] === viewer`: Tab rests
  focus on the HOST (outside the viewport), where Leaflet's container would
  have it, so a viewport-only listener ignored `9`/`8` right after Tab. Any
  map-focused key handler needs both.
- MapKeyboard pans 80px per arrow, Shift x3, Ctrl /5 (MapML.js
  handlers/keyboard.js + Leaflet panDelta). Cross-port specs that pan with the
  keyboard (feature index results, history) depend on landing where MapML.js
  lands; core/kbdAttribution checks the Shift and Ctrl steps.
- MapKeyboard zoom targets `view.getConstrainedZoom(round(zoom) + delta)` and
  does nothing at the limit (MapML.js's #550 guard). `view.animate({zoom})`
  only SOFT-clamps: with a layer min zoom of 2, Minus settled at 1.89 (zoom
  attribute 1) and added a history entry. Any new programmatic zoom must
  clamp the same way. Cross-port core/history.test.js covers it.

## Control tab order (accessibility)
- Full tab order: viewer host (whole-map focus ring, `.mapml-outline`) →
  features (ONE tab stop; arrow keys move between features) → controls in spatial
  corner order top-left → top-right → bottom-left → bottom-right.
- Viewer host also gets `role="application"` (matches MapML.js); accessible name
  comes from `<map-caption>` via map-caption.js. No hardcoded "Interactive map".
- OL renders ALL controls into one `.ol-overlaycontainer-stopevent` in add-order
  and positions them via absolute CSS, so DOM/tab order ≠ spatial. Fix:
  `_orderControls()` in mapml-viewer.js re-sorts control elements by
  `dataset.mapmlCorner` (CONTROL_CORNER_ORDER) then `dataset.mapmlOrder`. Tag
  EVERY new control with both; call `_orderControls()` after adding it.
- GOTCHA: the layer control element is `mapml-layer-control leaflet-control-layers`
  and has NO `ol-control` class — select controls by `[data-mapml-corner]`, not
  `.ol-control`. The popup overlay lives in the same container
  (`.ol-overlay-container`) and is intentionally untagged so it's excluded.
- Fixed per-corner ANCHOR (mapmlOrder 0) leads each corner for SR predictability:
  top-right=Layer control, bottom-right=Attribution, bottom-left=Scale bar,
  top-left=Fullscreen (under evaluation) else Zoom. Fullscreen-as-top-left-anchor
  = DE-2 in `DESIGN-EXPERIMENTS.md`. Tab-order tests: cross-port mapml-test
  core/featureIndexControl.test.js ("Tab reaches the control in its corner")
  and core/popupTabNavigation.test.js.

## Focus-ring rendering (whole-map + features + controls) — one owned colour
- ALL focus rings share `--mapml-focus-ring-color: #e59700` (ochre), defined on
  `:host` in mapml-viewer.js and inherited through the shadow root. A
  `@media (forced-colors: active)` block swaps it to the `Highlight` system
  colour. We OWN the colour (no `-webkit-focus-ring-color`) so it's consistent
  cross-platform and prefix-free. Change the value in one place to restyle all.
- WHY not the native UA ring: the controls' ochre came from the UA stylesheet
  applying `outline-color: -webkit-focus-ring-color` to native FORM CONTROLS only.
  `outline-style: auto` is a STYLE not a colour — on a custom element or ::after
  it falls back to `currentColor` (black). No standard/unprefixed keyword names
  that UA ochre (`AccentColor`=black, `Highlight`/`SelectedItem`=blue here). So to
  match everything without the prefix we own the colour and override the controls
  (old `outline: revert` → `2px solid var(--mapml-focus-ring-color)`).
- Whole-map ring = MapML.js's `.mapml-outline` (Crosshair.js
  `_addOrRemoveMapOutline`): a div appended LAST to `.ol-viewport` (above the
  tile canvas), `inset:0; outline:2px solid var(--mapml-focus-ring-color);
  outline-offset:-3px` (crosshair.css.js), toggled `hidden` by
  `Crosshair._render`. An inset outline on `.mapml-container` paints UNDER the
  canvas (invisible); an outset one is clipped by containment.
- WHEN it shows (cross-port CONTRACT "Map focus ring", mapml-test
  core/mapFocusRing): the map ITSELF has focus (`_mapFocusTarget()`: host or
  viewport, not a feature/control/popup; works for web-map, whose focus rests on
  the `<map>`), AND either the last key event was on the map (`_outlined`, =
  MapML.js `isFocused` from `_isMapFocused`) or the focus target is
  `:focus-visible` with no mouse press on the map since the last keydown
  (`_outlineSuppressed`, = Leaflet's `DomUtil.preventOutline`; set by the
  viewport's pointerdown, cleared by a window keydown). MapML.js really shows
  two rings (the UA outline on Leaflet's container + `.mapml-outline`); the port
  draws one for both. It used to be `:host(:focus-within) .ol-viewport::after`:
  lit while a feature/control had focus and after a mouse press, and never on a
  web-map. `.ol-viewport:focus{outline:none}` hides the UA outline the
  pointerdown focus would otherwise draw.
- Focus target facts (verified): host has tabindex=0, shadowRoot.delegatesFocus
  =false. First real Tab into the viewer rests focus ON the host itself
  (`:host(:focus-visible)` true, no descendant focused) = the whole-map focus
  state; the NEXT Tab moves to a feature proxy, then controls.
- Feature ring (`.mapml-feature-focus-ring`): a positioned div, shown via JS
  (`focusRing.style.display='block'` in FeatureIndex.js `_onFocusIn`); reads
  `outline: 2px solid var(--mapml-focus-ring-color)`.
- Controls: featureIndexControl.css.js + attributionControl.css.js keep the
  `:focus:not(:focus-visible){outline:none}` hack (suppress ol.css gray ring) and
  draw `:focus-visible{ outline:2px solid var(--mapml-focus-ring-color) }`. Layer
  control (NOT .ol-control) gets its own `:is(a,button,input):focus-visible` rule
  in layerControl.css.js.

## Deferred behaviour / design experiments
- Popup `autoPan: true` (matches MapML.js Leaflet default) moves the map to fit a
  popup; under the centred feature-index reticle this changes which features are
  listed. Kept 1:1; logged as DE-1 in `DESIGN-EXPERIMENTS.md` for evaluation.

## Fullscreen state: use `:fullscreen`, NEVER `document.fullscreenElement`
- When the viewer sits inside ANOTHER element's shadow root (e.g. an app shell
  custom element), `document.fullscreenElement` is RETARGETED to the outermost
  shadow HOST, so `document.fullscreenElement === viewer` is always FALSE.
  Symptom: entering fullscreen works, exiting is impossible (button + context
  menu both re-enter; only F11 escapes) and the button title never flips to
  "Exit fullscreen". Measured: host `<main-app>` is `document.fullscreenElement`
  while only the VIEWER matches `:fullscreen` (Chrome sets the flag on the
  element, not its shadow-including ancestors).
- FIX / upstream parity: `mapml-viewer.isFullScreen()` returns
  `this.matches(':fullscreen')` — the OL analog of MapML.js
  `Util.getClosest(map.getContainer(), ':fullscreen')` (FullscreenButton.js
  `Map.include`), which walks shadow boundaries for the same reason. Every
  consumer (`toggleFullScreen`, FullscreenButton `_update`, ContextMenu
  `_syncFullscreenLabel`) MUST call `isFullScreen()`.
- Tests: moved to the cross-port suite, mapml-test
  test/e2e/elements/mapml-viewer/mapml-viewer-in-shadow-root.test.js and
  elements/map/map-in-shadow-root.test.js (two viewers in a
  `<template shadowrootmode=open>` + one in the light DOM; which viewer is
  fullscreen is read with `:fullscreen`). test/fullscreen.test.js and its
  fixture were deleted. That port test VERIFIED the shadow-root cases fail with
  the old check while the light-DOM case passes — that asymmetry is exactly why
  the bug shipped. Real fullscreen DOES work in this Playwright chromium; the
  transition is async, so poll before reading it.

## Playwright gotcha (this environment)
- Synthetic mouse COORDINATES (`page.mouse.click(x,y)`) are unreliable here
  (DPR/port-forwarding) — they may not reach the OL viewport. Prefer dispatching a
  real `new PointerEvent('pointerdown',{bubbles:true})` on `.ol-layers`, or
  locator-based clicks, to exercise pointer handlers.

## Experiments build
- `npm run experiments` = `vite build && node scripts/copy-to-experiments.js`
  (copies `dist/` to `~/experiments/dist/mapml-openlayers`). Experiments are
  served separately (e.g. live-server on :5501); hard-refresh to bypass its cache.

## Porting progress log (durable summary of completed slices)

Condensed from scratch repo memory so it travels. Fine-grained WIP notes may
still live in per-machine repo memory; this section is the committed state.

### Group-var / `_extentLayer` analog
- MapML.js `_extentLayer` = a LayerGroup instance; the OL analog is the element's
  `ol/layer/Group`, so bounds/zoomBounds live ON THE GROUP, not the element.
  Naming: `<map-layer>` → `_layerGroup`, `<map-extent>` → `_extentGroup`
  (== MapML.js `_extentLayer`), `<map-link>` → `_layer`. `<map-extent>`
  `_calculateBounds` stores on `this._extentGroup` (call `getLayerGroup()` first);
  `<map-layer>` union reads `mapExtents[i]._extentGroup.bounds`.

### `opacity` attribute (`<map-layer>` + `<map-extent>`)
- Ported 1:1 from MapML.js layer.js/map-extent.js. Both elements expose a
  `get/set opacity` (getter `+(this._opacity ?? getAttribute('opacity'))` — use
  `??` NOT `||` so an explicit 0 isn't clobbered; setter clamps 0-1 + reflects to
  the attribute). MapML.js drives a Leaflet `_layer/_extentLayer.changeOpacity`;
  the OL analog is `group.setOpacity()` on `_layerGroup`/`_extentGroup`.
- THE BUG THIS FIXED: the initial attribute was inert because `getLayerGroup()`
  created the `ol/layer/Group` WITHOUT opacity. Fix: in `getLayerGroup()` set
  `this._opacity = this.opacity || 1.0` then `new LayerGroup({..., opacity:
  this._opacity})`. `<map-extent>` ALSO wasn't observing `opacity` at all — add
  it to `observedAttributes` (it's already there for `<map-layer>`).
- attributeChangedCallback `opacity` branch records `this._opacity = +newValue`,
  then `group.setOpacity(this._opacity)` and sets `_opacitySlider.value` in
  place (MapML.js `changeOpacity` does all three; the `<map-extent>` branch
  missed the slider until the cross-port layers/multipleExtentsOpacity commit);
  `setOpacity()` (layer-control slider
  handler, on the `input` event) ALSO records `_opacity` so the getter and the
  slider stay in sync. The slider seeds its value from
  `getLayerGroup().getOpacity()`, so applying opacity at group creation makes it
  reflect the initial attribute.
- Tests: moved to the cross-port suite, mapml-test
  test/e2e/layers/layerOpacityAttribute.test.js (`<map-layer>`) and
  layers/multipleExtentsOpacity.test.js (`<map-extent>`): property, slider
  both ways, and the drawing blended by pixels. test/layer-opacity.test.js,
  test/extent-opacity.test.js and their fixtures were deleted.

### Phase 5 — inline `<map-feature>` (DONE)
- Slice 1 (render): `map-feature.js` (HTMLFeatureElement), `map-geometry.js`,
  `map-properties.js`, `map-span.js`. `MapFeatureLayer.js` extends ol/Vector +
  ol/source/Vector; `createGeometry(featureEl, fallbackCS)` → ol/Feature.
  `parseGeometry.js` turns `<map-geometry>` into ol/geom in PCRS (== view proj,
  drops straight onto the source). Each run of adjacent inline `<map-feature>`s
  gets its own MapFeatureLayer in `_layerGroup` (see "Drawing order").
- Slice 2 (interactivity): `FeatureInteraction.js` = OL analog of MapML.js SVG-DOM
  interactivity. OL renders to canvas (no per-feature DOM), so it's map-level:
  `forEachFeatureAtPixel` on pointermove → hover tooltip; singleclick →
  re-dispatch cancelable `click` on the `<map-feature>`, then toggle a properties
  popup if `<map-properties>` present and not preventDefault'd.
  `ol/Feature._featureEl` links canvas feature → element.
  A feature's popup closes when its `<map-layer>` is unchecked or removed
  (`FeatureInteraction.closePopupIn(layerEl)`, from map-layer's `checked`
  branch and `_onRemove`; Leaflet closes a removed layer's popup).
- Slice 3 (a11y): `FeatureIndex.js` builds a DOM overlay of 1×1 focusable
  `<button.mapml-feature-focus-proxy>` per in-view feature (nearest-to-centre gets
  tabindex 0). Arrows nav with wrap; Enter/Space → `featureEl.click()`; Escape →
  close popup + refocus. Popup skip-buttons in `_buildSkipButtons` (focus-map |
  prev | "n/total" | next | focus-controls). Inline popup counter HARD-CODED
  "1/1" (`_totalFeatureCount` only set for paginated query popups, Phase 7).
- `map-feature.focus(options)`/`blur()` (HTMLFeatureElement API) are the OL
  analog of MapML.js focusing/blurring the SVG `<g>`: they delegate to
  `FeatureIndex.focusFeature(featureEl, options)`/`blurFeature(featureEl)`, which
  focus/blur that feature's proxy. focus() on a feature that is rendered but
  out of view (MapML.js can still focus its `<g>`) gets an unpositioned,
  tabindex -1 proxy, dropped at the next refresh; outside its zoom range or in
  a hidden layer it is a no-op. blur() only acts while the proxy holds
  `viewer.shadowRoot.activeElement`, then returns focus via `viewer.focus()`.
  Tests: cross-port mapml-test core/mapFeature.test.js and
  core/featureNavigation.test.js (feature-a11y.test.js was deleted). See also
  "`<map-feature>` events" below.
- EVERY drawn feature is a stop, as in MapML.js (geometry.js
  `updateInteraction` indexes `onEachFeature || link`, and map-feature.js
  ALWAYS sets `onEachFeature`). `_applyProxyRole`: a link when linked, a
  button (the `<button>` itself) with `<map-properties>`, else
  `role="group"` (MapML.js's `<g aria-label>` has no role). Batch 1 had taken
  inert features out (an `_isStop` gate), misreading geometry.js:28 (pointer
  interactivity) for the index rule; batch 2 put them back. Cross-port
  layers/featureLayer.test.js.
- `FeatureIndex._refresh` computes in-view membership + centre distance in MAP
  (PCRS/view) COORDINATES, mirroring MapML.js FeatureIndex (`_mapPCRSBounds` +
  centre distance): `view.calculateExtent(size)` + `ol/extent.containsCoordinate`
  for membership, squared coord-space distance for the sort. Do NOT use
  `getPixelFromCoordinate` here — it returns null before the first rendered frame
  (e.g. adding a feature to a fresh layer) and destructuring null throws "object
  null is not iterable". Pixels are only for `_reposition`/`_reflowFocusRing`,
  which run per rendered frame and already guard null.

- A FETCHED feature's native zoom (`map-feature` `get zoom()`, ported 1:1
  from MapML.js): `zoom` attribute, else — when `_parentEl` is a `<map-link>`
  — its response's `<map-meta name="zoom">` `value`, else `max`, else
  `_initialZoom`. It feeds tcrs/tilematrix parsing (MapFeatureLayer
  `createGeometry`), a lone point's tile-sized `extent` and `zoomTo()`. The
  port used to skip the map-meta step, so a restaurant of mapml-test
  layers/templatedFeatures zoomed to 17 instead of 22. Static features still
  ignore map-meta (it is the layer's zoom range, not a native zoom).

### Phase 6 — FeatureIndexOverlay (DONE)
- MapML.js's "crosshair/reticle" + "feature-index a11y overlay" are ONE feature
  (`FeatureIndexOverlay.js` draws reticle box AND aria-live announcer), gated on
  `M.options.featureIndexOverlayOption` (default false, no button). The megaphone
  toggle BUTTON is a MapLibre invention, ported gated on `controlslist="featureindex"`.
- New: `utils/DOMTokenList.js` (port), `layers/FeatureIndexOverlay.js` (reticle +
  `output.mapml-feature-index` role=status aria-live=polite; `_checkOverlap` via
  ol/extent.intersects in view coords; paged 7/page, keys 1-7 activate, 8=prev
  9=more; `featureIndexPreference()` tri-state), `control/FeatureIndexControl.js`.
- PITFALL: `getCoordinateFromPixel` returns null BEFORE first render — guard OL
  pixel↔coord calls that can run pre-render (`_calculateReticleBounds` returns
  null when size/coords unavailable).
- Remaining Phase 6: scroll guards (wheel-zoom) — smaller follow-up.

### `<map-layer>` `loadedmetadata` event
- MapML.js layer.js fires `new CustomEvent('loadedmetadata',{detail:{target}})`
  at the END of layer init (re-uses the HTMLMediaElement event name; metadata =
  extent/projection ready). Authors listen for it before mutating a freshly
  appended layer (e.g. the map-feature API experiment appends a feature and sets
  label/checked in the handler). The OL port dispatches it in map-layer.js
  `connectedCallback` right after `_readyResolve()` (both inline and remote
  branches). Regression: `test/layer-loadedmetadata.test.js`.

### Phase 8 — remote/templated content (slices 1, 2, 2b DONE)
- Slice 1 (remote `<map-layer src>`): connectedCallback does `getLayerGroup()`
  FIRST, then fetch text/mapml → DOMParser → verify `mapml-` → move
  `map-head>*`/`map-body>*` into shadowRoot → await upgrades. Grafted extents'
  `getClosest` crosses the shadow boundary (node.host). `get label()` returns
  remote `<map-title>` (stored `_title` in `_loadRemoteContent`).
- Slice 2 (`rel="features"` templated): `TemplatedFeaturesOrTilesLayer.js` (keep
  the name — a templated response may MIX `<map-tile>` and `<map-feature>`).
  Controller (not an ol layer) owns ONE MapFeatureLayer in the extent group; on
  moveend `_load` → clear → isVisible gate → `_buildUrl` → fetch → graft into the
  LINK shadowRoot. `_buildUrl`: OL view extent IS PCRS, so left/right/top/bottom =
  view.calculateExtent min/max directly.
- Slice 2b (parity): grafted `<map-feature>` self-render via their OWN
  connectedCallback (MAP-LINK branch: `_parentEl` resolves to the map-link;
  `_getTemplatedFeatureLayer()`). Controller reverted to fetch+graft only.
  (Subtree MutationObserver since ported, see "`<map-feature>` events" below.)
- `_layerRegistry` (position-keyed sub-layers): VERIFIED still needed, but only
  once `<map-tile>` renders (Phase 11). Single MapFeatureLayer is correct for a
  features-ONLY response but can't interleave tile/feature runs. TODOs left in
  `TemplatedFeaturesOrTilesLayer.js` and `map-feature.js` MAP-LINK branch.
- NEXT: backfill Phase 7 `queryFeatureCSFallback`/`queryableMapExtent`;
  `rel=features` step + disabled/media still deferred.
  (`map-style`/`rel=stylesheet`/`rel=style` DONE — see Phase 9 below.)
- FLAKE NOTE: full single-worker suite intermittently fails 3 timing-sensitive
  moveend specs (context-menu "Back is enabled after a move", history "reload()
  collapses", the since-deleted feature-a11y "ArrowDown distance order"); all
  pass in isolation /
  with parallel workers. Pre-existing.

### Phase 9 — styles (DONE): map-style, rel=stylesheet, rel=style/self style
- CANVAS GAP: MapML.js styles SVG `<path>` DOM via injected CSS; OL renders
  features to a canvas (no per-feature DOM to select). MapLibre never ported
  this (no reference). Solution keeps the authoring model via a getComputedStyle
  PROBE: `MapFeatureLayer._container` is a hidden `<div>` in the viewer shadow
  root holding the injected author CSS plus one hidden `<svg>` probe element per
  feature (carrying the feature's class/id). `resolveStyle.js`
  `resolveFeatureStyle(probe, kind)` reads `getComputedStyle(probe)` -> ol/style
  (stroke/fill/width/opacity/dasharray/linecap-join, point r). Probe defaults =
  presentation attrs matching DEFAULT_STYLE; author CSS wins (CSS beats
  presentation attrs). `_hasAuthorStyles` gate keeps the layer DEFAULT_STYLE
  until the first `renderStyles()`, so unstyled layers are byte-for-byte
  unchanged (zero regression). Point stroke lives on the CircleStyle IMAGE, not
  top-level (test helpers must check `style.getImage().getStroke()`).
- PROBE DOM MUST MIRROR MapML.js's SVG, because author CSS is written against
  THAT shape, not against ours. Two fixes that made real-world stylesheets work
  (e.g. `experiments/vector-tiles/mapml/vector-tile.css`): (1) one
  `<g data-fid="{map-feature id}">` wrapper per feature (MapML.js
  features/geometry.js) containing the `<path>`, so `g[data-fid="x"] > path`
  resolves; (2) EVERY geometry kind probes as `<path>`, including points —
  Leaflet's SVG renderer draws circle markers as an arc `d`, so upstream CSS
  uses `path` selectors and a `<circle>` probe silently matched nothing. Probe
  cleanup in `removeLayer` removes the `<g>` (children go with it). NOTE:
  upstream has NO test for either (it renders real SVG, so it can't regress);
  map-style.test.js owns the two port-specific probe-shape regressions.
- `renderStyles.js` ported 1:1 (insert `<style>`/`<link>` into `_container` in
  light-DOM order among rendered styles; probe `<svg class=mapml-style-probe>`
  plays the "content" role styles insert before).
- `map-style.js` (HTMLStyleElement): generated `<style>` mirrors textContent,
  MutationObserver keeps it live + re-restyles. `map-link.js` `rel=stylesheet`:
  `_createStylesheetLink` builds a `<link>`, renders it, and re-restyles on the
  link's async `load` event (getComputedStyle only sees rules post-load).
  `_renderStylesTarget(host)` maps a styling host to its layer (MAP-LAYER ->
  `_getFeatureLayer()`, MAP-LINK -> `_getTemplatedFeatureLayer()`; MAP-EXTENT
  deferred).
- rel=style/self style switching: `map-link._createSelfOrStyleLink` builds a
  radio option (`_styleOption`; group name shared PER LAYER via
  `layerEl._styleGroupName` — MapML.js stamps per-div which doesn't group; we
  group per layer = MapLibre's corrected intent) + `getLayerControlOption`.
  Clicking dispatches `changestyle` on the `<map-layer>`, whose listener rewrites
  `src`. `createLayerControlForLayer` emits `details.mapml-layer-item-style`
  (summary `locale.lmStyle`) only when a layer advertises >=2 style links
  (`src?shadowRoot:layer` query).
- RUNTIME src-reload (new machinery): `map-layer` observes `src`; the load body
  is factored into `_onAdd()` (shared by connectedCallback + reload), with
  `_onRemove()` (remove group, null `_layerGroup`/`_mapmlvectors`, clear
  shadowRoot, reset title) and `_reload()` (onRemove + fresh readyPromise +
  onAdd). attributeChangedCallback `src` -> `_reload`.
- CRITICAL: `_hasConnected` means "element connected" (gate for runtime attr
  changes), NOT "finished loading". Set it at the START of connectedCallback
  (matching MapML.js layer.js `#hasConnected`), NOT after `await
  _loadRemoteContent()` — else a runtime `src` change during the slow remote
  load (alternate-style click) is dropped and no reload happens.
- DEFERRED: `media` attribute on `<map-style>`/`<map-link>` (needs
  `map.matchMedia`, Phase 10/12). `<map-extent>`-child styles: see "Layer-scoped
  styles must reach templated `<map-link>` sub-layers".
- Tests: map-style.test.js. map-link-stylesheet.test.js and
  map-link-style.test.js were deleted, superseded by mapml-test
  core/styleParsing, elements/map-link/map-link-stylesheet and
  elements/map-link/map-link-style.
- Choosing a style rebuilds the layer control's list (LayerControl
  `_rebuildList`), which removes the radio under the pointer; Chrome then
  sends the container no `mouseleave`, though the layer's settings close and
  the pointer is left over the map. `_checkHoverOnNextMove` collapses the
  control on the next pointer move outside it (unless focus is inside), as
  the mouseleave would have. Any rebuild under the pointer relies on it.

### Phase 9 — projection negotiation `<map-link rel=alternate projection>` (Path A DONE)
- `map-layer.selectAlternateOrChangeProjection()` (ported from MapML.js layer.js)
  runs at the END of `_onAdd` (after content load, before `_readyResolve`). If the
  layer's `getProjection()` != the viewer's, it either (Path A) finds
  `map-link[rel=alternate][projection={mapProjection}][href]` and throws
  `Error('changeprojection',{cause:{href}})`, or (Path B) — single-layer case —
  throws `{cause:{mapprojection}}`. `_handleChangeProjection` catches it.
- Path A (IMPLEMENTED): swaps `src` to the alternate doc so the layer's content
  matches the map projection. CRITICAL: it does NOT go through the normal
  attributeChangedCallback `src` -> `_reload` (which replaces the readyPromise);
  instead it sets `_suppressSrcReload=true`, `setAttribute('src', href)`,
  `_onRemove()` + `await _onAdd()` on the SAME pending readyPromise — so an
  initial `whenReady()` captured before the swap still resolves once the
  alternate loads (the style-swap path, which reloads AFTER ready resolved, keeps
  using `_reload`). Alternate link base resolves via `map-link.getBase()` (grafted
  link -> owning `<map-layer src>`), computed BEFORE the src swap.
- Path B (DEFERRED to Phase 12 live projection switching): reflects
  `viewer.setAttribute('projection', ...)` (viewer has a `projection` GETTER only,
  no setter — assigning the property would throw; setAttribute is forward-compatible
  once Phase 12 adds the `projection` case to the viewer attributeChangedCallback).
- Tests: moved to the cross-port suite, mapml-test
  elements/map-layer/map-layer-alternate.test.js (each projection, remote and
  inline layers, `src` set later); test/alternate-projection.test.js and its
  fixtures were deleted.

### `hreflang`: alternatives in different languages (DONE)
- Ported 1:1 from MapML.js: `Util.getOperatingLanguage`/`selectHreflang`,
  map-link.js `_applyEnabledState`/`_hreflangGroup`/`_refreshHreflangGroup`
  (media and hreflang decide `disabled` together; the first connect applies
  it before `_hasConnected`, so nothing loads), map-layer.js
  `_selectAlternateLanguage` (rel=alternate hreflang reuses Path A's
  `changeprojection` src swap). A disabled `license` link isn't attributed
  (license.js). The language is `fr`/`en` by `:lang()`, else
  `M.options.locale.lang` (only a `<map-options>` locale has one: GlobalM.js
  gives `localeEn` 'en' and doesn't let an injected locale inherit it), else
  `navigator.language`, else 'en'. `prefers-lang` warns once, deprecated.
- Group siblings by tag name, never `instanceof`: later siblings may not be
  upgraded when a link connects (MapML-MapLibre had that bug).
- Tests: mapml-test elements/map-link/map-link-hreflang.test.js.

### `<map-title lang>`: titles in different languages (DONE)
- Ported 1:1 from MapML.js: `Util.languageOf`/`selectByLanguage`, used by
  map-layer.js `_setLayerTitle` (MapML.js MapLayer.js `setLayerTitle`). Of
  several titles, the one whose language suits the map's, by
  `selectHreflang`, a title in no language counting as `x-default`.
- A title's language is inherited as in HTML. A remote document's titles
  are chosen in `_loadRemoteContent` BEFORE `_copyRemoteContentToShadowRoot`,
  while they are still in the parsed document, so they inherit its
  `<mapml- lang>` without more ado. Everything else in a remote layer's
  shadow root (its features' captions) gets it from `_remoteLang`, which
  `_copyRemoteContentToShadowRoot` keeps on the layer and `Util.languageOf`
  returns on reaching the shadow root, as in MapML.js.
- Tests: mapml-test elements/map-layer/map-layer-title-lang.test.js.

### `<map-caption lang>`: captions in different languages (DONE)
- Ported 1:1 from MapML.js: `Util.mapCaption(viewer)` picks, among the
  viewer's CHILD `<map-caption>`s, the one in the map's language
  (`selectByLanguage`), used by map-caption.js (only that caption sets and
  follows `aria-label`) and mapml-viewer.js `_observeMapCaption` (which
  removes `aria-label` when THAT caption leaves the viewer, not when the
  first caption changes: a caption added later must not unname the map).
- Tests: mapml-test mapml-viewer/mapml-viewer-caption-lang.test.js.

### `<map-featurecaption lang>`: feature captions in different languages (DONE)
- Ported 1:1 from MapML.js: `Util.featureCaption(featureEl, viewer)` picks,
  among the feature's CHILD `<map-featurecaption>`s, the one in the map's
  language; FeatureIndex.js and FeatureInteraction.js `_featureCaption` (the
  stop's `aria-label`, the tooltip) use it. A feature in a remote layer
  inherits the document's `<mapml- lang>` via `_remoteLang` (see map-title
  lang above); one in a query response, from its parsed document.
- Tests: mapml-test elements/map-feature/map-featurecaption-lang.test.js.

### `<map-layer srclang>`, `<map-layer lang>`: layers in different languages (DONE)
- Ported 1:1 from MapML.js: `Util.layerLanguage`/`isLayerLanguageExcluded`,
  used by map-layer.js `connectedCallback` after `viewer.whenReady()`, before
  `media`. A layer left out sets `_languageExcluded`, calls `_onRemove()` (its
  inline content may already have attached the group), rejects `whenReady`
  and never runs `_onAdd`; `attributeChangedCallback` ignores it,
  `getLayerGroup` doesn't attach its group to the map, and LayerControl.js
  `_rebuildList` skips it. `disconnectedCallback` clears the flag and arms a
  fresh ready promise, so a layer appended again is chosen again.
- `_selectAlternateLanguage`: a document that doesn't list itself is in the
  layer's `srclang`.
- An inline `<map-feature>` forgets its run's layer on disconnect: moved with
  its layer, it was put back by `reposition` into the run's dropped layer,
  whose style container was gone, and drawn unstyled.
- Tests: mapml-test elements/map-layer/map-layer-srclang.test.js.

### Phase 10 — top-left controls: Zoom, Reload, Fullscreen (DONE)
- Ported MapML.js's `_createControls` top-left trio to OL. Order (spatial +
  tab) top-left: Zoom (anchor, mapmlOrder 0) → Reload (1) → Fullscreen (2);
  matches MapML.js/MapML-MapLibre. Layer control stays top-right anchor.
- Zoom = NATIVE `ol/control/Zoom` (MapML.js uses native Leaflet `control.zoom`),
  built in `_makeZoom()` with `zoomInTipLabel`/`zoomOutTipLabel` from
  `this.locale.btnZoomIn`/`btnZoomOut` and labels `+`/`\u2212`. Restyled by
  `zoomControl.css.js` to two abutting 40×40 buttons (matches layer-control pill).
- Reload = `control/ReloadButton.js` (port of MapML.js ReloadButton.js): `↺`
  glyph, title `cmReload`, disabled unless `viewer._history.getState().canReload`
  (== MapML.js `_history.length>1`, disabled together with Back). Updates on the
  map `moveend` event (same trigger MapML.js uses). `destroy()` detaches.
- Fullscreen = `control/FullscreenButton.js` (port of MapML.js FullscreenButton.js):
  MapML.js fullscreen SPRITE (34×68 scaled, `3px 3px` enter / `3px -31px` exit via
  `.is-fullscreen`), title flips `btnFullScreen`↔`btnExitFullScreen` on
  `fullscreenchange`. Drives the viewer's existing `toggleFullScreen()` (Fullscreen
  API on the HOST so shadow controls come along) — single source of truth, no OL
  `ol/control/FullScreen`.
- Custom controls use `.ol-control` (for `position:absolute`) + `.mapml-button`,
  then override ol.css button sizing/margin/hover-outline exactly like
  featureIndexControl.css.js; drop ol.css's gray hover/focus outline and draw the
  shared `--mapml-focus-ring-color` on `:focus-visible`.
- Stacking is manual pixel math (OL positions each control independently, no
  auto-stack), but NOT fixed CSS offsets: `_layoutColumn()` walks each corner in
  `mapmlOrder`, SKIPS hidden controls and assigns an accumulated `top`, so the
  gap left by an excluded control collapses (zoom bar 80px, single buttons 40px,
  8px gap).
- Tab-order test (was feature-index.test.js, now cross-port mapml-test
  core/featureIndexControl.test.js "Tab reaches the control in its corner"):
  walks the real Tab sequence asserting each stop's corner (from where it is
  on the map) is non-decreasing (robust to localized labels / native-zoom's 2
  buttons, and to hidden controls, which are not focusable).

## The map's zoom range is its layers' (MapML.js `setMapMinAndMaxZoom`)
- Ported 1:1: `_createMap` waits for `whenLayersReady()`, then
  `_setMinAndMaxZoomFromLayers()` calls `view.setMaxZoom`/`setMinZoom` from
  `viewer.extent.zoom` (the union of every `<map-layer>`'s `extent.zoom`), and
  re-applies it on the map layer collection's `add`/`remove` for groups tagged
  `_layerEl` (set in `map-layer.getLayerGroup()`, = Leaflet `MapLayer._layerEl`).
  OL's View re-applies its resolution constraint, so the view is pulled into
  the new range, as Leaflet's setters do. Was missing until the cross-port
  locateApi conversion (a z0-1 layer let `locate()` zoom to 16).
- TEST COROLLARY: a test that zooms OUTSIDE a layer's zoom range needs another
  layer whose range reaches further, exactly as upstream's fixtures carry a
  "Static MapML with tiles" layer (`min=0,max=10`) for the isVisible specs
  (cross-port layers/general/isVisible.js); query.test.js appends one in its
  out-of-zoom test. Wait for `view.getMaxZoom()` to widen
  before zooming (the update runs after `whenLayersReady`, asynchronously).

## Controls: size budget decides EXISTENCE, `controls`/`controlslist` decide `hidden`
- Ported 1:1 from MapML.js `_createControls` / `_toggleControls` /
  `_showControls` / `_hideControls` / `_setControlsVisibility` /
  `_deleteControls`. The port originally CONFLATED the two, add/removing controls
  from the map in a `_reconcileStandardControls()`; that is gone. Do NOT
  reintroduce it: upstream never detaches a control while the map lives, and ~11
  cross-port specs read `[data-testid="x-control"].hidden`, which needs the
  element to still be there.
- `_createControls()` runs ONCE per map and creates every control, charging
  upstream's vertical-space budget (zoom 93, reload 49, fullscreen 49) against
  `map.getSize()[1]`. A control that doesn't fit is never created at all — that
  is why a default-size (150px tall) viewer has zoom + reload but NO fullscreen.
  Nothing else may gate existence.
- `_standardControlsSpec()` is the single table: `hideToken` is a `no*` opt-OUT
  (zoom/reload/fullscreen/layer/scale, shown by default), `showToken` is an
  opt-IN (search/geolocation/static/featureindex, hidden by default). Add a new
  control here, with `corner`/`order`/`stackHeight`/`testid`.
- `_setControlsVisibility(key, hide)` toggles `hidden` on the control element
  AND its children (upstream does the same; some control chrome is styled by
  descendant selectors that ignore the container's `hidden`).
- ORDERING TRAP: `width`/`height` MUST be applied BEFORE `_createMap()` (upstream
  sizes in connectedCallback before building the map), else the budget measures
  the 300x150 default object size and silently drops fullscreen on every viewer.
- `_deleteControls()` (disconnectedCallback) nulls EVERY `this[spec.key]`.
  Without it a re-attached viewer sees stale references, skips creation in
  `_createControls()`, and comes back with no chrome.
- `LayerControl.isEmpty()`: an empty layer control stays hidden even when
  `controls` is on (upstream's trailing check in `_showControls`). `_rebuildList`
  must NOT unhide itself — it records `_empty` and calls `viewer._toggleControls()`,
  otherwise it would override `controls=off` on the next rebuild.
- NOT a Leaflet-vs-OL necessity: `ol/control/Control` exposes `.element`, so a
  control that stays added hides exactly like Leaflet's. `setMap(null)` exists
  but nothing obliges you to use it for visibility.
- PARITY DETAIL: ScaleBar's `.mapml-screen-reader-output-scale` live region goes
  in the MAP container (OL: `map.getViewport()`), not the control's element —
  upstream does `map._container.insertAdjacentHTML`. So `noscale` hides the
  scale bar but leaves the live region attached, in BOTH ports.

### Reference discipline
- MapML-MapLibre is REFERENCE-ONLY: mine its commit history for slice ORDER and
  test-triage (`tests-migration.md`, `TODO.md`), NOT its clean-room architecture.
  Plan of record: `.github/prompts/plan-portMapMlJsToOpenLayers.prompt.md`.

### `<map is="web-map">` legacy viewer (Phase 2 backfill) — DONE
- MapML.js ships web-map.js as a FULL DUPLICATE of mapml-viewer.js. The OL port
  does NOT duplicate: mapml-viewer.js's class body is wrapped in a class-factory
  `export const MapmlViewerMixin = (Base) => class extends Base { … }`, and both
  `HTMLMapmlViewerElement extends MapmlViewerMixin(HTMLElement)` and (new)
  `HTMLWebMapElement extends MapmlViewerMixin(HTMLMapElement)` share it. The
  mixin nesting re-indents the whole file by 2 spaces (a one-time Prettier diff)
  — expected, don't fight it. web-map.js overrides ONLY the seams that differ.
- WHY a `<map>` can't just be the shadow host: an HTMLMapElement can't
  `attachShadow`. So web-map hosts the map chrome on a child
  `<div class="mapml-web-map">` (display:contents) and attaches the shadow to
  THAT (ported from MapML.js web-map.js). Two mixin seams make this overridable:
  `_attachShadowRoot()` (default `this.shadowRoot||this.attachShadow`; web-map
  builds the div + returns its shadow) and `_createSizeStyle(shadow)` (default
  `:host{…300x150}` in shadow; web-map injects one shared light-DOM
  `#web-map-default-style` keyed to `[is="web-map"]`).
- NEW SHARED ACCESSOR `viewer.renderRoot` (getter on the mixin, returns
  `this._renderRoot` set in `_initShadowRoot`): code that needs the map's shadow
  root MUST read `.renderRoot`, NOT `.shadowRoot` (which is null for web-map).
  Retrofitted the 3 external readers of the VIEWER's shadow root:
  layerControlUtils.js (drag hit-test), AnnounceMovement.js (`<output>` insert),
  FeatureIndex.js (activeElement). `layer.shadowRoot` (remote-content graft on
  `<map-layer>`/`<map-link>`) is a DIFFERENT shadow root — leave those alone.
- web-map overrides: `get areas`, `_changeWidth/_changeHeight`
  (inline style on the `<map>` element itself + `_container`, ported from
  web-map.js — NOT the `:host` size-rule poke the autonomous viewer uses),
  `_initShadowRoot` (super + a light-DOM `<style>` hiding `[is="web-map"] >
  :not(area):not(.mapml-web-map)`), and `disconnectedCallback` (super + tear
  down the div). Everything else (controls, history, projection switch, feature
  index, matchMedia, locate…) is inherited unchanged.
- HOST RESOLUTION: children find their viewer via the selector
  `'mapml-viewer,map[is="web-map"]'` — updated map-layer.js (closest ×3),
  map-extent.js + map-link.js (Util.getClosest), and map-caption.js
  (`parentElement.matches(...)`, was `nodeName==='MAPML-VIEWER'`). Any NEW
  host-resolving code must use this combined selector.
- Registration: web-map.js self-registers
  `customElements.define('web-map', HTMLWebMapElement, { extends: 'map' })`
  (customized built-in) and index.js imports it → same bundle as MapML.js.
  `<mapml-viewer>` is defined in index.js, AFTER web-map (not in
  mapml-viewer.js, which web-map.js imports): a `<mapml-viewer>` in a
  `<map is="web-map">` is that map's JS fallback and stays inert when the map
  upgraded, which `Util.isFallbackMap(viewer)` can only tell once web-map is
  defined. Same order in MapML.js and MapML-MapLibre.
  Usage is `<map is="web-map">`; the element is Chromium-only (customized
  built-ins are unsupported in WebKit — fine for the Playwright suite).
- Tests: moved to the cross-port suite, mapml-test api/domApi-web-map.test.js
  and the web-map/ specs; test/web-map.test.js and its fixture were deleted.
  Playwright CSS locators pierce the OPEN shadow on the child div; in-page
  reads use `el.renderRoot` or
  `el.querySelector('div.mapml-web-map').shadowRoot`.
- DEFERRED: `<area>`/`usemap` poster-image integration (the client-side
  image-map story) and web-map's extra Leaflet-event re-dispatch surface
  (mouse*/move*/zoom* CustomEvents) — no upstream tests exercise them here.

### AnnounceMovement (a11y live-region movement announcements) — DONE
- Port of MapML.js `handlers/AnnounceMovement.js` (a Leaflet `Handler`) to a
  plain enable/disable class `src/mapml/handlers/AnnounceMovement.js` (matching
  the other OL handlers). Opt-in via `M.options.announceMovement` (a
  `<map-options>` element); gated in `mapml-viewer._createMap` right AFTER
  `this._history.enable()` so its `moveend` listener fires after MapHistory has
  recorded the move (the OL analog of MapML.js running `_addToHistory()` before
  dispatching `map-moveend`). Disabled in `disconnectedCallback`.
- Live region: a visually-hidden `<output class=mapml-screen-reader-output
  role=status aria-live=polite aria-atomic=true>` inserted as the shadow root's
  FIRST child (via `shadow.insertBefore(output, shadow.firstChild)`) so
  `shadowRoot.querySelector('output')` returns IT, ahead of the feature-index
  overlay's own `<output>` (which lives in `map.getViewport()`) — matches the
  upstream test selector. CSS is a new `announceMovement.css.js` (bare
  `.mapml-screen-reader-output` rule, ported 1:1 from mapml.css) joined into the
  viewer shadow `<style>`.
- announceBounds parity: current view PCRS bounds come straight from
  `view.calculateExtent(map.getSize())` (OL view extent IS PCRS — no
  `pixelToPCRSBounds`). `totalLayerBounds` computed on demand (like MapLibre)
  by unioning `layerEl.extent` -> `Util.extentToBounds(extent,'pcrs')` over
  `viewer.layers`; `Bounds.overlaps` gates visibility. Out-of-bounds path reads
  `viewer._history._history[_historyIndex]`/`[-1]`, calls `viewer.back()`, then
  `history._history.pop()` to trim the invalid tail (MapML.js `back()` +
  `_history.pop()`). The bounce replay's `moveend` re-runs the handler in-bounds
  (MapHistory's `_traversalCall` guard stops re-recording, NOT re-announcing),
  so it re-announces the restored zoom — this is why the upstream test sees the
  transient direction message THEN "zoom level N".
- N/S FLIP: PCRS y increases northward (Leaflet pixel-bounds y increases
  southward), so `outOfBoundsPos.center[1] > inBoundsPos.center[1]` => amNorthBound
  (opposite sign to MapML.js's `.y <`). East/West use center[0] same as MapML.js.
  `_wasDragged` set on OL `pointerdrag` (analog of Leaflet draggable `dragstart`)
  drives amDraggedOut.
- ZOOM ROUNDING (OL-specific): OL's resolution constraint can leave a FRACTIONAL
  zoom — zooming out clamps to the level that fills the viewport, so a 400px-tall
  map settles at ~0.857 not 0 and never equals `getMinZoom()`. The keyboard zoom
  is whole-level (Leaflet-like), so the handler rounds `view.getZoom()` (and the
  history prevZoom / out-vs-in zoom compare) with `Math.round` for clean
  "zoom level N" text AND to make the amMinZoom/amMaxZoom `mapZoom===min/maxZoom`
  gate reachable. FIXTURE COROLLARY: to reach integer zoom 0 in OSMTILE the
  viewer must be no bigger than 256×256 (a 256px tile fills the viewport at
  z0); a larger map can't zoom out to an integer min. The cross-port OSMTILE
  fixtures therefore use a layer whose min zoom is 2.
- min/max source: `view.getMinZoom()`/`getMaxZoom()` (0 .. resolutions-1) stand
  in for MapML.js's `_layersMinZoom`/`getMaxZoom()` — the OL viewer doesn't track
  a per-layer min zoom.
- focusAnnouncement: MapML.js keys off a `mapfocused` event; the OL viewer rests
  focus on the HOST on first Tab, so the handler listens for `focus` on the host
  and temporarily sets `aria-roledescription="region {zoom}"` on `_container`
  (cleared after 2s), same as MapML.js.
- Tests: moved to the cross-port suite, mapml-test
  test/e2e/core/announceMovement.test.js (CBMTILE on upstream's fixtures +
  OSMTILE counterparts, both viewer elements); the OL-only test and fixture
  were deleted. It records every announcement with a MutationObserver on the
  `<output>`, so the transient direction text (overwritten by the in-bounds
  re-announce after the bounce) is caught deterministically.
- WEB-MAP KEYBOARD: OL listens for keys on its target's SHADOW HOST and drops
  any keydown not targeted at that host or inside its shadow root
  (Map.handleMapBrowserEvent). For web-map that host is the inner
  `div.mapml-web-map`, but focus rests on the `<map>`, so arrow/+/- were dead
  (`keyboardEventTarget: this` does NOT help - the target check still fails).
  web-map.js `_setUpEvents` forwards the `<map>`'s own keydowns to the div as a
  non-bubbling cancelable clone (and preventDefaults the original if the clone
  was cancelled); `_removeEvents` detaches it.

### Phase 11 — `<map-a>` feature links (DONE)
- `src/map-a.js` (HTMLAnchorElement) = thin href/target/type/inplace attr
  surface, registered in index.js. (MapML.js's map-a.js is a dead, buggy,
  unregistered stub — `<map-a>` is inert markup there; the OL port fixes the bugs
  and registers it so `map-feature:has(map-a)` + attr reflection are real.)
- Links are extracted at PARSE time (OL canvas has no per-feature DOM to attach
  to, unlike MapML.js Path.attachLinkHandler on SVG). `parseGeometry.js`
  `resolveGeometryRoot(geomEl)` descends consecutive MAP-A/MAP-SPAN wrappers under
  `<map-geometry>`, returns the wrapper as `root` (so the shape `:scope >` queries
  run relative to it) + the first `<map-a href>` as `{url,target?,type?,inPlace?}`.
  CRITICAL FIX: the old parseGeometry queried `:scope > map-point` off `geomEl`,
  which MISSED map-a-wrapped shapes (they never rendered). parseGeometry now
  returns `{geometry,bounds,link}`; MapFeatureLayer.createGeometry stamps
  `olFeature._featureLink = link`.
- `Util._handleLink(link, viewer, layerEl)` ported 1:1 (Leaflet leafletLayer arg
  -> OL viewer [mapEl] + source `<map-layer>`). Security allowlist (http/https
  only) kept verbatim. New: `viewer.zoomTo(lat,lon,zoom)` (transform 4326->view
  proj + setCenter/setZoom) and `map-layer.zoomTo()` (view.fit(this.bounds));
  exposed `M.Util = Util` in GlobalM.js.
- Click routing (both FeatureInteraction._onSingleClick and map-feature.click()):
  dispatch cancelable `click`, then if `_featureLink` && !defaultPrevented ->
  `FeatureInteraction.activateLink` (link.visited=true, re-resolve the style,
  Util._handleLink), RETURN (no popup). Links and popups are mutually exclusive (MapML.js role=link vs
  role=button). Hover shows `.mapml-link-preview > p` toast (resolved href)
  INSTEAD of the caption tooltip for link features; CSS ported 1:1 from mapml.css
  into featureInteraction.css.js, toast in map.getViewport() toggled via `hidden`.
- LINK COLOURS (cross-port CONTRACT "Link colours"): a linked feature's style
  probe gets MapML.js's link presentation attributes in `_ensureProbe`
  (`stroke` `#0000EE`, `#6c00a2` once `link.visited`, 1px, opaque, solid;
  classes `map-a`/`map-a-visited`), so author CSS still wins, and
  `_isStyled` is true for any `_featureLink` (no DEFAULT_STYLE). Following a
  link just re-resolves the style (`activateLink` -> `_applyStyle`).
- Tests: moved to the cross-port suite, mapml-test core/featureLinks.test.js
  (pointer and link colours on featureLinksPointer*.html),
  elements/map-a/map-a-api.test.js and core/linkTypes.test.js;
  test/map-a.test.js and its fixture were deleted.
- DEFERRED: `_parent` projection-change traversal (untested here). Inline
  sub-ring `<map-a>` INSIDE `<map-coordinates>` + tabindex is DONE — see the
  `<map-a>` section further down.


### Phase 11 — pmtiles vector tiles (DONE; MVT XYZ deferred)
- `<map-link rel="tile" type="application/pmtiles">` renders a pmtiles archive as
  an `ol/layer/VectorTile`. Deps added: `ol-pmtiles` (`PMTilesVectorSource`) +
  `ol-mapbox-style` (`stylefunction`). New `src/mapml/layers/TemplatedPMTilesLayer.js`
  (mirrors MapML.js filename) builds the layer; map-link.js `_applyTile` branches
  on `type` → `_applyVectorTile()`.
- STYLE CONTRACT: adopted the MapML-MapLibre format over MapML.js's idiosyncratic
  `application/pmtiles+stylesheet` protomaps-leaflet ES-module rules (USER
  PREFERENCE — Mapbox-based, less idiosyncratic). The stylesheet is
  `<map-link rel="stylesheet" type="application/vnd.maplibre-style+json">` = a
  Mapbox/MapLibre style-spec `{version:8, layers[]}` object. map-link.js
  `_applyStylesheet` branches on that MIME → `_applyVectorStyleSheet()` (fetch
  JSON once, cache `_glStyle`, expose `whenStyleReady()`); the tile link discovers
  the first `:not([disabled])` sibling via `_findVectorStyleLink()` (same scope
  selector shape as MapML.js) and `await`s it before building the layer.
- ol-mapbox-style `stylefunction` GOTCHAS (both load-bearing, verified by reading
  its source): (1) it REQUIRES `glStyle.sources[layer.source]` to exist and be
  `type:'vector'|'geojson'`, and each style layer to carry a `source` id — the
  MapML style link has neither (source injected at runtime). FIX in
  TemplatedPMTilesLayer `_applyGlStyle`: synthesize `sources:{'mapml-vector':{type:
  'vector'}}` + stamp EVERY layer's `source` (overwriting one the layer names:
  published styles' layers all name one, e.g. CBMT's `"source":"esri"`, and
  keeping it made stylefunction match no layer, so nothing drew), then
  `stylefunction(layer, glStyleForOL, 'mapml-vector')`. (2) per-feature source-layer is read as
  `feature.getProperties()[source.format_.layerName_ ?? 'mvt:layer']`; OL's
  `ol/format/MVT` defaults `layerName_='layer'` and ol-pmtiles uses a bare
  `new MVT()`, so features carry their source-layer under `'layer'` and match
  automatically — NO format override needed.
- ZOOM+1 wrinkle RESOLVED for free: ol-pmtiles builds the source tile grid from
  the archive HEADER with `tileSize:512` (createXYZ), so the 512px-tile data-zoom
  vs 256px display-zoom offset is handled by OL's `getZForResolution`. Do NOT
  override the source projection/tileGrid — OSMTILE.code IS 'EPSG:3857', the view
  projection == the built-in 3857, and PMTilesVectorSource defaults to 3857, so it
  all aligns. Style minzoom/maxzoom evaluate against VIEW zoom (via
  `stylefunction`'s default resolutions), matching MapLibre semantics.
- Projection gate: pmtiles ARCHIVES only in OSMTILE (PMTiles is Web Mercator;
  mirrors MapML.js TemplatedPMTilesLayer.isVisible) — `_applyVectorTile`
  warns+skips otherwise. `{z}/{x}/{y}` MVT links draw in ANY TCRS (built-in
  or custom), on the extent's tile grid: the `vector-tile-projections`
  capability, which MapML.js lacks and MapML-MapLibre has (a zoom lower, as
  ever; mapml-test CONTRACT.md
  "Vector tile projections"; experiments/styling/vector-tile-styles/lambert/,
  NRCan's EPSG:3978 CBMT tiles in a custom TCRS). A custom TCRS's `tilesize`
  is ignored by `getTileGrid` (always 256, as MapML.js's TemplatedTileLayer
  ignores it): describe a 512px-tile service as 256px tiles at twice its
  resolutions.
- `declutter:true` on the VectorTile layer (label/symbol dedup). `getDeclutter()`
  returns a truthy GROUP-ID STRING, not `true` (test asserts truthy).
- The pmtiles archive (PROTOMAPS-SCHEMA basemap: earth/water/landuse/roads/
  boundaries/places/pois/…, NOT the GeoServer streams/roads/restricted data —
  read the header to confirm source-layers) is served with HTTP range requests
  (`206 Partial Content`), which pmtiles needs.
- NO CLIPPING: the VectorTile layer gets no `setExtent` (user decision, MapML.js
  parity: protomaps-leaflet gets no bounds). The link's extent only decides
  `isVisible`, and every tile in view is drawn. Clipping made a pmtiles link
  with a `<map-meta name="extent">` draw nothing at z0 (the box was <1px).
- `isVisible()` is false for a vector tile link until `_pmtilesLayer` exists
  (MapML.js asks its `_templatedLayer`), so a link with no stylesheet, or whose
  stylesheet failed to load, leaves its extent/layer `disabled`;
  `_applyVectorTile` re-runs the layer's `_validateDisabled` once the layer is
  built. It also builds nothing without `_templateVars` (a tref naming a
  variable no `<map-input>` gives).
- Tests: moved to the cross-port suite, mapml-test
  test/e2e/layers/templatedPMTilesMVTLayer.test.js (drawing with the style
  JSON judged by colours, missing/failed stylesheet, CBMTILE, out of bounds,
  unbound variables, custom MVT styles); test/pmtiles.test.js and its fixtures
  were deleted.
- DEFERRED: XYZ MVT (`application/vnd.mapbox-vector-tile`, `{z}/{x}/{y}.mvt`) —
  map-link.js has the type branch stubbed with a warn; the follow-up reuses the
  same style-JSON pipeline with `ol/source/VectorTile`+`ol/format/MVT` instead of
  PMTilesVectorSource, plus tref `{name}`→`{z}/{x}/{y}` rewriting via
  `_toOLTemplate`. Also deferred: runtime disabled-swap between two sibling
  stylesheets, `media` on the style link, glyph (web-font) handling,
  opacity cascade onto vector style layers. (Sprites: done, below.)

### Phase 11 — MVT XYZ vector tiles (DONE; follow-up to pmtiles)
- `<map-link rel="tile" type="application/vnd.mapbox-vector-tile">` now renders
  via `ol/source/VectorTile` + `ol/format/MVT`, reusing the whole pmtiles
  style-JSON pipeline. TemplatedPMTilesLayer.js (unchanged name — mirrors
  MapML.js, which handles BOTH flavours in one file) branches on `options.type`:
  `'mvt'` → VectorTileSource({projection, tileGrid, format:new MVT(), url}) vs
  `'pmtiles'` → PMTilesVectorSource({url}). map-link.js `_applyTile` routes both
  vector types to one `_applyVectorTile(kind)`.
- ZOOM GRID: MVT uses the extent's MapML `getTileGrid(mProj)` (256px) so
  tilematrix zoom == map zoom (1:1), same as the RASTER tile path. This DIFFERS
  from pmtiles (ol-pmtiles builds a 512px grid from the archive header → data
  zoom = display-1). So GeoServer WMTS MVT tiles at tilematrix z render at map
  zoom z. That is the contract (mapml-test CONTRACT.md "Vector tile zooms",
  open issue 3): MapML.js now gives protomaps `levelDiff: 0` for MVT;
  MapML-MapLibre can't (MapLibre draws only 512px vector tiles,
  prushforth/MapML-MapLibre#3), hence the z11 tiles in the test data. The
  grid is cut at the zoom input's `maxNativeZoom`, so past it (shown by a
  zoom meta) OL draws the max's tiles scaled instead of asking for tiles
  that don't exist (cross-port templatedPMTilesMVTLayer, MaxZoom fixture).
- url: `_toOLTemplate(tref, extent.getInputs())` rewrites author var names to OL
  `{z}/{x}/{y}` (order preserved, so `{z}/{y}/{x}.mvt` stays valid — OL fills
  placeholders by name). pmtiles url stays `new URL(tref, getBase())` (archive).
- STYLE ZOOM == TILE ZOOM: for MVT, `stylefunction` gets the MapML grid's
  `resolutions` (map-link `options.resolutions = grid.getResolutions()`), so
  style minzoom/maxzoom/zoom functions are evaluated at the tile zoom drawn,
  as MapML.js's protomaps rules are (levelDiff 0). With ol-mapbox-style's
  default 512px resolutions they were a zoom lower than the tiles, and a
  published style (CBMT: source-layers per tile level, e.g. `Road/Med/(4-7)`)
  lost every layer whose level didn't match. pmtiles keeps the default (its
  grid is 512px, so the two already agree). mapml-test CONTRACT.md "Vector
  tile zooms".
- SPRITES: `_loadSprites` fetches the style's `sprite` (string or `[{id,url}]`,
  resolved against the style link's `href`, `@2x` at devicePixelRatio >= 1.5,
  as ol-mapbox-style applyStyle does) and re-runs `stylefunction` with
  `spriteData`/`spriteImageUrl`; the layer draws without icons meanwhile.
  `withoutNonSdfIconColor` drops `icon-color` from layers whose icons aren't
  SDF: ol-mapbox-style tints every icon with it (and HIDES one whose colour is
  transparent, as CBMT's `rgba(255,255,255,0)`), MapLibre only SDF icons.
  Glyphs are not loaded: labels use the font names as CSS fonts.
  Experiment: experiments/styling/vector-tile-styles/.
- `_findVectorStyleLink` FIX (needed for remote themed layers): the remote
  (`map-layer src`) branch used `getRootNode().querySelector(':host > '+s)`, but
  `:host` does NOT match in ShadowRoot.querySelector — replaced with
  `root.querySelector(s)` (the grafted `<map-head>` stylesheet is a shadow-root
  child). Inline branch (Util.getClosest `:has()`) unchanged.
- Tests: moved to the cross-port suite with pmtiles' (above);
  test/mvt.test.js and its fixtures were deleted. Its data has the Spearfish
  MVT tiles at z11 AND z12, since MapML.js/MapLibre ask for z11 at map zoom 12
  and OL for z12 (mapml-test docs/OPEN-ISSUES.md, issue 3).
- EXPERIMENT (experiments/vector-tiles/pmtiles/ol/): OL twin of the leaflet demo.
  light.mapml/dark.mapml are REMOTE themed layers (`rel=self style`/`rel=style`
  switch the `<map-layer src>`), each linking a MapLibre style JSON
  (light.json/dark.json, protomaps basemap schema for spearfish.pmtiles) +
  the pmtiles archive (`tref="../spearfish.pmtiles"`). spearfish-vectors.json is
  the hand-translated pmtilesRules.js (protomaps-leaflet symbolizers →
  fill/line/circle + a `str1` symbol label; square archsites became a circle —
  no MapLibre square without a sprite). Viewer starts at zoom 12, like the other
  ports' (z12 MVT tiles added for OL). NOTE: experiment rule/style keying uses `import.meta.url` in the
  leaflet/ theme .js so it matches on any origin (localhost + maps4html.org);
  the OL side uses relative `href` on the style link (resolved via getBase), so
  no origin hard-coding. Live-server can't serve pmtiles (no HTTP Range) — use a
  range-capable server locally.

### Phase 12 — viewer `matchMedia(query)` API (DONE; media= attr deferred)
- Ported 1:1 from MapML.js `src/mapml/elementSupport/viewers/matchMedia.js` to
  `src/mapml/elementSupport/viewers/matchMedia.js`. Same deps added to
  package.json (`media-query-parser@^3.0.2`, `media-query-solver@^0.1.3`). The
  function body is byte-for-byte identical EXCEPT `M.options.contentPreference`
  → `window.M.options.contentPreference` (the global on window). It reads
  `map.projection` / `map.zoom` / `map.extent` off the viewer element (`this`),
  all of which the OL viewer already exposes; `map.extent.topLeft/bottomRight
  .pcrs.horizontal/vertical` comes from `Util._convertAndFormatPCRS` (OL view
  extent IS PCRS), so the map-scoped features read exactly as upstream.
- Wired via a class method `matchMedia(query){ return matchMedia.call(this,
  query); }` on HTMLMapmlViewerElement (MapML.js uses a prototype assignment;
  same effect). Import added near the Util import.
- LIVE `change` events need two viewer-dispatched DOM events the OL viewer
  didn't emit before (matchMedia's `observeProperties` subscribes to them on
  `this`): (1) `map-moveend` — now dispatched in `_createMap`'s `moveend`
  handler AFTER `_updateMapCenter()` (so the `zoom` attribute the `map.zoom`
  getter reads is current); (2) `map-projectionchange` — new `projection` case
  in `attributeChangedCallback` (guarded `oldValue !== newValue`). `projection`
  was ALREADY in observedAttributes but had no case; live projection
  re-rendering stays deferred (Path B), the event just lets `map-projection`
  matchers re-evaluate. Util.js link-traversal already listened for
  `map-projectionchange` (previously never fired → 5s timeout); now it fires.
- `zoomend` DOM event: MapML.js re-dispatches Leaflet's full map event surface
  (`movestart`/`move`/`moveend`/`zoomstart`/`zoom`/`zoomend`/mouse*) as viewer
  CustomEvents; OL has NO native `zoomend` (a zoom completes as part of
  `moveend`). The map-zoom dynamic-styling experiment
  (experiments/styling/media-queries/match-media/map-zoom) rewrites `<map-style>`
  in a `zoomend` listener, so the feature colour never updated. FIX: the
  `moveend` handler tracks `_lastZoom = Math.round(view.getZoom())` and dispatches
  `zoomend` only when the integer zoom changes (a pure pan fires `map-moveend`
  but NOT `zoomend`). The `<map-style>` MutationObserver then re-restyles. The
  broader event forwarding (movestart/move/mouse*) is NOT ported yet — add on
  demand. Regression: mapml-test api/matchMedia/map-zoom.test.js.
- Tests: all moved to the cross-port suite, mapml-test
  test/e2e/api/matchMedia/*.test.js (test/match-media.test.js and its fixture
  were deleted). A spec needing another locale should use `test.use({ locale })`
  rather than `chromium.launch()` + `newContext`, which doesn't inherit the
  playwright.config `use.baseURL`.
- NEXT: `media=` attribute on `<map-layer>`/`<map-link>`/`<map-style>` (the
  `<map-style media>` TODO already noted in map-style.js) — register a
  `viewer.matchMedia(mediaAttr)` matcher per element, toggle its
  visibility/inclusion on `change`. That's the slice this API was staged for.

### Disabled cascade (layer → extent → link) — VALIDATED + tests ported
- The a11y "disabled" state (a layer-control STYLE — italic label + disabled
  checkbox — more than a functional state) cascades bottom-up and is COMPLETE:
  `map-link.isVisible()` (disabled? / has `_templateVars`? / bounds.overlaps +
  zoom in range) → `map-extent._validateDisabled()` (`!_projectionMatch()` OR
  every template link invisible ⇒ extent `disabled`) →
  `map-layer._validateDisabled()` (every extent AND inline MapFeatureLayer/
  MapTileLayer sublayer disabled, count===total && !=0 ⇒ layer `disabled`).
  Deferred `setTimeout(0)`, wired to map `moveend`; `toggleLayerControlDisabled`
  italicizes labels/opacity/style/select + disables checkbox+slider.
- `disabled` is a READ-ONLY reflected attribute: author writes are overwritten
  by the next `_validateDisabled` (verified by test). Query links participate in
  the cascade purely by bounds/zoom with NO fetch — ideal for hermetic tests.
- map-extent `_validateDisabled` NOW calls `_handleChange()` (was previously
  omitted): `this._extentGroup?.setVisible(this.checked && !this.disabled)`, the
  OL analog of MapML.js add/removing `_extentLayer`. REQUIRED for live projection
  switching — a projection-MISMATCHED extent otherwise stays visible and draws
  garbage (`_applyTile` uses `viewer.projection` for the tile grid, so an OSMTILE
  extent under a CBMTILE view requests OSMTILE URLs at CBMTILE coords). Also
  routed the `checked` attributeChangedCallback branch through `_handleChange`.
  Layer media-query early-return (`_mql`) still deferred (matchMedia).
- Tests: moved to the cross-port suite, mapml-test
  test/e2e/layers/multipleExtents.test.js (one extent out of bounds, all out,
  back in, an extent out of its zoom range; the layer control's italics and
  disabled checkboxes/sliders), elements/map-link/map-link.test.js (queryable
  out of bounds) and core/layerAttributes.test.js (author disabled reset on
  move); test/disabled-cascade.test.js and its fixture were deleted.
  The templated-features case (disabled out of bounds, enabled and fetched
  again back in) is in mapml-test layers/templatedFeatures.test.js;
  test/templated-features.test.js and its fixtures were deleted.
  Projection-mismatch branch is covered by mapml-test
  mapml-viewer/customTCRS.test.js (custom-projection-disable.test.js was
  deleted).
- RE-VERIFIED end-to-end (probe across every layer type): layer + extent
  `disabled` reflection, label italic, checkbox/opacity-slider disabled,
  `<map-select>` details italic+disabled (`_selectdetails`) and the alternate-
  style radios (`_styles`) all work for inline AND remote (`map-layer src`)
  layers, static features/tiles, templated image/features/tiles, text/mapml
  tiles and MVT. The shared "label goes italic out of zoom range" spec is
  the cross-port mapml-test layers/general/isVisible.js (the port's own
  test/helpers/isVisible.js was deleted with its last users).
- NOT A BUG: a template link with no location `<map-input>`s and no
  `<map-meta name=extent>` (e.g. the pmtiles archive link, or a tile template
  whose x/y inputs carry no min/max) falls back to the WHOLE projection bounds,
  so it is never bounds-disabled — only zoom bounds and projection mismatch can
  disable it. Same as MapML.js.
### Author-set `disabled` on `<map-link>` (upstream map-link-disabled) — DONE
- PORT BUG FIXED: `map-link.connectedCallback` called `_initTemplateVars()`
  UNCONDITIONALLY, so a link carrying an author `disabled` attribute at upgrade
  still got `_templateVars` — hence a non-null `link.extent` and a bounds
  contribution to its `<map-extent>`. MapML.js only runs `_initTemplateVars()`
  inside the `if (!this.disabled)` branch. The template-var setup (plus the
  query-link role map + shadow root, which MapML.js does in
  `_createTemplatedLink`) is now factored into `map-link._setupTemplateVars()`,
  called from BOTH connectedCallback (guarded by `!this.disabled`) and
  `_enableLink()` — the latter is why the extraction was needed: re-enabling a
  query link has to rebuild its query vars/shadow root, not just its template.
- Tests: moved to the cross-port suite, mapml-test
  test/e2e/elements/map-link/map-link-disabled.test.js (tile, image, features,
  stylesheet and query links toggled, and links disabled when they connect,
  judged by pixels, the query popup and `extent`, in OSMTILE and CBMTILE);
  test/map-link-disabled.test.js and its fixtures were deleted.
- FIXTURE GOTCHA: a `.mapml` document is parsed with `DOMParser('text/xml')`, so
  boolean attributes MUST be written `checked="checked" hidden="hidden"` — bare
  `checked`/`hidden` is a fatal XML parse error and the layer silently logs
  "Error fetching layer content". (Inline HTML fixtures are unaffected.)

### A lone `<map-point>` feature's extent is a TILE, not a dot — DONE
- MapML.js `map-feature.js` `_memoizeExtent` ends with a special case: when a
  feature's only shape is a `<map-point>`, the PCRS box is replaced by
  `pixel ± tileCenter` at the feature's zoom, i.e. a 256px tile-sized box
  centred on the point. Without it a point contributes an EMPTY box and the
  owning layer's bounds collapse — visible as "no bounds rectangle for this
  layer" in debug mode.
- The OL port HAD the point branch in `map-feature._memoizeExtent`, but
  `MapFeatureLayer.createGeometry` stamped `olFeature._pcrsBounds` from
  `parseGeometry`'s raw geometry bounds, so `layerBounds` (and therefore
  `<map-layer>.extent`) never saw it. Upstream takes the static/query layer's
  per-feature bounds from `Util.extentToBounds(feature.extent,'PCRS')` — the
  port now does the same, gated on `this._static || this._query` (QueryHandler
  passes `query: true`). Templated/tiled runs keep the parsed bounds, as
  upstream (their bounds come from the link's extent).
- MapML-MapLibre had the gap one level lower: `MapFeature.pcrsBounds` returned
  `shapesToPcrsBounds` unpadded. New `core/feature.ts pointBoundsToTileBounds`
  (PCRS→TCRS ± half a tile→PCRS, the 1:1 port of upstream's arithmetic) is
  applied in `pcrsBounds` when `shapes.length === 1 && kind === 'Point'`.
  `MapFeature.zoomTo()`'s "degenerate box" branch had to switch to a shape
  test, since a point's box is no longer zero-area.
- VERIFIED against the reference: the inline point layer of
  experiments/progressive-enhancement at z17 reports a 305.748 m box in all
  three implementations (OL differs in the 10th significant digit because it
  goes through the rounded resolutions table).
- FIXTURE COROLLARY: any test asserting a layer's extent must account for the
  padding of its point features (now cross-port
  elements/map-feature/map-feature-extent.test.js).

### Per-zoom feature RENDERING pruning (`_validateRendering`) — DONE
- MISSING-PORT BUG: `disabled` (a layer-control STYLE) and `rendered` are two
  DIFFERENT things. The port had the disabled cascade but no rendering pruning,
  so a `<map-feature>` outside its zoom range went italic in the layer control
  and KEPT DRAWING (reported on experiments/content-types/inline — "Dows Lake"
  at `map-meta zoom min=14,max=22` still painted at z13).
- Ported MapML.js `MapFeatureLayer._validateRendering` + `features/geometry.js
  _checkRender` to `MapFeatureLayer._validateRendering()/_checkRender(f, zoom)`.
  Leaflet detaches the feature's SVG `<g>`; the OL analog is REMOVING the
  ol/Feature from the VectorSource (kept in `this._features`, so layerBounds /
  zoomBounds / `_isVisible` / `<map-layer>.extent` are unchanged). Removal from
  the source also drops the feature from hit-testing AND from FeatureIndex's tab
  proxies (it reads `layer.getSource().getFeatures()`) — the OL equivalent of
  upstream's `featureIndex.cleanIndex()`. Per-feature flag `olFeature._rendered`
  tracks membership; `removeLayer` guards the source removal on it.
- GATE: upstream only binds this for `_context === 'static'`, so the port takes
  `new MapFeatureLayer({ static: true })` ONLY from `map-layer._createFeatureLayer()`
  (inline feature runs). Query results and templated/tiled runs are
  added/removed wholesale and must NOT prune (a query layer's `isVisible` is
  unconditionally true upstream).
- TRIGGER: Leaflet binds `zoomend` per layer via `getEvents()`; OL has no
  per-layer event binding, so the owning `<map-layer>` drives it from the
  `moveend` handler it ALREADY registers for `_validateDisabled` (same
  bound-handler var, so teardown in `_onRemove` is unchanged). `addLayer` also
  calls `_validateRendering()` (matching upstream's addLayer), so a feature
  added while out of range never paints.
- The check is layer zoomBounds THEN the feature's own `_zoomBounds` (which
  `map-feature`'s min/max getters already fold `map-meta name=zoom` into), so
  per-feature granularity works: at z19 on the inline experiment only the
  `max=22` lake renders while the `max=18` features drop out.
- Test: cross-port mapml-test elements/map-feature/map-feature-rendering.test.js
  "A feature outside its min and max zoom is not drawn" (pixels and focus
  stop); test/feature.test.js was deleted.

### Live Projection Switch (Path B) — DONE
- Setting the viewer `projection` attribute now RE-RENDERS the OL map in the new
  CRS (was a deferred no-op that only dispatched `map-projectionchange`). Ported
  from MapML.js mapml-viewer.js attributeChangedCallback `case 'projection'`.
  `_createMap` stores `this._currentProjection`; the `projection` case calls
  `whenProjectionDefined(newValue).then(() => this._changeProjection(newValue))`
  guarded by `newValue !== this._currentProjection`.
- OL View projection is immutable, so `_changeProjection` builds a NEW View
  (`new View({projection:getProjection(mProj), center:transform([lon,lat],4326,
  code), zoom, resolutions})`) and `map.setView(view)` — do NOT mutate in place
  (less fragile than Leaflet #2553). Controls/attribution/interactions/MapKeyboard
  and the Map's moveend/history listeners live on the MAP not the View, so they
  survive setView untouched. Steps: save lat/lon and the zoom that KEEPS THE
  SCALE (`nearestZoomTo`: the new CRS's level nearest the current resolution by
  ratio, both in METRES per pixel via `metresPerUnit` — comparing WGS84's
  degrees with metres sent OSMTILE z3 to WGS84 z0 and back to z18; contract
  "Projection change", which MapML.js and MapLibre adopted from this port) →
  setView → disable AnnounceMovement → re-attach every layer (removeChild/
  appendChild, after `layer._createReadyPromise()` so the awaited whenReady is
  fresh — the OL layer stores readiness in a PROMISE, unlike MapML.js's polling,
  so re-attach alone won't reset it) awaiting `Promise.allSettled` → single-layer
  case `view.setMinZoom/MaxZoom` from `layers[0].extent.zoom` → `zoomTo` →
  re-enable AnnounceMovement → `if(_debug) for(i<2) toggleDebug()` →
  `_history.reset()` → `setTimeout(0)` dispatch `map-projectionchange` (deferred
  so map-extent.disabled settles first). removeChild/appendChild (NOT `_reload`)
  is required so inline `<map-extent>`/`<map-link>` children rebuild tile grids.
- SINGLE-LAYER AUTO-NEGOTIATION: a LONE `<map-layer>` whose CRS ≠ the map's makes
  map-layer `selectAlternateOrChangeProjection` Path B revert the whole map to
  the layer's own CRS (MapML.js-faithful; terminates after 1 bounce). So flipping
  a single-OSMTILE-layer map to CBMTILE flips straight back; the real
  map-projection experiment has TWO layers so CBMTILE sticks + the OSMTILE layer
  disables. The match-media map-projection test appends a 2nd `<map-layer>`
  before flipping for this reason.
- PATH B READINESS: the lone layer's whenReady must NOT resolve when it asks for
  the switch (MapML.js's polling whenReady only resolves once the layer is built
  in the new projection). `_changeProjection` keeps the resolvers of any layer
  whose promise is still pending (`layer._ready.settled`, per promise) and
  settles it from the re-attached layer only AFTER its own view restore
  (`zoomTo(lat, lon, zoom)`). Resolving early let `Util._handleLink`'s
  `layer.zoomTo()` run first and the restore undo it (a `_self` link to a layer
  in another projection never showed that layer). `_handleLink` itself (ported
  1:1 with MapML.js) waits for `map-projectionchange` whenever the projection
  changed while the new layer loaded, not only for `_parent`.
- Tests: cross-port mapml-test core/projectionChange.test.js (link traversals,
  debug redraw, centre + scale kept, WGS84 round trip, layer state, lone layer
  switches the map); test/projection-switch.test.js was deleted.
- NEXT: the `media=` attribute slice lets the experiment's
  `data-media="(map-projection: CBMTILE)"` auto-hide the non-matching layer
  (replacing the demo's manual JS `hideLayer`).

### `<map-link rel="tile" type="text/mapml">` (per-tile MapML documents) — DONE
- New `src/mapml/layers/TemplatedTileLayer.js` (mirrors the MapML.js filename)
  EXTENDS `TemplatedFeaturesOrTilesLayer` and overrides only `_load()`: instead
  of ONE viewport-sized fetch it clips the view extent to the template's extent,
  enumerates the covering tile coords via `tileGrid.getTileRangeForExtentAndZ`,
  fetches/parses each per-tile MapML doc, and grafts them all into the link's
  shadow root. Everything else (position-keyed `_layerRegistry`, MapTileLayer /
  MapFeatureLayer runs, style fan-out, teardown, `refresh`, `_disableLink`,
  `_getTemplatedFeatureLayer` style targeting) is INHERITED — `_applyMapmlTile`
  assigns the controller to `this._featuresLayer`, the same field `rel=features`
  uses, so all the existing plumbing applies unchanged.
- Per-tile URLs reuse the link's existing `_tileUrl(tileVars, tileCoord,
  tileGrid)` from the templated-BBOX raster slice, so BOTH GeoServer shapes work
  with no new template code: WMTS `{z}`/`{x}`/`{y}` tilematrix tokens and the
  WMS-GetMap per-tile `{bbox}` corner tokens.
- WHY we own the moveend loop instead of hanging the fetch off a tile source
  (the MapML.js/Leaflet `createTile` analog): OL's tile cache serves a revisited
  cell from bytes WITHOUT re-invoking any loader, so harvested features would
  silently vanish on pan-back/zoom-back. The MapLibre port hit exactly this and
  had to bolt on a moveend re-harvest + parse-cache replay (commit 9ae02d9);
  driving the loop ourselves makes the problem structurally impossible.
- Clipping the enumeration to `extentBounds` is LOAD-BEARING, not an
  optimisation: MapLibre omitted it and out-of-extent tiles' unstyled features
  drew a halo around the real data. Caps: 256 cached docs, 128 cells per view.
- The documents' zoom is `clampZoom` of the map's (the link's native zooms
  `_tileZoomBounds()` and `step`), as for image and custom tiles. It used to
  clamp to the link's whole zoom range, so past the zoom input's `max` it
  fetched documents that don't exist and drew nothing (cross-port
  layers/templatedMapMLTileLayer).
- `TemplatedFeaturesOrTilesLayer` gained two small subclass affordances: the
  first `_load()` is deferred a microtask (so a subclass constructor finishes
  before the overridden `_load` reads its fields), and the graft step is factored
  into `_graft(mapml, {includeMeta, clone})`. `clone:true` imports copies so a
  CACHED parse can be grafted again; only the first doc contributes `<map-meta>`
  (cs/projection/zoom are per-document constants and map-feature reads the first
  match).
- REAL SHAPE of GeoServer's output (verified live, `mapmlusetiles:true;
  mapmlusefeatures:true`): the parent doc's `<map-extent>` has z/x/y tilematrix
  inputs + `rel=tile type=text/mapml`; each TILE doc carries ONE raster
  `<map-tile col row zoom src>` (the sfdem base), the `<map-feature>`s clipped to
  that tile, `<map-meta name="cs" content="pcrs">`, and NO styles (tiles are sent
  with `mapmlskipheadstyles:true`). Interleaved tile/feature runs across docs are
  geometrically disjoint (each doc is clipped to its own cell), so graft order
  never mis-stacks.
- RENDER ORDER = DOM ORDER PER DOCUMENT (cross-port CONTRACT "Drawing
  order", decided in mapml-test port tests batch 5; it replaced a
  tiles-under-features tiering). Sub-layers carry NO leaf zIndex (that leaks
  into OL's global flat sort — calculatePosition.js; map-tile.js gives a run
  under a `<map-link>` none), so the controller group paints in COLLECTION
  order. `_graft` stamps each `<map-tile>`/`<map-feature>` with `_docRun`, the
  index of its run in ITS OWN document, and `addLayer(subLayer, first)`
  inserts by the run's first element's `_docRun` (`insertByPosition`), so
  async creation order doesn't matter. A `rel=features` response is one
  document: plain DOM order (a tile after features covers them). The
  `text/mapml` tile documents grafted side by side draw all their first runs,
  then all their second runs, and so on: each tile in its DOM order (MapML.js
  draws each in its own SVG) without one tile's raster covering the edges of
  its neighbours' features. Plain DOM order across the whole shadow root (an
  earlier attempt, stashed) did exactly that.
- Tests: what text/mapml tiles draw is in the cross-port suite (mapml-test
  layers/templatedMapMLTileLayer, templatedFeaturesOrTilesLayer,
  templatedTileLayer). test/text-mapml-tiles.test.js keeps the port-only
  graft into the link's shadow root, on text-mapml-tiles.html +
  test/fixtures/mapml-tiles/12/{866..869}/{1481..1483}.mapml (72K, trimmed from a
  live GeoServer Spearfish capture, every `<map-span class="bbox">` case kept).
  Raster `<map-tile src>` rewritten to `/test/fixtures/tiles/12/{col}/{row}.png`
  so the standard `**/tiles/**` 1x1-png route makes it hermetic.
- DEFERRED (next slice): `<map-span class="bbox">` tile-boundary hiding. Tile
  docs mark the synthetic tile-clip edges as classed spans inside
  `<map-coordinates>` and rely on `.bbox{display:none}`; parseGeometry currently
  FLATTENS `<map-span>`, so those edges paint. MapLibre's fix (db1a375) emits the
  polygon fill plus one classed LineString per retained segment; the OL analog is
  a fill-only Polygon feature + a MultiLineString of the non-boundary segments.

### Custom tiles: `<map-link rel="tile">` without a `tref` — DONE
- MapML.js's "Custom Rendering API": the link fires `tileloadstart`
  ({x, y, zoom, appendTile(el)}) per tile and the author draws the tile.
  `src/mapml/layers/CustomTileLayer.js` is an `ol/layer/Layer` whose `render`
  returns its own DOM container (OL's DOM-layer hook), so the composite
  renderer gates it on visibility/zoom/extent like any layer; each frame lays
  out one `div.mapml-tile-group` per tile from the tile grid
  (`coordinateToPixelTransform` of the tile's corners). Tiles at the map's
  rounded zoom clamped to the native range (scaled beyond it); kept within
  Leaflet's keepBuffer (2); dropped when a frame doesn't render the layer
  (postrender check), so re-showing re-announces them, as Leaflet does.
- `_initTemplateVars` gives a tref-less TILE link MapML.js's placeholder
  template (`M.BLANK_TT_TREF` + every extent input), so it has an extent and
  `isVisible()`. Only `rel=tile`: other rels without a tref must keep a null
  `extent`. Tiles are NOT clipped to the link's extent (Leaflet doesn't).
- Cross-port spec: mapml-test layers/clientTemplatedTileLayer.test.js.

### `<map-tile>` draws only at its own zoom (MapTileLayer) — DONE
- As in MapML.js (a Leaflet GridLayer looking tiles up at its tile zoom), a
  `<map-tile>` is drawn only at the map zoom equal to its `zoom`. MapTileLayer's
  source is on the projection's FULL tile grid (`getTileGrid`), so cell
  `[z,x,y]` is the `<map-tile>` at zoom z and every other level is blank (OL
  skips EMPTY tiles, no alt-zoom fallback). It used to have one grid level per
  tile zoom and scale the nearest at every other zoom (cross-port
  layers/staticTileLayer).
- OL's view zoom is continuous, so the source's `zDirection` is
  `roundedZoom` (MapTileLayer.js): the level `Math.round(view.getZoom())`
  names, i.e. the geometric mean of two resolutions. OL's default (nearer
  resolution) differs between about x.41 and x.5, where a `rel=features`
  response (requested at `Math.round(zoom)`) would have been looked for one
  level up and not drawn. TemplatedTileLayer `_tileZoom` uses the same
  direction. Any new code choosing a `<map-tile>` zoom must too.

### Image tile links: the extent picks tiles, it never clips them — DONE
- As MapML.js `TemplatedTileLayer.getTileUrl` (no URL for a cell outside the
  extent's tilematrix bounds), `_applyTile` wraps the XYZ source's tile URL
  function so a tile is requested only if
  `tileGrid.getTileRangeForExtentAndZ(extent, z)` contains it, and that tile
  is drawn WHOLE. Do NOT set the TileLayer's `extent`: OL clips the drawing to
  it, which cut the CBMT tiles off at the link's extent and left the bottom
  of a 600px map blank (cross-port web-map/mapCssNoDomination). Nor shrink the
  tile grid's extent: `_tileUrl` and OL's `{-y}` invert TMS rows with
  `getFullTileRange(z)`. With no layer extent, a sub-world link repeats across
  worlds, as Leaflet's wrapped tiles do.

### Zoom input `step` on `rel=features` / `rel=image` — DONE
- MapML.js fetches a features or image link for the STEPPED zoom
  (`floor(zoom/step)*step`): zoom input = that zoom, location inputs = the
  map's size around the view centre at that zoom's resolution (bigger than
  the view between multiples). One helper, `steppedView(view, size, step)`
  in TemplatedFeaturesOrTilesLayer.js (null without a step), feeds both.
  Tiles step differently (`clampZoom`, capped by native min/max); don't mix.
- Features: `_zoomedWithinStep()` (tracks `_lastZoom`) skips the moveend
  fetch when the zoom changed inside one step to a non-multiple, keeping
  the grafted features, as MapML.js `_onMoveEnd`'s early return.
  `TemplatedTileLayer` (text/mapml tiles) overrides it to `false`.
- Images: the ImageSource loader swaps in the stepped extent/resolution, so
  OL draws the image scaled. It is computed from `view.getCenter()`, not the
  loader's extent, so every zoom of a step builds the SAME URL string: OL
  calls the loader again at each resolution, and the browser serves the
  repeat from cache (a float-noise URL would be a real refetch).
- OL reuses an image that still covers the view at the same requested
  resolution, so a short pan inside the stepped box fetches nothing
  (MapML.js refetches on every pan). The contract allows it; the cross-port
  imageStep pan test moves far enough to leave the box.
- Cross-port specs: mapml-test layers/step/featureStep + imageStep.

### Drawing order: one layer per run, kept in DOM order after moves — DONE
- A `<map-layer>`'s content draws in DOM order: each run of adjacent
  `<map-tile>`s or `<map-feature>`s is ONE MapTileLayer/MapFeatureLayer, each
  `<map-extent>` one group, held in `_layerGroup`'s collection in DOM order
  (no zIndex). Runs are keyed by position in `layerEl._layerRegistry` (tiles
  AND features), as MapML.js does. Cross-port spec:
  layers/mixedLayer-zindex-rendering.test.js.
- The port used to put EVERY inline feature in one `_mapmlvectors`, placed by
  the first `<map-feature>`, so a feature after a `<map-extent>` drew under it.
  `_mapmlvectors` is now a getter for the FIRST run's layer (kept for the port
  tests); iterate `_staticFeatureLayers()` for styles, `_validateRendering`
  and anything else layer-wide.
- Content moved or added among what is drawn shifts its siblings' positions
  and can split or join runs. calculatePosition.js `repositionContent(layerEl)`
  (queued once per task; `reposition` runs it now) regroups each run into one
  layer (`_createFeatureLayer`/`_createTileLayer` for a split), rebuilds the
  registry, sets each run's `_getPos` to its position and re-sorts. Every
  map-tile/map-feature/map-extent connect and disconnect under a `<map-layer>`
  schedules it; the layer-control extent drag calls it via
  `_reorderExtentGroups`. Templated `<map-link>` responses are replaced, not
  moved, and draw in their own DOM order (TemplatedFeaturesOrTilesLayer
  `addLayer`).
- A new feature run seeds its styles from `_connectedStyleContributors()`;
  an emptied run goes via `_removeContentLayer` (group, style container and
  registry).

### Layer-scoped styles must reach templated `<map-link>` sub-layers — DONE
- BUG (fatal for tiled GeoServer content): a `<map-style>`/`<map-link
  rel=stylesheet>` whose host is the `<map-layer>` only ever reached the layer's
  OWN `_mapmlvectors` MapFeatureLayer. A `rel=tile type=text/mapml` layer keeps
  ALL its CSS in the parent document's `<map-head>`, so its features painted with
  the DEFAULT_STYLE.
- FIX: `_renderStylesTarget(host)` MAP-LAYER branch now returns the ELEMENT (not
  `_getFeatureLayer()`); map-layer.js implements `renderStyles`/`_restyleFeatures`
  that fan out to its own feature layer AND every `_templatedControllers()`
  (`map-extent map-link` -> `link._featuresLayer`). Controllers also SEED
  `_styleContributors` from `layerEl._connectedStyleContributors()` (`:scope >
  map-style, :scope > map-link[rel=stylesheet]` filtered to those already
  rendering) — the two paths cover both orderings of the map-style/controller
  race. `_clear()` re-seeds rather than emptying, so layer-scoped contributions
  outlive a response.
- SECOND, LATENT BUG the fan-out exposed: `renderStyles.js` inserted the SAME
  generated `<style>`/`<link>` NODE into every container, and a DOM node lives in
  one place — with N feature sub-layers the style kept being MOVED and only the
  last container kept it. (It was already latent for a `rel=features` response
  with more than one feature run; a single run masked it.) FIX: `renderedCopyFor`
  renders the original into the first container and a tracked `cloneNode` copy
  into each additional one, recorded on the element as `_renderedCopies` (the
  copies carry the `mapStyle`/`mapLink` back-refs the insertion-order comparison
  reads). New exports `syncRenderedStyles(el, text)` (map-style's MutationObserver
  mirrors author edits into the copies) and `removeRenderedStyles(el)` (map-style
  `_disconnect`, map-link `_disableLink`/`disconnectedCallback`).
- `<map-extent>` children are a styling host too (MapML.js renders them into
  `_extentLayer._container`, around the extent's templated content):
  `_renderStylesTarget` returns the extent, whose `renderStyles`/
  `_restyleFeatures` fan out to its `map-link` controllers, and controllers
  seed from the extent's `_connectedStyleContributors()` as well as the
  layer's. Was deferred until cross-port core/styleParsing.
- A `<link>` reloads every time it is inserted, so the original moved into a
  container and each copy load on their own, after the `load` listener on the
  original may have fired. `renderStyles` therefore restyles the feature layer
  a `<link>` was inserted into when THAT element loads (`e._restyleTarget`);
  without it a later stylesheet sometimes lost to an earlier one (cross-port
  core/styleParsing, remote extent).
- THIRD BUG (only reachable via the REMOTE layer shape, which is what GeoServer
  actually serves): `_connectedStyleContributors` used `:scope > map-style`, and
  `:scope` does NOT match a ShadowRoot's children. A remote layer therefore found
  ZERO contributors and no sub-layer ever got a style container. See "Content
  root" below — this is now `contentChildren(this, …)`.
- FOURTH BUG (surfaced by the same fixture): `featureStyleClass`'s "hoist a
  multi-* wrapper's child class" fallback was `shape.querySelector('[class]')` —
  a FULL DESCENDANT search, so a `<map-polygon>` whose `<map-coordinates>`
  contains `<map-span class="bbox">` resolved to class `bbox`, and with
  GeoServer's `.bbox{display:none}` every span-bearing polygon painted the
  DEFAULT blue. Now scans `shape.children` (direct element children) only. This
  is independent of, and a prerequisite for, the deferred map-span boundary work.

## `<map-span>` sub-rings / tile-boundary hiding — DONE
GeoServer `rel=tile type=text/mapml` docs clip features to the tile and mark the
SYNTHETIC clip edges as `<map-span class="bbox">` runs INSIDE `<map-coordinates>`,
relying on the layer stylesheet's `.bbox {display:none}` to hide them. The port
now splits a span-bearing CLOSED shape's boundary so those edges can be hidden
instead of painting a grid over the data. Live example:
`test/fixtures/mapml-tiles/12/867/1482.mapml` (`restricted.3` span-first,
`restricted.4` span-last).

- `parseGeometry.js` `computeSpanOutline(shapeEl, ctx)` = OL port of MapML.js
  path.js `_generateOutlinePoints` + `_coordinateToArrays`. Returns null unless
  the shape is MAP-POLYGON/MAP-MULTIPOLYGON AND contains a `<map-span>` (MapML.js
  only outlines closed shapes; lines keep their whole-line stroke so line spans
  aren't hidden — faithful). Otherwise `{ outlineGeom, segments }`:
  `outlineGeom` = a `MultiLineString` of the non-span (text) runs, each STITCHED
  to the first/last coord of the neighbouring `<map-span>` (the modulo-wrap
  prev/next boundary-pair trick, ported verbatim) so retained runs join the
  hidden span endpoints with no gap; `segments` = one `{ geometry: LineString,
  className }` per span run. The FILL still comes from the whole polygon (the
  span coords are part of the ring's textContent, so `shapeToGeom` already covers
  them + bounds). `parseGeometry` returns `spanOutline` alongside geometry/bounds/
  link. Refactored the pair parser into `parseCoordString(str, ctx, allPoints)`
  (shared by `coordinatesToPCRS` + the outline/segment readers).
- `resolveStyle.js` `resolveSpanFeatureStyle(featureProbe, spanOutline)` = OL
  analog of featureRenderer's fill-only main path + `mapml-feature-outline` path
  + per-span path. OL renders ONE geometry per ol/Feature, so the split becomes a
  STYLE ARRAY on the feature: (1) whole-ring FILL from the feature/geometry class
  probe, NO stroke; (2) `outlineGeom` stroke from the same probe; (3) each span
  segment's stroke from ITS OWN probe, SKIPPED when the probe's computed
  `display === 'none'` (so `.bbox{display:none}` drops the tile edges). Each
  drawn style uses OL's `Style.geometry` to point at its own PCRS geometry.
- `MapFeatureLayer.js`: `createGeometry` stamps `olFeature._spanOutline`;
  `_ensureProbe` now also creates ONE `<path>` probe per span segment carrying
  that span's class (falling back to the feature class); new `_applyStyle`
  chooses `resolveSpanFeatureStyle` (array) vs `resolveFeatureStyle` (single) and
  is used by both `addLayer` and `_restyleFeatures`; `removeLayer` cleans up the
  per-segment probes. Span splitting only kicks in once `_hasAuthorStyles` is set
  (until then DEFAULT_STYLE draws the whole ring — visually identical to
  outline+all-spans-visible, zero regression on unstyled layers).
- GOTCHA (test helpers): a span-split feature's `getStyle()` is now an ARRAY
  whose FIRST style is fill-only (no stroke). The tiled-features stroke-probe
  helper must `.find((s) => s.getStroke())` across the array, not read `style[0]`.
- Tests: `test/text-mapml-tiles.test.js` gained "`<map-span>` tile boundaries are
  hidden while the outline is stroked" — asserts the restricted feature's style
  is an array with a fill-only layer, exactly ONE geometry-bearing stroked run
  (the outline `MultiLineString`, `rgb(170,0,0)`), and NO LineString style for
  the hidden `.bbox` span. Models upstream `mapSpan.test.js` (which checks the
  main path is `stroke:none` and the hidden span's `d` isn't in the outline `d`).
  Full text-mapml-tiles suite 10/10; feature/style/spearfish/templated regression
  81/81; lint clean.
- STILL DEFERRED: span splitting for GeometryCollection members (single-shape
  path only).

### Sub-part ATTRIBUTES (inline `style`, `tabindex`) — DONE
- Upstream copies a sub-part's whole attribute map onto the run's SVG path
  (path.js `_coordinateToArrays` -> featureRenderer `_createPath`, which skips
  only `id`/`tabindex`), and geometry.js `updateInteraction` indexes any
  sub-part whose `attr.tabindex` is set. The port only carried class/link/
  aria-label, so a `<map-span class tabindex aria-label style="stroke:yellow">`
  (the styled office door in `experiments/linking/features/sportsplex.mapml`,
  feature `sportsplex-rooms.53`) neither stroked yellow nor became a focus stop.
- `describeSubRing` now returns `attrs` (every attribute of the wrapper chain
  except `class`/`id`, first-seen wins) and synthesizes `tabindex:'0'` for a
  linked run (upstream `if (wrapperAttr.link) attrMap.tabindex='0'`).
  `_ensureProbe` copies `attrs` (minus `tabindex`) onto the run's `<path>`
  probe, so an inline `style` reaches `getComputedStyle`. `FeatureIndex._refresh`
  keys the focus stop off `seg.attrs?.tabindex` instead of `seg.link`.
- GATE: an inline sub-part `style` must render with NO `<map-style>`/stylesheet
  in the document, so the `_hasAuthorStyles` gate alone isn't enough —
  `createGeometry` sets `olFeature._inlineStyled` when a segment carries a
  `style` attribute and `_isStyled(f)` (used by `addLayer`/`_restyleFeatures`)
  ORs the two. Features with neither keep the layer DEFAULT_STYLE untouched.
- Enter/Space on an UNLINKED sub-ring proxy intentionally does nothing
  (`activateLink` no-ops without a link) — upstream's non-link sub path is not
  `leaflet-interactive` and its group's `_handleFocus` ignores keyCode 13.
- Tests: moved to the cross-port suite, mapml-test core/mapSpan.test.js
  (#styled: an inline-styled, focusable span; #plain);
  test/map-span-subring.test.js and its fixture were deleted.

## `<map-a>` — feature links, remote/templated parity, sub-rings — DONE
- `map-a-inline-or-remote-templated`: a `<map-a href>` wrapping a
  `<map-geometry>` already rendered+linked in ALL FOUR content locations
  (inline, remote `<map-layer src>`, inline templated `<map-link rel=features>`,
  remote templated) — parseGeometry is location-agnostic. The gap the ported
  test found was A11Y: a linked feature was not exposed as a LINK, so upstream's
  `getByRole('link', {name})` found nothing. FIX: `FeatureIndex._applyProxyRole`
  sets `role="link"` on a focus proxy whose entry has a link (== MapML.js
  geometry.js `group.setAttribute('role','link')`); re-applied every `_refresh`
  since proxies are reused. Tests: `test/map-a-inline-or-remote-templated.test.js`
  (+ fixtures map-a-templated.html, map-a-remote-features.mapml,
  map-a-remote-rel-features.mapml), ported from upstream
  `test/e2e/elements/map-a/*` with `_groupEl` -> `featureEl._olFeature`.
  HOVER GOTCHA: the proxy layer is `pointer-events:none`, so a locator `.hover()`
  needs `{force:true}` (the mouse still lands on the feature pixel, which is what
  the preview hit-tests).
- `<map-a>` INSIDE `<map-coordinates>` (per-sub-ring links + tabindex): ported
  from upstream `test/e2e/core/featureLinks.*` "Sub Part Link Tests".
  `parseGeometry.computeSpanOutline` now (a) runs for every non-point shape, not
  just polygons — `closed` says whether the main boundary was split, and OPEN
  shapes keep their whole-geometry stroke (upstream never splits them); (b)
  builds a `Point` geometry for a single wrapped coordinate (upstream's closing
  `<map-a>11 11</map-a>` corner) and a `LineString` for a run; (c) records
  `{ link, className, label }` per run via `describeSubRing` (descends the
  `<map-a>`/`<map-span>` wrapper chain == MapML.js `_convertWrappers(parents)`
  + the sub-part attribute map, so `aria-label` on the wrapper names the stop).
- A Point sub-ring gets NO style (upstream's single-coordinate path draws
  nothing); it exists only as a hit-test/focus target.
- HIT TEST: OL hit-tests whole features, so `FeatureInteraction._subRingAt`
  resolves the sub-ring geometrically — `geometry.getClosestPoint(coordinate)`
  within `SUB_RING_TOLERANCE` (8px) * resolution, nearest wins. A sub-ring link
  BEATS the feature's own link on hover and click (its path is on top upstream).
- `_activateLink` renamed to the public `activateLink(feature, segment=null)`
  (FeatureIndex calls it for Enter/Space on a sub-ring proxy). Visited recolour
  for a sub-ring goes through the STYLE PROBE: MapML.js does
  `elem.setAttribute('stroke','#6c00a2')` + `classList.add('map-a-visited')` on
  the sub path, and the probe IS that path here, so the same mutation
  re-resolves through the real cascade (`_markSubRingVisited`).
- TABINDEX: `FeatureIndex._refresh` adds one entry per LINKED sub-ring
  (`entry.segment`), keyed in `_proxies` by the segment object; entries carry
  `entry.geometry` (used by `_reflowFocusRing`) so the ring frames the sub-ring,
  not the whole feature. `getInboundEntries` (the reticle overlay) and
  `focusFeature`/`blurFeature`/`previousFeature`/`nextFeature` filter
  `!e.segment` — sub-rings are focus stops only, as upstream.
- Tests: moved to the cross-port suite, mapml-test core/featureLinks.test.js
  (sub-part stops named and exposed as links, a linked run inside a linked
  line hovered, clicked and followed); test/map-a-subring.test.js and its
  fixture were deleted.

## `<map-link rel="legend">` — DONE
- Upstream splits one function two ways: `MapLayer._initialize` →
  `parseLicenseAndLegend()` stores `layer._legendUrl`, and
  createLayerControlForLayer wraps the layer name in an `<a target=_blank
  rel="noopener noreferrer" draggable=false>` pointing at it. The OL port keeps
  the legend half on the ELEMENT (`map-layer._parseLegend()`, called from
  `_onAdd` after the inline/remote content load, cleared in `_onRemove`); the
  license half already lives in map-link.js `_attribution()`.
- href MUST go through `Util.sanitizeUrl` (scheme allowlist) — a
  `<map-layer src>` document is untrusted and a `javascript:` legend href would
  otherwise land in the control's anchor. Upstream regression:
  test/e2e/elements/map-link/map-link-security.test.js.
- `layerEl.legendLinks` (array of one `{type:'application/octet-stream',href,
  rel,lang,hreflang,sizes}`) is the element-level API, ported from layer.js.
  Only ONE legend link is supported (same TODO as upstream).
- `map-link` itself does nothing for `rel=legend` (upstream's
  `_createLegendLink()` is commented out), so `_apply()` has no legend branch.
- CSS was already in place: layerControl.css.js `.mapml-layer-item-name a
  { color: revert }` (undoes the `color:#000` control-link rule).
- The license half (map-link.js `formatLicenseLink`) is ported from the same
  upstream function: `Util.sanitizeUrl` on the href, the `<a>` (or, for an
  unsafe href, a `<span>` with the title) built with the DOM, `title` and
  `rel="noopener noreferrer"`. It used to HTML-escape the raw href, which left
  a `javascript:` license a live `javascript:` link in the attribution. A
  license is only shown for a layer whose template link (tile/image/features)
  builds an OL source, since it rides on the source's `attributions`;
  MapML.js shows it for any checked layer.
- Tests: the legend in the layer control is in the cross-port
  layers/layerLegend.test.js, and the license anchors in
  elements/map-link/map-link-security.test.js. `legendLinks` itself is
  untested: test/legend.test.js was deleted (it is not in the contract).

## Relative `tref` resolves against the LAYER DOCUMENT, not the page
- A relative `tref` inside a fetched `<map-layer src>` document must resolve
  against THAT document. MapML.js resolves it ONCE, in `_initTemplateVars`:
  `template: decodeURI(new URL(template, this.getBase()))` — `decodeURI` is
  load-bearing (the URL parser percent-encodes the `{var}` braces). The port now
  matches; `_tileUrl`/`_imageUrl` read `this._templateVars?.template ?? this.tref`
  and `_toOLTemplate` resolves its argument. NEVER substitute into raw `this.tref`.
- Masked for a long time because every remote fixture used an absolute tref or
  kept the doc in the page's own folder. Regression: text-mapml-tiles.test.js
  "a relative tref resolves against the layer document" (fixture document lives
  one folder BELOW the page, so page-relative resolution misses).

## Content root (remote vs inline `<map-layer>`) — USE THE HELPER
- `src/mapml/utils/contentRoot.js` is the ONE place that knows a remote
  (`<map-layer src>`) layer keeps its fetched content in `shadowRoot` while an
  inline one keeps it in the light DOM: `contentRoot(el)` (null until a remote
  layer has loaded) and `contentChildren(el, selector)` (direct children,
  identical behaviour on an element and a ShadowRoot). Never hand-roll
  `el.src ? el.shadowRoot : el` again — every site in src/ now uses the helper.
- MEASURED, all three engines (Chromium/Firefox/WebKit, via playwright):
  `shadowRoot.querySelectorAll(':scope > x')` matches **0** — `:scope` is not an
  element, so it can never match a ShadowRoot. `':host > x'` DOES match
  correctly in all three (an earlier note in this file claimed otherwise — it was
  wrong). Plain descendant selectors work on both kinds of root, so prefer them,
  or `contentChildren` when depth matters; that way no caller needs to know which
  kind of root it holds.
- This trap shipped FOUR times (`_connectedStyleContributors`,
  `_findVectorStyleLink`, `featureStyleClass`, and the layer control losing every
  remote `<map-extent>` — which also hid their `<map-select>` time/style pickers).
  Regression: cross-port mapml-test layers/templatedFeaturesFilter.test.js
  (its remote fixtures: a `<map-layer src>` extent's `<map-select>`).
- Diffability corollary: MapML.js hoists ONE `let mapml = this.src ?
  this.shadowRoot : this` per function and reuses it. The layer-control bug came
  from the port scoping that root to one block and then re-deriving (and
  "tightening" to `:scope >`) for the next. Keep upstream's single-binding shape.

## Drop-a-layer-on-the-map (drag & drop) — DONE
- Ported MapML.js mapml-viewer.js `_dropHandler`/`_dragoverHandler`/
  `_setUpEvents`/`_removeEvents` into the SHARED `MapmlViewerMixin`, so
  `<mapml-viewer>` AND `<map is="web-map">` both get them (MapML.js duplicates
  the pair in web-map.js; here `_connect()` calls `_setUpEvents()` and
  `disconnectedCallback` calls `_removeEvents()`, and web-map inherits both —
  the listeners bind to `this`, i.e. the `<map>` element itself).
- `Util._pasteLayer` was already ported, but its GeoJSON branches call
  `mapEl.geojson2mapml(json)`, a VIEWER method that was missing — now on the
  mixin (ported 1:1: default `options.projection = this.projection`,
  `Util.geojson2mapml`, `appendChild`). Before this, dropping/pasting GeoJSON
  silently logged "Invalid Input!".
- Tests: moved to the cross-port suite, mapml-test test/e2e/core/dragDrop.test.js
  + dragDropMap.test.js (drops on both hosts, CBMTILE + OSMTILE) and
  core/drag.test.js (layer-control reorder, drawing order by pixels, a
  non-MapML URL drop); test/drag-drop.test.js, test/layer-reorder.test.js
  and their fixtures were deleted. Drops are delivered with
  `page.dispatchEvent(selector,'drop',{dataTransfer})` where the DataTransfer
  comes from `page.evaluateHandle`.
- NOT ported from MapML.js `_setUpEvents`: the `layerchange` CustomEvent
  re-dispatch and the host `keyup` handler.

## `<area is="map-area">` + web-map poster — DONE
- Port of MapML.js `src/map-area.js` (customized built-in on `area`,
  self-registered in map-area.js like web-map.js, imported/exported by
  index.js). Upstream's setters are broken (`set href(url){this.href=url}`
  recurses, `set alt` writes `controls`) — the port reflects to the attribute
  instead, same fix-the-stub treatment `<map-a>` got.
- Leaflet adds one vector per area to the map; the OL analog is ONE shared
  `ol/layer/Vector` per VIEWER (module-level `WeakMap` keyed by the viewer,
  `zIndex 1000` like the query layer so areas draw above content layers) with
  one `ol/Feature` per element (`feature._areaEl`). The layer owns the single
  `pointermove`/`singleclick` pair and is removed when the last area
  disconnects.
- Pixel `coords` -> map coords via `map.getCoordinateFromPixel`, which needs a
  RENDERED FRAME — `whenReady()` resolves before the first render, so `_render`
  re-schedules itself on `map.once('postrender')` when
  `getCoordinateFromPixel([0,0])` is null. `shape=circle` -> `ol/geom/Circle`
  with radius `pixelRadius * view.getResolution()` (Leaflet uses metres via
  `map.distance`); `rect`/`poly` -> Polygon; missing/`default` -> the whole
  view extent (upstream's `shape` getter defaults to `'default'`, so a MISSING
  shape is the whole map, not a rect).
- Styling reuses `resolveFeatureStyle(this, 'polygon')` — the `<area>` element
  IS the style probe (`getComputedStyle` on it resolves the SVG presentation
  properties even though it isn't rendered), so upstream's
  `_styleToPathOptions` is unnecessary and the author CSS surface is identical.
- `alt` becomes a `title` on the map viewport on hover (the OL stand-in for
  upstream's `<svg:title>` child of the path); activation goes through
  `Util._handleLink` with defaults `_blank` + `text/html`, which reproduces
  upstream's `window.open(this.href)` while sanitizing the URL. An area with no
  `href` is inert, as upstream.
- web-map gained the POSTER half (ported from MapML.js web-map.js `_createMap`):
  `_connect()` override resolves `img[usemap="#name"]` into `this.poster` and
  hides it. `poster.width/height` (INTRINSIC size = the image-map coordinate
  space) vs the viewer's width/height drives the half-difference centring
  adjustment in map-area `_geometry`. Fixture corollary: the poster must have
  the map's dimensions or every area shifts — map-area.html uses a 600×400 SVG
  data URI with matching `width`/`height` attributes.
- Tests: moved to the cross-port suite, mapml-test
  elements/map-area/map-area.test.js (shapes judged by their colours in
  OSMTILE and CBMTILE, a click opening the href, the poster hidden,
  `areas`); test/map-area.test.js and its fixture were deleted. OL's
  `singleclick` waits out the double-click interval, so two clicks on two
  areas in quick succession are a double click (which zooms).

## Cross-port suite (now the repository's `test/`; was `cross-port-test/`) — renderer-agnostic render assertions
- Upstream specs assert Leaflet internals (`.leaflet-tile-loaded:nth-child(1)`
  has an `<img>` child) to mean "the layer rendered". That can't port: OL draws
  to a canvas, and the two ports request different tiles at different scales.
  `test/helpers/render.js` (then `cross-port-test/helpers/render.js`) replaces it with two renderer-agnostic
  probes, which together say what the upstream assertion meant:
  `trackRequests(page, match)` (records every layer resource response - tile
  images AND `.mapml` documents - with `urls`/`failed`/`count(re)`/`clear()`)
  and `mapPixels(page, selector, size)` (screenshot of the CENTRE `size`x`size`
  of the map, clear of all four control corners, returned as a buffer to diff).
  `settledMapPixels` polls until two consecutive captures match, so a baseline
  is never grabbed mid-paint.
- NOT a cross-port pixel comparison: the ports never agree pixel for pixel.
  `mapPixels` is only ever diffed against ANOTHER capture from the SAME run
  (differs-from-blank, or equals-what-was-painted-before).
- Pick the right liveness resource per scenario. Adding a layer fetches tiles
  (`count(/\.png$/)`); DETACHING AND RE-ATTACHING the viewer refetches only the
  layer DOCUMENT (`count(/\.mapml$/)`) because the tiles are already in the
  browser cache - MEASURED, zero tile requests on re-attach.
- Tiles are the REAL ones under `test/e2e/data/tiles/**` (never a
  synthesized 1x1), so a failing run's screenshot still looks like a map and is
  debuggable by eye.
- FIXTURE BUG FIXED: `e2e/data/tiles/cbmt/cbmt.mapml` had
  `tref="cbmt/{z}/c{x}_r{y}.png"`, which resolves against the DOCUMENT
  (`/tiles/cbmt/`) to a doubled segment `/tiles/cbmt/cbmt/{z}/...` -> 404 on all
  9 tiles, in BOTH ports. Upstream never noticed because MapML.js's
  TemplatedTileLayer reports error tiles as loaded, so `.leaflet-tile-loaded`
  counted 9 with nothing painted. Now `tref="{z}/c{x}_r{y}.png"`; verified safe
  for both URLs that reach the doc (`/tiles/cbmt/cbmt.mapml` and, via the
  `/data` mount, `/data/cbmt.mapml`). The same-looking tref in
  `missing_min_max.mapml` is CORRECT - it is loaded through `/data`, where
  `/data/cbmt/{z}/...` resolves. Still unfixed upstream.

## `_initShadowRoot` must be matched by emptying the shadow root on disconnect
- Removing a `<mapml-viewer>` from the DOM and re-appending it left a BLANK map
  (no tiles, no controls). Cause: `_attachShadowRoot()` returns the EXISTING
  shadow root, and `_initShadowRoot()` then unconditionally appends a second
  size `<style>`, chrome `<style>` and `div.mapml-container`, pointing
  `this._container` at the new one. `.mapml-container` is `height:100%`, so the
  two are block siblings and the live map lands 600px BELOW the dead one;
  `contain: layout size` is layout+size containment, NOT paint, so it isn't
  clipped, it just spills down the page.
- UPSTREAM PARITY is the fix: MapML.js mapml-viewer.js `disconnectedCallback`
  does `while (this.shadowRoot.firstChild) removeChild(...)`, which is exactly
  why its `_initShadowRoot` can be non-idempotent. The port copied
  `_initShadowRoot` faithfully but dropped that loop when `disconnectedCallback`
  was rewritten for the OL teardown. Now `this.renderRoot?.replaceChildren()`
  (plus nulling `_container`/`_sizeStyle`, so `_changeWidth`/`_changeHeight`
  can't poke a detached rule) at the end of the mixin's teardown. Use
  `renderRoot`, NOT `shadowRoot` - the mixin is shared with web-map.
- WHY ONLY `<mapml-viewer>` BROKE: upstream duplicates the viewer into
  web-map.js, so the clearing loop exists twice upstream, and the port's
  `web-map.js disconnectedCallback` DID port its copy. Any lifecycle method the
  mixin reimplements for OL must be re-checked against BOTH upstream copies.
- Regression: cross-port `domApi-mapml-viewer.test.js` "Remove mapml-viewer from
  DOM, add it back in", which asserts the re-attached map is pixel-identical to
  what it painted before.
- The rebuilt View round-trips the centre through `transform()`, so
  `_updateMapCenter` only writes `lat`/`lon` back when the centre has moved
  (`_writtenCenter`): OL's first `moveend` comes with nothing moved, and
  writing then turned `lat="47"` into `lat="46.99999999999995"`, at load and
  after a re-attach. Caught by Copy Map in cross-port
  core/mapContextMenu.test.js, which copies MapML.js's untouched attributes.
- Copy Map (`ContextMenu._copyMapML`) serializes the viewer without what the
  port put in its light DOM: web-map's `div.mapml-web-map` and
  `style.mapml-web-map-hidden-children` (MapML.js strips its own), and the
  host `tabindex` when the port added it (`_addedTabindex`).

## Alternate-projection Path A: `src` flips BEFORE the content loads
- `_handleChangeProjection` does `setAttribute('src', href)` then `_onRemove()`
  + `await _onAdd()`, so a test that waits on the `src` ATTRIBUTE can proceed
  while the shadow root still holds the PREVIOUS document - `getProjection()`
  then reads the old CRS. Observed as a 1-in-N full-suite failure of the
  since-deleted alternate-projection.test.js (expected OSMTILE, received
  CBMTILE); passes in isolation. Wait on the grafted CONTENT, never on `src`
  alone (cross-port map-layer-alternate polls the shadow root's extent units).

## A remote layer's load can outlive the layer: `_contentGeneration`
- `_onRemove()` bumps `this._contentGeneration`; `_onAdd()` captures it and
  `_loadRemoteContent(stale)` drops its document (and `_onAdd` returns
  without settling whenReady) once it has changed. WHY: a projection change
  (`_changeProjection`) removes and re-appends every layer, possibly while a
  `<map-layer src>` fetch from the first connect is still in flight; both
  loads then grafted, leaving the document TWICE in the shadow root (two
  `<map-extent>`s), and the stale `_onAdd` called `_readyResolve`, which by
  then belonged to the NEW ready promise. MapML.js has the same unguarded
  shape and just wins the race. Any new await in the add path must re-check
  `stale()` before touching the element. Regression: mapml-test
  mapml-viewer/customTCRS.test.js (the CBMT layer's extent `toHaveCount(1)`).

## `Proj.CRS.project` clamps latitude ONLY for EPSG:3857
- Upstream parity: MapML.js's OSMTILE is Leaflet's `CRS.EPSG3857`, whose
  SphericalMercator clamps to ±85.0511287798; WGS84/CBMTILE/APSTILE/custom are
  proj4leaflet CRSs that never clamp. `src/mapml/geo/crs/Proj.js` mirrors that.
- NEVER clamp to `options.crs.gcrs` — those ranges are EPSG "areas of use", not
  domains (CBMTILE's starts at 40.04°N, APSTILE's at 60°N). Clamping to them
  flattened every gcrs feature south of the limit onto that parallel (Arizona
  in CBMTILE drew as a line) and corrupted `<map-feature>`/`<map-layer>.extent`.
  Caught by cross-port core/axisInferring.test.js (CBMTILE).
- The one REPORTING clamp: in WGS84 (`crs.code === 'EPSG:4326'`),
  `Util._convertAndFormatPCRS` limits an extent's gcrs corners to ±180/±90,
  or NaN when its pcrs box misses the earth (cross-port CONTRACT "WGS84
  extents", mapml-viewer/wgs84Extent). Projection math is untouched; pcrs
  stays unbounded. WGS84's pcrs axes are `easting`/`northing` (they were
  `longitude`/`latitude`, bounded by gcrs; no code read them).
- LOCATION INPUTS: an input's `axis` names its coordinate system (cross-port
  CONTRACT "Location inputs", layers/gcrsLocationInputs). Positioned
  longitude/latitude inputs are recorded under `gcrsleft`/`gcrsright`/
  `gcrstop`/`gcrsbottom` (image `_setUpExtentTemplateVars`, features
  `_setUpTemplateVars`, tile `_setUpTileTemplateVars`, query `gcrsmap*`/
  `gcrstile*`) and filled from `Util.pcrsBoundsToGcrsBounds` (ported from
  MapML.js): corners in OSMTILE/WGS84, NOT clamped to the earth (a request
  is for what's drawn over the view); elsewhere the box round the edges,
  every longitude when it crosses the antimeridian or holds a pole.

## `<map-feature>` events, subtree observer, zoomTo — DONE (cross-port core/mapFeature)
- `focus`/`blur`: each feature's MAIN proxy (not sub-ring proxies) re-dispatches
  its DOM focus/blur as `new FocusEvent(name,{cancelable:true})` with
  `.originalEvent` on the `<map-feature>` (MapML.js `_setUpEvents` on the `<g>`),
  so `onfocus`/`onblur` run whatever moved focus. Listeners are added once in
  `_createProxy`; proxies are keyed by featureEl, so `proxy._featureEl` stays current.
- `click`: the dispatched `PointerEvent('click')` carries `originalEvent` (a
  synthetic `MouseEvent` at the feature centre for `click()`, OL's singleclick
  `originalEvent` — a copy of the pointerdown — for a user click). The popup is
  skipped when `originalEvent.cancelBubble` (a handler called stopPropagation),
  as well as on `defaultPrevented`.
- Subtree `MutationObserver` ported from MapML.js connectedCallback (ignores
  attribute mutations on the feature itself) → `reRender`. Rendering never
  mutates the feature's subtree (style probes live in the viewer's container),
  so no loop.
- `zoomTo()` = MapML.js: centre of `this.extent` (pcrs) at `getZoomToZoom()`
  (zoom attr, else `Util.getMaxZoom` clamped to min/max; then the layer's zoom
  range), integer zoom, no `view.fit`.

## Debug overlay bounds: one rectangle per thing a layer draws
- `DebugOverlay._drawnBounds(layerEl)` mirrors MapML.js `DebugVectors`, which
  draws a rectangle for every Leaflet layer with `layerBounds`/`extentBounds`:
  walk the layer's `_layerGroup` in order; each `MapFeatureLayer`/
  `MapTileLayer` run gives its `layerBounds`, each `_extentGroup` of a
  `checked`, non-`disabled` extent gives one per `tile`/`image`/`features`
  link that isn't disabled (`Util.extentToBounds(link.extent, 'pcrs')`).
  It USED to draw one rectangle per layer on `layerEl.extent`, so unchecking
  an extent changed nothing. Like MapML.js, the overlay isn't redrawn when an
  extent is (un)checked; specs turn debug off and on. CONTRACT.md "Debug mode".

## Layer control: hovering must not move focus
- `_expand` moves focus to the first layer checkbox only for a keyboard
  `click` (`event.type === 'click' && event.detail === 0`). A `mouseenter`
  also has `detail === 0`; testing only `instanceof MouseEvent` stole focus
  from the map on hover, so arrow keys stopped panning (cross-port
  layers/multipleExtents keyboard test).

## Locate control follows leaflet.locatecontrol's defaults
- `GeolocationButton` rebuilds MapML.js's plugin on `ol/Geolocation`:
  each fix while following fits the accuracy circle at most at zoom 16
  (`_setView`); a pan (`pointerdrag`) or a zoom (`change:resolution`,
  rebound on `change:view`) that isn't the control's own (`_settingView`)
  goes to last known; a click stops while the location is on the map and
  otherwise goes back to it and follows (`clickBehavior` defaults).
- Listen to the Geolocation's `change`, NOT `change:position`: OL sets
  `accuracyGeometry` AFTER `position`, so on `change:position` the geometry
  is the previous fix's (null on the first), and the map never zoomed in.
- Tests: cross-port mapml-test mapml-viewer/locateButton.test.js (and
  api/locateApi.test.js); test/locate.test.js was deleted.

## Suite flakiness is CPU contention, not logic (diagnostic recipe)- On a loaded box (vite dev server + the VS Code Playwright test-server process +
  an IDE) a default 4-worker `npx playwright test` run can fail 30-40 specs.
  DIAGNOSTIC: `grep -c 'expect(received)' <log>` — if it is ZERO and every
  failure is `Test timeout ... while running "beforeEach" hook`, it is
  contention/cold-compile, NOT a regression. Corroborate: the failing SET differs
  between runs, and the failures cluster on the FIRST test of each file.
- `reuseExistingServer` is on, so the suite shares the interactive `npm run dev`
  server. For a trustworthy signal: stop that terminal and/or use `--workers=1`,
  then re-run the failing files warm (they pass).
- SAME TRAP, different cause: `reuseExistingServer` will happily reuse a SIBLING
  project's vite server (MapML-MapLibre/experiments also default to :5173).
  Symptom: EVERY spec fails in `beforeEach` because the fixture 404s and
  `document.querySelector('mapml-viewer')` is null. DIAGNOSE with
  `curl -s http://localhost:5173/demo/ | head`; if it isn't this repo's demo,
  run against another port via a throwaway config that spreads
  `playwright.config.js` and overrides `use.baseURL` + `webServer.command/url`
  (`npm run dev -- --port=5199 --strictPort`). Don't kill the user's server.


## Long press in mobile Safari: TapHold (Leaflet's, ported)
- Mobile Safari fires no `contextmenu` on a long press; Leaflet's
  `Map.TapHold` (on by default there) simulates one, so MapML.js gets it for
  free. `src/mapml/handlers/TapHold.js` ports it, enabled by ContextMenu
  under Leaflet's condition (touch + Safari + mobile UA); Chrome/Android fire
  their own `contextmenu`, so it stays off there.
- It listens for `touchstart` on `viewer._container` and dispatches the
  `contextmenu` (composed) on the touched element, so the OL map's
  `contextmenu` and the layer control's handler both see it.
- Unlike Leaflet, OL makes `click`/`singleclick` from `pointerup`, which the
  touchend `preventDefault` doesn't stop: TapHold `preventDefault()`s the map
  `pointerup` ending a long press (OL then emulates no click), or lifting the
  finger would also query / follow a `<map-a>`.
- Tests: cross-port core/touchDeviceMobileSafari.test.js (WebKit as an
  iPhone, `test/helpers/mobileSafari.js`).
