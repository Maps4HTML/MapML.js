# MapML-MapLibre TODO

Outstanding work items. Cross-references into the parent MapML.js workspace
use absolute-ish paths so they can be opened from this repo's workspace.

For the upstream test-suite mapping (which MapML.js tests are covered,
deferred, or out of scope) see [tests-migration.md](tests-migration.md).

> **Note on this file.** The "done; gaps below" sections have grown into
> long implementation summaries that duplicate what the source docblocks
> (and `tests-migration.md`) already record. If it becomes noisy again,
> options worth considering:
>
> 1. Track remaining work as GitHub issues / a Milestone, and keep
>    TODO.md as a *pointer* to that board plus the "standing rules"
>    section only.
> 2. Move each `done; gaps below` block's implementation notes into the
>    corresponding source-file docblock (already the primary source of
>    truth), and shrink TODO.md to just the gap bullets.
> 3. Split into `TODO.md` (remaining work only, short) + a separate
>    `docs/behaviours.md` for the cross-implementation-parity inventory
>    now at the bottom of this file.
>
> Left in place for now — flag when either lands.

> **Standing invariant — not a to-do.** `<map-layer src="…">` is a
> supported feature; every new feature MUST work equivalently for
> inline light-DOM and remote shadow-grafted children. Full rules
> live in
> [.github/BEHAVIOURS.md](.github/BEHAVIOURS.md#remote--inline-parity--a-standing-invariant)
> (contentRoot walking, `shadowCrossingClosest*`, `#getBaseUrl` /
> `#resolveAgainstBase`, remote-layer smoke test, Rm.15 deferrals).

## Remaining feature work  *(authoritative, 2026-08)*

Most former DEFER items have shipped (see the
[Status correction](tests-migration.md#status-correction-2026-08) in
tests-migration.md). Disposition of the previously-remaining items:

1. **Feature-index a11y overlay** — *done.* Shipped as a
   MapML-MapLibre control (bullhorn icon) in the `top-right` well,
   after the {@link ViewControl}, gated by the `featureindex`
   `controlslist` token. Distinct from the
   [FeatureFocusIndex](src/renderer/FeatureFocusIndex.ts) arrow-key
   focus proxies; this is the visible/AT results list.
   **Note — not yet reconciled across ports:** the feature-index
   implementations in MapML.js, MapML-OpenLayers and MapML-MapLibre look
   different and behave slightly differently. The three can be compared
   side by side in the experiment at
   `http://localhost:8080/screenreader/feature-index/inline/`
   (`experiments/screenreader/feature-index/inline/{leaflet,ol,maplibre}/`).
   Reconcile them while writing the mapml-test cross-port tests for this
   feature, with MapML.js as the reference.
2. **`static` control** — *done.* Toolbar button toggling the
   `static` attribute (`#toggleStatic`), gated by the `static`
   `controlslist` token, rendered `top-right` below the ViewControl.
3. **Step layers** — *skip (out of scope for v1).* `featureStep` /
   `imageStep` / `tileStep` multi-zoom-level scaling
   (`layers/step/*`). Not planned.
4. **Touch-device layer-control expand** — *done.* Tested with emulated
   touch (tap, long press) in mapml-test test/e2e/core/touchDevice.test.js;
   not yet tried on a real touch device.

## Non-OSMTILE projections (WGS84 / CBMTILE / APSTILE / custom)  *(in progress)*

Reopened now that MapLibre 6.15+ has `addProjection` (see the
"MapML-MapLibre: WGS84, APSTILE, CBMTILE, then custom projections" plan).

- Phases 0-2 *(done)*: spike; CRS descriptors ported from MapML.js
  (`core/projections.ts`); CRSs registered with MapLibre
  (`renderer/maplibreProjection.ts`, `core/zoomScale.ts` quad grids).
- Phase 3 — viewer *(done)*: `projection="WGS84|CBMTILE|APSTILE"` is
  accepted and drawn as EPSG:4326 / 3978 / 5936 (no OSMTILE fallback);
  `view="globe"` is OSMTILE only (warns, draws a flat map; the view toggle
  skips globe); the map stays on whole MapML zoom levels like Leaflet's
  `zoomSnap: 1` (`renderer/zoomSnap.ts` — MapLibre's own `zoomSnap: 1` where
  MapML levels are whole MapLibre zooms, CBMTILE's resolution table or the
  globe's size otherwise); `viewer.extent` is MapML.js's pixel-aligned
  `pixelToPCRSBounds` outside Web Mercator. The scale bar needed no change:
  MapLibre's, like MapML.js's, measures great-circle distance between two
  unprojected screen points, so it is ground distance in every CRS.
  Tests: `map-element.spec.ts` (port of upstream `core/mapElement`, exact
  CBMTILE extents), `projection-viewer.spec.ts`.
- Phase 4 — layer types in APSTILE + WGS84 *(done)*: MapML tile `z/x/y` is
  MapLibre quad tile `(z + k)/x/y` (`zoomScale.ts` `tileZoomOffset`: k = 0
  for OSMTILE/APSTILE, 1 for WGS84, whose 2×1 zoom 0 sits a level below the
  quad grid's), so `{z}/{x}/{y}` rasters go through a `mapmlzxytile://`
  handler where k ≠ 0, and the `{bbox}`-per-tile, `text/mapml` meta-tile and
  `<map-tile>`-run protocols take k off at the boundary and compute boxes in
  the extent's CRS. Source zoom ranges add k; source `bounds` are lng/lat
  boxes around the PCRS bounds (`crs.ts` `pcrsBoundsToLngLatBox`).
  `rel=image` / `features` / `query` work in every CRS (CBMTILE included):
  their view snapshot is MapML.js's pixel bounds, and the image is placed
  by its four corners. Layer / extent / link / feature `zoomTo()` use
  `renderer.fitPcrsBounds`. Harvested `text/mapml` features convert in the
  viewer's CRS; the debug tile grid draws any CRS's matrix.
  Tests: mapml-test `layers/templatedLayerProjections.test.js` (every
  layer type in each projection; was `projection-layers.spec.ts`),
  mapml-test `elements/map-layer/map-layer-alternate.test.js` (`rel=alternate`
  Path A in each projection, remote and inline: the layer follows its
  alternate, whose relative `tref`s resolve against the alternate doc, with
  no ping-pong on the back-link; was `projection-alternate.spec.ts`).
  Not done: vector tiles (MVT / pmtiles) outside OSMTILE. (Inline static
  `<map-tile>` in a `<map-layer>` renders since Tier 1 of the
  `<map-tile>` entry below.)
  Noticed, not projection-related: a `<map-layer src>` already in the DOM
  when the element is defined fetches its `src` twice (the upgrade's
  `attributeChangedCallback('src')` passes the `isConnected` gate, then
  `connectedCallback` loads again; the load token discards the first).
- Phase 5 — CBMTILE tile re-gridding *(done)*.
  Step 1 *(done)*: `renderer/regrid.ts`, the shared helper that composes
  a MapLibre quad tile out of one MapML level's tiles (scale + translate
  only, same CRS). The level drawn is the one on screen, passed as a hint
  — MapML.js draws level z's own tiles at z, and CBMT's cartography
  (labels, generalisation) belongs to its level; two adjacent CBMTILE
  levels can share a quad zoom, so the quad tile alone can't tell them
  apart. Without a usable hint (MapLibre filling tiles mid-animation) it
  takes the nearest level. The composite is drawn at that level's
  resolution, so at a whole level native pixels reach the screen 1:1.
  `loadTileImage` decodes each MapML tile once for all the quad tiles it
  straddles (MapML.js's request count).
  Step 2 *(done)*: all four tile handlers re-grid where the CRS needs it
  (`createRegridContext` is null for power-of-two pyramids, so OSMTILE /
  WGS84 / APSTILE are untouched): `mapmlzxytile://` (`{z}/{x}/{y}`),
  `mapmlwmstile://` (`{bbox}`), `mapmltile://` (`<map-tile>` runs, tables
  kept in MapML's `zoom/col/row`, the prefetch warm-up still consumed once)
  and `mapmlmetatile://` (`text/mapml`, documents parsed and features
  harvested per MapML tile). Each loads "MapML tile z/col/row" its own way
  and `regridQuadTile` composes. `{bbox}` is re-gridded too rather than
  asking for the quad box: the WMS then gets MapML.js's GetMap boxes at
  MapML.js's scales (scale-dependent WMS styling stays equivalent). The
  hint is read live off the handle's map (`level()`); each handle watches
  `moveend` and, when the quad zoom on screen was drawn from another level
  (`regridIsStale`), re-requests its sources with `setTiles` (old tiles
  stay on screen until replaced — no flash). `MapLibreMapLike` gained
  `getZoom()` and map-level `on/off`. A CBMTILE source's `minzoom` /
  `maxzoom` are the quad zooms its MapML range is requested at.
  `evaluateTileTemplate` no longer takes the CRS (nothing depends on it).
  Request set: the view's MapML tiles at the level on screen, plus the
  ring under the fringe quad tiles (a quad tile is 0.7–1.35 MapML tiles
  wide and is drawn whole) — 25 vs Leaflet's 12 for a 640×480 CBMTILE
  view at zoom 3. Leaving the off-screen tiles out would mean holes while
  dragging, so the prefetch ring stays.
  Tests: `regrid.test.ts` (context, stale detection),
  `MapLibreLayers.test.ts` (CBMTILE raster handle), and the CBMTILE block
  of mapml-test `layers/templatedLayerProjections.test.js` (every layer
  type; requests ⊇ the view's tiles; zoom 2→3, which share quad zoom 5,
  re-requests from level 3).
  Step 3 *(done)*: verified the rest of the Phase 4 checklist in CBMTILE
  by hand, side by side with MapML.js on mapml-test's CBMTILE fixtures
  and real CBMT tiles (`mapml-viewer`, `templatedImageLayer`,
  `multipleExtents`, `mixedLayer`, `map-extent`, `map-layer`,
  `layer-extent`, `axisInferring`, `metaDefault`, `queryLink`,
  `templatedFeaturesOrTiles`, `static-features`, `debugMode`, plus
  `rel=alternate` both ways between `us_pop_density` (CBMTILE) and
  `vector-tile-test` (WGS84)). Re-gridded CBMT rasters match MapML.js
  at zooms 0–3; view state, extents and `disabled` match. Fixed:
  - `<map-feature>` `cs="tcrs"` / `"tilematrix"` (any CRS — they fell
    back to gcrs): `parseFeatureCS`, a `zoom` through the feature
    conversions, and `zoom` ported from MapML.js (attribute; under a
    `<map-link>` the `map-meta` zoom `value` / `max`; else the zoom at
    connect, not the live zoom). A gcrs feature's PCRS box is now
    upstream's two projected lon/lat corners (`boundsToPCRSBounds`),
    identical in OSMTILE / WGS84 but not in a conic or polar CRS.
  - Per-feature `min` / `max`: MapLibre evaluates `["zoom"]` in a filter
    at the tile's integer zoom, which can't express a CBMTILE level, so
    no feature with a zoom range drew. The filters now read the whole
    MapML level from global state (`mapmlZoom`, kept by the renderer).
  - Debug boxes: drawn from the extent's PCRS corners (they mixed the
    two gcrs corners into a lon/lat box), edges densified outside Web
    Mercator dropping points that don't round-trip (CBMTILE's origin
    corner); projection centre at PCRS 0,0. The overlay waits for the
    renderer: a GeoJSON source added before the workers' projection
    handler loads stays misplaced (toggling debug right after load).
    The coordinate panel locates the pointer through `viewer.extent`'s
    PCRS bounds outside Web Mercator, as MapML.js's panel does, so it
    agrees with the extent (Leaflet's whole-pixel origin, which
    MapLibre draws up to half a pixel away from).
  - `whenReady()` / `whenLayersReady()` now settle after the initial
    view: in a registered CRS the renderer is ready later than
    OSMTILE's, and the authored `lat` / `lon` / `zoom` were re-applied
    over a `zoomTo` made after `whenLayersReady()`.
  Differences kept: the scale bar is measured across the map's centre
  (MapLibre's `ScaleControl`), MapML.js's from its left edge — equal in
  OSMTILE, different at CBMTILE zoom 0 (3000 vs 2000 km); MapML.js
  substitutes PCRS numbers for `units="gcrs"` `rel=features` inputs. (A
  third, `<map-tile src>` in a fetched document resolving against the
  document where MapML.js used the page, was resolved in mapml-test's
  `layers/templatedFeaturesOrTilesLayer` conversion: all three now resolve
  it against the tile's document, a `features` response's own URL
  included.)
  Trial run of mapml-test's converted specs with `CBMTILE` added to
  MapML-MapLibre's capabilities (not committed there): 153 of 161 pass
  (2 skipped); failing are `map-projectionchange` (2, Phase 6) and
  domApi's "no failed requests" (4: the re-grid prefetch ring asks for
  tiles outside the view that the fixture data lacks — 404s MapML.js
  never requests).
  Step 4 *(done)*: README and tests-migration.md no longer call the
  port Web-Mercator-only; the specs that were skipped as non-OSMTILE are
  deferred to Phases 6 / 7 or marked portable. In mapml-test: domApi's
  "no failed requests" now excuses tiles outside the view (helper
  `failedInView`), and porting.json notes the `<map-tile src>` base and
  scale-bar divergences on the specs that will meet them
  (`layers/templatedFeaturesOrTilesLayer`, `mapml-viewer/mapml-viewerScale`).
  `custom-projections` was fast-forwarded into `cross-port-tests`, and
  mapml-test now lists CBMTILE, WGS84 and APSTILE among MapML-MapLibre's
  capabilities: 157 of 161 converted specs pass, 2 skipped (custom
  projection), 2 failing (`map-projectionchange`, Phase 6).

  **Testing policy for this projections work.** It is a side quest to
  improve compatibility with MapML.js before returning to the
  `cross-port-tests` branches of all three projects. Keep tests internal
  to MapML-MapLibre minimal; systematic coverage of non-OSMTILE
  projections belongs in the cross-port suite in the mapml-test project
  (Phase 8), where one spec exercises MapML.js, MapML-OpenLayers and
  MapML-MapLibre.
- Phase 6 — live projection switching *(done)*. Setting `projection` on
  a connected viewer redraws the map in the new CRS, ported from the
  `projection` case of MapML.js's `attributeChangedCallback`: keep
  lat / lon and the scale (the MapML zoom nearest the current resolution
  in metres per pixel, `nearestScaleZoom`; mapml-test CONTRACT.md
  "Projection change" — until then the MapML zoom number was kept),
  switch the CRS (`renderer.setProjection`:
  MapLibre projection, zoom scale and snapping, the projection's zoom
  range, the camera re-centred before anything draws), re-attach every
  `<map-layer>`, re-apply the layers' zoom range and the view, start
  the history over, rebuild debug mode, and dispatch
  `map-projectionchange` on a timer, once each extent's `disabled` has
  settled. A value naming no CRS, or the CRS already drawn, changes
  nothing and dispatches nothing (MapML.js). The layers come off the
  map *before* the CRS changes: MapLibre reloads the sources on the map
  when its projection changes, so the old CRS's tiles were requested
  again. Re-attached layers wait (through `whenReady()`) for the
  workers' projection handler, as at connect. AnnounceMovement is quiet
  during the switch. `ZoomSnap.update` swaps the snapping without
  moving its listeners, which must stay first on `zoomend`.
  Tests: mapml-test `api/events/map-projectionchange` (now 3/3) and the
  projection flips in `api/matchMedia/*`; converted specs 159 of 161
  (2 skipped: custom projection).
  Layer-driven switching (MapML.js `selectAlternateOrChangeProjection`
  path B: a lone `<map-layer>` whose CRS differs from the map's, with no
  alternate, switches the map to its CRS) is in `#selectAlternate`; a
  fetched doc stays unloaded until the switch re-attaches it, so its
  `whenReady()` settles after the switch, and `handleFeatureLink` then
  zooms to it. Tests: mapml-test `core/projectionChange`.
- Phase 7 — `defineCustomProjection` *(done)*. The viewer's
  `defineCustomProjection(json)` ports MapML.js's: the same validation
  and errors, a global definition (`core/projections.ts`
  `defineCustomTiledCrs`, MapML.js's `M[name]`, under the name as given
  and in upper case) built with `createTiledCrs`, so the quad grid,
  zoom scale and MapLibre registration are the built-in CRSs' (MapLibre
  needs a colon in a registered name, so a custom CRS is registered as
  `mapml:<name>`). As MapML.js, a viewer whose `projection` isn't
  defined yet waits for it (`whenProjectionDefined`, 5 s) before it
  builds the map, and `whenReady()` waits with it; so does a live
  `projection` change, and a `<map-extent units>` before it reports the
  projection as undefined. Only if none is defined does the viewer warn
  and fall back to OSMTILE, as before. Tests: mapml-test
  `layers/CustomProjectionLayers` and domApi's `@custom-projection`
  test; mapml-test lists `custom-projection` among MapML-MapLibre's
  capabilities.
- Phase 8 — cross-port tests (`customTCRS`, etc.). `customTCRS` *(done)*:
  its "basic" TCRS has its origin inside its bounds (tiles at negative
  columns and rows). The quad grid now starts at the top-left of the
  origin and the bounds (`zoomScale.ts` `computeQuadGrid`), and
  `QuadGrid.native` (MapML tiles are MapLibre's) is split from
  `QuadGrid.pyramid` (levels halve, for the zoom maths): such a grid is
  re-gridded, and `planRegrid` hands out its negative columns and rows.

## ReloadButton / navigation history  *(done; gaps below)*

[src/controls/ReloadButton.ts](src/controls/ReloadButton.ts) is wired to
the viewer's bounded history ring. The viewer captures center/zoom on the
first `moveend` after `load` and on every subsequent `moveend`, with a
`#traversalCall` skip counter so programmatic `reload()`/`back()`/
`forward()` jumps don't push duplicate entries. Ring is capped at
`MapmlViewer.HISTORY_LIMIT = 64`. The button toggles `aria-disabled`
from `mapml:historychanged`; click calls `viewer.reload()` and focuses
the canvas.

Sources of truth:
- History ring + `reload()`/`back()`/`forward()` in
  [src/elements/mapml-viewer.ts](src/elements/mapml-viewer.ts)
- Button + glyph CSS in
  [src/controls/ReloadButton.ts](src/controls/ReloadButton.ts) and
  [src/controls/reloadButton.css.ts](src/controls/reloadButton.css.ts)
- Reference: `../MapML.js/src/mapml/control/ReloadButton.js` and
  the `_history` / `reload` machinery in
  `../MapML.js/src/mapml-viewer.js`.

### Remaining gaps

- **Back/Forward UI** — shipped via the context menu (Alt+ArrowLeft /
  Alt+ArrowRight and the menu items themselves). A dedicated toolbar
  button pair is a potential extension to go alongside the reload button.
- **Context-menu integration** — shipped. The menu's Back / Forward /
  Reload items toggle in lockstep with the ReloadButton off
  `mapml:historychanged`.
- **Projection changes are captured but not restored on reload** —
  N/A while MapML-MapLibre only ships OSMTILE. The history entry
  carries a `projection` field so there's nothing meaningful to
  restore across a single-projection viewer. Revisit alongside
  `view="globe"` / `view="perspective"` etc  — at that point `reload()` 
  should restore projection AND view along  with centre / zoom + pitch 
  or whatever attribute values relate to the view.
- **Initial-view drift** — the captured initial entry is whatever the
  map's center/zoom is at the `load` event. If the page sets `lat`/`lon`/
  `zoom` *after* connect, the "initial" entry will be from before that
  change. Acceptable for v1.


## ContextMenu / LayerContextMenu  *(done first-pass; gaps below)*

Two menu owners share the `.mapml-contextmenu` shell CSS:

- **Map-level** menu ([src/controls/ContextMenu.ts](src/controls/ContextMenu.ts))
  — shown by right-clicking the map canvas or via Shift+F10 / ContextMenu.
  Items: Back / Forward / Reload / (View | Exit) fullscreen / Toggle Controls.
  Map-wide shortcuts (Alt+ArrowLeft/Right, Ctrl+R) work whether or not the
  menu is open; single-letter shortcuts (F, T) only work while the menu is
  open, matching MapML.js.
- **Layer & Extent** menus ([src/controls/LayerContextMenu.ts](src/controls/LayerContextMenu.ts))
  — shown by right-clicking a `fieldset.mapml-layer-item` (`.mapml-layer-menu`)
  or `fieldset.mapml-layer-extent` (`.mapml-extent-menu`). Items:
  Zoom To Layer/Sub-layer (Z), Copy Layer/Sub-layer (L).

Sources of truth:
- [tests/context-menu.spec.ts](tests/context-menu.spec.ts) — 26 tests.
- [tests/layer-context-menu.spec.ts](tests/layer-context-menu.spec.ts) — 9 tests.
- [demo/layer-context-menu.html](demo/layer-context-menu.html) — fixture with
  `<map-meta name="extent"|"zoom">` so Zoom-To is verifiable end-to-end
  for OSMTILE.
- Reference: `../MapML.js/src/mapml/handlers/ContextMenu.js`.

### Remaining gaps

- **Copy submenu** — *done*. `Copy` opens a Map / Extent / Location
  popup (mounted as a sibling of the main menu in the shadow root)
  matching MapML.js's `.mapml-submenu` shape and item order. Each
  submenu item reads `M.options.defaultExtCoor` /
  `defaultLocCoor` at click time, so page authors can override the
  serialisation CS at runtime the same way MapML.js supports. The
  serializers live in
  [src/controls/contextMenuCopyPaste.ts](src/controls/contextMenuCopyPaste.ts)
  and write the clipboard via `navigator.clipboard.writeText`. GCRS /
  PCRS / TCRS / TILEMATRIX are wired for OSMTILE with closed-form
  transforms; non-OSMTILE + `map` / `tile` variants ship placeholder
  text (`(not implemented yet)`) matching MapML.js's own placeholder
  output, so string-diff tests round-trip.
- **Paste** — *done*. `Paste` (P) consumes `navigator.clipboard.readText()`
  and dispatches via
  [`pasteToViewer`](src/controls/contextMenuCopyPaste.ts). Supported
  shapes: `<map-layer>…</map-layer>` (appended verbatim),
  `<map-feature>…</map-feature>` (wrapped in a `<map-layer
  label="{dfPastedLayer}" checked>` with a `<map-meta
  name="projection">` recording the paste-time projection), an
  absolute URL (appended as `<map-layer src="…">`), and
  **GeoJSON** JSON (Feature / FeatureCollection / Geometry). GeoJSON
  routes through [`MapmlViewer.geojson2mapml`](src/elements/mapml-viewer.ts)
  → [`geojson2mapml`](src/core/geojson2mapml.ts), producing a
  `<map-layer>` with the same `[extent, projection, cs]` `<map-meta>`
  scaffold + one `<map-feature>` per input feature that MapML.js emits.
  The default `<map-properties>` table headers are localized via new
  `popupPropName` / `popupPropValue` locale keys. The
  connect-race that briefly flagged a freshly pasted `<map-layer>` as
  `disabled` is fixed: `<map-link>` now cascades a `validateDisabled`
  through the parent extent + layer after `#apply()` succeeds, and the
  extent's own `#validateDisabled` re-tallies the owning layer when
  its state flips (regression covered by the "pasted `<map-layer>` is
  enabled in the layer control" spec).
- **View Source** — *done*. Shipped as the last item in the
  map-level context menu (`V` shortcut), matching MapML.js's `cmViewSource`
  slot. Calls [`MapmlViewer.viewSource()`](src/elements/mapml-viewer.ts),
  which opens a new tab loading a `blob:` URL. Content is a
  pretty-printed rendering of the viewer's markup via
  [src/core/prettyPrintMapml.ts](src/core/prettyPrintMapml.ts) —
  MapML-MapLibre extension over MapML.js's raw `outerHTML` dump, so
  the tab shows an indented tree instead of a single long line. The
  source is snapshotted in `connectedCallback` (matches MapML.js's
  `this._source = this.outerHTML`) so runtime pastes / drag-drop
  don't drift the tab's contents away from the author's original
  markup.
- **Debug Toggle** — shipped as a disabled `toggle-debug` menu item with
  its localized label + `D` shortcut. Enable it when the debug overlay
  itself lands (Phase D).
- **Copy → Location for non-OSMTILE + `map`/`tile` variants** —
  OSMTILE ships closed-form transforms for `gcrs` / `pcrs` / `tcrs` /
  `tilematrix`. Non-OSMTILE projections and the `map` / `tile` /
  `tilematrix` variants currently emit MapML.js's own "not implemented
  yet" placeholder text (matches upstream byte-for-byte, so string
  diff tests still pass) with the click stored as GCRS inside
  `<map-geometry>`. Real values want proj4 + the per-projection CRS
  tables — see the `proj4 + non-OSMTILE CRS tables` note at the
  bottom of `tests-migration.md`.
- **Copy submenu keyboard: reveal on hover into ArrowUp/Down** — mouse
  hover on the Copy item opens the submenu with focus staying on the
  main menu (matches MapML.js). Arrow-down inside the main menu does
  *not* automatically pull focus into the submenu; you have to press
  `ArrowRight` (or `C`, or `Enter`) explicitly. MapML.js's `_onKeyDown`
  cycles focus into the submenu on ArrowDown when the submenu is open.
  Nice-to-have polish; ports easily once we decide it's worth the
  extra edge-case handling around submenu-closing when arrow-down
  reaches the end.
- **Per-extent Zoom-To fidelity** — *done*. `MapExtent.zoomTo()` now
  derives its own `{ bounds, zoom }` via
  [src/core/crs.ts](src/core/crs.ts) +
  [src/core/inputBounds.ts](src/core/inputBounds.ts) (OSMTILE closed
  form; GCRS + PCRS + TILEMATRIX `<map-input>` axes supported).
  Fallback chain: extent's own inputs / meta → parent layer's meta →
  parent layer's `zoomTo()` if nothing derivable.
  See [tests/extent-derivation.spec.ts](tests/extent-derivation.spec.ts).
- **Layer / Extent Remove item** — MapML.js's per-layer menu also has a
  "Remove Layer" / "Remove Sub-layer" item (in addition to the ✕ button in
  the LayerControl fieldset). Trivial to add if desired.
- **Layer / Extent keyboard-triggered open** — right-click is the only
  entry point today; MapML.js also opens the layer menu via Shift+F10 on
  the layer fieldset. Small addition; wait for the layer-control
  keyboard-nav work.
- **Reload restores projection** — same "N/A while single-projection"
  as under ReloadButton; the menu's Reload item inherits it.


## `controlslist` / `controlsList`  *(done; gaps below)*

`<mapml-viewer>` exposes the same `controlslist` attribute + `controlsList`
DOMTokenList property as MapML.js. Wired into `#installControls` so each
token gates the corresponding install decision — subtractive tokens
(`noreload`, `nofullscreen`, `nozoom`, `nolayer`, `noscale`) skip a
default-on control; additive tokens (`geolocation`, `search`) opt into a
default-off control. Matches MapML.js exactly so authors can copy pages
across renderers.

Sources of truth:
- Token-list wrapper: [src/core/controlsList.ts](src/core/controlsList.ts)
- Wiring: `#installControls` / `#uninstallControls` / getter+setter in
  [src/elements/mapml-viewer.ts](src/elements/mapml-viewer.ts).
- Tests: [tests/controls-list.spec.ts](tests/controls-list.spec.ts) (8
  tests).
- Reference: `../MapML.js/src/mapml/utils/DOMTokenList.js` +
  the `_controlsList` / `_showControls` machinery in
  `../MapML.js/src/mapml-viewer.js`.

### Remaining gaps

## Attribution control — *sacred*  *(done; gaps below)*

Attribution is installed unconditionally on `connectedCallback` — the
`controls` attribute and every `controlslist` token are ignored. Removing
`controls` at runtime leaves attribution in place. Matches MapML.js's
`toggleableAttributionControl: true` + `Map.addInitHook` policy: a
developer might forget to include `<map-link rel="license">`, but the
attribution control still shows up to remind them.

Injected content: the Maps4HTML W3C Community and Business Groups icon +
link (via `customAttribution` on our {@link MapmlAttributionControl}
subclass). The subclass forces the prefix left-most (MapLibre's stock
control length-sorts, which would push our long HTML prefix to the
right) and preserves source insertion order — i.e. `<map-layer>` DOM
order — for the rest. It also bypasses MapLibre's `DOM.sanitize`, which
strips `src` attributes containing `data:` URLs and would otherwise
break the inlined W3C-CG badge (renders as a broken image). Inputs are
trusted: the prefix is a hardcoded constant; `<map-link rel="license">`
title/href values are HTML-escaped in `formatLicenseLink` in
[src/elements/map-link.ts](src/elements/map-link.ts).

Sources of truth:
- `#installAttribution` + `MAPS4HTML_W3CCG_ICON` / `MAPS4HTML_ATTRIBUTION_HTML`
  in [src/elements/mapml-viewer.ts](src/elements/mapml-viewer.ts).
- Subclass: [src/controls/MapmlAttributionControl.ts](src/controls/MapmlAttributionControl.ts)
  (overrides `_updateAttributions` to force prefix-first, source-order,
  no sanitize).
- Tests: moved to mapml-test (port tests batch 10),
  `mapml-viewer/general/mapml-viewer.js` and `api/general/domApi.js`;
  tests/attribution.spec.ts and its demos (no-controls, attribution-order,
  controls-list) were deleted.
- Reference: `../MapML.js/src/mapml/control/AttributionButton.js` and
  the `Map.mergeOptions({attributionControl: false, toggleableAttributionControl: true})`
  init hook.

### Remaining gaps

- **Keyboard shortcuts dialog link** — captured in the
  [Localisation](#localisation--mapmljs-parity--done-gaps-below) section
  below (the whole thing is a localised popup, so tracking it there).
- **Ukraine flag + Leaflet link** — MapML.js's prefix also includes a
  Ukraine flag and the Leaflet "made with" link. Intentionally omitted:
  MapLibre isn't Leaflet, and the flag is an author-level choice, not a
  library concern. Authors can add either via `<map-link rel="license">`.
- **Sanitize bypass carries responsibility** — because we set
  `innerHTML` directly, any future path that lets author-supplied HTML
  reach `source.attribution` must escape at the source. Today the only
  such path is `formatLicenseLink` in `map-link.ts`, and it escapes.


## `<map-caption>` → viewer `aria-label`  *(done; gaps below)*

The `<map-caption>` element ships as a bare tag
([src/elements/map-caption.ts](src/elements/map-caption.ts)) — no
per-element observer, no side effects. All logic lives on the viewer
in [src/elements/mapml-viewer.ts](src/elements/mapml-viewer.ts):
`#installCaptionObserver` mounts one `MutationObserver` on the viewer
subtree (`childList` + `subtree` + `characterData`) that calls
`#syncCaptionAriaLabel` on any mutation.

Rules, mirroring MapML.js's `mapCaptionObserver` +
`HTMLMapCaptionElement`:

- Adopt the first `<map-caption>` descendant only when `aria-label`
  is absent — never clobber an author-set value.
- Once adopted, keep aria-label in sync with the caption's
  `textContent`.
- Lock onto the caption **element identity** (not the text): if the
  tracked caption is removed, clear aria-label rather than falling
  through to a sibling caption.
- If the author sets aria-label out from under us, release
  management for good.

Sources of truth:
- Element: [src/elements/map-caption.ts](src/elements/map-caption.ts)
- Observer + sync: `#installCaptionObserver` / `#syncCaptionAriaLabel`
  in [src/elements/mapml-viewer.ts](src/elements/mapml-viewer.ts)
- Tests: mapml-test `test/e2e/mapml-viewer/mapml-viewerCaption.test.js`
  (moved there from tests/map-caption.spec.ts).

### Remaining gaps

- **`<map-caption>` inside `<map-layer>` → layer name in LayerControl**
  — MapML.js uses a nested `<map-caption>` as a fallback for the
  layer's control label when no `label` attribute is present.
  We currently only fall back to the localised `dfLayer`. Small
  addition when we revisit LayerControl labels.
- **Screen-reader announcement of the aria-label change** — swapping
  aria-label on the viewer while an AT is focused there doesn't
  reliably re-announce. Same limitation MapML.js has; would need an
  `aria-live` region for a fix. Track under the wider a11y-announce
  work.


## Localisation — MapML.js parity  *(done; gaps below)*

Full MapML.js localisation model ported.

**Model** (mirrors MapML.js's `_setLocale` in `src/mapml-viewer.js` +
`GlobalM.js`):

- English and French are built in, as in MapML.js, generated from
  mapml-extension at install/build time, frozen at module load and
  exposed as `M.options.localeEn` / `localeFr`.
- `M.options.locale` starts as English, whatever the browser's language.
  Any other language comes from a `<map-options>` element in `<head>`
  whose `innerHTML` is a JSON object with a `locale` field — same
  `Object.assign(M.options, …)` semantics MapML.js uses (mapml-extension
  injects one, standing in for a browser that implements MapML).
- Per-viewer, `getViewerLocale(viewer)` matches the viewer against the
  CSS `:lang(fr)` / `:lang(en)` selectors and falls through to
  `M.options.locale` when neither matches — `<html lang="…">`
  and `lang="browser-language"` both work as in MapML.js.
- `window.M` is attached as a compatibility escape hatch so pages that
  inspect `M.options.locale` from author JS keep working.

**Localised surfaces**:

- Custom controls read `viewer.locale` at install time:
  - Context menu / LayerContextMenu items + shortcut hints
  - LayerControl fieldset button titles, opacity summary
  - ReloadButton title + aria-label
  - `<map-layer>.label` default → `dfLayer`
  - `<map-extent>.label` default → `dfExtent`
- MapLibre-native controls get their strings via MapLibre's own
  `locale` MapOption at Map construction (see `mapmlLocaleToMapLibre`
  in [src/elements/mapml-viewer.ts](src/elements/mapml-viewer.ts)):
  - `NavigationControl.ZoomIn` / `.ZoomOut` → `btnZoomIn` / `btnZoomOut`
  - `FullscreenControl.Enter` / `.Exit` → `btnFullScreen` / `btnExitFullScreen`
  - `AttributionControl.ToggleAttribution` → `btnAttribution`
  - `GeolocateControl.FindMyLocation` → `btnLocTrackOff` (initial state)
- [MapmlGeolocateControl](src/controls/MapmlGeolocateControl.ts)
  installs a `MutationObserver` on the geolocate button and flips
  `title`/`aria-label` between `btnLocTrackOff` / `btnLocTrackOn` /
  `btnLocTrackLastKnown` as MapLibre changes the button's state
  classes — same three-state contract as MapML.js's `GeolocationButton`.
  It also subscribes to MapLibre's `geolocate` /
  `trackuserlocationend` events to:
  - label the `.maplibregl-user-location-dot` (`title` +
    `aria-label`) with `btnMyLocTrackOn` (ACTIVE_LOCK) or
    `btnMyLastKnownLocTrackOn` (BACKGROUND);
  - mount a permanent `maplibregl.Popup`
    (`.mapml-user-location-popup`, `closeButton: false`,
    `closeOnClick/Move: false`, `focusAfterOpen: false`) pinned to
    the current location fix while tracking is active — same
    visible-label semantics MapML.js gets for free from Leaflet's
    `bindTooltip(text, { permanent: true })`;
  - mark the dot as a keyboard tab stop (`tabindex="0"` +
    `role="img"`) so Tab out of the map canvas focuses the dot
    before reaching the top-left controls — matches the natural tab
    order Leaflet Markers give MapML.js (`keyboard: true` default).
  It moves and stops as MapML.js's (leaflet.locatecontrol's defaults):
  it fits the location at most at MapML zoom 16 (`fitBoundsOptions.maxZoom`
  is set from the projection's zooms before each camera update), a zoom
  stops following as a pan does (MapLibre ignores zooms), and a click in
  BACKGROUND stops tracking while the location is on the map (MapLibre
  always goes back to it).

**Tests**: mapml-test's `test/e2e/mapml-viewer/localization.test.js`
covers the model and the localised surfaces for every implementation;
[tests/i18n.spec.ts](tests/i18n.spec.ts) keeps only the `M.options`
shape and the user-location dot's tab stop.

### Remaining gaps

- **Geolocate: visible last-known tooltip** — for the BACKGROUND
  state, MapML.js/Leaflet still shows a hover-only tooltip; we set
  `title` + `aria-label` on the dot (both hover + AT visible) but
  don't render an on-map label. Add a second `maplibregl.Popup`
  variant for BACKGROUND if we want full visual parity there too.
- **Geolocate: user-location marker as a proper `FeatureIndex`
  member** — our dot is `tabindex="0"` so it sits between the
  canvas and the controls, but it isn't integrated with the
  MapML.js-style `FeatureFocusIndex` (arrow-key navigation through
  the map's focusable features). The FeatureFocusIndex shipped
  alongside `<map-feature>` (see `src/renderer/FeatureFocusIndex.ts`);
  extending it to enroll the geolocate dot as a virtual entry (so
  arrow keys hop from features to the dot and back) is a follow-up.
- **`MapmlGeolocateControl` observer covers state-transition titles
  only**; MapLibre still owns the initial title (via
  `_getUIString('GeolocateControl.FindMyLocation')`), which we redirect
  through the MapOption. Both paths converge on `btnLocTrackOff`.
- **`<map-a>`** — when this element lands, its DOM-building entry
  point should take a `Locale` in the same style as
  `MapLayer.getLayerControlHTML(locale)` /
  `MapExtent.getLayerControlHTML(locale)`. Nothing in the current
  model resists that.
- **Locale-change reactivity** — like MapML.js, we read locale once at
  install time. Changing a viewer's `lang` after connect (or mutating
  `M.options.locale` at runtime) doesn't relabel already-mounted DOM.
  A rebuild-on-lang-change reactivity story would go here if we ever
  want it.


## `view` attribute — flat / globe / perspective  *(done; open bugs below)*

MapLibre GL JS supports globe and perspective rendering modes over a
Mercator tile pyramid. We want to expose that via a new **viewer-level
`view` attribute**, orthogonal to `projection` so that PCRS semantics
stay intact.

### Vocabulary

- `view="map"` — 2D flat rendering (**default when absent**, so existing
  pages keep working unchanged — progressive enhancement).
- `view="globe"` — MapLibre globe mode.
- `view="perspective"` — pitched 3D view (still flat Mercator, tilt only).

Absent `view` **must** behave identically to today. Swapping in a
MapML-MapLibre viewer for a MapML.js viewer on an existing OSMTILE page
should be a drop-in.

### Constraints

- `view="globe"` is only valid with `projection="OSMTILE"`. Any other
  projection (`CBMTILE`, `WGS84`, `APSTILE`) combined with
  `view="globe"` is an **error** (console warn + refuse to enable globe
  mode; keep rendering flat). WGS84-on-globe *may* be revisited later —
  it could be useful for polar work — but is out of scope for the first
  pass.
- `view="perspective"` should be permissive across projections that
  MapLibre supports flat (i.e. OSMTILE for now; other projections stay
  flat until proj4 + CRS axis tables land).
- PCRS coords in `<map-meta name="extent">`, `<map-link rel="tile">`
  templates, `layer.extent`, etc. continue to speak the declared
  `projection`'s PCRS. `view` is a **rendering hint only** — it never
  changes how markup is authored or interpreted.

### Sub-tasks

- Attribute + observedAttribute wiring on `<mapml-viewer>`; validate the
  projection/view combination in `attributeChangedCallback`.
- Apply on `load`: call `renderer.setProjection({type: 'globe'})` /
  `renderer.setPitch(...)` / plain 2D per attribute value.
- New **ViewControl** (or a submenu in the ContextMenu) that toggles
  between the valid values for the current projection. Disabled entries
  for globe when projection ≠ OSMTILE.
- Tests: mapml-test's `test/e2e/mapml-viewer/viewAttribute.test.js`
  (capability `view`; skipped on MapML.js and MapML-OpenLayers), which
  superseded `tests/view-modes.spec.ts` and the globe tests of
  `tests/projection-viewer.spec.ts`, `tests/wms-image.spec.ts` and
  `tests/wms-query.spec.ts`. `demo/view-modes.html` stays as a demo.
- History-ring interaction: `view` changes should probably **not** push
  a history entry (view is a UI mode, not a location). Confirm during
  implementation.
- Update `MapmlViewer.reload()` to also restore `view` alongside centre/
  zoom (once the ReloadButton "restores projection" gap is also
  addressed).
- Debug overlay in non-flat views: the debug overlay (tile grid +
  coordinate panel + layer bounding boxes) currently draws in screen
  space and looks wrong once the map is pitched/globe. When `view`
  lands, make the overlay render as though it lives on the map (project
  the grid/boxes through the current camera so they track pitch/globe).

Reference for MapLibre side:
- `renderer.setProjection({type: 'globe' | 'mercator'})`
- `renderer.setPitch(deg)` / `renderer.setBearing(deg)` for perspective.

### Zoom levels on the globe  *(fixed 2026-11)*

Three bugs observed in experiments/rendering-engine/maplibre.html, with
wheel and drag gestures on MapLibre GL 6.16: the globe zoomed a second
time after a drag or an off-centre wheel notch (MapLibre's pans keep
the globe's size, so they change its zoom, and the `zoomend` settle
eased it back onto a whole level); it zoomed out past MapML's minimum
(MapLibre's globe minimum is its `minZoom` at the equator); and a flat
map taller than the world at its minimum zoomed *in* on a wheel-out
(MapLibre's scroll handler measures the snap direction from the level
nearest the raised minimum).

Decided: on a globe a MapML zoom is the globe's size — the zoom-`z`
world wrapped on a sphere, as on a flat Web Mercator map — not
MapLibre's zoom, which is the scale at the centre. MapLibre's `globe`
becomes a flat map from its zoom 12, where its pans keep the zoom
instead, so the latitude correction fades out below that, over at
least two levels per level of correction so zooming in always raises
the MapML zoom (`core/zoomScale.ts` `globeToFlatZoom`). Pans keep the
zoom exactly outside the fade; inside it they settle.

Done: `MapLibreRenderer.toNativeZoom` / `toMapmlZoom` take the latitude
the camera is centred at; MapLibre's `minZoom` / `maxZoom` stay in flat
zooms (`getZoomRange` / `setZoomRange`) and a globe constraint moves
them with the latitude; on a globe the camera methods are snapped
through the renderer (MapLibre's `zoomSnap` is 0); and
`zoomSnap.ts` snaps the wheel's target itself, in every view.
Switching view keeps the MapML zoom. Tests: mapml-test
`mapml-viewer/viewAttribute.test.js` ("zoom levels"), and unit tests of
the conversion in `core/zoomScale.test.ts`.

Still between levels: a double-click or pinch on the globe that moves
the centre's latitude, and a pan within the fade; both settle on the
nearest level, a short second zoom.


## GeoJSON API — `M.geojson2mapml` + `M.mapml2geojson`  *(done; gaps below)*

Both directions of the GeoJSON API are wired to match MapML.js:

- **`M.geojson2mapml(json, options?)`** and
  **`viewer.geojson2mapml(json, options?)`** — build a `<map-layer>`
  from GeoJSON. Source in [src/core/geojson2mapml.ts](src/core/geojson2mapml.ts).
  Options: `label`, `projection`, `caption`, `properties`,
  `geometryFunction` (same shape as MapML.js).
- **`M.mapml2geojson(layer, options?)`**,
  **`layer.mapml2geojson(options?)`**, and
  **`feature.mapml2geojson(options?)`** — read a `<map-layer>` (or
  `<map-feature>`) back to a plain GeoJSON `FeatureCollection` /
  `Feature`. Source in [src/core/mapml2geojson.ts](src/core/mapml2geojson.ts).
  Options: `propertyFunction`, `transform` (default `true`),
  `projection` override. Handles Point / LineString / Polygon (with
  holes) / MultiPoint / MultiLineString / MultiPolygon /
  GeometryCollection. Unwraps `<map-a>` / `<map-span>` around
  geometries. Reads `<map-meta name="extent">` into `bbox`.

Sources of truth:
- [src/core/geojson2mapml.ts](src/core/geojson2mapml.ts) and
  [src/core/mapml2geojson.ts](src/core/mapml2geojson.ts)
- Global binding site: [src/index.ts](src/index.ts) (`M.geojson2mapml`
  and `M.mapml2geojson` are attached here to avoid a circular import
  between `core/*` and `i18n/locale.ts`).
- Tests:
  - GeoJSON → MapML: 2 paste tests in
    [tests/context-menu.spec.ts](tests/context-menu.spec.ts)
    ("GeoJSON Feature" + "FeatureCollection" branches).
  - MapML → GeoJSON: 12 tests in
    mapml-test `test/e2e/geojson/mapml2geojson.test.js`.
- Reference: `../MapML.js/src/mapml/utils/Util.js#geojson2mapml`,
  `#mapml2geojson`, `#_geometry2geojson`, `#_table2properties`,
  `#_breakArray`, and the entry points in
  `../MapML.js/src/mapml-viewer.js`, `src/layer.js`,
  `src/map-feature.js`.

### Remaining gaps

- **Non-OSMTILE projections** — `pcrs` coordinates are transformed to
  GCRS using the OSMTILE closed-form Web Mercator math. CBMTILE /
  APSTILE / WGS84 will land alongside proj4 + the per-projection CRS
  tables (see `proj4 + non-OSMTILE CRS tables` in `tests-migration.md`).
- **`M.mapml2geojson` doesn't take a `Location` header / URL input** —
  MapML.js's version is `Util.mapml2geojson(element, options)` only;
  no URL branch. We match. Included here for completeness so future
  work doesn't accidentally add scope creep.


## `<map-link rel="image">` — WMS-style per-viewport overlay  *(done; gaps below)*

`<map-link rel="image">` is the WMS-shaped `<map-link>` variant: one
request per viewport, URL rebuilt from a `bbox` / `width` / `height`
template on every `moveend`. Shipped alongside `rel="query"` (which
shares the template-var recognition + viewport-corner math).

Sources of truth:

- Template engine: {@link evaluateImageTemplate} in
  [src/core/template.ts](src/core/template.ts) — recognises
  `type=width` / `type=height` / `type=location position=… axis=…
  units=(pcrs|gcrs)` inputs and substitutes viewport values resolved
  from `<mapml-viewer>.extent`.
- Renderer: `addImageLayer` / `updateImageLayer` on
  {@link MapRenderer} + implementation in
  [src/renderer/MapLibreRenderer.ts](src/renderer/MapLibreRenderer.ts)
  (MapLibre-native `type: "image"` source + `updateImage()`).
- Element wiring: `rel === 'image'` branch of `MapLink.#apply()` in
  [src/elements/map-link.ts](src/elements/map-link.ts) — registers a
  moveend listener that resolves the template + calls
  `updateImageLayer`.
- Fixture: [demo/wms-image.html](demo/wms-image.html) (fake WMS host,
  both PCRS and GCRS variants).
- Reference: `../MapML.js/src/mapml/layers/TemplatedImageLayer.js`
  (Leaflet-managed `<img>` overlay pair; MapLibre gives us
  `type: "image"` as a first-class primitive so we skip most of the
  hand-rolled DOM shuffling).

### Remaining gaps

- **`step` attribute** — MapML.js's `TemplatedImageLayer` honours a
  `step` attribute on `<map-link>` that keeps the same image URL
  across N zoom levels (rescaling the DOM element). MapLibre's
  `type: "image"` raster source stretches for free during pan/zoom
  animations, so today we simply refetch on every `moveend`. Revisit
  if bandwidth-conscious authors ask for it.
- **`rel="query"`** — *done*. Its own section below tracks remaining
  gaps.

## `<map-link rel="query">` — click-driven identify  *(done; gaps below)*

Click on the map \u2192 resolve the tref against the click point + current
view \u2192 fetch the response \u2192 open a popup at the click location.
Ports MapML.js's `<map-link rel="query">` \u2192
`TemplatedFeaturesOrTilesLayer` \u2192 `QueryHandler._query` pipeline
onto MapLibre.

Recognised template variables (superset of `rel="image">`):

- **Cursor-relative** (`rel="query"`-specific):
  - `type="location" units="map" axis="i|j"` \u2192 cursor pixel in the
    viewport (CSS pixels, top-left origin).
  - `type="location" units="tile" axis="i|j"` \u2192 cursor pixel within
    the tile that contains it (0..tileSize-1).
  - `type="location" units="tilematrix" axis="column|row"` (no
    `position`) \u2192 integer tile column/row containing the cursor.
  - `type="location" units="tcrs" axis="x|y"` (no `position`) \u2192
    cursor in tile-pixel space at the current zoom.
  - `type="location" units="pcrs" axis="easting|northing"` (no
    `position`) \u2192 cursor position in projection meters.
  - `type="location" units="gcrs" axis="longitude|latitude"` (no
    `position`) \u2192 cursor position in degrees.
- **Viewport-relative** (shared with `rel="image">`):
  - `type="width"`, `type="height"` \u2192 CSS pixel viewport size.
  - `type="zoom"` \u2192 integer zoom.
  - `type="location" units="pcrs|gcrs" position="top-left|top-right|
    bottom-left|bottom-right" axis="…"` \u2192 viewport corner.
  - `type="hidden"` + `value` \u2192 literal.

The presence of a `position` attribute is what distinguishes the
viewport-corner branch from the cursor branch for `pcrs`/`gcrs`
location inputs.

Response handling (v1):

- `text/html` / `application/xhtml+xml` \u2192 sandboxed
  `<iframe srcdoc>` in the popup (MapML.js-parity;
  `sandbox="allow-same-origin allow-forms"` \u2014 no `allow-scripts`).
- `text/plain` (and anything else) \u2192 escaped `<pre>` in the popup.
- `text/mapml` / `application/vnd.mapml-mime-type` \u2192 parsed into one
  popup entry per `<map-feature>` (with `1/N` nav, per-feature "Zoom to
  here" link, and a transient map highlight); see "Supported response
  types" below.

Sources of truth:

- Template engine: {@link evaluateQueryTemplate} +
  {@link ClickSnapshot} in [src/core/template.ts](src/core/template.ts).
  Layered on top of {@link imageValueFor} so viewport-corner shapes
  fall through without duplication.
- Element wiring: `MapLink.#applyQuery` +
  `MapLink.#fetchAndDisplayQueryResponse` in
  [src/elements/map-link.ts](src/elements/map-link.ts). Registers a
  `click` listener that self-scopes via
  {@link MapLink.isVisible} (same check the extent's disabled-cascade
  uses). {@link buildClickSnapshot} computes every CRS the template
  might reference. {@link renderQueryResponseHtml} sniffs
  Content-Type.
- Renderer surface: new `openContentPopup({ lngLat, properties })`
  on {@link MapRenderer}, implemented in
  [src/renderer/MapLibreRenderer.ts](src/renderer/MapLibreRenderer.ts)
  as a thin wrapper around the existing
  `#openFeatureContentPopupAt` \u2014 same popup DOM, same keyboard
  behaviour, same styling as `<map-feature>` click popups.
- Fixture: [demo/wms-query.html](demo/wms-query.html) (fake WMS
  GetFeatureInfo shape + bare cursor-GCRS shape).
- Response parser: {@link parseQueryResponse} in
  [src/core/queryResponse.ts](src/core/queryResponse.ts). Sniffs
  Content-Type; returns an array of `QueryFeatureProperties` bags
  ready for the popup builder. Server-supplied HTML always routes
  through a sandboxed `<iframe srcdoc>` (`allow-same-origin
  allow-forms`, no `allow-scripts`) \u2014 same isolation boundary
  MapML.js applies.
- Tests: [tests/wms-query.spec.ts](tests/wms-query.spec.ts) (12
  Playwright: 8 baseline + 4 multi-feature) +
  [src/core/queryResponse.test.ts](src/core/queryResponse.test.ts)
  (12 new vitest cases) +
  [src/core/template.test.ts](src/core/template.test.ts) (12 new
  cases from the initial slice).
- Reference: `../MapML.js/src/mapml/handlers/QueryHandler.js` +
  `../MapML.js/src/mapml/layers/TemplatedFeaturesOrTilesLayer.js`.

### Supported response types

- **`text/mapml` / `application/vnd.mapml-mime-type` /
  `application/mapml+xml`** \u2014 parse XML, one popup entry per
  `<map-feature>`. Popup counter shows `1/N`, `<` / `>` nav
  wired.
- **`application/json` / `application/geo+json` /
  `application/geojson`** \u2014 JSON.parse \u2192
  {@link geojson2mapml} \u2192 same per-feature popup entries. Null
  geometries get a Point at the click location before conversion
  (matches MapML.js's WMS GetFeatureInfo fallback).
- **`text/html` / `application/xhtml+xml`** \u2014 single popup entry
  with the body in a sandboxed iframe (`sandbox="allow-same-origin
  allow-forms"`).
- **`text/plain` / anything unrecognised** \u2014 single popup entry
  with the body wrapped in HTML-escaped `<pre>`.
- **Empty response** \u2014 no popup opens (matches MapML.js's
  `features.length > 0` guard).

### Remaining gaps

- **Top-queryable-layer disambiguation** \u2014 *intentional divergence
  from MapML.js (not a gap).* MapML.js's
  `QueryHandler._getTopQueryableLayer` picks the single DOM-top
  queryable `<map-layer>` and fires only its templates. MapML-MapLibre
  instead **aggregates** across every visible queryable layer/extent:
  one click coordinator (`mapml-viewer.#handleQueryClick`) fires all
  registered `rel="query"` links in parallel and merges their features
  into a single `1/N` popup. This is the shipped behaviour the
  `wms-query.spec.ts` suite encodes (e.g. "two overlapping queryable
  links → popup aggregates features from BOTH"). UX tradeoff: with
  aggregation it's not obvious *which* layer a given result came from,
  whereas "queries the top queryable layer only" is more memorable. We
  may revisit the aggregation rule later; for now it's deliberate and
  documented.
- **`_leafletLayer` / feature `_linkEl` back-references** \u2014 N/A.
  MapML.js stores Leaflet-specific back-pointers from returned
  `<map-feature>`s to the originating `<map-link>` for later
  inspection. Not applicable to the MapLibre renderer, which paints
  query results directly (see highlight overlay below) rather than
  materialising a Leaflet feature layer.

### Recently completed (was in this section)

- **Feature geometry rendering** \u2014 *done.* Returned features are
  now painted on the map as a transient highlight overlay for the
  popup's lifetime (fill / line / circle layers over a shared
  `mapml-query-highlight` GeoJSON source), matching MapML.js's
  transient `MapFeatureLayer`. When a query aggregates several
  features (multiple queryable layers/extents), the overlay shows
  **one feature at a time** and tracks the popup's `<` / `>` nav bar
  (`#refreshQueryHighlight` re-highlights `#popupFeatures[#popupIndex]`
  on each step), rather than painting the whole set at once. Covers
  BOTH `text/mapml` fragment responses and `application/geo+json`
  responses (both funnel through `mapFeatureElementToQueryProperties`
  \u2192 `highlightGeometries`). The overlay clears on any popup dismissal
  (Escape / close button / switch to a static feature popup). See
  [src/renderer/MapLibreRenderer.ts](src/renderer/MapLibreRenderer.ts)
  (`#refreshQueryHighlight` / `#setQueryHighlight` /
  `#clearQueryHighlight`) and the highlight tests in
  [tests/wms-query.spec.ts](tests/wms-query.spec.ts).
- **Per-feature centroid \u2192 "Zoom to here" link** \u2014 *done.* Query
  popups compute each feature's GCRS centroid from its `<map-geometry>`
  bbox and render a "Zoom to here" link (both MapML and GeoJSON paths).
- **Keyboard-triggered query** \u2014 *done.* Enter / Space at the map
  centre (crosshair reticle) synthesises a query click.
- **`<map-meta name="cs">` fallback** \u2014 *done.* Document-level `cs`
  meta supplies the default CS for geometry interpretation, overridden
  by an explicit `cs` on `<map-geometry>`.
- **Query-link attribution** \u2014 *done.* A layer whose only renderable
  child is `<map-link rel="query">` now surfaces its
  `<map-link rel="license">` in the attribution popover via the
  viewer's query-click coordinator (`#syncQueryAttributions` \u2192
  `MapmlAttributionControl.setExtraAttributions`). See the
  "attribution popover" test in
  [tests/wms-query.spec.ts](tests/wms-query.spec.ts).

## Remote content (`<map-layer src="…">`)  *(done)*

Shipped in Slice B/C. `<map-layer src="…">` fetches, parses
`text/mapml`, and grafts the top-level `<map-head>` / `<map-body>`
children into an attached shadow root. Every DOM walker uses
`contentRoot` and `shadowCrossingClosest*` (see the standing
[remote + inline parity rule](#remote--inline-authoring-parity--a-standing-rule)
above) so inline and remote content behave identically. `rel="alternate"`
projection negotiation is wired.

Sources of truth:
- `MapLayer.#loadRemote` / `#teardownRemote` / `#selectAlternate`
  in [src/elements/map-layer.ts](src/elements/map-layer.ts)
- Shadow-crossing helpers in [src/core/shadow.ts](src/core/shadow.ts)
- Base-URL resolution: `MapLink.#getBaseUrl` /
  `MapLink.#resolveAgainstBase` in
  [src/elements/map-link.ts](src/elements/map-link.ts)
- Tests: [tests/remote-layer.spec.ts](tests/remote-layer.spec.ts)
  (8) + [tests/remote-alternate.spec.ts](tests/remote-alternate.spec.ts)
  (1; the rest is mapml-test `elements/map-layer/map-layer-alternate`)

## `<map-link rel="tile">` — WMS-GetMap-per-tile variant  *(done)*

Shipped. The bbox-tref shape — four viewport-corner tilematrix
inputs feeding `bbox={txmin},{tymin},{txmax},{tymax}` per tile — is
recognised by [`evaluateTileTemplate`](src/core/template.ts) and
routes through a `mapmlwmstile://` MapLibre protocol handler that
substitutes each tile's PCRS bbox on demand
([src/renderer/MapLibreRenderer.ts](src/renderer/MapLibreRenderer.ts)).
Fixture: [demo/wms-tile.html](demo/wms-tile.html); tests:
[tests/wms-tile.spec.ts](tests/wms-tile.spec.ts). Non-OSMTILE
projections wait on the broader proj4 + CRS tables unlock.

## Remaining work not covered above

Not blocked, just not started yet. Ordered roughly by "close to
starting" \u2192 "further out".

- **`<map-a>` link-preview toast** *(gap vs MapML.js + MapML-OpenLayers)* —
  hovering (or keyboard-focusing) a linked feature should show the
  resolved destination URL in a `.mapml-link-preview > p` box at the
  bottom-left of the map, as MapML.js's `attachLinkHandler` does
  (mapml.js `src/mapml/features/path.js`, `mouseenter keyup` →
  `resolver.href`; styles in `src/mapml.css`). MapML-MapLibre shows
  nothing; [src/elements/map-a.ts](src/elements/map-a.ts) still lists
  the toast as "out of scope for the first slice". Wire it from the
  renderer's feature hover and from `FeatureFocusIndex` focus, and show
  it *instead of* the caption tooltip for linked features. Seen on
  `experiments/tms/painting/` (Girl/Boy/Parents).
- **Linked features are announced as buttons, not links** —
  `FeatureFocusIndex.#createProxy` makes every proxy a plain `<button>`
  with no `role`, so a feature whose geometry is wrapped in `<map-a>`
  reads as "button". MapML.js sets `role="link"` on the feature's `<g>`
  (`features/geometry.js`), and MapML-OpenLayers sets `role="link"` on
  the proxy when its entry has a link (re-applied on every refresh since
  proxies are reused). Upstream's
  `test/e2e/elements/map-a/*` specs find features with
  `getByRole('link', { name })`, so they cannot pass here until this is
  fixed. Seen on `experiments/tms/painting/`.

- **Vector-tile support (PMTiles + XYZ MVT)**  *(done first-pass; gaps below)* —
  `<map-link rel="tile" type="application/pmtiles">` (pmtiles archive
  delivery via the `pmtiles://` protocol handler) or `<map-link
  rel="tile" type="application/vnd.mapbox-vector-tile">` (XYZ tile
  template served over plain HTTP), both paired with `<map-link
  rel="stylesheet" type="application/vnd.maplibre-style+json">`.
  Ships alongside the existing raster-tile branch — the tile-link's
  `type` attribute picks between the three paths (raster / pmtiles /
  MVT XYZ). MIME-type change vs MapML.js: the Leaflet-canvas-specific
  ES-module stylesheet contract (`application/pmtiles+stylesheet`,
  exporting `protomapsL.Sheet` / `PAINT_RULES` / `LABEL_RULES`) is
  replaced by a plain JSON document under the
  `application/vnd.maplibre-style+json` vendor MIME. The JSON carries
  a MapLibre style-spec `layers[]` array plus optional top-level
  `glyphs` (see [demo/data/pmtiles-style.json](demo/data/pmtiles-style.json)
  for a Spearfish sample); the vector-tile link creates one MapLibre
  `type: "vector"` source per link and adds every stylesheet entry
  as a namespaced (`map-link-N::<author-id>`) style layer pointing
  at that source. Discovery mirrors MapML.js's rules verbatim —
  first `<map-link rel="stylesheet"
  type="application/vnd.maplibre-style+json">:not([disabled])` in
  scope (walk the parent-extent / parent-layer chain, or for
  shadow-hosted links check the extent first then the shadow root's
  direct children).

  Sources of truth:
    - Transport (pmtiles): [src/renderer/mapLibrePmtilesProtocol.ts](src/renderer/mapLibrePmtilesProtocol.ts)
      registers `pmtiles://` with MapLibre once per module (idempotent
      flag). Uses the `pmtiles` npm package's `Protocol().tile`.
      MVT XYZ has no transport module \u2014 MapLibre's built-in HTTP
      tile loader handles it.
    - Renderer handle: `MapLibreVectorTileHandle` in
      [src/renderer/MapLibreLayers.ts](src/renderer/MapLibreLayers.ts).
      Discriminated union on `options.source`
      (`'pmtiles'` \u2192 `{ url: 'pmtiles://...' }` source spec;
      `'xyz-mvt'` \u2192 `{ tiles: [...], scheme: 'xyz'|'tms' }` source
      spec). One source + one style layer per stylesheet entry;
      `setOpacity` fans across every `*-opacity` MapLibre property
      that applies to the style layer's type.
    - Renderer factory: `createVectorTileLayer` in
      [src/renderer/MapRenderer.ts](src/renderer/MapRenderer.ts) +
      [src/renderer/MapLibreRenderer.ts](src/renderer/MapLibreRenderer.ts).
      `VectorTileLayerOptions` is a discriminated union of
      `PmtilesArchiveOptions` and `XyzMvtOptions`.
    - Element wiring: `#applyVectorTile` /
      `#applyPmtilesStylesheet` / `#findPmtilesStylesheet` /
      `whenPmtilesStyleReady()` in
      [src/elements/map-link.ts](src/elements/map-link.ts). Same
      pipeline for both MIMEs; the source-spec shape is chosen off
      the link's `type` attribute at handle-construction time.
      Runtime cascade for stylesheet enable/disable/`href` toggles
      via `refreshIfStylesheetChanged` /
      `#refreshVectorTileSiblings` \u2014 sibling vector-tile links
      re-pick their stylesheet on each transition, matching MapML.js's
      "first stylesheet within scope, `:not([disabled])`" contract
      dynamically instead of only at initial apply. Guarded by a
      per-link monotonic `#vectorTileApplyToken` so mid-flight
      teardown/re-apply doesn't leak duplicate MapLibre sources.
    - MVT XYZ fixture: a covering set of `.mvt` tiles extracted
      from the Spearfish pmtiles archive into
      [demo/data/mvt/{z}/{x}/{y}.mvt](demo/data/mvt/) so the demo
      + test can round-trip the XYZ path without any external
      dependency.
    - Fixtures + tests:
      [demo/pmtiles.html](demo/pmtiles.html) +
      [tests/pmtiles.spec.ts](tests/pmtiles.spec.ts) (6 pmtiles
      tests, including a light/dark stylesheet-switch smoke that
      flips `disabled` between two sibling stylesheets and asserts
      the tile link's style layers re-pick) and
      [demo/mvt-tiles.html](demo/mvt-tiles.html) +
      [tests/mvt-tiles.spec.ts](tests/mvt-tiles.spec.ts) (7 MVT XYZ
      tests: `{ tiles: […] }` source spec with no `pmtiles://`
      prefix, plain-HTTP tile fetches at real z/x/y coords,
      `<map-input>`-driven token rewriting, variable-free tref
      warns and skips, tokens without matching `<map-input>` warns
      and skips, `<map-input>` min/max → source
      `bounds`/`minzoom`/`maxzoom` with zoom-input `value=` binding,
      and zoom-to-layer regression for input-derived extent).
    - Reference: MapML.js's
      [../MapML.js/src/mapml/layers/TemplatedPMTilesLayer.js](../MapML.js/src/mapml/layers/TemplatedPMTilesLayer.js)
      for the map-link → layer wiring pattern; ignore its Leaflet-
      specific composition (`protomapsL.leafletLayer` / `PAINT_RULES`).

  Remaining gaps:
    - **Attribution from archive metadata** \u2014 every pmtiles
      archive carries a TileJSON-ish header with `attribution`.
      Today attribution comes solely from `<map-link rel="license">`
      (matches MapML.js). Nice-to-have to also surface the archive
      metadata into `MapmlAttributionControl`.
    - **`setOpacity` coverage for `heatmap` / `hillshade`** \u2014
      the `VECTOR_TILE_OPACITY_PROPS` table covers
      `fill|line|circle|symbol|fill-extrusion|raster`. Author
      stylesheets using `heatmap` or `hillshade` layer types won't
      receive the layer-cascade opacity push (baseline stylesheet
      values still apply). Trivial to extend when a fixture needs it.
    - **Remote-layer (`<map-layer src="…">`) parity smoke test** \u2014
      `#findPmtilesStylesheet` handles shadow-hosted layouts
      (checks the enclosing `<map-extent>`, then shadow-root direct
      children), but no test exercises it yet. Should port MapML.js's
      [`dark.mapml`](../MapML.js/test/e2e/elements/map-link/pmtiles/dark.mapml) /
      [`light.mapml`](../MapML.js/test/e2e/elements/map-link/pmtiles/light.mapml)
      shape.
    - **Screenshot / appearance regression** \u2014 the smoke tests
      pin the pipeline's structural output (source / style-layer /
      type / tile-URL shapes). A visual snapshot proving the sample
      stylesheet actually paints matches Leaflet's Spearfish output
      would want Playwright's `toHaveScreenshot` and a known-good
      baseline; deferred alongside the broader visual-regression
      story.

- **`<map-tile>` element** — *partially done*. Upstream ships
  `<map-tile>` as a first-class element for author-supplied static
  tile placements and as the shape of `text/mapml` tile responses
  returned by GeoServer's MapML output format. The element itself IS
  ported ([src/elements/map-tile.ts](src/elements/map-tile.ts)): it
  snapshots `row`/`col`/`zoom` as immutable post-connect, and walks the
  shadow boundary to register with its nearest `MapTileRunOwner`.
  `MapLink` owns grafted `rel="features"` runs (see mapml-test
  `layers/templatedFeaturesOrTilesLayer.test.js`),
  and `MapLayer` owns inline authored tiles (Tier 1, below).
  - **Tier 1** — *done* (mapml-test `cross-port: core/layerContextMenu`).
    `MapLayer` implements the three `MapTileRunOwner` methods and folds
    all its `<map-tile>` children (inline, or grafted from its `src`
    document) into ONE `mapmltile://` raster source beneath its
    feature composite, and counts them in `extent` (bounds and zoom
    range), as MapML.js's `_calculateBounds` does, so Zoom To Layer
    fits them. As in MapML.js, the tiles show at their own zoom only.
  - **Tier 2 (parity)** — *done* (mapml-test `cross-port:
    layers/mixedLayer-zindex-rendering`). `MapLayer` partitions its
    children into runs by DOM order: one `mapmltile://` source per run
    of `<map-tile>`s and one feature composite per run of
    `<map-feature>`s (and per `<map-extent>` with templated features),
    and `reassertExtentOrder` stacks them among the extents' groups in
    DOM order, also after content moves or is added.
  - Worked example + rationale:
    `experiments/api/geotiff/` in the `experiments` repo, which renders
    an inline GeoTIFF as `<map-tile>` children of a `<map-layer>` in
    all three implementations side by side. Its `README.md` documents
    both tiers and points back at this entry. MapML.js and the OL port
    render the GeoTIFF; before Tier 1 the MapLibre frame showed only the
    basemap (not rechecked since).
  - **Blocks** `templatedMapMLTileLayer` (below) only for the fetch
    plumbing, not the element: a `text/mapml` tile response's body IS a
    `<map-tile>` payload, and the element now exists to materialise it.
  - **Upstream renders it**: mapml-test's `staticTileLayer.html` (two
    CBMTILE layers of inline `<map-tile>`s) draws its tiles in MapML.js;
    MapML-MapLibre drew nothing until Tier 1.
  - Upstream tests:
    [../MapML.js/test/e2e/elements/map-tile/map-tile.test.js](../MapML.js/test/e2e/elements/map-tile/map-tile.test.js)
    + `map-tile-row-col-zoom-immutable.test.js`.
- **`<map-link rel="tile" type="text/mapml">` (`templatedMapMLTileLayer`)**
  — tiles whose response body is MapML markup (not raster imagery),
  common in GeoServer's MapML output. The `<map-tile>` element it needs
  is ported (above); what remains is the templated-link fetch +
  materialise path. Upstream:
  [../MapML.js/src/mapml/layers/TemplatedMapMLTileLayer.js](../MapML.js/src/mapml/layers/TemplatedMapMLTileLayer.js).
- **LayerControl: `<map-link rel="legend">` support** — *done*.
  When a layer's MapML doc contains `<map-link rel="legend" href="…">`,
  the layer name in the layer-control fieldset renders as a clickable
  `<a target="_blank">` linking to the (resolved) legend URL, matching
  MapML.js. `MapLayer.legendUrl` resolves the first
  `<map-link rel="legend">` under the layer's `contentRoot` against the
  layer's base URL (inline + remote `<map-layer src>` both work);
  `getLayerControlHTML` wraps the name span in the anchor when it's
  non-null. Sources of truth: `legendUrl` getter +
  `getLayerControlHTML` in
  [src/elements/map-layer.ts](src/elements/map-layer.ts); consumed-but-
  not-rendered note in [src/elements/map-link.ts](src/elements/map-link.ts).
  Tested in mapml-test
  `test/e2e/elements/map-link/map-link-security.test.js`. Reference:
  `../MapML.js/src/mapml/elementSupport/layers/createLayerControlForLayer.js`
  + the `layer._legendUrl` assignment in
  `../MapML.js/src/mapml/layers/MapLayer.js`.
- **`static` attribute** — *done*. `<mapml-viewer static>` freezes the
  map: pan / zoom / drag / keyboard nav / zoom buttons disabled
  (server-rendered MapML thumbnails / report figures). `#toggleStatic`
  disables MapLibre's `dragPan` / `scrollZoom` / `keyboard` /
  `touchZoomRotate` / `boxZoom` / `doubleClickZoom` handlers and the
  zoom buttons when the attribute is present, and re-enables them when
  it's removed; observed via `observedAttributes` and applied once on
  map create. The `static` property reflects the attribute. Sources of
  truth: `#toggleStatic` + `get/set static` in
  [src/elements/mapml-viewer.ts](src/elements/mapml-viewer.ts). Tests
  [tests/static-attribute.spec.ts](tests/static-attribute.spec.ts).
  Reference: `_toggleStatic` in `../MapML.js/src/mapml-viewer.js` /
  `../MapML.js/test/e2e/mapml-viewer/staticAttribute.test.js`.
- **Touch: tap the layer control to expand** — *done.* A tap or a long
  press on the closed layer control opens it (and no menu), a tap on the
  map closes it, and a long press on the map opens the map menu
  (`#bindToCanvas` in [src/controls/ContextMenu.ts](src/controls/ContextMenu.ts)).
  Tests: mapml-test test/e2e/core/touchDevice.test.js.
- **`queryableMapExtent` combination smoke test** — combination
  coverage: a `<map-layer src="…">` whose fetched doc contains a
  `<map-extent>` with a `<map-link rel="query">`. Each piece is
  independently covered ([tests/remote-layer.spec.ts](tests/remote-layer.spec.ts)
  + [tests/wms-query.spec.ts](tests/wms-query.spec.ts)) but the
  combination isn't. Upstream fixture is small; port straight-forward.
  Upstream: [../MapML.js/test/e2e/layers/queryableMapExtent.test.js](../MapML.js/test/e2e/layers/queryableMapExtent.test.js).
- **`mixedLayer-zindex-rendering` screenshot baseline** — assert
  paint order across mixed `<map-extent>` tile-content + inline
  `<map-feature>` content within one `<map-layer>` via Playwright's
  `toHaveScreenshot`. The DOM-order-is-paint-order invariant itself
  ships (covered structurally by
  [tests/map-extent-checked-ordering.spec.ts](tests/map-extent-checked-ordering.spec.ts)
  via MapLibre style-layer slot inspection); this would add a visual
  regression baseline. Upstream:
  [../MapML.js/test/e2e/layers/mixedLayer-zindex-rendering.test.js](../MapML.js/test/e2e/layers/mixedLayer-zindex-rendering.test.js).
- **`FeatureIndexOverlay`** — visual "1..7" numbered nav overlay +
  number-key / Home / End / PgUp / PgDn shortcuts. Keyboard focus
  + arrow-key inter-feature navigation itself shipped alongside
  `<map-feature>` (see
  [src/renderer/FeatureFocusIndex.ts](src/renderer/FeatureFocusIndex.ts));
  the overlay is only the visual affordance on top of that machinery.
  Targeted file: `src/controls/FeatureIndexOverlay.ts`.
- **Debug overlay** — the map-level context menu has a disabled
  `toggle-debug` item wired to `cmToggleDebug`. Enable it when the
  debug overlay itself lands (Phase D placeholder).
- **Attribution keyboard-shortcuts dialog** — MapML.js's
  `AttributionButton` injects a `<dialog class="shortcuts-dialog">`
  with the `kbdShortcuts` / `kbdMovement` tables plus an opener link
  in the attribution popover. Not ported yet.
- **Pulling the MapML core into `@mapml/core`** — parser, template
  engine, CRS metadata shared between MapML.js and MapML-MapLibre
  (plan Phase B).


## Behaviours worth codifying for Web Platform Tests  *(cross-implementation parity)*

MapML aspires to be a web standard. Today there are two Leaflet-backed
implementations (MapML.js and the older `web-map` variant) and this
MapML-MapLibre port; more renderers may follow. That means the tests
which live in each implementation's repo describe *implementation*
behaviour, not *specification* behaviour, and some of what "just works"
today only does so because of a specific renderer's defaults.

To make future [Web Platform
Tests](https://web-platform-tests.org/) possible — WPT verifies that
different browser/implementation combinations produce the same
observable behaviour from the user's POV — we should **flag every
behaviour we implement that (a) isn't described anywhere in the MapML
specification / vocabulary docs today, and (b) came for free from the
underlying renderer in one implementation but has to be built by hand
in another**.

### Working discipline for future feature work

When implementing or porting a feature:

1. If you find yourself writing code that reproduces something the
   other implementation gets from Leaflet / MapLibre / Web Components /
   the browser's default a11y, note that behaviour here (or in the
   feature's own "Remaining gaps" list) so it's discoverable.
2. Prefer describing the behaviour in **user-observable terms** ("dot
   focused first after canvas", "reload button disabled when history
   is at initial") rather than internals ("Leaflet Marker
   `keyboard: true`") — that's the shape WPT expects.
3. If the behaviour maps to a MapML.js test that already asserts it,
   link the test path.
4. If it doesn't yet have a test in either implementation, mark it
   `⚑ needs-cross-impl-test`.

### Inventory of behaviours discovered so far

(Not exhaustive — grow this list as you touch each feature.)

| Behaviour (user-observable) | MapML.js source of truth | MapML-MapLibre implementation | Notes |
|---|---|---|---|
| `<map-options>` in `<head>` overrides `M.options.locale` before viewers connect | `src/mapml/GlobalM.js` | `applyMapOptionsOverride` in [src/i18n/locale.ts](src/i18n/locale.ts) | Locale keys covered by [tests/i18n.spec.ts](tests/i18n.spec.ts). |
| `viewer.matches(':lang(TAG)')` selects the matching bundle; other tags fall through to `M.options.locale` | `_setLocale` in `src/mapml-viewer.js` | `getViewerLocale` in [src/i18n/locale.ts](src/i18n/locale.ts) | Applies to inherited `<html lang>` too. |
| `window.M.options` singleton exposes `locale{En,Fr,…}` + mutable `locale` | `GlobalM.js` | [src/i18n/locale.ts](src/i18n/locale.ts) | `localeEn` etc. are frozen. |
| Attribution control installs unconditionally on connect, ignores `controls` + `controlslist` | `Map.addInitHook` + `toggleableAttributionControl: true` | `#installAttribution` in [src/elements/mapml-viewer.ts](src/elements/mapml-viewer.ts) | "Sacred" policy — user can't suppress data-licensing UI. |
| Prefix (Maps4HTML CG icon + link) is left-most in the attribution popover | `_updateAttributions` override in MapML.js AttributionControl | [src/controls/MapmlAttributionControl.ts](src/controls/MapmlAttributionControl.ts) | MapLibre's stock control length-sorts; we override. |
| Layer/source attributions appear in `<map-layer>` DOM order | same | same | MapLibre's stock control length-sorts + dedupes; we preserve insertion order. |
| History ring: bounded (64) capture of centre/zoom on every `moveend` after `load`; programmatic `reload()`/`back()`/`forward()` don't push duplicates | `_history`/`reload` in `mapml-viewer.js` | history ring in [src/elements/mapml-viewer.ts](src/elements/mapml-viewer.ts) | Ring cap matters for parity — MapML.js is 64. |
| Reload button + menu item disabled when `historyIndex === 0` | `ReloadButton.js` | [src/controls/ReloadButton.ts](src/controls/ReloadButton.ts) + ContextMenu item | Both surfaces flip in lockstep off `mapml:historychanged`. |
| Ctrl+R reloads only when history ring has >1 entry (else browser reload passes through) | `mapml-viewer.js` keydown handler | ContextMenu `#handleMapWideShortcut` | Prevents keyboard trap for authors who want to full-refresh. |
| Alt+ArrowLeft / Alt+ArrowRight map-wide back/forward | `mapml-viewer.js` keydown | ContextMenu `#handleMapWideShortcut` | Works with menu closed. |
| Right-click / `Shift+F10` / `ContextMenu` opens the map-level context menu | `ContextMenu.js` | [src/controls/ContextMenu.ts](src/controls/ContextMenu.ts) | Menu-open shortcuts (F, T) only work while open. |
| Layer/extent fieldset shape: `fieldset.mapml-layer-item > .mapml-layer-item-properties + .mapml-layer-item-settings` | `createLayerControlForLayer.js` / `createLayerControlForExtent.js` | `MapLayer.getLayerControlHTML` / `MapExtent.getLayerControlHTML` | Author CSS + Playwright selectors target this shape. |
| Right-click on layer/extent fieldset opens `.mapml-layer-menu` / `.mapml-extent-menu`; extent nests inside layer, extent wins | `ContextMenu.js`'s `_show` | [src/controls/LayerContextMenu.ts](src/controls/LayerContextMenu.ts) | |
| Layer control auto-collapses on `movestart`, *unless* a layer/extent right-click menu is open | LayerControl `_expand`/`_collapse` | [src/controls/LayerControl.ts](src/controls/LayerControl.ts) | |
| `controlslist` is a DOMTokenList; subtractive `no*` tokens gate default-on controls, additive tokens (`geolocation`, `search`) opt in | MapML.js `_controlsList` | [src/core/controlsList.ts](src/core/controlsList.ts) | Mirrors HTML `controlslist` DOMTokenList precedent. |
| First `<map-caption>` descendant's `textContent` is mirrored onto the viewer's `aria-label`; author-set aria-label is respected; removing the tracked caption clears aria-label rather than falling through to a sibling | `HTMLMapCaptionElement` + `mapCaptionObserver` in `src/map-caption.js` / `src/mapml-viewer.js` | `#installCaptionObserver` + `#syncCaptionAriaLabel` in [src/elements/mapml-viewer.ts](src/elements/mapml-viewer.ts) | Covered by [tests/map-caption.spec.ts](tests/map-caption.spec.ts). |
| **User-location marker (dot) is a keyboard tab stop** between map canvas and controls | Leaflet Marker `keyboard: true` default | [src/controls/MapmlGeolocateControl.ts](src/controls/MapmlGeolocateControl.ts) sets `tabindex="0"` + `role="img"` | ⚑ needs-cross-impl-test — MapML.js gets this "for free" and has no test asserting it. |
| **User-location marker shows a permanent visible label while ACTIVE_LOCK** | Leaflet `bindTooltip(text, {permanent:true})` | `#ensurePopup` in [MapmlGeolocateControl.ts](src/controls/MapmlGeolocateControl.ts) mounts a `maplibregl.Popup` | ⚑ needs-cross-impl-test — MapML.js has no assertion on visibility, only on `._tooltip._content`. |
| **User-location marker `title`/`aria-label` flips between `btnMyLocTrackOn` and `btnMyLastKnownLocTrackOn`** | GeolocationButton MutationObserver | GeolocateControl observer here | Covered by our [tests/i18n.spec.ts](tests/i18n.spec.ts); MapML.js has no explicit assertion. |
| Geolocate button title cycles `btnLocTrackOff` → `btnLocTrackOn` → `btnLocTrackLastKnown` | GeolocationButton | GeolocateControl observer | Covered on both sides. |
| Locale is resolved once per install; runtime `viewer.lang` change doesn't relabel already-mounted DOM | `_setLocale` called from `initialize` | our controls read `viewer.locale` at their own `onAdd` / connect | Matches MapML.js's implicit contract; worth explicit spec. |

**Adding to the inventory**: when you find yourself replicating a
Leaflet/MapLibre default with hand-rolled code (or vice versa), append
a row here with (a) a user-observable description of the behaviour,
(b) the MapML.js file it's implemented in, (c) our implementation
site, and (d) any note about test coverage on either side.

wmts query links
templated tile-shaped wms requests — *done for images + query*. GeoServer's
tiled WMS output (`<map-input units="tilematrix" position="…">`) drives both
the `rel="tile"` GetMap-per-tile image request (via `evaluateTileTemplate` +
`mapmlwmstile://`) and the `rel="query"` GetFeatureInfo request. For the
query, `units="tilematrix"` corner inputs resolve to the *clicked tile's*
PCRS bbox (not the viewport), with tile-local `x={i}`/`y={j}` offsets.
Sources: `queryValueFor` tile-bbox branch + `ClickSnapshot.tileBounds` in
[src/core/template.ts](src/core/template.ts), `buildClickSnapshot` in
[src/elements/map-link.ts](src/elements/map-link.ts). Fixture
[demo/wms-tile-query.html](demo/wms-tile-query.html); tests
[tests/wms-tile-query.spec.ts](tests/wms-tile-query.spec.ts) +
[src/core/template.test.ts](src/core/template.test.ts).

The **WMTS `text/mapml` variant** (`<map-link rel="tile" type="text/mapml">`
+ WMTS `{z}`/`{x}`/`{y}` GetTile, paired with a WMTS GetFeatureInfo
`rel="query"` whose tokens are tile-local `i`/`j` + tilematrix
`column`/`row` (no position) + `zoom`) is also covered: the tile bodies
render via `#applyMapmlTile` + the `mapmlmetatile://` protocol, and the
query resolves through the existing `evaluateQueryTemplate` cursor shapes
(tile i/j, tilematrix col/row, zoom) → text/mapml popup. Fixtures
[demo/link-tile-mapml.html](demo/link-tile-mapml.html) +
[demo/map-link-rel-tile-mapml.html](demo/map-link-rel-tile-mapml.html);
tests in mapml-test `layers/templatedMapMLTileLayer.test.js`,
`layers/templatedFeaturesOrTilesLayer.test.js` and
`layers/queryLink.test.js` (the WMTS GetFeatureInfo query case).
text/mapml and application/geo+json query response renderings
opacity weirdness of layers with hidden extents
compass control
fix icons for views
make popup dismiss button same as remove layer X
