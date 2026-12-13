# The cross-port test suite

MapML.js's end-to-end test suite, run against every implementation in this
repository, and against other MapML.js-derived ones:

| Implementation                     | Where                                     | Built with      |
| ---------------------------------- | ----------------------------------------- | --------------- |
| `MapML.js` (the Leaflet reference) | `packages/mapml-leaflet`                  | `npm run build` |
| `MapML-OpenLayers`                 | `packages/mapml-openlayers`               | `npm run build` |
| `MapML-MapLibre`                   | `packages/mapml-maplibre`                 | `npm run build` |
| `gcds-ext-map` (a Stencil port)    | `../gcds-ext-map`, beside this repository | `npm run build` |

`gcds-ext-map`'s viewer element is `<gcds-ext-map>`; for it, the generated
`mapml.js` also defines `<mapml-viewer>` as a subclass of `<gcds-ext-map>`, so
the fixtures and specs run unchanged.

The specs and fixtures in [e2e](e2e) started as MapML.js's own `test/e2e`,
and were converted, one spec at a time, into a single suite that tests all
three implementations (in a separate repository, mapml-test, which became
this folder). They are excluded from Prettier.

- [docs/PLAN.md](docs/PLAN.md): the plan of record: decisions, the routine
  for converting a spec, the order of work, and how to pick it up on another
  workstation.
- [docs/CONTRACT.md](docs/CONTRACT.md): what implementations must provide for
  the specs (control `data-testid`s, menu `data-id`s, control lifecycle,
  usable API).
- [PORTING.md](PORTING.md): status of every spec and every port-specific
  test, with the latest results, generated from [porting.json](porting.json).

## Setup

At the root of the repository:

```bash
npm ci   # or npm install; also installs Playwright's browsers
```

One install covers the three implementations and this suite (npm
workspaces). The suite uses the Chromium that comes with Playwright 1.64.x.
gcds-ext-map, a separate repository, needs its own checkout beside this
repository and its own `npm ci`.

The specs expect the English and French messages of the `mapml-extension`
installed for this suite, and each implementation builds in those of its own
install. `npm install` doesn't refresh a git dependency whose version hasn't
changed, so `run.mjs` warns when an implementation's copy differs, and says
where to reinstall it.

## Running

The commands below are run from the root of the repository; spec paths
(`test/e2e/...`) are relative to it.

```bash
npm test                                   # build, copy and test all three
npm run test:openlayers                    # ...or one of them (leaflet, maplibre)
node test/scripts/run.mjs ol maplibre      # aliases: leaflet, ol, maplibre
node test/scripts/run.mjs gcds             # gcds-ext-map, only when named
node test/scripts/run.mjs ol -- test/e2e/core/mapElement.test.js -g "extent"
node test/scripts/run.mjs all --no-build   # copy the implementations' existing dist/
node test/scripts/run.mjs ol --no-copy     # test what is already in dist/
node test/scripts/run.mjs --build-only     # build + copy all, no tests
node test/scripts/run.mjs --help
```

Each implementation's own tests (unit, and end to end where it has them) are
not part of this suite: `npm run test:packages` runs them.

### Running only the converted specs

`--converted` runs only the specs that `porting.json` marks `converted`,
reading it from `HEAD`, so a conversion counts once it is committed. It
combines with the other options, and any spec files given after `--` are run
too:

```bash
node test/scripts/run.mjs --converted                 # all three implementations
node test/scripts/run.mjs ol --converted              # one of them
node test/scripts/run.mjs ol --converted --no-copy    # what is already in dist/
node test/scripts/run.mjs all --converted -- test/e2e/api/locateApi.test.js
```

It lists the specs it picked before running them.

### Running one projection

Most specs run their tests twice, in CBMTILE and again in OSMTILE (see
[docs/PLAN.md](docs/PLAN.md), D3). `--one-projection` is a quicker, less
thorough run: in the spec files that have tests in both, it runs only one
projection's (CBMTILE by default), so every file still runs, and specs that
are about one projection run as usual. It takes about 1100 of the 1879 tests.
Like any filtered run, it doesn't update `porting.json`.

```bash
node test/scripts/run.mjs all --one-projection           # CBMTILE where both
node test/scripts/run.mjs ol --no-copy --one-projection=OSMTILE
node test/scripts/run.mjs all --one-projection -- test/e2e/core
```

It works by listing the tests first and passing Playwright a
`--grep-invert` for the other projection's tags in those files (combined
with any `--grep-invert` of your own).

For each implementation, [scripts/run.mjs](scripts/run.mjs):

1. builds it in its folder (`packages/<name>`, or its sibling checkout),
2. assembles its release folder, `dist/mapml-<impl>/` at the root of the
   repository (`scripts/dist.mjs`; gcds-ext-map's build is copied into
   `test/dist/gcds-ext-map/`), and records the branch, commit and whether its
   folder had uncommitted changes in `test/reports/<name>.build-info.json`,
3. runs Playwright with `MAPML_IMPL=<name>`, writing `reports/<name>.json`
   and `test-results/<name>/`,
4. unless the run was filtered (see [Porting status](#porting-status)),
   records the results in `porting.json` and regenerates `PORTING.md`,

and finally prints a pass/fail summary table. Arguments after `--` go to
`playwright test`. Use `--siblings DIR` (or `MAPML_SIBLINGS`) if gcds-ext-map
isn't checked out beside this repository.

So a run leaves `porting.json` and `PORTING.md` modified in git (the other
outputs are git-ignored). Playwright also writes a screenshot baseline for
any test that has none yet, as a new `*-snapshots/` folder.

Running `npx playwright test` directly in `test/` (or from the VS Code
Playwright extension) tests `MAPML_IMPL`, or, when that is unset, whichever
implementation was built most recently. It doesn't touch `porting.json`.

### Debugging one test against one implementation

Name the implementation before `--`; everything after `--` goes to
`playwright test`, so pick the test there (by `file:line`, or by title with
`-g`) and add `--debug`:

```bash
node test/scripts/run.mjs ol --no-copy -- test/e2e/core/mapElement.test.js:38 --debug
node test/scripts/run.mjs leaflet --no-copy -- test/e2e/core/mapElement.test.js -g "Initial map element extent" --debug

# the same through npm (the first -- is npm's own)
npm run test:openlayers -- --no-copy -- test/e2e/core/mapElement.test.js:38 --debug

# or bypass the runner, in test/: MAPML_IMPL picks the implementation
cd test && MAPML_IMPL=ol npx playwright test e2e/core/mapElement.test.js:38 --debug
```

- `--no-copy` debugs what is already in `dist/mapml-<impl>/`. Use `--no-build`
  to re-copy the implementation's current `dist/` first, or neither to
  rebuild it.
- `--debug` opens a headed browser and the Playwright Inspector, and turns off
  the test timeout, so it needs a display (WSL2's WSLg provides one).
- Many upstream specs share one page across a `describe` block, so a test can
  depend on what the tests before it did to that page. If a test fails only
  when run on its own, debug the whole file and step through to it in the
  Inspector.

### Publishing to the experiments checkout

[scripts/experiments.mjs](scripts/experiments.mjs) runs each
implementation's own `experiments` target, which builds it and copies its
`dist/` into the `experiments` checkout beside this repository
(`experiments/dist/<name>/dist`). gcds-ext-map has no such target, so the
script builds it itself (`npm run build`) and copies `dist/gcds-ext-map`,
without its test fixtures, to
`experiments/dist/gcds-ext-map/dist/gcds-ext-map`, where experiments'
`templates/gcds-ext-map.js` loads it. `--no-build` only copies the build
already in each implementation's `dist/`:

```bash
npm run experiments -w test                    # build + copy all four
npm run experiments:copy -w test               # copy existing builds only
node test/scripts/experiments.mjs ol maplibre  # aliases as for run.mjs
node test/scripts/experiments.mjs leaflet --no-build
```

MapML.js's target is `grunt experiments`, whose build includes the `format`
step, so it may rewrite its sources (`npm run build` skips that step).

## How it works

- [server.js](server.js) is a port of MapML.js's former `test/server.js`:
  the same port (30001), directory flattening, content-type routes and search
  mocks. MapML.js served its own `dist/` at the root; here that is
  the release folder of the implementation under test, `dist/mapml-<impl>/`
  (`test/dist/<MAPML_IMPL>/` for gcds-ext-map). `GET /__impl` reports which
  implementation is
  being served. Playwright starts a fresh server for every run and never
  reuses one: if port 30001 is already taken (say by another run), the run
  stops straight away with a clear error.
- Fixtures load `mapml.js` exactly as upstream does. Every implementation in
  this repository builds one; for gcds-ext-map, `run.mjs` writes a `mapml.js`
  shim that imports the real bundle.
- [implementations.js](implementations.js) is the registry: folder (under
  `packages/`, or a sibling checkout), build command, which build files to
  copy, and the entry module. Add an implementation by adding an entry there.
- [playwright.config.js](playwright.config.js) mirrors MapML.js's former
  config, so screenshot baselines under `*.test.js-snapshots/` are upstream's
  (i.e. Leaflet renderings).
- Each implementation's `capabilities` in `implementations.js` decide which
  capability-tagged tests it runs (the rest are skipped, with a reason).

## Conventions

The rules for writing and converting specs are in
[docs/PLAN.md](docs/PLAN.md) (decisions D1 to D9) and
[docs/CONTRACT.md](docs/CONTRACT.md). In brief:

- Assert through the contract and public API, never through one renderer's
  DOM or private state.
- A test needing a capability not every implementation has (e.g. CBMTILE) is
  tagged and calls `requires()` from
  [helpers/capabilities.js](helpers/capabilities.js), so it is
  skipped, with a reason, where unsupported.
- Each test sets up its own state.
- Rendering is checked with [helpers/render.js](helpers/render.js):
  `trackRequests` (layer resources fetched) and `mapPixels` /
  `settledMapPixels` (centre-of-map screenshots, only ever compared with
  another capture from the same run).
- A spec only Leaflet could pass was quarantined as `*-leaflet.test.js` (run
  only against MapML.js), and a test as a `test.fixme` marked
  `// TODO(cross-port): Leaflet-only`, until converted. None are left.

## Porting status

`scripts/run.mjs` records each run's per-spec results in
[porting.json](porting.json) and regenerates [PORTING.md](PORTING.md), but
only for unfiltered runs (no `-g`, `--grep`, `file:line`, ...), so partial
runs never overwrite a spec's full results. After editing `porting.json` by
hand (statuses, notes, superseded port-specific tests), run
`node test/tools/status.mjs`.

## Syncing upstream test changes

No longer needed: since the monorepo, this is MapML.js's suite, and MapML.js
has no other. How it was done while MapML.js kept its own (see
[docs/PLAN.md](docs/PLAN.md), D7):

```bash
git -C ../MapML.js log --oneline <baseline>..main -- test/e2e   # baseline: porting.json
git -C ../MapML.js show <sha> -- test/e2e > /tmp/upstream.patch
# rename paths for any spec quarantined here as *-leaflet.test.js, e.g.
sed -i 's#e2e/layers/templatedFeaturesCleanup.test.js#e2e/layers/templatedFeaturesCleanup-leaflet.test.js#g' /tmp/upstream.patch
git apply --check -v /tmp/upstream.patch
git apply --reject /tmp/upstream.patch   # then merge any *.rej by hand
```

Then update `upstream.baseline` and `upstream.synced` in `porting.json`.

## Triage tools

[tools/](tools) holds the scripts used to classify and quarantine failures:
`triage.js reports/<name>.json` summarises a run, `classify-leaflet.js`
finds Leaflet-bound tests, `quarantine-leaflet.js` applies (or `--restore`s)
the `test.fixme` quarantine, and `retestid.js` rewrites Leaflet control
selectors to the `data-testid` contract.

## History

This started as `cross-port-test/` on the `cross-port-tests` branch of
MapML-OpenLayers (history carried over with `git subtree split`), where it ran
upstream's suite against the OpenLayers port through Vite. It then became its
own repository, mapml-test, and joined MapML.js as `test/` with
`git subtree add` (its commit ids are kept).

## License

All Reports in this Repository are licensed by Contributors under the
[W3C Software and Document License](https://www.w3.org/copyright/software-license-2023/).
Contributions to Specifications are made under the
[W3C CLA](https://www.w3.org/community/about/agreements/cla/).
See [LICENSE.md](LICENSE.md).
