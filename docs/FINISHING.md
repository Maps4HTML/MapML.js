# Finishing the cross-port-tests branches

> **Merged on 2026-12-13:** MapML.js's `cross-port-tests` into
> Maps4HTML/MapML.js `main` (Maps4HTML/MapML.js#1070), the others into their
> `main`. This file is now a record. Still open after the merge: the `pending`
> MapML-OpenLayers `test/legend.test.js` and the `legendLinks` decision it
> waits on (1c, 1d); and the MapLibre limitations kept as `test.fixme`s on
> MapML-MapLibre, with their prushforth/MapML-MapLibre issues (2, 3).

Every spec in `test/e2e` is converted (see [PORTING.md](../PORTING.md)). This
was what was left before the `cross-port-tests` branches could be merged and
new work started. Per-test state stays in [porting.json](../porting.json), not
in this file.

## 1. The pending port-specific tests

Step 5 of [PLAN.md](PLAN.md)'s order of work. Each test ends up `deleted`
(with `supersededBy`), moved into a spec and then deleted, or `kept` (with a
reason), as in D1 and D6.

### 1a. Triage (read-only) — done 2026-12-04

- [x] Every pending test classified, one row per test, in
      [triage/](triage/) (one report per group). Each row gives what the test
      checks, a verdict, and evidence as `test/e2e/<spec>:<line> "<title>"`;
      every citation was checked to name a real test. Each port test's
      porting.json `notes` ends with a one-line summary pointing to its
      report.
- [x] Grouped into the batches below.

Verdicts over the 64 files (366 rows): 129 superseded, 111 partly covered,
82 uncovered, 26 port-only, 14 kept, 4 blocked (on open issue 1). The
reports name, for each partly covered or uncovered row, what is missing and
which spec it goes into. They are a starting point, not a verdict: each batch
re-reads its rows before moving or deleting anything (D9).

### 1b. Batches

One batch at a time, following steps 5 to 9 of the per-spec routine: move
what's missing into the named specs, run them on all three, delete or keep
the port tests, update porting.json, commit (after asking) with
`cross-port: port tests — <batch>`. A file split across batches is deleted
by the last one. Batch 0 first; the rest in any order, though 7 and 8 are
best after open issue 2 (section 3) is decided.

- [x] **0. Superseded files: delete.** Every test already covered.
      OL `layer-control`, `map-link-stylesheet`, `web-map`; MapLibre
      `layer-reorder`, `disabled-out-of-view`. (OL `legend` waits on the
      `legendLinks` decision in 1d.) One behaviour only `layer-reorder`
      covered, that a moved layer isn't reloaded, went into core/drag.
- [x] **1. Feature focus, popups, tooltips.** Into core/featureNavigation,
      core/popupTabNavigation, layers/featureLayer,
      elements/map-feature/map-feature-rendering, core/featureIndexOverlay\*.
      OL `feature`, `feature-a11y`, `feature-index`, `feature-interaction`;
      MapLibre `map-feature`, `feature-index-control`. Also into
      core/featureIndexControl, core/mapFeature, elements/map-style and
      layers/general/isVisible. MapLibre `map-feature` is kept, trimmed to
      its MapLibre-internals test. Fixed on the way: MapML.js left a popup
      open when the index key of a feature without one focused it;
      MapML-OpenLayers left a popup open when its layer was unchecked or
      removed; both ports made features without properties or a link focus
      stops.
- [x] **2. Links, sub-parts, spans.** Into core/featureLinks,
      elements/map-a/\*, core/mapSpan. OL `map-a`, `map-a-subring`,
      `map-span-subring`; MapLibre `map-a`. New elements/map-a/map-a-api;
      MapLibre `map-a` is kept, trimmed to its GeoJSON-source test.
      Decided, and recorded in CONTRACT.md: MapML.js's link colours
      (`#0000EE`, `#6c00a2` once followed), the `<map-a>` element API
      (MapML.js's `map-a.js` registered and fixed), and `role="link"` on
      linked sub-part stops (MapML.js gains it). Found on the way: batch 1
      had misread MapML.js, which makes every feature a focus stop, so a
      feature with neither properties nor a link is a stop again in both
      ports (neither a button nor a link). Fixed: MapML.js (a link followed
      by the keyboard wasn't drawn visited), both ports (link colours),
      MapML-MapLibre (a `<map-span>`'s inline `style`).
- [x] **3. Keyboard, crosshair, map focus ring.** Into core/kbdAttribution and
      new core/mapFocusRing. OL `keyboard`; MapLibre `crosshair`, kept,
      trimmed to its MapLibre-internals test (Shift+ArrowUp doesn't tilt the
      map). Shift and Ctrl with an arrow pan three times and a fifth as far
      (core/kbdAttribution; Shift with + or − was already there). core/reticle
      needed nothing: the crosshair tests had moved there before. Decided, and
      recorded in CONTRACT.md "Map focus ring": MapML.js's rule, that the map
      is ringed while it has focus itself, by Tab or by a script, except after
      a mouse press on it, until a key is pressed. Fixed: MapML-OpenLayers
      (the ring stayed while a feature or control had focus and showed after a
      mouse press, and a web-map had none), MapML-MapLibre (the ring showed
      after a mouse press on the map).
- [x] **4. Queries.** Into layers/queryLink, layers/queryGeoJSON,
      layers/multipleHeterogeneousQueryExtents, core/reticle and
      elements/map-link/map-link-security; what a query sends for each kind
      of input (map box, clicked location, clicked tile) on a new fixture,
      queryLinkInputs. MapLibre `wms-tile-query` deleted, `wms-query` kept,
      trimmed to its two console-warning tests; the query rows of
      `link-tile-mapml`, `wms-tile-mapml` and `spearfish-wms-mapml-tile`
      moved (the files wait for batch 5). Decided, and recorded in
      CONTRACT.md: MapML.js's license rule (a checked layer's license shows
      whatever it draws), what a query fills its inputs with, and that a
      query response never runs script. Fixed: MapML.js and
      MapML-OpenLayers (an `<img onerror>` in an HTML query response ran in
      the page, from the result grafted into the `<map-link>`'s shadow
      root), MapML.js (removing a layer left its query popup open; one
      failed query link discarded every link's results), MapML-OpenLayers
      (paging a query popup lost focus; a license showed only on a source
      drawn in view), MapML-MapLibre (licenses only for source-backed or
      query layers, and kept after unchecking).
- [x] **5. Templated features and text/mapml tiles.** Into
      layers/templatedFeaturesOrTilesLayer (a feature, a `<map-tile>`,
      another feature, as a `features` response and as a `text/mapml` tile:
      drawn in DOM order, the tile in its cell only; removing the layer;
      a remote layer added by script; a response's tiles replaced after a
      move), layers/templatedFeatures (a failed response; unchecking a
      layer of points, lines and polygons), layers/templatedTileLayer (a
      `text/mapml` link asking for each tile's box), map-feature-rendering
      (a CSS `r` doesn't size a point) and map-link-api (a `features` link
      without a `tref` draws nothing). OL `templated-tiles`,
      `text-mapml-tiles` and `spearfish` kept, trimmed to their internals and
      port-only tests (spearfish's fractional-zoom tile grid level stays:
      no public API reaches a fractional zoom); MapLibre `link-features` kept
      for its issue-1 test; `link-features-tiles`, `link-tile-mapml`,
      `spearfish-wms-mapml-tile`, `wms-tile-mapml` and `map-link-disabled`
      deleted. The style rows of core/styleParsing went into
      templatedFeaturesOrTilesLayer, with the same fixtures. Decided, and
      recorded in CONTRACT.md: "Drawing order" in a `features` response and
      a `text/mapml` tile is DOM order, as MapML.js; a `features` link
      without a `tref` draws nothing (it has an `extent`, as MapML.js's). Fixed:
      MapML.js (a response's features drew over its tiles whatever their
      order), MapML-OpenLayers (a response's tiles, and a tile document's,
      drew under its features; a tref-less `features` link had no
      `extent`), MapML-MapLibre (likewise for tiles; a tref-less `features`
      link drew its `<map-feature>` children). Found, not fixed:
      MapML-OpenLayers fetches the tiles of a `text/mapml` link whose layer
      is unchecked (MapML.js and MapML-MapLibre wait until it's checked).
- [x] **6. Tile and image links, `<map-select>`.** Into
      layers/templatedTileLayer and layers/templatedImageLayer (a
      `<map-select>`'s value in a `tile` link's every tile request and in an
      `image` link's request, and the link fetched again with the option
      chosen in the layer control), layers/templatedFeaturesFilter (the
      whole spec again with the layer remote), elements/map-tile
      (`<map-tile>.extent`, its cell at its zoom) and
      elements/map-link/map-link-api (`type` defaults to `image/*`); the
      layer control's select is opened by a shared `openSelect` helper.
      layers/staticTileLayer needed nothing. OL `templated-tiles-bbox`,
      `templated-image-select` and `remote-extent-layer-control` deleted,
      `static-tiles` kept, trimmed to its `_layerRegistry` test; MapLibre
      `raster-tiles`, `wms-image` (trimmed) and `wms-tile` kept, for their
      internals, port-only warnings and gcrs tests (open issue 1). Recorded
      in CONTRACT.md: `<map-tile>.extent` ("Tile elements"), `type`
      ("Link elements"), a remote extent's `<map-select>` ("Select
      elements"). Fixed: MapML-MapLibre (no `<map-tile>.extent`). Found, not
      fixed: in all three, a `<map-select>` without an `id` gets a
      `<label for="null">`, so its select has no accessible name (CONTRACT.md
      "Select elements" says so; the fixtures give theirs an `id`).
- [x] **7. Projections in the viewer and layers.** New
      layers/templatedLayerProjections, in OSMTILE, CBMTILE, WGS84 and
      APSTILE: the viewer draws in its projection without a warning, its
      extent its view; z/x/y tiles, tile boxes and `text/mapml` tiles are the
      view's tiles at the map's zoom, also after zooming in (CBMTILE 2 to 3);
      the image and features are the view's, the features drawn where they
      are; a query's box has the click at (I, J); a feature's `zoomTo()`.
      One spec with a fixture per projection, rather than WGS84 and APSTILE
      fixtures added to templatedTileLayer, templatedImageLayer and
      templatedMapMLTileLayer. Into the scale spec: WGS84, and a key zoom
      steps one level to its scale; into mapml-viewer/viewAttribute: a wheel
      notch on a flat map ends on a whole level, one history entry. MapLibre
      `projection-layers` deleted, `projection-viewer` kept (its fallback,
      `GLOBE` alias and `zoomSnap` tests), `maplibre-projection` kept.
      Recorded in CONTRACT.md: every zoom ends on a whole level ("Zoom
      buttons and the keyboard"), a tile link fills its zoom input whatever
      its location inputs ("Tile zooms"). Fixed: MapML-OpenLayers (a wheel
      notch zoomed a third of a level), MapML-MapLibre (a tile-box link with
      a zoom input left `{z}` in its URLs; focusing the map re-announced the
      previous scale over a key zoom's).
- [x] **8. Alternate projections.** New
      elements/map-layer/map-layer-alternate, in each projection, remote and
      inline layers: a map's only layer in another projection follows its
      `rel=alternate` in the map's (its `src`, label, extent; the map keeps
      its projection), fetches it once without following its back-link,
      draws its tiles and queries it, its relative `tref`s resolved against
      it, also when `src` is set later. Into core/projectionChange: a map's
      only layer with an extent in the map's projection keeps it. OL
      `alternate-projection` and MapLibre `inline-alternate`,
      `projection-alternate`, `projection-sibling-extent` deleted; MapLibre
      `remote-alternate` kept for its loop guard (port-only). Recorded in
      CONTRACT.md "Projection change". All three conformed.
- [x] **9. Extents, metadata, remote layers.** Into
      elements/map-layer/layer-extent (a remote layer's extent projection,
      a remote `<map-head>`'s extent and zoom metas, two extents unioned),
      elements/map-layer/layer-src (a failing `src`: `error`, nothing
      grafted, the other layers drawing on; one `src` to another),
      elements/map-extent/map-extent (an extent and its link from gcrs
      inputs: corners in every coordinate system at every zoom),
      elements/map-extent/map-extent-api (`zoomTo()` ignoring a differing
      layer extent meta; unbounded inputs taking it, for `extent`,
      `zoomTo()` and the menu's Zoom To), elements/map-link/map-link (a
      tile link outside a `<map-extent>` fetches nothing),
      map-link-security (a remote `<map-head>`'s license),
      api/domApi-HTMLLayerElement (`loadedmetadata`),
      layers/templatedTileLayer (image tiles bounded by their inputs; a
      whole-world link across the antimeridian) and the viewer's general
      suite (its extent's zoom range spans its layers'); new
      elements/map-meta/map-meta-api and elements/map-input/map-input-api.
      OL `remote-layer`, `meta`, `layer-loadedmetadata` and MapLibre
      `remote-layer`, `map-extent`, `layer-context-menu` deleted; MapLibre
      `extent-derivation` kept, trimmed to its port-only L470 and L552
      (1d). Recorded in CONTRACT.md: "Meta elements: `<map-meta>`"
      (MapML.js's `map-meta.js` registered and fixed, as `<map-a>` was), a
      zoom `<map-input>`'s `min`/`max` ("Input elements"), `loadedmetadata`
      and `error` ("Public API"). Fixed: MapML.js and MapML-OpenLayers (a
      layer with two extents and no zoom meta reported zoom 0 to the
      projection's maximum, and reading it changed its first extent's
      zoom), MapML-OpenLayers (no `error` event), MapML-MapLibre (no
      `loadedmetadata`, no `detail.target` on `error`, no `<map-input>`
      `min`/`max`, `<map-meta>` setters).
- [x] **10. Viewer element, attribution, view attributes.** Into
      api/general/domApi.js (no console warning as a layer draws; the
      attribution without controls and with every `no*` token; the `lat`,
      `lon` and `zoom` properties and attributes),
      mapml-viewer/general/mapml-viewer.js (the attribution starts
      collapsed, then credits the Community Group, with its logo, before
      the licenses, in order; `projection` and `layers`; the author's `lat`,
      `lon` and `zoom` kept until the map moves; the MapML children not
      displayed), mapml-viewer/general/heightAndWidth.js (every control in
      its corner), core/projectionChange (APSTILE and back, no warning),
      layers/layerControl (the remove button), elements/map-layer/
      layer-extent (a layer of `<map-meta>`s, an empty layer) and
      mapml-viewer/locateButton (the location marker a tab stop). OL
      `smoke`, MapLibre `attribution`, `web-map` deleted; OL `attribution`
      (its OpenLayers credit), MapLibre `i18n` (`M.options`), `smoke`
      (viewer-level `<map-meta>`, a no-op moveend) and `view-attrs-reflect`
      (a fractional zoom) kept. APSTILE stays out of the domApi scenarios:
      the only APSTILE tiles at hand are Esri's, which may not be committed
      (D8), and layers/templatedLayerProjections draws APSTILE.
      `web-map.areas` went into batch 11's map-area spec. Recorded in
      CONTRACT.md: "Attribution", the location marker in "Tab order", the
      remove button ("Layer control"), the viewer's `lat`/`lon`/`zoom`
      ("Public API"), and that a layer nothing gives native zooms has none
      ("Layer extents"). All three conformed; nothing was fixed.
- [x] **11. Styles and image maps (new specs, contract first).** New
      elements/map-link/map-link-style (two style links offer a Style
      choice, named with their titles, the self style checked; choosing
      another loads its document; one style link offers none),
      elements/map-link/map-link-stylesheet (a stylesheet added to a drawn
      layer styles it; removed, the earlier of two applies again; one that
      fails styles nothing) and elements/map-area/map-area (shapes over
      the layers on the pixels their `coords` name, styled by CSS, a click
      opening the `href`, a no-href area inert, removal, the poster hidden,
      `web-map.areas`), each in OSMTILE and CBMTILE; an extent's tile links'
      drawing order into layers/mixedLayer-zindex-rendering. OL
      `map-link-style`, `map-area` and MapLibre `map-link-style`,
      `map-link-ordering` deleted; MapLibre `map-link-stylesheet` kept,
      trimmed to its dev-server fetch, and `map-area` to its keyboard
      access (1d). Recorded in CONTRACT.md: style choices ("Layer
      control"), styles added, removed and failing ("Feature styles: the
      cascade"), "Area elements", and an extent's links in "Drawing order".
      Fixed: MapML.js (in CBMTILE, a `rect` or default area was its corners'
      lat/lng box, skewed off its pixels, and a `circle` a metric circle a
      few pixels small: every shape is now a polygon of container points),
      MapML-OpenLayers (after a style was chosen with the mouse, the layer
      control stayed open over the map: the rebuilt list removed the radio
      under the pointer, so no `mouseleave` came), MapML-MapLibre (`shape`
      was `''` without the attribute; the default area was skewed in
      CBMTILE). Found, not fixed: in all three, a link moved, or added
      before its extent's other links, draws over them (MapML.js places a
      link when it connects and doesn't place the others again; CONTRACT.md
      leaves it to the implementation).
- [x] **12. GeoJSON.** Into geojson/mapml2geojson: both entry points
      (`layer.mapml2geojson()`, `M.mapml2geojson`) give the expected
      GeoJSON; a pcrs layer comes out in longitude and latitude
      (`test.fixme` on MapML.js and MapML-OpenLayers, the `cs` bug in
      section 2); a FeatureCollection made MapML and back is the same.
      MapLibre `mapml2geojson` deleted.

### 1c. Records

- [x] MapML-MapLibre `tests/projection-degraded-extent.spec.ts`: recorded
      `deleted`; it became `projection-sibling-extent.spec.ts` in
      MapML-MapLibre `21bbb21`, before the cross-port work.
- [ ] No `pending` entries left in porting.json; PORTING.md regenerated.
      Checked 2026-12-07: the only `pending` entry is OL `legend.test.js`,
      waiting on `legendLinks` (1d), to be settled when Aliyan's open legend
      PR is brought into the cross-port work.

### 1d. Decisions the triage raised

Port tests marked port-only where the port does something MapML.js doesn't.
Each needs a decision: make it part of the contract (and implement it in the
other implementations), bring the port in line with MapML.js, or keep the
test as the port's own (`kept`, with the reason).

- [x] MapML-MapLibre diverges from MapML.js and CONTRACT.md on features
      (`map-feature.spec.ts`): an uncaptioned feature shows no tooltip
      (MapML.js shows "Feature"); the hover tooltip hides while a popup is
      open; a feature with neither properties nor a link is a focus stop;
      Escape after a mouse-opened popup focuses the map, not the feature.
      Settled in batch 1: MapML-MapLibre brought to MapML.js, tested in
      layers/featureLayer and core/popupTabNavigation. (Batch 1 also took
      such features' stops away in both ports; batch 2 found MapML.js makes
      every feature a stop, and put them back.)
- [x] MapML-OpenLayers draws a `rel=features` response's tiles under all its
      features, whatever their order (`templated-tiles.test.js` L46);
      MapML.js and CONTRACT.md "Drawing order" use DOM order. Settled in
      batch 5: DOM order, in both ports and in MapML.js (which had the same
      result through Leaflet's CSS), and for `text/mapml` tiles.
- [x] MapML-MapLibre reads `<map-meta name="extent">`/`"zoom"` as children
      of the viewer (`smoke.spec.ts`, `extent-derivation.spec.ts`); MapML.js
      doesn't. Settled 2026-12-07: MapML-MapLibre brought to MapML.js (and
      web-map-doc, which permits `<map-meta>` only in `<map-layer>` or
      `<map-head>`); its five tests deleted; CONTRACT.md "Meta elements"
      says so, tested in elements/map-meta/map-meta-api.
- [x] MapML-MapLibre draws `<map-feature>` children of a `rel=features` link
      with no `tref` (`link-features.spec.ts` L172); MapML.js doesn't.
      Settled in batch 5: MapML-MapLibre brought to MapML.js.
- [x] MapML-MapLibre makes `<area>`s keyboard focus stops
      (`map-area.spec.ts` L132, L158); MapML.js doesn't (an accessibility
      gain the contract could adopt). Settled 2026-12-07: adopted.
      CONTRACT.md "Area elements": an area with an `href` is a feature focus
      stop, a link named by its `alt`, Enter opening its `href`, listed in
      the feature index overlay; one without an `href` is no stop.
      Implemented in MapML.js and MapML-OpenLayers; MapML-MapLibre fixed (an
      area without an `href` was a stop, its stop showed a tooltip, and the
      overlay tested its longitude and latitude box). Tested in
      elements/map-area/map-area; `map-area.spec.ts` deleted.
- [x] MapML-MapLibre's user-location dot is a tab stop (`i18n.spec.ts` L66):
      CONTRACT "Tab order" first, if adopted. Settled in batch 10: MapML.js's
      marker (leaflet.locatecontrol's, a keyboard Leaflet marker) is a stop
      too, so CONTRACT.md "Tab order" adopts it; all three conform, tested
      in mapml-viewer/locateButton.
- [x] MapML-MapLibre falls back to OSMTILE for an unknown projection, where
      MapML.js throws (`projection-viewer.spec.ts` L118); stops alternate
      loops (`remote-alternate.spec.ts` L124); returns `null` for the extent
      of a link outside a `<map-extent>`, where MapML.js throws
      (`extent-derivation.spec.ts` L552); skips a tile link of an unknown
      `type`, which MapML.js fetches as images (`raster-tiles.spec.ts`
      L127). Settled 2026-12-07: all four kept as MapML-MapLibre's own
      handling of input the contract doesn't cover (reasons in porting.json).
- [ ] `legendLinks` on `<map-layer>` (OL `legend.test.js`): add it to
      CONTRACT.md and a spec, or delete the test. Deferred: decided when
      Aliyan's open legend PR is integrated into the cross-port work.

The remaining port-only rows are MapML-MapLibre's console warnings for
malformed links and its `projection="GLOBE"` alias: keep them as the port's
own.

## 2. Known bugs quarantined with `test.fixme`

Each is either fixed (and the fixme removed) or recorded with a linked issue.

- [x] MapML.js and MapML-OpenLayers: `mapml2geojson()` reads every coordinate
      as pcrs, whatever the feature's `cs`, and on an OSMTILE map transforms
      nothing
      ([core/mapFeature.test.js](../test/e2e/core/mapFeature.test.js),
      [geojson/mapml2geojson.test.js](../test/e2e/geojson/mapml2geojson.test.js)).
      Fixed 2026-12-07 in both: each feature's coordinates are transformed
      from its `cs` (`tcrs` and `tilematrix` at its native zoom) through the
      map's (OpenLayers: the layer's) CRS; the fixmes removed.
- [x] MapML.js closes a feature's popup when a `rel=features` link re-fetches
      ([core/popupTabNavigation.test.js](../test/e2e/core/popupTabNavigation.test.js)).
      Fixed 2026-12-07: the feature's group lets go of its popup before the
      response is replaced, and "Zoom to here" goes where `zoomTo()` went
      when the popup opened; the fixme removed.
- [x] MapML-MapLibre fades a feature's fill and outline separately, with no
      group opacity
      ([layers/multipleExtents.test.js](../test/e2e/layers/multipleExtents.test.js)).
      Recorded 2026-12-07 as a MapLibre limitation:
      [prushforth/MapML-MapLibre#1](https://github.com/prushforth/MapML-MapLibre/issues/1),
      linked from the fixme.
- [x] MapML-MapLibre's lng/lat camera can't centre the map past the CBMTILE
      pole ([core/history.test.js](../test/e2e/core/history.test.js)).
      Recorded 2026-12-07 as a MapLibre limitation:
      [prushforth/MapML-MapLibre#2](https://github.com/prushforth/MapML-MapLibre/issues/2),
      linked from the fixme.

## 3. Open issues

The issues in [OPEN-ISSUES.md](OPEN-ISSUES.md). Each one is decided
(recorded in [CONTRACT.md](CONTRACT.md)), then fixed on every
implementation's branch, then tested. Its section in OPEN-ISSUES.md is
removed once it's done.

- [x] **2. WGS84's pcrs is defined as its gcrs** (do this first; 1's WGS84
      tests depend on it). Done 2026-12-07: CONTRACT.md "WGS84 extents"
      (pcrs axes `easting`/`northing`, unbounded; an extent's gcrs is the
      part of its box on the earth, `NaN` if none); fixed in all three;
      spec mapml-viewer/wgs84Extent, and layers/templatedTileLayer's
      WGS84 gcrs expectation corrected.
  - [x] decided, CONTRACT.md
  - [x] MapML.js · [x] MapML-OpenLayers · [x] MapML-MapLibre
  - [x] spec (WGS84 `viewer.extent`, layer `extent`, view beyond ±180)
- [x] **1. Location inputs with `units="gcrs"` are filled with pcrs values**.
      Done 2026-12-07: CONTRACT.md "Location inputs" (an input's `axis`
      names its coordinate system, its `units` the view or the tile; a
      gcrs edge is the longitude/latitude box covering that box, not
      limited to the earth, with every longitude when it crosses the
      antimeridian or holds a pole); fixed in all three; spec
      layers/gcrsLocationInputs. Raised open issue 5 (a CBMTILE extent's
      gcrs isn't a box).
  - [x] decided, CONTRACT.md
  - [x] MapML.js · [x] MapML-OpenLayers · [x] MapML-MapLibre
  - [x] spec (image, features, tile-box links in OSMTILE, CBMTILE, WGS84)
  - [x] MapML-MapLibre `tests/wms-image.spec.ts` gcrs test moved into it
        (with `wms-tile.spec.ts`'s, and `link-features.spec.ts`'s, whose
        file is deleted)
- [x] **3. The tile a vector tile `tref`'s `{z}/{x}/{y}` name**. Done
      2026-12-08: CONTRACT.md "Vector tile zooms" (the tile matrix at the
      map's zoom, as the specification defines `tilematrix`; past the zoom
      input's `max`, the `max`'s tiles scaled; a pmtiles archive keeps its
      512px tiles); fixed in MapML.js and MapML-OpenLayers; MapML-MapLibre
      recorded as a MapLibre limitation (it draws only 512px vector tiles):
      [prushforth/MapML-MapLibre#3](https://github.com/prushforth/MapML-MapLibre/issues/3),
      linked from the fixme.
  - [x] decided, CONTRACT.md
  - [x] MapML.js · [x] MapML-OpenLayers · [ ] MapML-MapLibre (fixme)
  - [x] `templatedPMTilesMVTLayer` checks the tiles requested at zoom 12,
        and past the zoom input's `max`
- [x] **4. Chrome that is English in every locale**. Done 2026-12-08:
      keys `btnLayers`, `lcSublayers`, `btnClosePopup`, `btnClose`,
      `altCGLogo`, `attrCG`, `dfMap`, `scaleCentimetersTo`, `scaleInchesTo`,
      `scaleMeters`, `scaleKilometers`, `scaleFeet` and `scaleMiles` added
      to mapml-extension's `cross-port-tests` branch (every `_locales`, and
      `content.js`'s list), which the implementations and mapml-test now
      depend on (by commit hash); a `<map-options>` locale lacking a key
      keeps English's message for it; CONTRACT.md "Localization", "Attribution", "Scale bar",
      "Feature popups" and "Keyboard shortcuts dialog".
  - [x] keys added to mapml-extension, with translations
  - [x] `kbdFocusMap` French fixed (on the fork's `cross-port-tests`)
  - [x] MapML.js · [x] MapML-OpenLayers · [x] MapML-MapLibre
  - [x] `mapml-viewer/localization` passes with no English left (it
        checks each new message where it is used, the scale bar metric and
        imperial)
  - [x] the keys and the `kbdFocusMap` fix merged into
        Maps4HTML/mapml-extension, and the four `mapml-extension`
        dependencies pointed back at it (Maps4HTML/mapml-extension#87, merge
        commit `3b838e8`, 2026-12-12; gcds-ext-map's too)
- [x] **5. A CBMTILE extent's gcrs isn't a box** (raised by 1). Done
      2026-12-08: CONTRACT.md "Extent gcrs" (MapML.js's kept: an extent's
      gcrs is the longitude and latitude of its pcrs box's bottom-left and
      top-right corners, which in CBMTILE aren't a box; not the covering
      box, which there often runs right round the world); a gcrs
      `<map-meta name="extent">` is read as those two corners, as given,
      so an extent copied in gcrs gives back its pcrs box (all three had
      sorted it into a box first, swapping the latitudes of a box whose
      top-right is south of its bottom-left); spec mapml-viewer/extentGcrs.
  - [x] decided, CONTRACT.md
  - [x] MapML.js · [x] MapML-OpenLayers · [x] MapML-MapLibre
  - [x] spec (CBMTILE `viewer.extent`, layer `extent`, a gcrs
        `<map-meta>` on a layer, an extent and its link)

## 4. Before merging

- [x] Sections 1 to 3 done.
- [x] Full unfiltered run of all three (`node scripts/run.mjs all`), all
      green, clean build ids in porting.json.
- [x] Check MapML.js upstream for test changes since the baseline (D7).
