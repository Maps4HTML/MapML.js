# Plan: MapML.js as a monorepo of its three implementations

A proposal, not yet started: turn
[Maps4HTML/MapML.js](https://github.com/Maps4HTML/MapML.js) into one
repository holding MapML.js (the Leaflet implementation), MapML-OpenLayers and
MapML-MapLibre, with this repository (mapml-test) as its `test/` folder.
gcds-ext-map stays outside: it is managed separately and only tested here.

## Goal

- One repository, so a feature, its spec and its backports to the other
  implementations land in one pull request, and every result in
  `porting.json` points at one commit instead of four.
- Work on a feature in one implementation's folder, run that
  implementation's own tests (where any are left), then port the feature to
  the others.
- Root npm scripts build all three implementations, and `npm test` at the root
  runs the cross-port suite against all three.
- A release ships today's `dist/` unchanged, plus one folder per
  implementation.

## Evaluation

The technical case is strong; the harder questions are about governance and
licensing. Worth doing, on a new branch after the current cross-port work has
been merged.

For:

- One commit per cross-port change. No more sibling checkouts, `--siblings`
  worktrees, `+dirty` build ids, or committing the siblings before rerunning
  for clean build ids.
- The suite exists once. MapML.js's own `test/e2e` (the upstream copy of this
  suite, 132 of its 133 specs marked `MOVED`) goes away.
- Shared dependencies line up: Playwright (1.61 to 1.64 across the repos),
  proj4 (four versions), the vendored `media-query-parser` and
  `media-query-solver`, and `mapml-extension`.
- Backporting is easier when the trees, which are meant to diff about 1:1,
  sit side by side.
- The ports become official Maps4HTML projects.

Against:

- Governance: the ports join a W3C Community Group repository (W3C Software
  and Document License, W3C CLA, `w3c.json`), which the group has to agree to.
- Every MapML.js file moves into a subfolder. Open upstream PRs and other
  contributors' branches need rebasing, and `git blame` or `git log` across
  the move needs `--follow`.
- The root package is both "the Leaflet package" (for backwards
  compatibility) and the container for the three.
- Three toolchains: Grunt and Rollup (CommonJS, a `format` step that rewrites
  the sources), Vite with ESLint, and Vite with TypeScript. Lint and format
  configuration stay per package.
- `npm test` at the root runs the full suite three times; CI needs a matrix.
- About 2,100 commits and 300 MB of `.git` are merged, so clones get bigger.
- Reviewers who know Leaflet see OpenLayers and TypeScript code in the same
  PRs. Not every feature has to land in all three; capabilities
  (`implementations.js`) already let a spec skip an implementation.

## Prerequisites

| Step                                                                                     | Status                                                            |
| ---------------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| Same licence everywhere (W3C Software and Document License)                              | Done: MapML-OpenLayers, MapML-MapLibre and mapml-test, 2026-12-12 |
| mapml-extension's `cross-port-tests` (new locale messages) merged upstream               | Done: Maps4HTML/mapml-extension#87, merge commit `3b838e8`        |
| Every repo pins `mapml-extension` from Maps4HTML, not from a fork                        | Done: MapML.js, both ports, mapml-test, gcds-ext-map              |
| experiments' `cross-port-tests` merged upstream (`dist/MapML.js` → `dist/MapML-Leaflet`) | Done: Maps4HTML/experiments#171                                   |
| MapML.js `cross-port-tests` merged upstream                                              | To do. Its PR test job is off (see "CI")                          |
| The ports' and mapml-test's work merged to their `main`                                  | mapml-test: done. Ports: to do                                    |
| The Community Group agrees to bring the ports into Maps4HTML                             | To do                                                             |
| Check who owns code committed under a work address before relicensing or moving it       | To do                                                             |

Until MapML.js's `cross-port-tests` is merged, its upstream `sync.yml` still
pushes builds to experiments' `dist/MapML.js/dist`, which experiments no
longer has: each push to MapML.js `main` recreates it. On the branch,
`sync.yml` only runs by hand (`on: [workflow_dispatch]`) until the monorepo
PR, and points at `dist/MapML-Leaflet/dist`.

## Branch

A new branch off Maps4HTML/MapML.js `main`, after the prerequisites, not
`cross-port-tests`:

- `cross-port-tests` is a behaviour change that needs upstream review.
  Moving every file in the same PR would make it unreviewable.
- A move kept in its own commit, with no content changes, can be reverted on
  its own, and git's rename detection keeps `blame` working.

## Repository layout

```
MapML.js/
  package.json             npm workspaces; the published @maps4html/mapml
  packages/
    mapml-leaflet/         today's MapML.js (src/, Gruntfile.js, its own tests)
    mapml-openlayers/      MapML-OpenLayers
    mapml-maplibre/        MapML-MapLibre
  test/                    this repository: harness, docs, porting.json, e2e/
  dist/                    the release (see below)
```

Folder names are open: `packages/mapml-leaflet` matches the release folders
below; `MapML-Leaflet` would match experiments' `dist/MapML-Leaflet/dist`.

## Root npm scripts

- `npm run build`: build the three implementations and assemble `dist/`.
- `npm run build:leaflet`, `build:openlayers`, `build:maplibre`: one of them.
- `npm test`: the cross-port suite against all three (today's
  `node scripts/run.mjs all`).
- `npm run test:leaflet`, `test:openlayers`, `test:maplibre`: the suite
  against one of them.
- Each implementation's own tests run from its folder
  (`npm test -w packages/mapml-openlayers`), as long as it has any.

## Release: `dist/`

```
dist/mapml.js, mapml.js.map, mapml.css, images/, pmtilesRules.js   unchanged: Leaflet
dist/mapml-leaflet/    mapml.js, mapml.js.map, mapml.css, images/, pmtilesRules.js
dist/mapml-openlayers/ mapml.js, mapml.js.map
dist/mapml-maplibre/   mapml.js, mapml.js.map, assets/
dist/mapml-loader.js   picks one from data-impl (see below)
```

### Backwards compatibility

The root of `dist/` stays a full copy of the Leaflet build, exactly as today,
so pages that load `mapml.js`, `mapml.css`, `images/` or `pmtilesRules.js`
from a CDN keep working. It costs about 3.4 MB in the npm package.

The root `mapml.js` must not become the `data-impl` loader. Choosing an
implementation means a dynamic import, so the elements could be defined after
later module scripts and `DOMContentLoaded` have run (today they are defined
before), which breaks pages that use a viewer from `DOMContentLoaded`. A
module script can't see its own `<script>` element either
(`document.currentScript` is `null`).

A lighter alternative, if the duplicate matters: a root `mapml.js` that is
only `import './mapml-leaflet/mapml.js'`. A static import keeps today's
timing, and MapML.js finds `mapml.css` from its own URL. The root would still
need real copies of `mapml.css`, `images/` and `pmtilesRules.js`.

### Every implementation's bundle is `mapml.js`

- One line per port: Vite's `fileName` from `mapml-ol` and `mapml-maplibre` to
  `mapml`. MapLibre finds its workers from its own URL
  (`new URL('assets/…', import.meta.url)`), so they load from any folder.
  mapml-test's `run.mjs` already loads every implementation as `mapml.js`.
- Say which implementation is running: a banner comment with name and version
  at the top of each bundle, and a runtime property (for example
  `M.implementation`), since stack traces, DevTools and bug reports only show
  `mapml.js`.
- Two implementations on one page clash: the second `customElements.define`
  throws. Each bundle checks whether `mapml-viewer` is already defined and
  warns instead.
- Minify the ports' bundles: Vite's ES library build leaves them unminified
  (MapML-OpenLayers' `mapml-ol.js` is 1.8 MB).
- Leave MapML-MapLibre's TypeScript type files (`.d.ts`) out of its release
  folder, or keep them for TypeScript users.

### Swapping implementations

Only the elements and the API in [CONTRACT.md](docs/CONTRACT.md) are common.
Document what isn't:

- MapML.js's bundle has no ES exports and sets the global `M`; the ports also
  export their classes.
- Their extra files differ: `mapml.css`, `images/` and `pmtilesRules.js`
  (Leaflet), none (OpenLayers), `assets/` (MapLibre).
- Vector tile stylesheets differ: MapML.js reads `pmtilesRules.js`, the ports
  read MapLibre style JSON (capabilities `pmtiles-stylesheet` and
  `maplibre-style-json`). A page that uses pmtiles can't switch
  implementations through `data-impl` alone.

### npm package

- `main` stays `dist/mapml.js`.
- If `exports` is added (for example `@maps4html/mapml/openlayers`), it must
  also export `./dist/*`, or every existing import of a path inside the
  package breaks.
- Every install downloads all three implementations (MapML-OpenLayers' `dist`
  is about 6.6 MB, MapML-MapLibre's about 11 MB with source maps and types).
  CDN users only download what they load.
- One version for all three: a breaking change in one bumps all of them, so
  say elsewhere how mature each implementation is.

## The `data-impl` loader

`dist/mapml-loader.js`, a classic script like experiments'
`templates/experiment.js`:

```html
<script src="https://…/dist/mapml-loader.js" data-impl="openlayers"></script>
```

- `data-impl` is `leaflet` (the default), `openlayers` or `maplibre`; a
  `?impl=` query parameter wins, for demos.
- It appends a `<script type="module">` for
  `dist/mapml-<impl>/mapml.js`, resolved from its own URL.
- That script runs asynchronously, possibly after `DOMContentLoaded`, so pages
  that use the loader wait with `customElements.whenDefined('mapml-viewer')`
  or the viewer's `whenReady()`. Document it.
- For most pages, choosing the folder in `src`
  (`dist/mapml-openlayers/mapml.js`) or an import map is simpler, and keeps
  today's timing. The loader is mainly for demos and comparisons.

## Tests

- This repository becomes `test/`. `implementations.js` finds the three
  implementations in `packages/` instead of sibling checkouts; `--siblings`
  stays for gcds-ext-map, which remains a separate repository.
- `porting.json` records one commit for all three.
- MapML.js's own `test/e2e` goes. Before that, prune MapML.js's tests to the
  ones that test behaviour the cross-port suite can't (Leaflet internals);
  they move to `packages/mapml-leaflet/test`, like the ports' remaining
  port-specific tests.

## CI

- Today: MapML.js's PR workflow (`ci-testing.yml`) ran its own suite, which
  fails on `cross-port-tests` (2026-12-12: 7 tests in 4 `MOVED` specs whose
  expectations predate contract changes, such as `mapml2geojson()` converting
  from the feature's own coordinate system). On `cross-port-tests` it only
  runs by hand (`on: [workflow_dispatch]`); PRs run no tests until the
  monorepo runs this suite.
- In the monorepo: one job per implementation running the cross-port suite,
  plus each implementation's own tests.
- `sync.yml` pushes `dist/` to experiments, web-map-doc, mapml-extension,
  mapmlify and UCR-MapML-Matrix. It is off (runs by hand) from the
  `cross-port-tests` merge until the monorepo PR, which turns it back on and
  decides what each receives: the root (Leaflet) build as today, or all of
  `dist/`.
- GitHub's `ubuntu-latest` is Ubuntu 26.04: Playwright 1.61 or later is
  needed (1.60 failed in mapml-extension's CI).

## Steps

1. Finish the prerequisites.
2. Prepare the harness in this repository first: `implementations.js` and
   `run.mjs` accept workspace paths as well as sibling folders, so the move is
   only configuration.
3. On a new branch off Maps4HTML/MapML.js `main`:
   1. Import the histories into `packages/` and `test/` (`git subtree add` or
      `git filter-repo`): one commit that moves files and changes no content.
   2. A separate commit adds npm workspaces, the root scripts, the release
      `dist/` layout and the loader.
   3. Rename the ports' bundles to `mapml.js`; add the banner, the
      implementation property and the double-define guard.
   4. Remove MapML.js's old `test/e2e`, keeping the tests that only it can run
      in `packages/mapml-leaflet/test`.
   5. Turn CI (running this suite) and `sync.yml` back on.
4. Archive MapML-OpenLayers, MapML-MapLibre and mapml-test, each with a
   pointer to the monorepo.

## Open questions

- Folder names: `packages/mapml-leaflet` or `MapML-Leaflet`; align
  experiments' `dist/MapML-*/dist` with the release folders or not.
- The loader's file name.
- Full root copy of the Leaflet build, or a root `mapml.js` that imports
  `mapml-leaflet/mapml.js`.
- Whether to also publish each implementation as its own npm package.
- Which `dist/` the sync workflow pushes to each downstream repository.
