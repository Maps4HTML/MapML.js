# MapML-OpenLayers — instructions for AI coding models

MapML-OpenLayers is a **port of MapML.js (Leaflet) to OpenLayers**. MapML.js is
the reference implementation; port it faithfully so the two trees diff ~1:1
(mirror file names and structure where they exist). The plan of record is
[.github/prompts/plan-portMapMlJsToOpenLayers.prompt.md](prompts/plan-portMapMlJsToOpenLayers.prompt.md).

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

## Port, don't rewrite (tests included)

- Prefer **porting** MapML.js's existing tests and fixtures over writing new
  ones from scratch. Start from the upstream `test/e2e/**` spec + fixture that
  covers the feature, then translate it to this repo's Playwright + fixture
  conventions — asserting against native OpenLayers state instead of Leaflet
  internals — while keeping the scenario and markup recognizably the same for
  1:1 diffability.
