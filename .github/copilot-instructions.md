# MapML.js: instructions for AI coding agents

This repository holds the implementations of MapML, the Map Markup Language,
as suites of autonomous custom elements, and the test suite they share:

- `packages/mapml-leaflet`: MapML.js on Leaflet, the reference
  implementation.
- `packages/mapml-openlayers`: MapML-OpenLayers, a port of it to OpenLayers
  (its conventions: `.github/instructions/mapml-openlayers*.instructions.md`).
- `packages/mapml-maplibre`: MapML-MapLibre, on MapLibre GL JS (its
  behaviours: `packages/mapml-maplibre/.github/BEHAVIOURS.md`).
- `test/`: the cross-port end-to-end suite, run against all three (and
  gcds-ext-map, a separate repository checked out beside this one).

One `npm ci` at the root installs everything (npm workspaces). Build with
`npm run build` (or `build:leaflet`, `build:openlayers`, `build:maplibre`);
run the suite with `node test/scripts/run.mjs <impl|all> [--no-build|--no-copy]
[-- <playwright args>]` (see `test/README.md`), and each implementation's own
tests with `npm run test:packages`.

For the markup rules of MapML, which are especially important to follow when
_generating_ standalone MapML documents or MapML markup in an HTML document,
see the `.github/skills` folders named `map-something-markup`, where
`map-something` is the custom element's name. They may also help when
designing new markup-driven features.

Before changing tests or implementations, read and follow:

- [test/docs/PLAN.md](../test/docs/PLAN.md): the plan of record for the
  suite. Its decisions (D1–D9) and the per-spec routine are canon.
- [test/docs/CONTRACT.md](../test/docs/CONTRACT.md): what specs may rely on.
  Never assert on renderer internals or renderer-specific DOM.
- [test/PORTING.md](../test/PORTING.md): where things stand. It is generated:
  edit `test/porting.json`, then run `node test/tools/status.mjs`.
- [test/monorepo-plan.md](../test/monorepo-plan.md): the move to this
  repository, and what is left of it.

## Writing specs

- Every Playwright call that loads or reloads a page (`page.goto`,
  `page.reload`, `page.goBack`, `page.goForward`, `page.setContent`) passes
  `{ waitUntil: 'networkidle' }`, adding it where it's missing, so the test
  doesn't race the viewer's layers and tiles loading (a common source of
  flakes). When the test next calls a viewer or layer method
  (`whenLayersReady()`, `whenReady()`, `matchMedia()`, ...), follow the
  navigation with `await page.waitForLoadState('load')`: networkidle doesn't
  wait for `load`, and on a busy machine it can fire while the
  implementation's bundle is still compiling, before its elements are
  defined.

## Commits

Ask before making any commit, in this repository and in every repository of
the workspace (gcds-ext-map, experiments, ...). That includes step 9 of the
per-spec routine in `test/docs/PLAN.md`: prepare the changes and the commit
message, then wait for approval before committing.
