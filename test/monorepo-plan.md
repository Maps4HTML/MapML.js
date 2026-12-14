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
| MapML.js `cross-port-tests` merged upstream                                              | Done: Maps4HTML/MapML.js#1070, merge commit `8abcef28`            |
| The ports' and mapml-test's work merged to their `main`                                  | Done: mapml-test, MapML-OpenLayers, MapML-MapLibre                |
| The Community Group agrees to bring the ports into Maps4HTML                             | To do                                                             |
| Check who owns code committed under a work address before relicensing or moving it       | To do                                                             |

MapML.js's `sync.yml` only runs by hand (`on: [workflow_dispatch]`) until the
monorepo PR, and points at experiments' `dist/MapML-Leaflet/dist`.

## Branch

A new branch off Maps4HTML/MapML.js `main`, after the prerequisites. The
cross-port work was merged first (Maps4HTML/MapML.js#1070), so the move is a
PR of its own: kept in its own commit, with no content changes, it can be
reverted on its own, and git's rename detection keeps `blame` working.

## Repository layout

```
MapML.js/
  package.json             npm workspaces; the published @maps4html/mapml
  packages/
    mapml-leaflet/         today's MapML.js (src/, Gruntfile.js)
    mapml-openlayers/      MapML-OpenLayers
    mapml-maplibre/        MapML-MapLibre
  test/                    the cross-port suite: harness, docs, e2e/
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
- `npm run test:packages`: every implementation's own tests (`test:unit`,
  then `test:e2e`); `npm run test:unit -w packages/mapml-openlayers` (or
  `cd packages/mapml-openlayers && npm run test:e2e`) for one. See "Port-specific
  tests" below.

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
  (MapML-OpenLayers' bundle is 1.8 MB).
- MapML-MapLibre's TypeScript type files (`.d.ts`) ship in its release
  folder, for TypeScript users (decided in F2).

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
- One commit is the build of all three. (While the conversion was recorded in
  `porting.json`, its results named one commit, `monorepo@<commit>`, for
  all three: `docs/history/`.)
- MapML.js's own `test/e2e` is gone (C): 132 of its 133 specs were `MOVED`
  copies, and the last one was skipped and already removed from this suite.
  Its Jest unit specs had not run since 2024 and went too.

### Port-specific tests

Each implementation keeps the tests that are about it alone (its renderer,
its internals, its own handling of input the contract doesn't cover), each
saying why in a comment at its top (`Port-specific, kept`). They stay in the
implementation's folder and run with its own tools:

| Package            | End to end (Playwright)                                          | Unit (Vitest)                 |
| ------------------ | ---------------------------------------------------------------- | ----------------------------- |
| `mapml-leaflet`    | none: its `test/` was removed (C); the cross-port suite tests it | none                          |
| `mapml-openlayers` | `test/*.test.js` (8 files)                                       | `test/unit` (7 files)         |
| `mapml-maplibre`   | `tests/*.spec.ts` (19 files, kept)                               | `src/**/*.test.ts` (22 files) |

Every package names its scripts the same way, `test:unit` and `test:e2e`,
and the root runs them all with `npm run test:packages` (`npm test` runs the
cross-port suite). The ports' end-to-end suites start their own Vite
server, MapML-OpenLayers' on port 5173 and MapML-MapLibre's on 5174.

A feature is developed in one implementation's folder against its own tests
and the cross-port spec for it (`npm run test:openlayers -- e2e/<spec>`), then
ported to the others, which the same spec then checks.

## CI

- Today: MapML.js's PR workflow (`ci-testing.yml`) ran its own suite, which
  fails since the cross-port work (2026-12-12: 7 tests in 4 `MOVED` specs
  whose expectations predate contract changes, such as `mapml2geojson()`
  converting from the feature's own coordinate system). It only runs by hand
  (`on: [workflow_dispatch]`); PRs run no tests until the monorepo runs this
  suite.
- In the monorepo: one job per implementation running the cross-port suite,
  plus each implementation's own tests.
- `sync.yml` pushes `dist/` to experiments, web-map-doc, mapml-extension,
  mapmlify and UCR-MapML-Matrix. It is off (runs by hand) from
  Maps4HTML/MapML.js#1070 until the monorepo PR, which turns it back on and
  decides what each receives: the root (Leaflet) build as today, or all of
  `dist/`.
- GitHub's `ubuntu-latest` is Ubuntu 26.04: Playwright 1.61 or later is
  needed (1.60 failed in mapml-extension's CI).

## Steps

Progress on the `monorepo` branch of MapML.js (not yet pushed):

| Step                                                                             | Commit                             |
| -------------------------------------------------------------------------------- | ---------------------------------- |
| Leaflet moved into `packages/mapml-leaflet` (renames only)                       | `2ba55beb`                         |
| MapML-OpenLayers, MapML-MapLibre, mapml-test added (`git subtree add`, ids kept) | `b05db703`, `22d7c8eb`, `0b0cb0b8` |
| `test/test` flattened into `test/`                                               | `9cb81077`                         |
| npm workspace, root scripts, one lockfile, harness and workflow paths            | `09a3c76c`                         |

The root lockfile keeps each package's own dependency tree from its former
lockfile (in `packages/<name>/node_modules`), so every bundle builds
byte-identical to the separate repositories' builds. Deduplicating and
upgrading come later (G).

Still to do, each its own commit:

- A. This plan brought up to date. Done, `f349bb84`.
- B. Port-specific tests run from the root: `test:unit` and `test:e2e` in
  every package, `npm run test:packages` at the root. Done, `d9fe190c`.
- C. Done. Leaflet's old `test/` removed (step 3.4 below): nothing in it
  ran, and the cross-port suite covers it.
- D. READMEs and docs for the new setup (one `npm ci` at the root). Done;
  `how-to-release.md` goes with F.
- E. The two `.github/copilot-instructions.md` (the root's and `test/`'s)
  merged, and MapML-OpenLayers' instructions moved to the root's
  `.github/instructions/` (Copilot reads only the root's). Done.
- F0. MapML-OpenLayers' old copy of the suite (`cross-port-test/`, which
  mapml-test was split from) removed, with its Vite plugin and scripts. Done.
- F1. Both ports' bundles named `mapml.js` (`dist/mapml.js`, `mapml.js.map`).
  Done. The experiments checkout loads `mapml-ol.js` and `mapml-maplibre.js`:
  its `templates/experiment.js` must follow when the new builds are copied.
- F2. The release `dist/`, assembled by `scripts/dist.mjs` (`npm run build`
  at the root, or `npm run build:<impl>` for one): the root a copy of the
  Leaflet build, `dist/mapml-<impl>/` each package's whole `dist/` with its
  `LICENSE.md`, and `dist/mapml-loader.js`. The suite tests those folders
  (`test/dist/` is only for gcds-ext-map); `build-info.json` moved to
  `test/reports/`. Done.
- F3. Each bundle says which implementation it is: a banner comment at its
  top, and `M.implementation` (`'leaflet'`, `'openlayers'`, `'maplibre'`);
  documented in the root README with the release folders and the loader.
  Done.
- I. Two implementations loaded on one page: they define the same element
  names, and today MapML-OpenLayers skips names already defined, MapML.js
  throws at the first, MapML-MapLibre throws for one. Decide a common rule
  (e.g. skip with a console warning) in `docs/CONTRACT.md`, with a test.
- F4. `how-to-release.md` for the new `dist/`: one version, build and test
  before publishing, what `dist/` holds, the licenses that ship. Done.
- G1. MapML-Leaflet's dependencies only its removed tests used (Playwright,
  Express, serve-static, the npm `path` package) removed. Done.
- G2. Shared dependencies aligned (proj4, Playwright, Vitest) and every one
  at the newest version in its range, from a fresh lockfile in which npm
  shares what it can; one `vendor/` at the root for the three identical
  vendored copies of media-query-parser and -solver. MapML-OpenLayers keeps
  Vite 6 (MapML-MapLibre's is 8). Done.
- G3. The full suite run on the upgraded dependencies, recording clean
  results in `porting.json` (`812d6d99`): MapML.js 2442 passed, 35 skipped;
  MapML-OpenLayers 2434, 43; MapML-MapLibre 2447, 30; none failed or flaky.
  Done.
- H. The harness's `MapML.js` implementation renamed `MapML-Leaflet`
  (`MapML.js` kept as an alias), with `porting.json`'s result keys,
  `PORTING.md`'s column, `CONTRACT.md`'s conformance rows and the README and
  PLAN.md places that name the implementation. Done.
- J. `run.mjs --converted` removed (every spec is converted). Done.
- L. Publishing to the experiments checkout moved from `test/scripts/` to
  the root: `npm run experiments` (and `experiments:copy`) copies each
  release folder, `dist/mapml-<impl>/`, into `experiments/dist/<name>/dist`
  (gcds-ext-map as before). The packages' own `experiments` targets stay.
  experiments' `templates/experiment.js` still loads `mapml-ol.js` and
  `mapml-maplibre.js`: update it to `mapml.js` before the next copy.
- K. The conversion's records (`porting.json`, `PORTING.md`, `FINISHING.md`,
  the triage reports) moved, unchanged, to `docs/history/`; `run.mjs` no
  longer records results, and the conversion's scripts (`tools/`) are gone.
  Each kept port-specific test says why at its top. Done.
- Then CI and `sync.yml` back on (step 3.5), and the PR to Maps4HTML.

The original outline:

1. Finish the prerequisites.
2. Prepare the harness in this repository first: `implementations.js` and
   `run.mjs` accept workspace paths as well as sibling folders, so the move is
   only configuration.
3. On a new branch off Maps4HTML/MapML.js `main`:
   1. Import the histories into `packages/` and `test/` (`git mv` for
      MapML.js's own files, `git subtree add` for the others, which keeps
      their commit ids): commits that move files and change no content.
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

- Align experiments' `dist/MapML-*/dist` with the release folders or not.
  (Settled: `packages/mapml-*`; the loader is `dist/mapml-loader.js`; the
  root of `dist/` is a full copy of the Leaflet build.)
- Whether to also publish each implementation as its own npm package.
- Which `dist/` the sync workflow pushes to each downstream repository.
