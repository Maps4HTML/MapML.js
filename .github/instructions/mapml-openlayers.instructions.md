---
description: MapML-OpenLayers, the OpenLayers port of MapML.js: porting rules and test fixtures. Read before editing it.
applyTo: 'packages/mapml-openlayers/**'
---

# MapML-OpenLayers — instructions for AI coding models

MapML-OpenLayers is a **port of MapML.js (Leaflet) to OpenLayers**. MapML.js is
the reference implementation (`packages/mapml-leaflet`); port it faithfully so
the two trees diff ~1:1 (mirror file names and structure where they exist).
Its conventions and porting log are in
[mapml-openlayers-conventions.instructions.md](mapml-openlayers-conventions.instructions.md).

For the markup rules of MapML (important when generating or editing MapML in
HTML pages or fixtures), see the `map-*-markup` skills.

## Test fixtures

- **Do NOT use `document.write` in test fixtures.** Author the `<mapml-viewer>`
  and its MapML markup as plain, static HTML inside `<body>`. `/src/index.js` is
  a deferred `type="module"` script, so static custom-element markup is already
  in the DOM when it upgrades — `document.write` buys nothing and hides the
  markup from HTML tooling and the `map-*-markup` skills.
  - If a fixture genuinely must vary at load time (e.g. a `?proj=` query param),
    use a small classic `<script>` placed AFTER the markup (still inside
    `<body>`) that sets attributes on the already-parsed elements; a classic
    in-body script runs before the deferred module upgrades them.
  - HTML is intentionally excluded from Prettier (`.prettierignore`), so
    significant whitespace inside `<map-coordinates>` and similar text content
    is safe in static markup.

## Tests

- A MapML behaviour is tested once, in the cross-port suite (the repository's
  `test/e2e`), for every implementation (`test/docs/PLAN.md`, D1). This
  package's own tests (`packages/mapml-openlayers/test`, with Vitest's in
  `test/unit`) are only for OpenLayers internals, each with a reason in the
  repository's `test/porting.json`.
