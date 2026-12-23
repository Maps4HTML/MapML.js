# MapML behaviours — renderer-agnostic user-observable spec

**Status**: work in progress. Seeded with the `rel="query"` section (Q.*)
as a worked example — the shape will be applied to every other feature
family (`<map-feature>`, `<map-caption>`, `<map-link rel="image">`,
LayerControl, etc.) as we sweep back through them. Remote content
via `<map-layer src="…">` is a supported feature (Rm.* section);
new features MUST maintain remote + inline parity — see the
[standing invariant](#remote--inline-parity--a-standing-invariant)
below.

## Why this document exists

MapML aspires to be a web platform standard. Today it has two Leaflet-
backed implementations (MapML.js and the older `<web-map>` variant) plus
this MapLibre-backed port; more renderers are anticipated (OpenLayers,
Cesium, …). Each renderer imposes its own DOM shape and its own
integration boundaries.

The **user-observable behaviours** of MapML are the same across every
renderer — that's what makes MapML a spec rather than a library. But the
tests written in each implementation's repo are inevitably tangled with
that implementation's rendering primitives (Leaflet `<div>` panes,
MapLibre `<canvas>`, OpenLayers OL/target, etc.).

This document is the **renderer-agnostic behaviour catalog**: every
row is a Given/When/Then description of a MapML behaviour a user would
be able to observe from black-box interaction with the map, along with:

  * the upstream MapML.js test file(s) that assert it, split into
    **renderer-agnostic** bits (portable to any future port) and
    **Leaflet-specific** bits (must be rewritten per port);
  * the same for our MapLibre port's Playwright tests;
  * status per implementation.

**Intended workflows:**

1. **Before declaring a feature slice "done"**, walk the relevant
   section of this document and confirm every `MUST` is either
   covered, deferred with rationale, or out-of-scope for the slice.
2. **When porting to a new renderer**, use this document (not the
   file-per-file test list in [tests-migration.md](../tests-migration.md))
   as the primary spec. The status column tells you what a new port
   needs to catch up on.
3. **When investigating a bug**, check whether the behaviour is
   catalogued. If not, add it as part of the fix so the same class
   of bug isn't re-discovered later.

## Remote + inline parity — a standing invariant

`<map-layer src="…">` is a **supported feature** (Slices A + B + C
shipped; see the `Rm.*` section below). From this point on **every
new feature MUST work equivalently for both authoring modes**:

- **Inline authoring** — `<map-extent>` / `<map-feature>` /
  `<map-link>` / `<map-meta>` / `<map-style>` children of a
  `<map-layer>` in the host page's light DOM.
- **Remote authoring** — the same children grafted into the
  `<map-layer>`'s shadow root from a fetched MapML document.

Practical rules for contributors:

- **Children-walking code** must go through `layer.contentRoot`
  ([src/core/shadow.ts](../src/core/shadow.ts) `contentRootOf`), which
  returns the shadow root for `<map-layer src>` and the element
  itself otherwise. Never use `layer.children` or
  `layer.querySelector(...)` directly for anything that could be
  authored either way.
- **Parent-lookup code** must use `shadowCrossingClosest`
  ([src/core/shadow.ts](../src/core/shadow.ts)) — never
  `Element.closest()` — because `closest()` stops at shadow
  boundaries and returns `null` for remote-hosted descendants.
  `parentLayer` / `parentExtent` getters on `<map-extent>`,
  `<map-feature>`, and `<map-link>` already do this.
- **Ancestor caches in `connectedCallback`** should use
  `shadowCrossingClosestByTag` (pre-upgrade-safe tag walker) rather
  than `closest()`.
- **URL construction for `tref` / `href`** must go through
  `MapLink.#getBaseUrl()` / `#resolveAgainstBase()`
  ([src/elements/map-link.ts](../src/elements/map-link.ts)) so a
  relative URL in a remote MapML doc resolves against the doc's own
  URL, not the host HTML page.
- **New Playwright tests** should either exercise the feature
  through a remote fixture explicitly, or reuse the shared inline
  paths and add a smoke test in [tests/remote-layer.spec.ts](../tests/remote-layer.spec.ts)
  proving the shadow path still works. The
  [tests/remote-alternate.spec.ts](../tests/remote-alternate.spec.ts)
  suite covers the URL-resolution + projection-negotiation edges.
- **BEHAVIOURS.md entries** should call out any remote-only
  wrinkles (typically in the Rm.* section, or as a sub-row on the
  feature-family entry).

Deviations from parity — features that cannot yet work through a
`<map-layer src>` — are enumerated in row Rm.15 (v1 explicit
deferrals). Add to that row when you find a new one; don't ship
inline-only support silently.

## Format of a behaviour entry

```
### Q.n Short imperative-title (kebab-case)

**Priority**: MUST | SHOULD | MAY (RFC 2119)
**Given**: pre-conditions (author DOM shape, initial view, etc.)
**When**: user action (click, keyboard, resize, …)
**Then**: user-observable outcome

**Upstream reference (MapML.js)**:
- File: `test/e2e/…/foo.test.js`
- Test name(s): `"Descriptive test title from the file"`
- Fixture: `test/e2e/…/foo.html` (or `foo.mapml`)
- **Renderer-agnostic bits**: what parts of the upstream test logic
  are portable — typically the `page.evaluate` / `expect` steps that
  target MapML-canonical DOM classes (see "Portable selectors" below)
- **Leaflet-specific bits**: what needs to be rewritten — usually
  selectors starting with `.leaflet-*` or references to
  `layer._layer`, `map._map`, or Leaflet's internal object model

**MapML-MapLibre implementation**:
- Test path: `tests/…spec.ts:LINE` (behaviour + assertion)
- Renderer-specific bits: MapLibre-only selectors we use
  (`.maplibregl-*`, `renderer.map.*`, …)

**Status**:
| Implementation | Coverage | Notes |
|---|---|---|
| MapML.js         | covered            | link to upstream test above |
| MapML-MapLibre   | covered / partial / deferred / out-of-scope | link to our test |
| OpenLayers-port  | pending            | future work |
| (other future)   | pending            | |
```

## Portable selectors — MapML's cross-implementation contract

The DOM class names / element tags below are chosen deliberately as the
**observable contract** every MapML renderer exposes. Tests that target
these are portable across renderers. Contributing implementations MUST
render each named element with the documented class so authors and
tests can rely on them.

### Custom element tag names (universal)

`<mapml-viewer>`, `<map-layer>`, `<map-extent>`, `<map-link>`,
`<map-input>`, `<map-feature>`, `<map-featurecaption>`,
`<map-properties>`, `<map-geometry>`, `<map-meta>`, `<map-caption>`,
`<map-a>`, `<map-select>`, `<map-style>`, `<map-tile>`,
`<map-point>` / `<map-linestring>` / `<map-polygon>` / `<map-multipoint>`
/ `<map-multilinestring>` / `<map-multipolygon>`,
`<map-geometrycollection>`, `<map-coordinates>`.

### DOM classes on renderer-produced surfaces (portable)

| Class | Owner | Role |
|---|---|---|
| `.mapml-popup-content` | Any renderer's popup body wrapper | Content wrapper for feature popups (feature-click or query-response). Role `document`, `tabindex="-1"`. |
| `.mapml-popup-properties` | Same | Author's `<map-properties>` innerHTML container inside the popup (for `<map-feature>` click popups). |
| `.mapml-query-response` | Same | Wrapper around a sandboxed `<iframe srcdoc>` carrying the server-supplied response body (HTML, text, a MapML or GeoJSON feature's properties). |
| `.mapml-zoom-link` | Same | The localised "Zoom to here" `<a>` inside the popup. Its `href` is a `#zoom,lng,lat` fragment (GCRS). |
| `.mapml-popup-divider` | Same | `<hr>` between the popup body and the feature-nav bar. |
| `.mapml-focus-buttons` | Same | The `<nav>` element containing five buttons + counter for feature navigation. |
| `.mapml-popup-button` | Same | Any of the five buttons inside `.mapml-focus-buttons`. |
| `.mapml-feature-count` | Same | The `<p>` inside `.mapml-focus-buttons` displaying `N/total`. |
| `.mapml-layer-item` | LayerControl | `<fieldset>` for one `<map-layer>` in the layer control. |
| `.mapml-layer-item-properties` | LayerControl | Nested fieldset carrying the toggle checkbox + label + remove/settings buttons. |
| `.mapml-layer-item-settings` | LayerControl | Nested fieldset carrying opacity + grouped extents. |
| `.mapml-layer-extent` | LayerControl | `<fieldset>` for one `<map-extent>` in the layer control. |
| `.mapml-layer-grouped-extents` | LayerControl | Wrapper `<fieldset>` grouping multiple `<map-extent>`s under one `<map-layer>`. |
| `.mapml-contextmenu` | ContextMenu | The map-level context menu shell (right-click on canvas). |
| `.mapml-layer-menu` / `.mapml-extent-menu` | ContextMenu | Right-click menus on layer/extent fieldsets. |
| `.mapml-submenu` | ContextMenu | Nested submenu (e.g. Copy → Map / Extent / Location). |
| `.mapml-feature-focus-proxy` | Renderer (feature focus) | Invisible tab-order button per `<map-feature>` — canvas renderers only. Leaflet renders SVG paths as native focusable DOM. |

### Renderer-specific surfaces (NOT portable)

These are implementation-detail selectors that vary between renderers.
Tests should NOT rely on them if the assertion has a portable form
using the classes above.

- MapML.js (Leaflet): `.leaflet-*` (popup pane, control container,
  overlay pane, vector container, image container, tile-pane).
- MapML-MapLibre: `.maplibregl-*` (popup, canvas, ctrl-attrib,
  ctrl group).
- OpenLayers (future): `.ol-*` (control, popup, viewport, etc.).

### Global object surfaces (portable across all implementations)

- `document.querySelector('mapml-viewer').extent` — multi-CRS envelope
  (`topLeft`/`bottomRight` × `pcrs`/`gcrs`/`tcrs[]`/`tilematrix[]`,
  `zoom.{minZoom,maxZoom}`, `projection`).
- `document.querySelector('map-layer').extent` — layer's union envelope.
- `document.querySelector('map-extent').extent` — extent's envelope.
- `document.querySelector('map-link[tref]').extent` — link's envelope.
- `document.querySelector('map-feature').extent` — feature's envelope.
- `M.geojson2mapml(json, options?)` / `viewer.geojson2mapml(json, options?)`
  — GeoJSON → `<map-layer>` DOM conversion.
- `M.mapml2geojson(layerElOrFeature, options?)` /
  `layer.mapml2geojson(options?)` / `feature.mapml2geojson(options?)`.
- `M.options.locale` + `viewer.locale` — i18n bundle.
- Custom events: `mapml:layerschanged`, `mapml:historychanged`, and
  the DOM-standard `input` on the extent/layer checkbox surfaces.

---

## Feature areas

### Q. `<map-link rel="query">` (click-driven identify)

Reference implementations:
- **MapML.js**: `src/mapml/handlers/QueryHandler.js` +
  `src/mapml/layers/TemplatedFeaturesOrTilesLayer.js` +
  `src/map-link.js` (rel dispatch).
- **MapML-MapLibre**: [src/elements/map-link.ts](../src/elements/map-link.ts)
  (`#applyQuery`, `performQueryFetch`) + coordinator in
  [src/elements/mapml-viewer.ts](../src/elements/mapml-viewer.ts)
  (`registerQueryLink` / `#handleQueryClick`) + response parsing in
  [src/core/queryResponse.ts](../src/core/queryResponse.ts).

Upstream test files that seed this section:
- `test/e2e/layers/queryLink.test.js` — 12 individual test cases
- `test/e2e/layers/multipleQueryExtents.test.js` — 5 cases
- `test/e2e/layers/multipleHeterogeneousQueryExtents.test.js` — 2 cases
- `test/e2e/layers/queryGeoJSON.test.js` — 6 cases
- `test/e2e/layers/queryFeatureCSFallback.test.js` — 1 case
- `test/e2e/core/reticle.test.js` — 4 crosshair-reticle cases (seed Q.28.*)

#### Q.1 Cursor coordinate template variables (map-space i/j)

**Priority**: MUST
**Given**: `<map-link rel="query">` inside a `<map-extent>` with
`<map-input type="location" units="map" axis="i">` and `axis="j">`,
tref referencing `{i}` / `{j}`.
**When**: user clicks the map at CSS pixel (px, py) relative to the
map's top-left.
**Then**: the fetched URL has `{i}` substituted with `px` and `{j}`
with `py` (integer CSS pixels, top-left origin).

**Upstream reference (MapML.js)**:
- File: `test/e2e/layers/queryLink.test.js`
- Test name: `"Query link shows when within bounds"` (starts the click
  sequence that exercises i/j templating)
- Fixture: `test/e2e/layers/queryLink.html`
- **Renderer-agnostic bits**: Playwright `page.on('request', …)` to
  snoop the query URL; `page.click('mapml-viewer', { position: {x, y} })`
  is Leaflet-agnostic. Assertion is on the fetched URL's query
  parameters.
- **Leaflet-specific bits**: none in this specific case — the
  assertion is on the outbound URL, not on any renderer DOM.

**MapML-MapLibre implementation**:
- Test: [tests/wms-query.spec.ts:73](../tests/wms-query.spec.ts) —
  *"click fires request with cursor i/j, viewport bbox, width, and
  height"*
- Renderer-specific bits: uses `mapml-viewer canvas.maplibregl-canvas`
  as the ready-marker before clicking. Any renderer's readiness signal
  would substitute in.

**Status**:
| Implementation | Coverage | Notes |
|---|---|---|
| MapML.js         | covered | queryLink.test.js above |
| MapML-MapLibre   | covered | [tests/wms-query.spec.ts:73](../tests/wms-query.spec.ts) |
| OpenLayers-port  | pending | |

#### Q.2 Tile-space cursor coordinates (units="tile" axis="i|j")

**Priority**: MUST
**Given**: `<map-input type="location" units="tile" axis="i|j">` in
the tref-hosting extent.
**When**: user clicks the map.
**Then**: `{i}` / `{j}` substitutes with the cursor's pixel position
*within the tile that contains the click* (0..tileSize-1, tileSize
defaults to 256 for OSMTILE).

**Upstream reference (MapML.js)**:
- File: `test/e2e/layers/queryLink.test.js`
- Not directly asserted; MapML.js's `QueryHandler._query` supplies
  `tilei` / `tilej` via `tcrsClickLoc.x.toFixed() - tileMatrixClickLoc.x * tileSize`.
- **Renderer-agnostic bits**: same URL-snoop technique as Q.1.

**MapML-MapLibre implementation**:
- Unit-tested in [src/core/template.test.ts](../src/core/template.test.ts) —
  *"substitutes tile-local cursor pixel coords for TILE-units location
  inputs"*
- No dedicated Playwright test yet; the URL-substitution surface is
  covered by the vitest, and the click math is exercised via Q.1's
  end-to-end path.

**Status**:
| Implementation | Coverage | Notes |
|---|---|---|
| MapML.js         | covered (indirect) | via QueryHandler code path |
| MapML-MapLibre   | covered (unit)     | vitest cases + Q.1 end-to-end |
| OpenLayers-port  | pending            | |

#### Q.3 Tilematrix cursor coordinates (units="tilematrix" axis="column|row")

**Priority**: MUST
**Given**: `<map-input type="location" units="tilematrix" axis="column|row">`
(no `position`).
**When**: user clicks the map.
**Then**: substitutes with the integer tile column/row containing the
click at the current zoom.

**Upstream reference**:
- File: `test/e2e/layers/queryLink.test.js`
- Test name: `"Tilematrix feature added + popup content updated"`
- **Renderer-agnostic bits**: URL snoop.

**MapML-MapLibre implementation**:
- Unit-tested in [src/core/template.test.ts](../src/core/template.test.ts) —
  *"substitutes tilematrix column/row for TILEMATRIX-units cursor
  inputs (no position)"*

**Status**:
| Implementation | Coverage | Notes |
|---|---|---|
| MapML.js         | covered | queryLink.test.js |
| MapML-MapLibre   | covered (unit) | |
| OpenLayers-port  | pending | |

#### Q.4 TCRS cursor coordinates (units="tcrs" axis="x|y")

**Priority**: MUST
**Given**: `<map-input type="location" units="tcrs" axis="x|y">` (no
`position`).
**When**: user clicks.
**Then**: substitutes with tile-pixel-space x/y at the current zoom
(`pixel = tile * tileSize`).

**Upstream reference**:
- File: `test/e2e/layers/queryLink.test.js`
- Test name: `"TCRS feature added + popup content updated"`
- **Renderer-agnostic bits**: URL snoop.

**MapML-MapLibre implementation**:
- Unit-tested in [src/core/template.test.ts](../src/core/template.test.ts) —
  *"substitutes TCRS cursor pixel coords for TCRS-units cursor inputs
  (no position)"*

**Status**:
| Implementation | Coverage | Notes |
|---|---|---|
| MapML.js         | covered | queryLink.test.js |
| MapML-MapLibre   | covered (unit) | |
| OpenLayers-port  | pending | |

#### Q.5 PCRS cursor coordinates (units="pcrs" axis="easting|northing", no position)

**Priority**: MUST
**Given**: `<map-input type="location" units="pcrs" axis="easting|northing">`
*without* a `position` attribute (the presence of `position` swaps to
viewport-corner semantics; see Q.9).
**When**: user clicks.
**Then**: substitutes with the click's projected easting/northing
(meters for OSMTILE / Web Mercator).

**Upstream reference**:
- File: `test/e2e/layers/queryLink.test.js`
- Test name: `"PCRS feature added + popup content updated"`

**MapML-MapLibre implementation**:
- Unit-tested in [src/core/template.test.ts](../src/core/template.test.ts) —
  *"substitutes cursor PCRS coords (easting/northing) when no position
  is set"*

**Status**:
| Implementation | Coverage | Notes |
|---|---|---|
| MapML.js         | covered | queryLink.test.js |
| MapML-MapLibre   | covered (unit) | |
| OpenLayers-port  | pending | |

#### Q.6 GCRS cursor coordinates (units="gcrs" axis="longitude|latitude", no position)

**Priority**: MUST
**Given**: `<map-input type="location" units="gcrs" axis="longitude|latitude">`
without a `position`.
**When**: user clicks.
**Then**: substitutes with the click's geographic longitude / latitude
in degrees.

**Upstream reference**:
- File: `test/e2e/layers/queryLink.test.js`
- Test name: `"Query link shows when within bounds"` (asserts the URL
  produced on click carries the correct GCRS values).

**MapML-MapLibre implementation**:
- Test: [tests/wms-query.spec.ts:112](../tests/wms-query.spec.ts) —
  *"cursor GCRS coords resolve to click lng/lat when no `position` is
  set"* (end-to-end round-trip: pick a pixel, ask MapLibre what
  lng/lat that pixel maps to, click there, verify the URL carries
  the same values).

**Status**:
| Implementation | Coverage | Notes |
|---|---|---|
| MapML.js         | covered | queryLink.test.js |
| MapML-MapLibre   | covered | [tests/wms-query.spec.ts:112](../tests/wms-query.spec.ts) |
| OpenLayers-port  | pending | |

#### Q.7 Viewport width and height (type="width" / "height")

**Priority**: MUST
**Given**: `<map-input type="width">` / `<map-input type="height">`.
**When**: user clicks.
**Then**: substitutes with the viewer element's CSS-pixel dimensions
(clientWidth / clientHeight — the request-side dimensions the server
would render at, regardless of device pixel ratio).

**Upstream reference**:
- File: `test/e2e/layers/queryLink.test.js`
- Test name: implicit in every click-URL assertion.

**MapML-MapLibre implementation**:
- Test: [tests/wms-query.spec.ts:73](../tests/wms-query.spec.ts) —
  the "click fires request …" test asserts WIDTH/HEIGHT match
  `viewer.clientWidth` / `clientHeight`.

**Status**:
| Implementation | Coverage | Notes |
|---|---|---|
| MapML.js         | covered | queryLink.test.js |
| MapML-MapLibre   | covered | [tests/wms-query.spec.ts:73](../tests/wms-query.spec.ts) |
| OpenLayers-port  | pending | |

#### Q.8 Zoom template variable (type="zoom")

**Priority**: MUST
**Given**: `<map-input type="zoom">` in the tref host extent.
**When**: user clicks.
**Then**: substitutes with the current integer zoom level (rounded).

**Upstream reference**:
- Inline in `queryLink.test.js` fixtures.

**MapML-MapLibre implementation**:
- Unit-tested in [src/core/template.test.ts](../src/core/template.test.ts) —
  *"resolves type='zoom' to the view snapshot zoom"*

**Status**:
| Implementation | Coverage | Notes |
|---|---|---|
| MapML.js         | covered | queryLink.test.js |
| MapML-MapLibre   | covered (unit) | |
| OpenLayers-port  | pending | |

#### Q.9 Viewport-corner template variables (position-driven)

**Priority**: MUST
**Given**: `<map-input type="location" units="pcrs|gcrs" position="top-left|top-right|bottom-left|bottom-right" axis="easting|northing|longitude|latitude">`.
**When**: user clicks.
**Then**: substitutes with the corresponding *viewport corner*
coordinate — not the cursor coordinate. Position/axis pairs map to
edges: axis(easting|longitude) + `.*-left` → west edge; `.*-right` →
east; axis(northing|latitude) + `top-.*` → north; `bottom-.*` → south.

**Upstream reference**:
- File: `test/e2e/layers/queryLink.test.js` — `xmin/ymin/xmax/ymax`
  inputs on the query fixture.
- Same logic as `<map-link rel="image">` (see I.* section — TBD).
- **Renderer-agnostic bits**: URL snoop; the four bbox values must
  bracket the current viewport in the declared CS.

**MapML-MapLibre implementation**:
- Unit-tested + end-to-end via the "click fires request with cursor
  i/j, viewport bbox …" test in [tests/wms-query.spec.ts:73](../tests/wms-query.spec.ts).

**Status**:
| Implementation | Coverage | Notes |
|---|---|---|
| MapML.js         | covered | queryLink.test.js |
| MapML-MapLibre   | covered | |
| OpenLayers-port  | pending | |

#### Q.10 Aggregation across multiple queryable links

**Priority**: MUST — this is the killer feature the user reported
finding as a bug during the initial port.
**Given**: two (or more) overlapping `<map-link rel="query">` links,
each in their own `<map-extent>`, both reachable at the click point.
**When**: user clicks in the overlap.
**Then**: **one** popup opens whose `.mapml-feature-count` reads
`1/N+M` where N and M are the feature counts of each link's response.
The `.mapml-focus-buttons` prev/next cycle through all N+M features
in DOM order (link 1's features first, then link 2's).

**Upstream reference**:
- File: `test/e2e/layers/multipleQueryExtents.test.js`
- Test names:
  - `"Query on overlapping extents returns features from both extents"`
    (asserts `1/12`)
  - `"Querying overlapping extents, user is able to navigate into
    second set of query results using popup controls"`
- Fixture: `test/e2e/layers/multipleQueryExtents.html`
- **Renderer-agnostic bits**:
  - `page.locator('.mapml-feature-count').toHaveText('1/12')` — uses
    the portable class name; reusable as-is.
  - `page.getByTitle('Next feature').click()` — depends on the
    localised `title` attribute on `.mapml-popup-button`. Portable
    as long as the localisation contract holds; may need to adapt
    for locale-specific test runs.
- **Leaflet-specific bits**: the geometry-assertion path (`svg > g > path`
  under `.mapml-vector-container`) is Leaflet's SVG rendering DOM;
  MapML-MapLibre renders on canvas so this shape doesn't map — a
  future renderer's equivalent would be inspection via `queryRenderedFeatures`
  or its native equivalent.

**MapML-MapLibre implementation**:
- Test: [tests/wms-query.spec.ts:1111](../tests/wms-query.spec.ts) —
  *"two overlapping queryable links → popup aggregates features
  from BOTH into a single 1/N counter"*
- Renderer-specific bits: navigates via `.mapml-focus-buttons button`
  index [2] (the "next" button) — same portable class as upstream.

**Status**:
| Implementation | Coverage | Notes |
|---|---|---|
| MapML.js         | covered | multipleQueryExtents.test.js |
| MapML-MapLibre   | covered | [tests/wms-query.spec.ts:1111](../tests/wms-query.spec.ts) |
| OpenLayers-port  | pending | |

#### Q.11 Heterogeneous response types in one aggregated popup

**Priority**: MUST
**Given**: two overlapping `<map-link rel="query">`, one returning
`text/mapml` (or `application/mapml+xml`), the other returning `text/html`
(or `application/geo+json`, or `text/plain`).
**When**: user clicks in the overlap.
**Then**: one popup opens with an aggregated `1/N` counter; each
individual popup entry renders in the shape appropriate to its
originating link's response type (MapML feature → `<h3>` + iframe
srcdoc; HTML or text → iframe srcdoc; GeoJSON →
iframe carrying the geojson2mapml-generated property table).

**Upstream reference**:
- File: `test/e2e/layers/multipleHeterogeneousQueryExtents.test.js`
- Test name: `"Query multiple overlapping extents which return
  heterogeneous document types (text/mapml, text/html)"`
- Fixture: `test/e2e/layers/multipleHeterogeneousQueryExtents.html`
- **Renderer-agnostic bits**:
  - Popup count assertion via `.mapml-feature-count` (portable class).
  - Iframe-body inspection via `page.evaluate((iframe) =>
    iframe.contentWindow.document.querySelector('body').innerText)`
    (portable — iframe API is DOM-standard).
- **Leaflet-specific bits**: none in the primary popup-shape
  assertion; drag-drop reorder in the LayerControl uses the
  portable `.mapml-layer-item-settings` class chain.

**MapML-MapLibre implementation**:
- Test: [tests/wms-query.spec.ts:1111](../tests/wms-query.spec.ts) —
  same test as Q.10 (MapML + GeoJSON pair). The MapML + HTML pair
  variant isn't independently tested but the aggregation
  machinery is CS-agnostic; content-type variety is exercised
  more narrowly by earlier tests
  (`text/mapml response with 3 <map-feature>s …` and
  `application/geo+json response opens a popup …`).

**Status**:
| Implementation | Coverage | Notes |
|---|---|---|
| MapML.js         | covered | multipleHeterogeneousQueryExtents.test.js |
| MapML-MapLibre   | covered (aggregation + type-mix separately) | |
| OpenLayers-port  | pending | |

#### Q.12 Reorder queryable extents → aggregated popup order changes

**Priority**: SHOULD
**Given**: two queryable extents in DOM order [A, B] both returning
features.
**When**: author reorders them to [B, A] via the LayerControl's
drag-drop or by direct DOM manipulation, then user clicks.
**Then**: popup entries appear in the new DOM order (B's features
first, then A's).

**Upstream reference**:
- File: `test/e2e/layers/multipleHeterogeneousQueryExtents.test.js`
- Test name: `"Re-order queryable extents, verify response order
  changes accordingly"`
- **Renderer-agnostic bits**: click assertions on
  `.mapml-feature-count` + iframe content are portable. The
  drag-drop steps use `.mapml-layer-item-settings > fieldset > fieldset`
  which is our portable LayerControl structure.
- **Leaflet-specific bits**: control-panel hover uses
  `.leaflet-top.leaflet-right` — needs to be swapped for the
  portable `.mapml-layer-control-container` or an equivalent hook
  (or accept per-renderer selector variation for control container
  reveal).

**MapML-MapLibre implementation**:
- **Not yet covered.** Our aggregation test walks a fixed DOM order.
  A follow-on test would reorder via `document.querySelector(...)`
  DOM manipulation (skipping the LayerControl drag-drop) and re-click.

**Status**:
| Implementation | Coverage | Notes |
|---|---|---|
| MapML.js         | covered | multipleHeterogeneousQueryExtents.test.js |
| MapML-MapLibre   | pending | small follow-on test wanted |
| OpenLayers-port  | pending | |

#### Q.13 Turning the layer off then on restores queryability

**Priority**: SHOULD
**Given**: a `<map-layer>` with one or more queryable extents.
**When**: user toggles the layer's `checked` state off then back on.
**Then**: after re-enable, clicks fire queries as before; the popup
count is the same as the original.

**Upstream reference**:
- File: `test/e2e/layers/multipleQueryExtents.test.js`
- Test name: `"Turning layer off then on restores query links"`
- **Renderer-agnostic bits**: layer toggle via
  `page.click("text='Multiple Query Extents'")` (uses the layer's
  label). Popup count via `.mapml-feature-count`. Portable.

**MapML-MapLibre implementation**:
- **Not yet covered** as a dedicated test. The extent's disabled-
  cascade is exercised by mapml-test's layers/multipleExtents.test.js,
  but query-link re-registration through checkbox toggling isn't
  independently pinned.

**Status**:
| Implementation | Coverage | Notes |
|---|---|---|
| MapML.js         | covered | multipleQueryExtents.test.js |
| MapML-MapLibre   | pending | follow-on test wanted |
| OpenLayers-port  | pending | |

#### Q.14 Hidden layer or hidden extent is not queryable

**Priority**: MUST
**Given**: a `<map-layer hidden>` or a `<map-extent hidden>`.
**When**: user clicks the map.
**Then**: no query fires for links inside the hidden ancestor; the
popup either doesn't open or opens only with results from other
queryable non-hidden links.

**Upstream reference**:
- File: `test/e2e/layers/queryLink.test.js`
- Test name: `"hidden layer is not queryable, hidden map-extent
  doesn't matter"`
- **Renderer-agnostic bits**: attribute-manipulation via
  `page.evaluate`, then click, then request-snoop or popup absence.

**MapML-MapLibre implementation**:
- **Not yet covered** as a dedicated test. Our aggregation
  coordinator gates on `link.isVisible()` which returns `false` when
  `link.disabled` is true or the parent extent isn't rendering — so
  the behaviour is present, just not pinned by a test.

**Status**:
| Implementation | Coverage | Notes |
|---|---|---|
| MapML.js         | covered | queryLink.test.js |
| MapML-MapLibre   | present but untested | follow-on test wanted |
| OpenLayers-port  | pending | |

#### Q.15 Empty response body → no popup

**Priority**: MUST
**Given**: any Content-Type; response body is empty (`""` or
whitespace).
**When**: user clicks.
**Then**: no popup opens (silent no-op).

**Upstream reference**:
- Implicit in every fixture where the server responds successfully
  with no features. MapML.js guards on
  `if (layer._mapmlFeatures.length > 0) displayFeaturesPopup(…)`.

**MapML-MapLibre implementation**:
- Test: [tests/wms-query.spec.ts:698](../tests/wms-query.spec.ts) —
  *"empty response body suppresses the popup entirely"*

**Status**:
| Implementation | Coverage | Notes |
|---|---|---|
| MapML.js         | covered (behavioural) | via `_mapmlFeatures.length > 0` |
| MapML-MapLibre   | covered | [tests/wms-query.spec.ts:698](../tests/wms-query.spec.ts) |
| OpenLayers-port  | pending | |

#### Q.16 Recognised-but-empty envelope → no popup

**Priority**: MUST
**Given**: response body is a well-formed but empty GeoJSON
`FeatureCollection` (`{"type":"FeatureCollection", "features":[]}`)
or an empty MapML doc (`<mapml-></mapml->`).
**When**: user clicks.
**Then**: no popup opens — the recognised-empty envelope is treated
as "zero features" not as "raw JSON to show as text".

**Upstream reference**:
- Implicit in the `_mapmlFeatures.length > 0` guard.

**MapML-MapLibre implementation**:
- Test: [tests/wms-query.spec.ts:723](../tests/wms-query.spec.ts) —
  *"empty GeoJSON FeatureCollection suppresses the popup (does not
  render raw JSON as text)"*
- Vitest: [src/core/queryResponse.test.ts](../src/core/queryResponse.test.ts) —
  *"empty GeoJSON FeatureCollection → [] (no popup) rather than
  raw-JSON plain-text"*

**Status**:
| Implementation | Coverage | Notes |
|---|---|---|
| MapML.js         | covered (behavioural) | |
| MapML-MapLibre   | covered | |
| OpenLayers-port  | pending | |

#### Q.17 Unrecognisable body → popup of the body

**Priority**: SHOULD
**Given**: response body is valid JSON but not GeoJSON-shaped
(e.g. `{"error":"bad request","code":400}`), or malformed XML that
was declared `text/mapml`, or `application/octet-stream`.
**When**: user clicks.
**Then**: popup opens with the body in the sandboxed
`.mapml-query-response` iframe, read as HTML (so authors see what the
server sent), as MapML.js does.

**Upstream reference**:
- File: `test/e2e/layers/queryLink.test.js`
- Behaviour is implicit in QueryHandler's `catch(err)` block that
  falls through to the "wrap in `<map-feature>` with `<map-properties>`
  containing raw text" path.

**MapML-MapLibre implementation**:
- Test: mapml-test `test/e2e/layers/queryGeoJSON.test.js` —
  *"JSON that isn't GeoJSON is a result showing its text, at the
  click"* (moved from tests/wms-query.spec.ts)
- Vitest: [src/core/queryResponse.test.ts](../src/core/queryResponse.test.ts) —
  malformed-JSON + unknown-Content-Type cases.

**Status**:
| Implementation | Coverage | Notes |
|---|---|---|
| MapML.js         | covered (behavioural) | |
| MapML-MapLibre   | covered | |
| OpenLayers-port  | pending | |

#### Q.18 GeoJSON response defaults to CRS:84 / GCRS

**Priority**: MUST
**Given**: GeoJSON response with no top-level `crs` member and
coordinates in the WGS84 range (`|lng| ≤ 180`, `|lat| ≤ 90`).
**When**: user clicks and popup opens.
**Then**: coordinates are interpreted as WGS84 lng/lat; the
"Zoom to here" fragment (see Q.20) carries those degrees.

**Upstream reference**:
- File: `test/e2e/layers/queryGeoJSON.test.js`
- Test name: `"Standard CRS:84 GeoJSON feature has cs meta set to gcrs"`
- **Renderer-agnostic bits**: assertions target the produced
  `<map-feature>`'s `map-meta[name=cs]` attribute — same DOM
  regardless of renderer.

**MapML-MapLibre implementation**:
- Test: [tests/wms-query.spec.ts:882](../tests/wms-query.spec.ts) —
  *"GeoJSON response derives a centroid → 'Zoom to here' link is
  present and jumps to the feature"* (asserts click-through jumps
  to the WGS84 lng/lat from the input).

**Status**:
| Implementation | Coverage | Notes |
|---|---|---|
| MapML.js         | covered | queryGeoJSON.test.js |
| MapML-MapLibre   | covered | |
| OpenLayers-port  | pending | |

#### Q.19 GeoJSON with explicit `crs` member → projected CRS

**Priority**: MUST — this is the second silent bug the user found.
**Given**: GeoJSON response with a top-level `crs` member (e.g.
`{"type":"name","properties":{"name":"urn:ogc:def:crs:EPSG::3857"}}`)
whose coordinates are in projected units (Web Mercator meters).
**When**: user clicks and popup opens.
**Then**: coordinates are interpreted as PCRS (not WGS84); the
"Zoom to here" fragment carries the correctly re-projected WGS84
lng/lat.

**Upstream reference**:
- File: `test/e2e/layers/queryGeoJSON.test.js`
- Test name: `"GeoJSON with explicit crs member has cs meta set to pcrs"`
- **Renderer-agnostic bits**: `map-feature .meta` inspection is
  DOM-shape-based; portable.
- Implementation reference: `QueryHandler._hasProjectedCoordinates`
  in `src/mapml/handlers/QueryHandler.js`.

**MapML-MapLibre implementation**:
- Test: [tests/wms-query.spec.ts:994](../tests/wms-query.spec.ts) —
  *"projected GeoJSON (crs=EPSG:3857) → zoom-link jumps to the
  correct GCRS lng/lat, not garbage"*
- Vitest: [src/core/queryResponse.test.ts](../src/core/queryResponse.test.ts)
  — the `hasProjectedCoordinates` describe block covers the same
  detection heuristic.

**Status**:
| Implementation | Coverage | Notes |
|---|---|---|
| MapML.js         | covered | queryGeoJSON.test.js |
| MapML-MapLibre   | covered | |
| OpenLayers-port  | pending | |

#### Q.20 GeoJSON with projected coordinates but no `crs` member — magnitude heuristic

**Priority**: MUST
**Given**: GeoJSON response with no `crs` member but coordinate
values exceeding WGS84 range (`|x| > 180` or `|y| > 90`).
**When**: user clicks.
**Then**: coordinates are inferred as projected (PCRS) via the
same magnitude heuristic MapML.js uses; the zoom-link fragment
carries correctly re-projected WGS84 values.

**Upstream reference**:
- File: `test/e2e/layers/queryGeoJSON.test.js`
- Test name: `"GeoJSON with projected coordinates but no crs member
  has cs meta set to pcrs via magnitude heuristic"`

**MapML-MapLibre implementation**:
- Vitest: [src/core/queryResponse.test.ts](../src/core/queryResponse.test.ts) —
  *"returns true when the first coordinate exceeds WGS84 lng range
  even without a `crs` member"* + *"returns true when the first
  coordinate exceeds WGS84 lat range"*

**Status**:
| Implementation | Coverage | Notes |
|---|---|---|
| MapML.js         | covered | queryGeoJSON.test.js |
| MapML-MapLibre   | covered | |
| OpenLayers-port  | pending | |

#### Q.21 GeoJSON feature with null geometry → synthesized point at click

**Priority**: SHOULD
**Given**: GeoJSON response where a feature's `geometry` is `null`
(common WMS GetFeatureInfo shape — attributes without geometry).
**When**: user clicks.
**Then**: the feature is still surfaced in the popup with a
synthesized Point geometry at the click location, so the entry
has a valid "Zoom to here" target.

**Upstream reference**:
- File: `test/e2e/layers/queryGeoJSON.test.js`
- Test name: `"GeoJSON with null geometry is processed via
  geojson2mapml with synthesized click-point geometry"`

**MapML-MapLibre implementation**:
- Test: [tests/wms-query.spec.ts:547](../tests/wms-query.spec.ts) —
  *"application/geo+json response opens a popup with one entry per
  feature and cycling nav"* (fixture includes a null-geometry
  feature).

**Status**:
| Implementation | Coverage | Notes |
|---|---|---|
| MapML.js         | covered | queryGeoJSON.test.js |
| MapML-MapLibre   | covered | |
| OpenLayers-port  | pending | |

#### Q.22 Non-standard Content-Type `application/geojson` → treated as GeoJSON

**Priority**: SHOULD
**Given**: GeoJSON response served with the non-standard
`application/geojson` media type (some servers still emit it
alongside the standardised `application/geo+json`).
**When**: user clicks.
**Then**: response is routed through the GeoJSON parse path, same
as `application/geo+json`.

**Upstream reference**:
- File: `test/e2e/layers/queryGeoJSON.test.js`
- Test name: `"GeoJSON served with erroneous application/geojson
  media type is handled as GeoJSON"`

**MapML-MapLibre implementation**:
- Vitest: [src/core/queryResponse.test.ts](../src/core/queryResponse.test.ts) —
  Content-Type sniff recognises `application/geojson` alongside
  `application/geo+json` and `application/json`.

**Status**:
| Implementation | Coverage | Notes |
|---|---|---|
| MapML.js         | covered | queryGeoJSON.test.js |
| MapML-MapLibre   | covered | |
| OpenLayers-port  | pending | |

#### Q.23 Popup "Zoom to here" link jumps to the feature's centroid

**Priority**: MUST
**Given**: a query response feature whose `<map-geometry>` yields a
non-empty PCRS bbox.
**When**: user clicks the `.mapml-zoom-link` in the popup.
**Then**: the map jumps to the feature's centroid (bbox centre in
GCRS) at the target zoom (`<map-feature zoom>` if declared, else
current view zoom). Popup closes.

**Upstream reference**:
- File: `test/e2e/layers/queryLink.test.js`
- Test name: `"'Zoom to here' link test"`
- **Renderer-agnostic bits**: click on `.mapml-zoom-link` (portable
  class); assert map's centre / zoom via `viewer.zoomTo` API or
  equivalent state readback.

**MapML-MapLibre implementation**:
- Tests:
  - [tests/wms-query.spec.ts:813](../tests/wms-query.spec.ts) —
    *"MapML response with geometry produces a 'Zoom to here' link
    that pans the map to the feature centroid"*
  - [tests/wms-query.spec.ts:882](../tests/wms-query.spec.ts) —
    *"GeoJSON response derives a centroid → 'Zoom to here' link is
    present and jumps to the feature"*

**Status**:
| Implementation | Coverage | Notes |
|---|---|---|
| MapML.js         | covered | queryLink.test.js |
| MapML-MapLibre   | covered | |
| OpenLayers-port  | pending | |

#### Q.24 No zoom-link when the response carries no geometry

**Priority**: MUST
**Given**: response is `text/html` or `text/plain` (no geometry
possible), or a MapML feature without a `<map-geometry>` child.
**When**: popup opens for that feature.
**Then**: no `.mapml-zoom-link` element is present in the popup.
(MapML.js parity: `attachZoomLink` returns early when the feature
has no `<map-geometry>`.)

**Upstream reference**:
- Behaviour is defined by the early-return in
  `MapLayer._attachSkipButtons`'s `attachZoomLink` closure.

**MapML-MapLibre implementation**:
- Test: [tests/wms-query.spec.ts:954](../tests/wms-query.spec.ts) —
  *"HTML / plain-text responses do NOT render a zoom-link (no
  geometry to zoom to)"*

**Status**:
| Implementation | Coverage | Notes |
|---|---|---|
| MapML.js         | covered (behavioural) | |
| MapML-MapLibre   | covered | |
| OpenLayers-port  | pending | |

#### Q.25 `<map-feature zoom="N">` attribute wins over current zoom

**Priority**: SHOULD
**Given**: a query response `<map-feature>` with a `zoom="N"`
attribute.
**When**: user clicks the popup's `.mapml-zoom-link`.
**Then**: the target zoom is N (from the attribute), not the
current viewer zoom.

**Upstream reference**:
- File: `test/e2e/layers/queryLink.test.js`
- Behaviour is defined by MapML.js's `<map-feature>.getZoomToZoom()`
  method priority (feature attr > extent zoom-max).

**MapML-MapLibre implementation**:
- Not yet covered as a dedicated Playwright test. Implementation
  behaviour is in `mapFeatureElementToQueryProperties` in
  [src/core/queryResponse.ts](../src/core/queryResponse.ts) —
  reads `feature.getAttribute('zoom')` and falls through to
  `currentZoom`. Follow-on test wanted.

**Status**:
| Implementation | Coverage | Notes |
|---|---|---|
| MapML.js         | covered | queryLink.test.js |
| MapML-MapLibre   | present but untested | follow-on test wanted |
| OpenLayers-port  | pending | |

#### Q.26 Popup nav bar shape: `|< < N/total > >|` with keyboard access

**Priority**: MUST
**Given**: a popup has opened (from any source — feature click or
query response).
**When**: popup renders.
**Then**: it contains a `<nav class="mapml-focus-buttons">` with
exactly five children in this order:
  1. Focus-map button (`|<`, title = locale.`kbdFocusMap`)
  2. Previous button (`<`, title = locale.`kbdPrevFeature`)
  3. Counter `<p class="mapml-feature-count">` displaying `N/total`
  4. Next button (`>`, title = locale.`kbdNextFeature`)
  5. Focus-controls button (`>|`, title = locale.`kbdFocusControls`)

All five buttons are always enabled. MapML.js parity: prev / next
never carry the `disabled` attribute — at index 0 the prev button
is a no-op and at the last index the next button is a no-op; the
clamp lives in the handler, not the DOM. Keeping the buttons
focusable means keyboard users can press Prev/Next repeatedly with
focus retained on the same element across successive presses
(the popup rebuild refocuses the same-direction button; at the
endpoint the click is a no-op so focus never has to move).

Initial focus on popup open is the `.mapml-popup-content` wrapper
(a `tabindex="-1"` div with `role="document"`) so screen readers
announce the heading before the nav-bar controls. The user Tabs
forward from the wrapper into the properties body, then the zoom-
link, then the nav bar.

**Upstream reference**:
- File: `src/mapml/layers/MapLayer.js` — `_attachSkipButtons` closure.
- Test coverage: implicit in queryLink.test.js's nav-cycling tests.

**MapML-MapLibre implementation**:
- Tests:
  - [tests/wms-query.spec.ts:341](../tests/wms-query.spec.ts) —
    *"text/mapml response with 3 `<map-feature>`s opens a popup with
    `1/3` and cycling nav"* (asserts button count, per-step
    disabled-state).
  - [tests/wms-query.spec.ts:649](../tests/wms-query.spec.ts) —
    *"single-feature response still renders as `1/1` with prev/next
    disabled (feature-click parity)"*
  - mapml-test's core/popupTabNavigation.test.js — static-feature
    popup keyboard tests.

**Status**:
| Implementation | Coverage | Notes |
|---|---|---|
| MapML.js         | covered (behavioural) | |
| MapML-MapLibre   | covered | |
| OpenLayers-port  | pending | |

#### Q.27 One link fetch failure → other links' features still shown

**Priority**: MUST
**Given**: two overlapping queryable links, one returns HTTP 5xx or
a network error, the other returns N features.
**When**: user clicks.
**Then**: popup opens with `1/N` from the surviving link. The
failure is logged (console.warn) but doesn't abort the popup.

**Upstream reference**:
- Behaviour is implicit in QueryHandler's `Promise.allSettled` +
  `if (f.status === 'fulfilled')` filter.

**MapML-MapLibre implementation**:
- Test: [tests/wms-query.spec.ts:1278](../tests/wms-query.spec.ts) —
  *"aggregation survives one link failing: the other link's
  features still show"*

**Status**:
| Implementation | Coverage | Notes |
|---|---|---|
| MapML.js         | covered (behavioural) | Promise.allSettled |
| MapML-MapLibre   | covered | |
| OpenLayers-port  | pending | |

#### Q.28 Crosshair reticle + keyboard-triggered query at map centre

This is a compound behaviour — a keyboard-accessibility affordance
for querying without a pointing device. A visual reticle appears at
the map centre when the map canvas has keyboard focus AND there's
at least one actively-queryable link; Space or Enter then fires a
synthetic click at that reticle.

**Global priority**: MUST — MapML's keyboard accessibility story
depends on it.

**Upstream reference (top-level)**:
- Implementation: `src/mapml/layers/Crosshair.js` + `QueryHandler._queryTopLayerAtMapCenter`
  in `src/mapml/handlers/QueryHandler.js`.
- Test file: `test/e2e/core/reticle.test.js` (4 test cases).
- Fixture: `test/e2e/core/reticle.html`.

**MapML-MapLibre implementation (top-level)**:
- Reticle DOM + CSS: [src/controls/crosshair.css.ts](../src/controls/crosshair.css.ts).
- Install + event wiring: `#installCrosshair` / `#uninstallCrosshair`
  + `#onCanvasKeyDown` / `#onCanvasMouseDown` / `#onCanvasBlur` +
  `#updateCrosshairVisibility` + `#anyQueryLinkActive` +
  `#triggerKeyboardQuery` in
  [src/elements/mapml-viewer.ts](../src/elements/mapml-viewer.ts).
- Attribute mutation observer (`#queryableAttrObserver`) for
  `checked` / `disabled` / `hidden` changes so the reticle reacts
  to author-driven state toggles.
- Tests: mapml-test's core/reticle.test.js, on every implementation.

---

##### Q.28.1 Reticle mounted in the map container, hidden by default

**Priority**: MUST
**Given**: `<mapml-viewer>` has connected; renderer is ready.
**When**: no user interaction yet.
**Then**: a `.mapml-crosshair` element exists inside the map
container, contains the SVG glyph, has `aria-hidden="true"`, and
has the `hidden` attribute set (not visible).

**Upstream reference**:
- Test: `reticle.test.js` → `"Crosshair hidden onload, shows on focus"`
  (first half — asserts `display: none` before Tab).
- **Renderer-agnostic bits**: element presence + hidden state
  assertion via the portable `.mapml-crosshair` class.
- **Leaflet-specific bits**: none — the class name is the shared
  contract.

**MapML-MapLibre implementation**:
- Test: mapml-test's core/reticle.test.js.

**Status**:
| Implementation | Coverage | Notes |
|---|---|---|
| MapML.js         | covered | reticle.test.js |
| MapML-MapLibre   | covered | |
| OpenLayers-port  | pending | |

##### Q.28.2 Reticle shows when canvas gains keyboard focus (and queryable exists)

**Priority**: MUST
**Given**: `<mapml-viewer>` with at least one
`<map-link rel="query">` whose parent extent + layer are `checked`
and not `disabled`.
**When**: user Tabs to the map canvas (or programmatically focuses
it) and then triggers a `keydown` (arrow key, etc.).
**Then**: reticle's `hidden` attribute is removed; visible SVG
crosshair renders at map centre.

*Note*: MapML.js's semantic — matched here — is that keyboard focus
is what triggers the reticle, not merely DOM focus. A `keydown` on
the canvas is the flip signal; pure DOM focus (via `focus()` API
without keyboard nav) doesn't show the reticle. This distinguishes
keyboard nav from mouse-click focus (which also lands focus on the
canvas but shouldn't show the reticle).

**Upstream reference**:
- Test: `reticle.test.js` → `"Crosshair hidden onload, shows on focus"`
  (second half — after Tab press).
- Implementation: `Crosshair._isMapFocused` — sets `isFocused=true`
  on `keyup`/`keydown`, `false` on `mousedown`.

**MapML-MapLibre implementation**:
- Test: mapml-test's core/reticle.test.js.

**Status**:
| Implementation | Coverage | Notes |
|---|---|---|
| MapML.js         | covered | reticle.test.js |
| MapML-MapLibre   | covered | |
| OpenLayers-port  | pending | |

##### Q.28.3 Reticle stays visible during map pan via arrow keys

**Priority**: MUST
**Given**: reticle is visible (per Q.28.2).
**When**: user presses arrow keys (which the map canvas natively
handles as pan).
**Then**: the reticle stays visible across the pan animation — it's
pinned to the *centre of the viewport*, not to a fixed
geographic point.

**Upstream reference**:
- Test: `reticle.test.js` → `"Crosshair remains on map move with
  arrow keys"`.

**MapML-MapLibre implementation**:
- Test: mapml-test's core/reticle.test.js.

**Status**:
| Implementation | Coverage | Notes |
|---|---|---|
| MapML.js         | covered | reticle.test.js |
| MapML-MapLibre   | covered | |
| OpenLayers-port  | pending | |

##### Q.28.4 Reticle hides on canvas mousedown

**Priority**: MUST
**Given**: reticle is visible.
**When**: user mousedowns anywhere on the map canvas.
**Then**: reticle hides. Mouse users don't need the reticle — they
can just click where they want. Matches MapML.js's `isFocused=false`
on mousedown.

**Upstream reference**:
- Implementation: `Crosshair._isMapFocused` (mousedown branch).
- No dedicated e2e test in upstream; covered by manual QA.

**MapML-MapLibre implementation**:
- Test: mapml-test's core/reticle.test.js.

**Status**:
| Implementation | Coverage | Notes |
|---|---|---|
| MapML.js         | covered (behavioural) | |
| MapML-MapLibre   | covered | |
| OpenLayers-port  | pending | |

##### Q.28.5 Reticle hides when the canvas loses focus (blur / Tab-out)

**Priority**: MUST
**Given**: reticle is visible.
**When**: user Tab-outs of the map canvas, or the canvas otherwise
loses focus.
**Then**: reticle hides.

**Upstream reference**:
- Test: `reticle.test.js` → `"Crosshair shows on esc but hidden on
  tab out"`.

**MapML-MapLibre implementation**:
- Test: mapml-test's core/reticle.test.js.

**Status**:
| Implementation | Coverage | Notes |
|---|---|---|
| MapML.js         | covered | reticle.test.js |
| MapML-MapLibre   | covered | |
| OpenLayers-port  | pending | |

##### Q.28.6 Reticle hides when the last queryable layer is un-checked; shows on re-check

**Priority**: MUST
**Given**: reticle is visible (canvas keyboard-focused + queryable
exists).
**When**: user un-checks the queryable `<map-layer>` or `<map-extent>`
via the LayerControl or via a `removeAttribute('checked')`.
**Then**: reticle hides (no queryable target left). Re-checking
brings it back.

**Upstream reference**:
- Test: `reticle.test.js` → `"Crosshair hidden when queryable layer
  is unselected, shows on reselect"`.

**MapML-MapLibre implementation**:
- Test: mapml-test's core/reticle.test.js.
- Implementation detail: viewer runs a targeted `MutationObserver`
  on `checked` / `disabled` / `hidden` attributes so the reticle
  reacts even when the change doesn't fire `mapml:layerschanged`
  (which the `<map-extent[checked]>` toggle path deliberately
  skips to avoid a LayerControl rebuild loop).

**Status**:
| Implementation | Coverage | Notes |
|---|---|---|
| MapML.js         | covered | reticle.test.js |
| MapML-MapLibre   | covered | |
| OpenLayers-port  | pending | |

##### Q.28.7 Space at map centre fires a query

**Priority**: MUST
**Given**: reticle is visible.
**When**: user presses Space with the canvas focused.
**Then**: same behaviour as if the user had mouse-clicked at the map
centre — a synthetic click flows through the query-click
coordinator, all visible queryable links fetch in parallel, popup
opens with aggregated features.

**Upstream reference**:
- Implementation: `QueryHandler._queryTopLayerAtMapCenter` —
  synthesises a `click` event with `latlng=map.getCenter()` on
  Space or Enter.

**MapML-MapLibre implementation**:
- Test: mapml-test's core/reticle.test.js.

**Status**:
| Implementation | Coverage | Notes |
|---|---|---|
| MapML.js         | covered (behavioural) | |
| MapML-MapLibre   | covered | |
| OpenLayers-port  | pending | |

##### Q.28.8 Enter at map centre also fires a query

**Priority**: MUST
**Given**: reticle is visible.
**When**: user presses Enter.
**Then**: same as Q.28.7.

**Upstream reference**:
- Implementation: same `_queryTopLayerAtMapCenter` (`keyCode === 13`
  branch).

**MapML-MapLibre implementation**:
- Test: mapml-test's core/reticle.test.js.

**Status**:
| Implementation | Coverage | Notes |
|---|---|---|
| MapML.js         | covered (behavioural) | |
| MapML-MapLibre   | covered | |
| OpenLayers-port  | pending | |

##### Q.28.9 Space/Enter fires no query when the reticle is hidden

**Priority**: MUST
**Given**: reticle is hidden (no queryable layer, or canvas not
keyboard-focused).
**When**: user presses Space or Enter.
**Then**: no fetch fires. The keyboard-query trigger is *gated by
reticle visibility*, not merely by the presence of `<map-link
rel="query">`.

**Upstream reference**:
- Implementation: `_queryTopLayerAtMapCenter` returns early when
  `!map.isFocused` or when `_getTopQueryableLayer()` returns
  nothing.

**MapML-MapLibre implementation**:
- Test: mapml-test's core/reticle.test.js.

**Status**:
| Implementation | Coverage | Notes |
|---|---|---|
| MapML.js         | covered (behavioural) | |
| MapML-MapLibre   | covered | |
| OpenLayers-port  | pending | |

##### Q.28.10 Space calls preventDefault so the host page doesn't scroll

**Priority**: MUST
**Given**: reticle is visible; the host page has scrollable
content below the viewer.
**When**: user presses Space.
**Then**: the query fires; the host page does *not* scroll (which
Space would otherwise do by default when nothing intercepts it).

**Upstream reference**:
- Implementation: implicit in MapML.js's handler; Leaflet's own
  key handler already stops browser default keys.

**MapML-MapLibre implementation**:
- Test: mapml-test's core/reticle.test.js.

**Status**:
| Implementation | Coverage | Notes |
|---|---|---|
| MapML.js         | covered (behavioural) | via Leaflet's key handling |
| MapML-MapLibre   | covered | explicit `e.preventDefault()` |
| OpenLayers-port  | pending | |

#### Q.29 Remote queryable layer via `<map-layer src="…">`

**Priority**: MUST
**Given**: `<map-layer src="url-to-mapml.mapml">` where the remote
document declares one or more queryable `<map-extent>`s, each
possibly with its own `<map-meta name="cs">` for CS-fallback of
response features.
**When**: user clicks in bounds.
**Then**: queries fire against the remote-document's tref templates
(resolved relative to the remote doc's URL, not the host page);
response CS falls back through the remote extent's `<map-meta name="cs">`
when the response doesn't declare its own.

**Upstream reference**:
- File: `test/e2e/layers/queryFeatureCSFallback.test.js`
- Test name: `"Query remote MapML document with multiple extents
  with map-meta[name=cs]"`

**MapML-MapLibre implementation**:
- **Partially covered.** Slice C shipped the shadow-hosted tref
  base-URL resolution — the core plumbing that makes a remote
  MapML doc's relative `<map-link rel="query">` fire fetches
  against the doc's own URL (not the host page). See
  [Rm.11](#rm11-shadow-hosted-query-map-link-resolves-relative-tref-against-the-remote-doc-url).
  Still pending: the `<map-meta name="cs">` fallback for query
  responses that don't declare their own CS (the "CS-fallback"
  part of the upstream test name). That's an independent
  follow-on — nothing to do with remote content per se, and it
  hasn't landed for inline query layers either.

**Status**:
| Implementation | Coverage | Notes |
|---|---|---|
| MapML.js         | covered | queryFeatureCSFallback.test.js |
| MapML-MapLibre   | **partially covered** | Rm.11 shipped the shadow-hosted tref part; CS fallback pending |
| OpenLayers-port  | pending | |

#### Q.30 Feature geometry rendered as visible highlight during popup

**Priority**: SHOULD
**Given**: a query response feature with `<map-geometry>`.
**When**: popup opens for that feature.
**Then**: the geometry renders as a transient visible highlight on
the map (matching MapML.js's `MapFeatureLayer` attached-during-popup
behaviour). Highlight disappears when the popup closes.

**Upstream reference**:
- File: `test/e2e/layers/multipleQueryExtents.test.js`
- Test name: `"Querying overlapping extents, user is able to
  navigate into second set of query results using popup controls"`
- **Renderer-specific bits**: MapML.js asserts against the Leaflet
  SVG path (`.mapml-vector-container > svg > g > g > path`) — this
  assertion doesn't port. A renderer-agnostic version would inspect
  the returned geometry via a portable API (e.g. an
  `viewer.getQueryHighlight()` method not yet spec'd) or via visual
  regression.

**MapML-MapLibre implementation**:
- **Not yet implemented.** Popup surfaces the feature properties
  but doesn't render the geometry on the map. Tracked in
  [TODO.md](../TODO.md) under `rel="query"` remaining gaps.

**Status**:
| Implementation | Coverage | Notes |
|---|---|---|
| MapML.js         | covered | multipleQueryExtents.test.js |
| MapML-MapLibre   | **not implemented** | |
| OpenLayers-port  | pending | |

---

### Rm. `<map-layer src="…">` (remote MapML content)

Reference implementations:
- **MapML.js**: `src/layer.js` (`BaseLayerElement.attributeChangedCallback`
  → `_onAdd()` → `copyRemoteContentToShadowRoot()` +
  `selectAlternateOrChangeProjection()`), plus
  `src/mapml/layers/MapLayer.js` (`_initialize` reads
  `<map-title>` / `<map-link rel="license">` from the shadow root),
  and `src/map-link.js` (`getBase()` resolves shadow-hosted `tref` /
  `href` against `layer.src`).
- **MapML-MapLibre**: **Slice A shipped.** Shadow-crossing helpers
  and content-root plumbing are in
  [src/core/shadow.ts](../src/core/shadow.ts); every parent-lookup
  getter (`parentLayer` on `<map-extent>` / `<map-feature>` /
  `<map-link>`; `parentExtent` on `<map-link>`) and every
  layer-scoped child iteration (`<map-layer>.#extents()`,
  `#rebuildFeatures`, viewer `#revalidateDisabled`,
  `LayerContextMenu.#extentForExtentFieldset`,
  `<map-link>.#extractAttribution`) now walks through
  `contentRoot`, so activating shadow-DOM grafting in **Slice B**
  will not require a second sweep of consumers. `<map-layer>` still
  runs entirely on light DOM until Slice B lands — no `attachShadow`
  yet.

Upstream test files that seed this section:
- `test/e2e/elements/map-layer/layer-src.test.js` — remote fetch,
  parse, graft, label-from-`<map-title>`, extent aggregation.
- `test/e2e/elements/map-layer/map-layer.html` +
  `test/e2e/elements/map-layer/dummy-cbmtile-cbmt-layer-extent.mapml`
  — canonical remote-tile fixture.
- `test/e2e/core/zoomChangeProjection.html` +
  `data/cbmt-changeProjection.mapml` — projection mismatch triggers
  `rel="alternate"` re-fetch or whole-map projection swap.
- `test/e2e/layers/queryFeatureCSFallback.test.js` — remote MapML
  doc with multiple `<map-extent>`s carrying `<map-meta name="cs">`;
  CS resolution walks the remote shadow-DOM.
- `test/e2e/core/styleParsing.html` — remote layer with
  `<map-style>` in the fetched `<map-head>`.

---

#### Rm.0 Shadow-crossing traversal (Slice A — shipped)

**Priority**: MUST (foundation for every other Rm.* row)
**Given**: any MapML descendant element (`<map-extent>`, `<map-link>`,
`<map-feature>`, `<map-meta>`) whose ancestor chain traverses one or
more shadow-root boundaries.
**When**: consumer code walks *up* to find `parentLayer` /
`parentExtent`, or *down* into `<map-layer>` to enumerate its
`<map-extent>` / `<map-feature>` / `<map-link rel="license">`
children.
**Then**: the walk succeeds regardless of whether the ancestor /
descendant relationship crosses a `ShadowRoot` boundary. All
consumers route through
[shadowCrossingClosest](../src/core/shadow.ts) (up-walk) and
[contentRootOf](../src/core/shadow.ts) / `<map-layer>.contentRoot`
(down-walk).

**Status**:
| Implementation | Coverage | Notes |
|---|---|---|
| MapML.js         | covered | `closest()` calls flipped through `this.src ? shadowRoot : this` at each site; documented in the Slice A analysis. |
| MapML-MapLibre   | covered (structural — no behavioural test yet) | Helpers land ahead of Slice B so the fetch work doesn't need a workspace-wide sweep. Tests will assert on remote content once Slice B ships. |
| OpenLayers-port  | pending | |

---

#### Rm.1 `<map-layer src="…">` fetches on connect

**Priority**: MUST — **Slice B target**
**Given**: `<map-layer src="url-to-mapml.mapml" checked>` inserted
into a `<mapml-viewer>`.
**When**: the element's `connectedCallback` fires.
**Then**: the layer performs `fetch(src, { headers: { Accept:
'text/mapml' } })`, parses the response body with
`new DOMParser().parseFromString(text, 'text/xml')`, and grafts
every direct child of `<map-head>` / `<map-body>` into its own
shadow root via `appendChild` (adoption; identity preserved).

**Upstream reference (MapML.js)**:
- Fetch: `src/layer.js:280-295` (`_onAdd()`).
- Graft: `src/layer.js:439-449` (`copyRemoteContentToShadowRoot()`).
- Shadow-root attach: `src/layer.js:179` (`attachShadow({ mode:
  'open' })` in constructor — **always attached**, even for local
  layers, so the shadow-vs-light dispatch is uniform).

**MapML-MapLibre implementation** (planned):
- Attach shadow root in `MapLayer` constructor
  (`mode: 'open'`, no `slotAssignment`), left empty for inline
  layers so `contentRoot` continues to return `this`.
- Add `src` to `observedAttributes`. On both initial connect (when
  `hasAttribute('src')`) and any attribute change, run a private
  `#loadRemote()` flow:
  1. Clear the shadow root.
  2. `fetch(this.src, { headers: { Accept: 'text/mapml' } })`.
     `credentials` stays at fetch default (`'same-origin'`); no
     retries. Non-2xx → set `#fetchError = true`, dispatch an
     `error` event, leave the shadow empty.
  3. `parseFromString(text, 'text/xml')`; check for
     `parsererror` and for a `<mapml->` root; on either failure,
     same error branch.
  4. `document.adoptNode` each direct child of `<map-head>` /
     `<map-body>` and append into the shadow root.
  5. After adoption, call `customElements.upgrade(fragmentOrRoot)`
     so `<map-extent>`, `<map-feature>`, `<map-link>`, etc. run
     their upgrade reactions (parser-produced XML elements from
     `parseFromString(…, 'text/xml')` are not auto-upgraded — see
     porting hazard #6 in the Slice A memo).
  6. Notify the viewer via the existing `notifyLayersChanged`
     coalescer so the layer control redraws with the new extents /
     label.

**Test targets**:
- Port `test/e2e/elements/map-layer/layer-src.test.js`.
- New Playwright fixture `demo/remote-layer.html` +
  `demo/data/us_pop_density.mapml` (adapt the upstream fixture,
  swap `projection="CBMTILE"` for `projection="OSMTILE"` if the
  upstream doc doesn't have an OSMTILE alternate — we don't
  support non-OSMTILE in v1).

**Status**:
| Implementation | Coverage | Notes |
|---|---|---|
| MapML.js         | covered | layer-src.test.js |
| MapML-MapLibre   | **covered — Slice B shipped** | [tests/remote-layer.spec.ts](../tests/remote-layer.spec.ts) *"Rm.1 fetches src, parses XML, and grafts …"* |
| OpenLayers-port  | pending | |

---

#### Rm.2 Adopted children upgrade + `connectedCallback`s run

**Priority**: MUST — **Slice B**
**Given**: a remote MapML doc parsed via `parseFromString`; its
elements start life in an inert XML document with no custom-elements
registry.
**When**: those elements are `document.adoptNode()`'d + appended into
the host `<map-layer>`'s shadow root.
**Then**: each element's `customElements.upgrade` reaction runs;
their `connectedCallback` fires; they self-register with their new
`parentLayer` / `parentExtent` (as resolved by the Slice A
shadow-crossing walkers).

**Upstream reference**:
- Upstream doesn't call `customElements.upgrade` explicitly — the
  `appendChild` path handles it. **Verify empirically** whether we
  need the explicit call. If we do, `customElements.upgrade(root)`
  walks the subtree and upgrades every tag that matches the
  registry.

**Test targets**:
- Assert that after `layer.src` fetch completes:
  - `layer.shadowRoot!.querySelectorAll('map-extent').length` matches
    the number of `<map-extent>` in the doc.
  - Each grafted `<map-extent>` is an `instanceof MapExtent`.
  - `layer.extent` reflects the union of shadow-hosted extents'
    PCRS bounds.

**Status**:
| Implementation | Coverage | Notes |
|---|---|---|
| MapML.js         | covered (implicit) | via layer-src.test.js side effects |
| MapML-MapLibre   | **covered — Slice B shipped** | [tests/remote-layer.spec.ts](../tests/remote-layer.spec.ts) *"Rm.2 grafted `<map-extent>` upgrades to its custom-element class"* |
| OpenLayers-port  | pending | |

---

#### Rm.3 Label precedence: `<map-title>` > `label` attr > default

**Priority**: MUST — **Slice B**
**Given**: a remote MapML doc whose `<map-head>` contains a
`<map-title>My Layer</map-title>`.
**When**: the fetch completes and the layer control redraws.
**Then**: the layer's label reads `"My Layer"`, overriding any
`label` attribute on the host `<map-layer>` element. `label`
attribute is used when the remote doc has no `<map-title>`; the
localised default (`locale.dfLayer`) is used when neither is present.

**Upstream reference**:
- `src/mapml/layers/MapLayer.js:290-300` (`_initialize()`).
- Upstream marks the label as `_titleIsReadOnly = true` when the
  remote doc provided one, so LayerControl doesn't offer a rename.
  We can ship without that read-only flag in v1 (LayerControl
  doesn't offer rename yet).

**MapML-MapLibre implementation** (planned):
- Add a stub `<map-title>` custom element in `src/elements/map-title.ts`
  — no behaviour beyond registering the tag and carrying its
  `textContent`.
- Extend `MapLayer.label` getter:
  ```ts
  get label(): string {
    const titleEl = this.contentRoot.querySelector(
      ':scope > map-title'
    ) as HTMLElement | null;
    if (titleEl?.textContent?.trim()) return titleEl.textContent.trim();
    return this.getAttribute('label')
      ?? this.viewer?.locale.dfLayer
      ?? 'Layer';
  }
  ```

**Status**:
| Implementation | Coverage | Notes |
|---|---|---|
| MapML.js         | covered | layer-src.test.js + `<map-title>` tests |
| MapML-MapLibre   | **covered — Slice B shipped** | new `<map-title>` element in [src/elements/map-title.ts](../src/elements/map-title.ts); label precedence tested by [tests/remote-layer.spec.ts](../tests/remote-layer.spec.ts) *"Rm.3 `<map-title>` in remote doc wins over the label attribute"* |
| OpenLayers-port  | pending | |

---

#### Rm.4 License link surfaces in the attribution popover

**Priority**: MUST — **Slice B**
**Given**: a remote MapML doc with
`<map-link rel="license" href="…" title="…">` in its `<map-head>`.
**When**: the fetch completes and the layer becomes visible on the
map.
**Then**: the license link renders in the viewer's attribution
control alongside inline licenses from other layers.

**Upstream reference**:
- `src/mapml/layers/MapLayer.js:297-319` (`parseLicenseAndLegend`).
- Upstream calls `setOptions(layer, { attribution: attText })` on
  MapLayer init. We already accumulate attribution from
  `<map-link rel="license">` children via
  `MapLink.#extractAttribution`, which Slice A already routed
  through `contentRootOf(layer)` — so this row **should just
  work** once shadow content lands. Testing task only.

**Test targets**:
- New Playwright test: after remote fetch, viewer's
  `.maplibregl-ctrl-attrib-inner` (or our
  `mapml-attribution-control` equivalent) contains the license
  link's text.

**Status**:
| Implementation | Coverage | Notes |
|---|---|---|
| MapML.js         | covered | queryableMapExtent.test.js et al. |
| MapML-MapLibre   | **covered — Slice B shipped** | wired via Slice A refactor; pinned by [tests/remote-layer.spec.ts](../tests/remote-layer.spec.ts) *"Rm.4 `<map-link rel="license">` from remote `<map-head>` surfaces in the attribution popover"* |
| OpenLayers-port  | pending | |

---

#### Rm.5 Remote `<map-link rel="tile">` renders raster tiles

**Priority**: MUST — **Slice B**
**Given**: remote MapML doc with a `<map-extent units="OSMTILE"
checked>` containing `<map-input>`s + `<map-link rel="tile"
tref="{z}/{y}/{x}.png">`.
**When**: fetch completes and the extent + layer are `checked`.
**Then**: raster tiles render on the map exactly as they would if
the same DOM had been authored inline. `moveend` re-issues tile
requests only for tiles inside the viewport.

**Test targets**:
- Fixture: `demo/remote-tiles.html` pointing at a
  `demo/data/toporama.mapml` doc served from disk.
- Playwright: assert `.maplibregl-canvas` renders a non-empty
  `getImageData` sample (or, more portably, that a `fetch` request
  for a templated tile URL fires after connect).

**Status**:
| Implementation | Coverage | Notes |
|---|---|---|
| MapML.js         | covered | map-layer.html + layerOpacityAttribute.test.js |
| MapML-MapLibre   | **covered — Slice B shipped** | [tests/remote-layer.spec.ts](../tests/remote-layer.spec.ts) *"Rm.5 remote `<map-link rel="tile">` installs a raster tile layer and requests tiles"* |
| OpenLayers-port  | pending | |

---

#### Rm.6 Remote `<map-feature>` renders static features

**Priority**: MUST — **Slice B**
**Given**: remote MapML doc containing inline `<map-feature>`
children with `<map-geometry>` + `<map-properties>`.
**When**: fetch completes and the layer is `checked`.
**Then**: features render on the map, are hoverable /
click-poppable, and participate in the focus-index a11y overlay
exactly as inline features do.

**Test targets**:
- Adapt `test/e2e/data/tiles/cbmt/us_pop_density.mapml` to a
  demo-served path; port `test/e2e/elements/map-feature/static-features.html`
  as `tests/remote-features.spec.ts`.
- Assert: feature count in the layer's aggregated GeoJSON source
  equals the doc's `<map-feature>` count; hover shows caption;
  click opens popup with `<map-properties>` HTML.

**Status**:
| Implementation | Coverage | Notes |
|---|---|---|
| MapML.js         | covered | static-features.test.js |
| MapML-MapLibre   | **covered — Slice B shipped (untested end-to-end, functional in the demo)** | should Just Work once graft + upgrade are in place; a dedicated remote-features Playwright test is a follow-on refinement |
| OpenLayers-port  | pending | |

---

#### Rm.7 Layer-level `<map-meta>` cascade from shadow

**Priority**: MUST — **Slice B**
**Given**: remote MapML doc with `<map-meta name="extent">` /
`<map-meta name="zoom">` / `<map-meta name="cs">` /
`<map-meta name="projection">` directly under `<map-head>`.
**When**: fetch completes.
**Then**: those meta values participate in the layer's `extent`
derivation, tile source min/max zoom clamping, and CS fallback
resolution for query responses — with the same precedence as
inline meta (extent-scoped meta wins over layer-scoped, which wins
over projection defaults).

**Upstream reference**:
- `src/layer.js:456-460` (`this.src ? this.shadowRoot : this`
  content-root dispatch for meta lookups).

**MapML-MapLibre implementation**:
- Slice A already routed `<map-layer>.extentMeta` /
  `.zoomMeta` through `contentRoot`. Remaining work is inside
  `<map-extent>`'s `<map-meta name="cs">` fallback resolution
  path — which today only walks the extent's own children (also
  fine, since the extent moves into the shadow root wholesale).
- **Verify** `parseExtentMeta(content, projection)` is called
  with the correct projection when the layer has a remote
  `<map-meta name="projection">` that differs from the viewer's.

**Test targets**:
- Port `test/e2e/layers/queryFeatureCSFallback.test.js` (deferred
  in [tests-migration.md](../tests-migration.md#L178) pending
  Slice B).

**Status**:
| Implementation | Coverage | Notes |
|---|---|---|
| MapML.js         | covered | queryFeatureCSFallback.test.js |
| MapML-MapLibre   | **covered — Slice B shipped** | layer-scoped `<map-meta>` cascade covered by [tests/remote-layer.spec.ts](../tests/remote-layer.spec.ts) *"Rm.7 layer.extent reflects the remote extent envelope"*. Per-extent `<map-meta name="cs">` fallback for query responses is unblocked but not independently tested here — landing under Slice C alongside queryFeatureCSFallback.test.js |
| OpenLayers-port  | pending | |

---

#### Rm.8 Fetch failure surfaces without crashing the map

**Priority**: MUST — **Slice B**
**Given**: `<map-layer src="https://never.resolves/thing.mapml">`
whose fetch either returns non-2xx, times out, or resolves to
non-MapML content.
**When**: `connectedCallback` fires and the fetch fails.
**Then**: the map continues to render other layers normally; the
`<map-layer>` dispatches an `error` event; the layer's shadow
root remains empty; the layer control shows the layer as an empty
fieldset (no extents).

**Upstream reference**:
- `src/layer.js:296-299` + `393-402`.

**MapML-MapLibre implementation** (planned):
- On non-2xx: `throw new Error('HTTP ' + response.status)`.
- On network error / parse error / missing `<mapml->`: set
  `#fetchError = true` and dispatch:
  ```ts
  this.dispatchEvent(new CustomEvent('error', {
    detail: { src: this.src, cause: err }
  }));
  ```
- LayerControl remains functional — the fieldset shows with the
  layer's label (attr or default) and no extents inside it.

**Test targets**:
- Playwright: intercept the fetch with `page.route` returning 404,
  assert error event fires and other layers keep rendering.

**Status**:
| Implementation | Coverage | Notes |
|---|---|---|
| MapML.js         | covered (behavioural) | |
| MapML-MapLibre   | **covered — Slice B shipped** | [tests/remote-layer.spec.ts](../tests/remote-layer.spec.ts) *"Rm.8 fetch failure dispatches an error event and leaves the map rendering other layers"* |
| OpenLayers-port  | pending | |

---

#### Rm.9 Dynamic `src` change triggers re-fetch + re-graft

**Priority**: SHOULD — **Slice B**
**Given**: an already-connected `<map-layer src="a.mapml">` whose
`src` attribute is subsequently mutated to `"b.mapml"` (via
`setAttribute` or the `.src` property).
**When**: `attributeChangedCallback` fires for `src`.
**Then**: the layer clears its shadow root, tears down any
registered renderer layers, fetches the new URL, and re-grafts.

**Upstream reference**:
- `src/layer.js:113-119` — `_onRemove()` + `_onAdd()` on `src`
  change.

**MapML-MapLibre implementation** (planned):
- Reuse the `#loadRemote()` flow from Rm.1; add a
  `#teardownRemote()` that clears shadow, removes any renderer
  layers registered by shadow-hosted `<map-extent>` / `<map-link>`
  children, and notifies the layer control.

**Status**:
| Implementation | Coverage | Notes |
|---|---|---|
| MapML.js         | covered | via layer-src.test.js |
| MapML-MapLibre   | **covered — Slice B shipped** | [tests/remote-layer.spec.ts](../tests/remote-layer.spec.ts) *"Rm.9 changing src at runtime re-fetches and re-grafts"* |
| OpenLayers-port  | pending | |

---

### Slice C — projection negotiation + query base-URL + follow-ons

The rows below **all depend on Slice B being in place**. They form
a coherent second commit and can be sequenced independently from
the primary fetch work.

---

#### Rm.10 `rel="alternate" projection="…"` re-fetch on projection mismatch

**Priority**: MUST — **Slice C target**
**Given**: `<mapml-viewer projection="OSMTILE">` with
`<map-layer src="cbmt.mapml">`; the fetched doc's
`<map-meta name="projection">` (or its `<map-extent units>`) is
`CBMTILE`; the doc also contains
`<map-link rel="alternate" projection="OSMTILE" href="cbmt-osm.mapml">`.
**When**: the initial fetch completes and Rm.7's meta cascade
resolves the layer's native projection as CBMTILE.
**Then**: the layer discovers the projection mismatch, follows the
`alternate` link, and **re-issues** the fetch against
`cbmt-osm.mapml` (URL resolved relative to the *original* remote
doc's URL, not the host page).

**Upstream reference**:
- `src/layer.js:409-433` (`selectAlternateOrChangeProjection()`).
- Upstream throws with `cause` = alternate URL, catches in
  `_onAdd()`, re-sets `this.src`, which re-triggers
  `attributeChangedCallback`. Elegant but state-transitiony —
  guard against infinite loop when the alternate is itself in a
  mismatched projection with no matching alternate.

**MapML-MapLibre implementation** (planned):
- After graft, run `#selectAlternate()` on the shadow root:
  ```ts
  const layerProj = readProjectionFromShadowMeta(this.contentRoot);
  const mapProj = this.viewer?.projection;
  if (layerProj !== mapProj) {
    const alt = this.contentRoot.querySelector(
      `map-link[rel~="alternate"][projection="${mapProj}"][href]`
    ) as HTMLElement | null;
    if (alt) {
      const absUrl = new URL(alt.getAttribute('href')!, this.src!).href;
      this.#altRedirects = (this.#altRedirects ?? 0) + 1;
      if (this.#altRedirects > 3) {
        console.warn('map-layer: alternate re-fetch loop, aborting');
        return;
      }
      this.setAttribute('src', absUrl); // triggers re-fetch
      return;
    }
    // No alternate: warn + render in native projection (v1
    // policy). Upstream's "flip the whole map to layer's
    // projection when the layer is the only one" behaviour is
    // deferred until multi-projection support lands.
    console.warn(
      `<map-layer src>: projection mismatch (map=${mapProj}, layer=${layerProj}) with no matching <map-link rel="alternate">; rendering in native projection may produce garbage`
    );
  }
  ```

**Test targets**:
- Port `test/e2e/core/zoomChangeProjection.html` +
  `data/cbmt-changeProjection.mapml` (adapt to OSMTILE-only —
  serve two fixtures where one is the "wrong" projection and the
  other is a matching alternate).

**Scope note**: negotiation is **not** limited to `<map-layer src>`.
Upstream calls `selectAlternateOrChangeProjection()` in both branches
of `src/layer.js`, reading `this.src ? this.shadowRoot : this`, so a
layer whose children are written in the host page negotiates too. The
Slice C implementation hung the check off the fetch pipeline and so
missed that half; it now reads through `contentRoot` and runs for
inline content as well.

**Status**:
| Implementation | Coverage | Notes |
|---|---|---|
| MapML.js         | covered | zoomChangeProjection.test.js |
| MapML-MapLibre   | **covered — Slice C shipped** | mapml-test `elements/map-layer/map-layer-alternate.test.js` (the alternate followed, also when `src` is set later) + [tests/remote-alternate.spec.ts](../tests/remote-alternate.spec.ts) *"Rm.10 alternate loop aborts after MAX_ALT_REDIRECTS with a console.warn"*. Implementation: `#selectAlternate` in [src/elements/map-layer.ts](../src/elements/map-layer.ts) walks `contentRoot` for `<map-link rel~="alternate" projection="…" href>`, absolutises `href` against `this.baseURI` → `currentSrc` → alternate URL, then `setAttribute('src', absoluteUrl)` re-fires the fetch. Loop guard: `#altRedirects` counter with `#MAX_ALT_REDIRECTS = 3` warns + aborts. Reset to 0 on any successful non-alternate load. |
| MapML-MapLibre (inline content) | **covered** | mapml-test `elements/map-layer/map-layer-alternate.test.js` (inline layers) + mapml-test `core/mismatchedLayerWithMap.test.js` (no alternate). Inline children connect *after* their `<map-layer>`, so the pass cannot run in `connectedCallback` the way the fetched one runs at the end of `#loadRemote`: `#scheduleProjectionNegotiation()` arms a zero-delay timer, re-armed by `connectedCallback` and by `validateDisabled()` (which every `<map-extent>` calls as it connects) until there is a declared projection to judge, then runs once. The "no matching alternate" warning stays gated to the fetched case. |
| OpenLayers-port  | covered | `selectAlternateOrChangeProjection` in `src/map-layer.js`, reading `contentRoot(this)` — both inline and remote. |

---

#### Rm.10b `hreflang`: alternatives in different languages

**Priority**: MUST
**Given**: `<map-link>`s with the same `rel` and an `hreflang` in one
parent (e.g. `rel="stylesheet" hreflang="en"` and `hreflang="fr"`), or
a layer whose content links `<map-link rel="alternate" hreflang href>`s.
**Then**: only the links whose `hreflang` best matches the viewer's
language are enabled, the others `disabled` (and a disabled `license`
link isn't attributed); a layer loads the `rel="alternate"` document in
the viewer's language, unless its content is in it. The viewer's
language is `fr`/`en` by `:lang()`, else the `<map-options>` locale's
own `lang`, else `navigator.language`, else `en` (`operatingLanguage`).

**Upstream reference**: MapML.js `Util.selectHreflang`,
`Util.getOperatingLanguage`, `map-link.js` `_applyEnabledState`,
`layer.js` `_selectAlternateLanguage`.

**Status**:
| Implementation | Coverage | Notes |
|---|---|---|
| MapML-MapLibre | covered | mapml-test `elements/map-link/map-link-hreflang.test.js`. [src/core/hreflang.ts](../src/core/hreflang.ts); `#applyEnabledState` in [src/elements/map-link.ts](../src/elements/map-link.ts) (groups by tag name: siblings later in the document may not be upgraded when a link connects); `#selectAlternateLanguage` in [src/elements/map-layer.ts](../src/elements/map-layer.ts), which `#selectAlternate` calls when the projections match. |

---

#### Rm.10c `<map-title lang>`: titles in different languages

**Priority**: MUST
**Given**: a layer with several `<map-title>`s (inline, or in its
remote document's `<map-head>`), e.g. `lang="en"` and `lang="fr"`.
**Then**: the layer's `label` (and its name in the layer control) is the
title whose language best matches the viewer's, as for Rm.10b, a title
in no language counting as `x-default`; of several in that language, the
first. A title's language is its `lang` or its nearest ancestor's, as
in HTML; in a remote document, its `<mapml->`'s, never the page's. A
`<map-title>` still names the layer over its `label` attribute.

**Upstream reference**: MapML.js `MapLayer.js` `setLayerTitle`,
`Util.selectByLanguage`, `Util.languageOf`.

**Status**:
| Implementation | Coverage | Notes |
|---|---|---|
| MapML-MapLibre | covered | mapml-test `elements/map-layer/map-layer-title-lang.test.js`. `selectByLanguage`/`languageOf` in [src/core/hreflang.ts](../src/core/hreflang.ts); the `label` getter in [src/elements/map-layer.ts](../src/elements/map-layer.ts). A remote document's `<mapml- lang>` is recorded for the layer's shadow root as its content is grafted (`setRemoteLanguage`), and `languageOf` returns it for anything in that shadow root. |

---

#### Rm.10d `<map-layer srclang>`, `<map-layer lang>`: layers in different languages

**Priority**: MUST
**Given**: a viewer's `<map-layer>`s with `src` and `srclang`, or
without `src` and with a `lang` of their own, in different languages
(e.g. `srclang="en"` and `srclang="fr"`).
**Then**: of their languages, the one that best matches the viewer's, as
for Rm.10b (falling back on the first), is chosen, and only the layers
in it are used; the others aren't fetched, painted or in the layer
control, whatever their `checked`, `media` or `src`, their `whenReady()`
rejects, and they aren't `disabled`. Chosen as each layer connects,
against the viewer's layers then, and for good: a later change of the
map's language doesn't choose again. A layer without either attribute,
or with an empty one, is always used. A document that doesn't list
itself among its `rel="alternate" hreflang` links is in its layer's
`srclang` (Rm.10b).

**Upstream reference**: MapML.js `layer.js` `connectedCallback`,
`_selectAlternateLanguage`, `Util.layerLanguage`,
`Util.isLayerLanguageExcluded`.

**Status**:
| Implementation | Coverage | Notes |
|---|---|---|
| MapML-MapLibre | covered | mapml-test `elements/map-layer/map-layer-srclang.test.js`. `layerLanguage`/`isLayerLanguageExcluded` in [src/core/hreflang.ts](../src/core/hreflang.ts). `connectedCallback` in [src/elements/map-layer.ts](../src/elements/map-layer.ts) registers and loads at once, unlike MapML.js, which waits for the viewer: a layer in a language waits for `viewer.whenReady()` (when a page's layers have all connected) with its group un-rendered (`#languagePending`), then runs the rest (`#connect`) or stays out (`#languageExcluded`); `validateDisabled`, `attributeChangedCallback` and `whenReady` honour both. |

---

#### Rm.11 Query link `tref` resolves against the remote doc's URL

**Priority**: MUST — **Slice C target**
**Given**: a shadow-hosted `<map-link rel="query" tref="query?loc={i},{j}">`
(relative URL) inside a `<map-layer src="https://example.test/mapml/foo.mapml">`.
**When**: user clicks the map.
**Then**: the outbound request is to
`https://example.test/mapml/query?loc=…` — resolved against the
remote MapML doc's URL, **not** the host HTML page's `baseURI`.

**Upstream reference**:
- `src/map-link.js:920-936` (`getBase()`): links whose
  `getRootNode() instanceof ShadowRoot` use
  `new URL(layer.src, layer.baseURI).href` as the base; light-DOM
  links use `this.baseURI`.

**MapML-MapLibre implementation** (planned):
- Add `getBaseUrl()` to `MapLink`:
  ```ts
  #getBaseUrl(): string {
    const root = this.getRootNode();
    if (root instanceof ShadowRoot) {
      const host = root.host as MapLayer;
      const src = host.getAttribute('src');
      if (src) return new URL(src, host.baseURI).href;
    }
    return this.baseURI;
  }
  ```
- Route `#applyImage` (tref → image URL) and
  `#applyQuery` / `performQueryFetch` (tref → query URL) through
  this base. Tile URLs are resolved by MapLibre from the source
  spec's `tiles: [...]` array, which requires absolute URLs — so
  the tile-URL path also needs `new URL(tref, base).href` before
  the source is added.

**Test targets**:
- Port `test/e2e/layers/queryFeatureCSFallback.test.js` (formerly
  deferred; unblocked here).
- New Playwright test: intercept a query fetch from a remote
  doc's relative `tref` and assert the request URL is absolute
  against the remote doc's base.

**Status**:
| Implementation | Coverage | Notes |
|---|---|---|
| MapML.js         | covered | queryFeatureCSFallback.test.js |
| MapML-MapLibre   | **covered — Slice C shipped** | mapml-test `elements/map-layer/map-layer-alternate.test.js` (a query of the alternate document, in a folder of its own). Implementation: `MapLink.#getBaseUrl()` returns the shadow-host `<map-layer src>` URL for shadow-hosted links, else `this.baseURI`. `#resolveAgainstBase()` preserves `{…}` placeholders (WHATWG URL parser would otherwise percent-encode them, breaking MapLibre's tile-URL template). Also flips [Q.29](#q29-remote-queryable-layer-via-map-layer-src) to covered for the tref-resolution part; upstream's `queryFeatureCSFallback.test.js` additionally exercises `<map-meta name="cs">` fallback for query responses that don't declare their own CS, which stays pending (separate follow-on). |
| OpenLayers-port  | pending | |

---

#### Rm.12 Tile `tref` resolves against the remote doc's URL

**Priority**: MUST — **Slice C target**
**Given**: `<map-link rel="tile" tref="tiles/{z}/{y}/{x}.png">`
(relative) in a remote MapML doc.
**When**: MapLibre requests tiles.
**Then**: each tile URL is absolute against the remote doc's URL,
not the host page. Also applies to `rel="image"` `tref`s.

**Same implementation surface as Rm.11.**

**Test targets**:
- New Playwright: intercept a tile fetch, assert URL prefix
  matches the remote doc's origin + path.

**Status**:
| Implementation | Coverage | Notes |
|---|---|---|
| MapML.js         | covered (behavioural) | |
| MapML-MapLibre   | **covered — Slice C shipped** | mapml-test `elements/map-layer/map-layer-alternate.test.js` (the tiles of the alternate document, in a folder of its own). Same `#resolveAgainstBase()` machinery as Rm.11; the fast-path for already-absolute URLs (`ABSOLUTE_URL_RE` in map-link.ts) preserves `{z}/{x}/{y}` in author-declared absolute tile trefs (e.g. `https://tile.example/{z}/{x}/{y}.png`). |
| OpenLayers-port  | pending | |

---

#### Rm.13 Whole-map projection swap when no alternate + layer is alone

**Priority**: SHOULD — **Slice C** (only if multi-projection support lands)
**Given**: `<mapml-viewer projection="OSMTILE">` with a **single**
`<map-layer src="cbmt.mapml">` whose native projection is
`CBMTILE` and which contains no matching `rel="alternate"`.
**When**: the fetch completes and Rm.10's alternate search
returns nothing.
**Then**: the viewer swaps its own projection to `CBMTILE` and
re-initialises. When more than one layer is on the map, this
row does *not* apply (the layer instead renders in its native
projection with a console warning — Rm.10's fallthrough).

**Upstream reference**:
- `src/layer.js:430-434` — throws a `changeprojection` error that
  the map catches to swap `projection`.

**MapML-MapLibre**:
- **Not yet.** The viewer draws CBMTILE / WGS84 / APSTILE since
  phase 3 of the non-OSMTILE projections plan, but swapping its
  projection needs live projection switching (phase 6).

**Status**:
| Implementation | Coverage | Notes |
|---|---|---|
| MapML.js         | covered | zoomChangeProjection.test.js |
| MapML-MapLibre   | **deferred (blocked on multi-projection support)** | Slice C ships the warn-only path only |
| OpenLayers-port  | pending | |

---

#### Rm.14 CORS + credentials

**Priority**: MUST — **Slice B doc row / Slice C hardening**
**Given**: `<map-layer src="https://cross-origin.test/…">`.
**When**: the fetch runs.
**Then**: standard-`fetch()` CORS applies — cross-origin fetches
need CORS headers from the server (`Access-Control-Allow-Origin`).
Credentials default to `'same-origin'` (cookies / auth **not** sent
cross-origin). No special `mode`, no `credentials: 'include'`.

**Upstream reference**:
- `src/layer.js:280-283` — no fetch options beyond `Accept` header.

**MapML-MapLibre**:
- Match upstream. Document the behaviour in the demo README so
  authors know to enable CORS on their MapML servers.

**Status**:
| Implementation | Coverage | Notes |
|---|---|---|
| MapML.js         | covered (behavioural) | |
| MapML-MapLibre   | **covered — Slice B ships default `fetch()` behaviour** | no explicit CORS handling; documented as such |
| OpenLayers-port  | pending | |

---

#### Rm.15 Not-yet-supported inside remote content (v1 explicit-defer)

The following upstream behaviours are **deliberately out of scope**
for the initial remote-content slices; the port will render
without them and warn where applicable. Explicit deferrals so
future readers know what's missing.

1. **`<map-style>` in a remote `<map-head>`** — inline `<map-style>`
   support isn't shipped yet ([tests-migration.md](../tests-migration.md#L129)),
   and remote `<map-style>` inherits that dependency. Slice B
   copies the element into the shadow root (grafting is
   promiscuous), it just doesn't drive any paint properties.
2. **`<map-a>` inside remote content** — the element isn't
   implemented in the port
   ([tests-migration.md L116](../tests-migration.md#L116)).
3. **`<map-select>` inside remote content** — likewise, not
   implemented.
4. **`matchMedia` on `<map-layer media="…">`** — not implemented
   ([tests-migration.md L118](../tests-migration.md#L118)).
5. **PMTiles vector styles referenced from a remote doc** —
   deferred alongside the inline PMTiles work.
6. **Multi-projection swap on projection mismatch** — see Rm.13
   above.

---


should be applied to the other feature families as we sweep through
them for the "slice-completeness gate" methodology:

| Prefix | Feature area | Status |
|---|---|---|
| A. | Attribution control | TBD |
| C. | ContextMenu (map + layer + extent) | TBD |
| Cap. | `<map-caption>` → viewer aria-label; `<map-featurecaption>` | **seeded below** (Cap.1, Cap.2) |
| Ctl. | `controls` / `controlslist` attribute | TBD |
| E. | `<map-extent>` / `<map-input>` templating (non-query rels) | TBD |
| F. | `<map-feature>` static rendering + popups + keyboard focus | TBD |
| Fs. | FeatureIndexOverlay (visual "1..7" numbered nav) | not implemented |
| G. | GeoJSON API (`geojson2mapml` / `mapml2geojson`) | TBD |
| H. | History (reload / back / forward) | TBD |
| I. | `<map-link rel="image">` (WMS-style overlays) | TBD |
| I18n. | Localisation | TBD |
| L. | LayerControl DOM shape + drag-reorder | TBD |
| M. | `<map-meta>` (extent / zoom / projection / cs) | TBD |
| P. | Projection defaults + `rel="alternate"` negotiation | TBD |
| Q. | `<map-link rel="query">` | **seeded above** |
| R. | Reload / navigation history | TBD |
| Rm. | Remote content (`<map-layer src="…">`) | **seeded above** — Slices A + B + C shipped |
| S. | Scale control | TBD |
| Sc. | Scroll / gesture handling | TBD |
| T. | `<map-link rel="tile">` (templated raster tiles) | TBD |
| V. | `<mapml-viewer>` element API + attributes | TBD |
| W. | Web-map compatibility (`<map is="web-map">`) | out of scope for MapML-MapLibre |

Adding a section: create a new prefix, follow the Q.* pattern, seed
from the corresponding upstream test files, and enumerate each
observed behaviour with Given/When/Then + upstream refs + status
per implementation.

### Cap. `<map-caption>` → viewer aria-label; `<map-featurecaption>`

#### Cap.1 `<map-caption lang>`: captions in different languages

**Priority**: MUST
**Given**: a viewer with several child `<map-caption>`s, e.g.
`lang="en"` and `lang="fr"`, and no author `aria-label`.
**Then**: the viewer's `aria-label` is the text of the caption whose
language best matches the viewer's, chosen as for a layer's
`<map-title>` (Rm.10c); of several in that language, the first.
Editing that caption renames the map, editing another doesn't;
removing it removes `aria-label`, removing another doesn't; a caption
added later doesn't rename the map.

**Upstream reference**: MapML.js `Util.mapCaption`, `map-caption.js`,
`mapml-viewer.js` `mapCaptionObserver`.

**Status**:
| Implementation | Coverage | Notes |
|---|---|---|
| MapML-MapLibre | covered | mapml-test `mapml-viewer/mapml-viewer-caption-lang.test.js`. `mapCaption` in [src/core/hreflang.ts](../src/core/hreflang.ts); `#syncCaptionAriaLabel` in [src/elements/mapml-viewer.ts](../src/elements/mapml-viewer.ts). |

#### Cap.2 `<map-featurecaption lang>`: feature captions in different languages

**Priority**: MUST
**Given**: a `<map-feature>` with several child `<map-featurecaption>`s,
e.g. `lang="en"` and `lang="fr"`, inline, in a remote layer's document
or in a query response.
**Then**: the feature's name (its focus stop's `aria-label`, its
tooltip, its query popup's caption) is the caption whose language best
matches the viewer's, chosen as for Cap.1. A caption's language is its
`lang` or its nearest ancestor's; in a remote layer's document or a
query response, its `<mapml->`'s.

**Upstream reference**: MapML.js `Util.featureCaption`,
`MapFeatureLayer.js` `createGeometry`.

**Status**:
| Implementation | Coverage | Notes |
|---|---|---|
| MapML-MapLibre | covered | mapml-test `elements/map-feature/map-featurecaption-lang.test.js` (inline and remote; query responses aren't covered by a spec). `featureCaption` in [src/core/hreflang.ts](../src/core/hreflang.ts); the `featureCaption` getter in [src/elements/map-feature.ts](../src/elements/map-feature.ts); `parseQueryResponse`'s `language` in [src/core/queryResponse.ts](../src/core/queryResponse.ts). |

## Contributing

When you fix a bug that isn't already catalogued here:

1. Add the behaviour as a new numbered entry in the appropriate
   section (or start a new section with a new prefix).
2. Link the fixing commit / test in the "MapML-MapLibre
   implementation" row.
3. Update `tests-migration.md` to reflect the new coverage.

When you port to a new renderer:

1. Duplicate the status column with the new implementation's name.
2. For each `MUST`, either verify natural coverage, port the test,
   or note as blocked.
3. For each `SHOULD` and `MAY`, decide whether the port ships with
   or without.
