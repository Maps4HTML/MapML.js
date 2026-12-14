# Plan: one MapML e2e suite for every implementation

This is the plan of record for turning MapML.js's e2e suite into a single
suite that runs against every MapML.js-derived implementation. It is canon:
follow it, and change it (in a commit) rather than working around it.

- **Where things stand:** [PORTING.md](../PORTING.md), generated from
  [porting.json](../porting.json).
- **What implementations must provide:** [CONTRACT.md](CONTRACT.md).
- **Open issues** (all resolved before the branches were merged):
  [OPEN-ISSUES.md](OPEN-ISSUES.md).
- **What was left before merging the `cross-port-tests` branches, and what is
  still open:** [FINISHING.md](FINISHING.md).
- **What comes next:** [monorepo-plan.md](../monorepo-plan.md).

Since the monorepo, this suite is MapML.js's `test/` folder, and the three
implementations are in its `packages/` (see "Repository" below). Commands
here are run from the root of the repository.

## Goal

Every behaviour MapML defines is tested once, here, against MapML-Leaflet,
MapML-OpenLayers and MapML-MapLibre. Each implementation's own test directory
keeps only tests that are truly about that implementation (its renderer
internals, its unit tests), and every one it keeps says why at its top (D1).

## Repository

| Folder                      | What goes there                               |
| --------------------------- | --------------------------------------------- |
| `test/`                     | the suite, the harness, these documents       |
| `packages/mapml-leaflet`    | MapML.js, the Leaflet implementation          |
| `packages/mapml-openlayers` | MapML-OpenLayers, and its port-specific tests |
| `packages/mapml-maplibre`   | MapML-MapLibre, and its port-specific tests   |

gcds-ext-map, tested here too, is a separate repository, checked out beside
this one. `test/scripts/run.mjs` builds whatever is checked out.

Until the monorepo, these were four repositories (mapml-test, MapML.js,
MapML-OpenLayers, MapML-MapLibre), and the cross-port work was done on
`cross-port-tests` branches, merged on 2026-12-13: MapML.js's into
Maps4HTML/MapML.js `main` (Maps4HTML/MapML.js#1070), the others into their
`main`. Their histories are kept in this one, with the same commit ids.

Commit messages for work on one spec use the prefix `cross-port: <spec
path>`, e.g. `cross-port: api/domApi-mapml-viewer` (before the monorepo, the
same message in each repository a conversion touched). Contract-only changes
use `cross-port: contract — <what>`.

### Picking this up on another workstation

```bash
git clone https://github.com/Maps4HTML/MapML.js.git
cd MapML.js && npm ci
node test/scripts/run.mjs all --build-only   # build all three
node test/tools/status.mjs                   # refresh PORTING.md
```

Then open [PORTING.md](../PORTING.md) and take the next spec, in the order
below, that isn't `converted`. A spec marked `in-progress` has its notes in
`porting.json`.

## Decisions

These were made deliberately. The reasons are recorded so they can be revisited
with the trade-offs in view, not lost.

### D1. One suite; port-specific tests are the exception

A MapML behaviour is tested in `test/e2e`, for all implementations. A
port-specific test survives only if it tests that port's internals (e.g.
MapML-OpenLayers' style probe, MapML-MapLibre's worker setup) or is a unit
test. It then lives in that port's own test directory, never in `test/e2e`,
and says why at its top, in a comment beginning `Port-specific, kept
(test/docs/PLAN.md, D1):`. (Until the monorepo, the reasons were recorded in
`porting.json`.)

### D2. Test behaviour through the contract, never through internals

Specs assert what a user or author can observe: the DOM the contract defines,
the public element APIs, events, network requests and rendered pixels. They
never read private state (`_map`, `_layerControl`, `_groupEl`, ...) and never
select by one renderer's DOM (`.leaflet-*`, `.ol-*`, `.maplibregl-*`). When a
test needs something it can't observe that way, the answer is to add it to
[CONTRACT.md](CONTRACT.md) and implement it in every implementation, not to
peek.

Leaflet-specific upstream tests are **rewritten** to test what they meant, for
all three implementations. The current quarantine (`test.fixme` with a
`// TODO(cross-port): Leaflet-only (...)` comment, and whole files renamed to
`*-leaflet.test.js`) is temporary bookkeeping. The target is zero.

### D3. Capabilities, not concessions

Some behaviour depends on what an implementation can do at all, chiefly
projections (each built-in CRS, and custom ones defined with
`defineCustomProjection`) and MapML-MapLibre's globe and perspective views.
This is declared, not hidden:

- `implementations.js` lists each implementation's `capabilities`
  (`OSMTILE`, `CBMTILE`, `WGS84`, `APSTILE`, `custom-projection`,
  `layer-`, MapML.js's legacy name for `<map-layer>`, which the ports don't
  define, `web-map` and `map-area`, the `<map is="web-map">` viewer and the
  `<area is="map-area">` of its image map, which gcds-ext-map doesn't have,
  `view`, MapML-MapLibre's globe and perspective camera modes, and
  `pmtiles-stylesheet` or `maplibre-style-json`, the format it reads vector
  tile stylesheets in).
- A spec that runs on both viewer elements requires `web-map` for its
  `<map is="web-map">` tests (`viewerNeeds(is)` in
  [test/helpers/capabilities.js](../test/helpers/capabilities.js)). A spec
  whose fixture is a web-map only by upstream's choice, for behaviour that
  isn't the element's own, doesn't: it is left to run on both elements
  instead, when it is next worked on.
- Where implementations do one thing in different formats (vector tile
  stylesheets), a spec runs once per format, on fixtures that differ only in
  that format, each run requiring its format's capability.
- A test that needs one is tagged with it and calls `requires()` from
  [test/helpers/capabilities.js](../test/helpers/capabilities.js). An
  implementation without it reports the test as **skipped, with the reason**,
  never as failed and never silently left out.

General API and behaviour specs (DOM API, controls, events, context menu, ...)
are **parameterised over projections**: the same tests run in OSMTILE, which
every implementation supports, and again in a non-OSMTILE projection
(CBMTILE), which is skipped where unsupported. Moving a test to OSMTILE alone
would quietly stop vetting the non-Web-Mercator code paths in the
implementations that have them; running both keeps that coverage and still
tests the API everywhere.

Tests that are about a projection (TCRS/tilematrix arithmetic, alternate
projection negotiation, custom TCRS, projection change) stay in their
projection and are tagged.

### D4. Each test sets up its own state

Many upstream specs open one page in `beforeAll` and let each test build on
what the previous one left behind. When one of those tests fails, Playwright
discards the worker and starts a new one for the rest of the file, which runs
`beforeAll` again and gets a fresh, empty page. Every later test then fails
too, with errors (null elements, timeouts) that have nothing to do with the
real problem. One bug looks like fifteen.

A converted spec gives every test its own setup (`beforeEach`, or helpers that
create the viewer and layers it needs), so tests pass or fail on their own.
Where a file can't be made independent yet, it gets
`test.describe.configure({ mode: 'serial' })`, so that after a failure the
remaining tests are reported as not run instead of failing misleadingly.

### D5. Rendering is checked without naming the renderer

Use [test/helpers/render.js](../test/helpers/render.js): `trackRequests` (the
layer fetched its resources) and `mapPixels` / `settledMapPixels` (the map
changed). To test what a piece of markup draws, compare its capture with one
of markup that should draw the same, or style it in a colour nothing else on
the map has: `differingPixels` and `pixelsOfColour` say where (e.g.
core/mapSpan). Pixels are only compared with another capture from the same run;
the implementations never agree pixel for pixel. Text is drawn without
subpixel antialiasing (`--disable-lcd-text` in playwright.config.js), so a
control's text repaints the same over a changed map whatever the host's
fontconfig. Upstream's screenshot
baselines are Leaflet renderings and are not used for the other
implementations.

### D6. Provenance and clean-up

- **Upstream specs in MapML.js** were not deleted while MapML.js kept its
  own suite: a converted spec's MapML.js original got a first-line header,
  `// MOVED to mapml-test: test/e2e/<path> (see mapml-test docs/PLAN.md)`.
  In the monorepo, MapML.js's old suite was removed: 132 of its 133 specs had
  the header, and the last was skipped and already removed from this suite
  ([monorepo-plan.md](../monorepo-plan.md), C).
- **Port-specific tests in MapML-OpenLayers and MapML-MapLibre** that a
  converted spec makes redundant are **deleted** in that port's package, and
  recorded in `porting.json` as `deleted` with `supersededBy`. Git history keeps them. Behaviour that only a port-specific
  test covered is moved into the converted spec first, so nothing is lost.

### D7. Syncing with upstream

Ended with the monorepo: `test/e2e` is now MapML.js's only suite. What it
was:

`test/e2e` started as a copy of MapML.js's `test/e2e`. While MapML.js keeps
developing its own suite, its later test changes have to be brought over.
`porting.json` → `upstream.baseline` records the MapML.js commit this suite is
up to date with, so the commits still to bring over can be listed. To sync:

```bash
git -C ../MapML.js log --oneline <baseline>..main -- test/e2e   # what's new
git -C ../MapML.js show <sha> -- test/e2e > /tmp/upstream.patch
git apply --check -v /tmp/upstream.patch && git apply --reject /tmp/upstream.patch
```

Merge any `*.rej` by hand, keeping this suite's conversions, then update
`baseline` and add the commit to `synced`. Converted specs will need more
hand-merging than unconverted ones; that's expected. Syncing stops once
MapML.js runs this suite instead of its own.

### D8. Fixtures

Fixtures stay static HTML with upstream's file names. Tile data is real (the
tiles under `test/e2e/data/tiles`), never synthesised, so a failing run's
screenshot is readable. Add data (e.g. OSMTILE tiles at more zoom levels) when
a conversion needs it.

### D9. A failing test is suspect before the implementation is

MapML-Leaflet (MapML.js, on Leaflet) is the reference, and upstream's own
spec passes against it. So when a converted spec fails on MapML-Leaflet, the
conversion is presumed wrong: it has
asserted something other than what upstream asserted (e.g. reading an
attribute where upstream checked visibility), or set the scenario up
differently. The same suspicion applies to failures on the other
implementations whenever MapML-Leaflet and they disagree with upstream's
intent.

An implementation's source is changed only on evidence of misbehaviour that a
user or author would see: reproduce it outside the converted spec (a probe
page, a screenshot, upstream's original assertion), against a build without
the proposed change, and say what was observed in the commit message.
Contract additions (testids, data-ids, a missing public method) are the
exception: they add a way to observe, they don't change behaviour.

Why: an unfounded "fix" makes a wrong test pass and bakes the wrong
assumption into the implementation; later conversions then fail against
behaviour that was correct all along. (This happened once already: a helper
read a container's `hidden` attribute instead of the control's visibility, and
a MapML.js layer-control change was made, then reverted.)

## The routine for each spec

1. Mark it `in-progress` in `porting.json`.
2. Run it on all three: `node test/scripts/run.mjs all --no-copy -- test/e2e/<spec>`.
3. Sort every failure into one of (D9: on MapML-Leaflet, check the
   conversion first):
   - **the conversion asserts something upstream didn't** → fix the test;
   - **test depends on one renderer** → rewrite it against the contract (D2);
   - **an implementation lacks part of the contract** → add it to
     [CONTRACT.md](CONTRACT.md) if it's new, and implement it in that
     implementation;
   - **a real bug in an implementation**, reproduced outside the spec (D9) →
     fix it there, or `test.fixme` it with a comment linking the issue;
   - **an implementation can't do it at all** → tag it and use `requires()`
     (D3).
4. Make the tests independent (D4) and parameterise over projections where it
   applies (D3).
5. Find the port-specific tests covering the same behaviour
   (`packages/mapml-openlayers/test/`, `packages/mapml-maplibre/tests/`). Move
   anything they cover that the spec doesn't into the spec, then delete them
   and mark them `deleted` with `supersededBy` in `porting.json` (D6).
6. (Before the monorepo: add the `MOVED` header to the MapML.js original,
   D6.)
7. Mark the spec `converted`, with notes on anything skipped or left to fix.
8. Run the spec unfiltered on all three, so `porting.json` and `PORTING.md`
   record its results (`run.mjs` updates them after every unfiltered run).
9. Commit with `cross-port: <spec path>`, after asking: an AI agent never
   commits, in any repository of the workspace, without approval.

## Order of work

1. API and DOM specs: `api/`, `mapml-viewer/`, `web-map/`, `elements/`. They
   are the most projection-neutral and benefit most from the contract.
   **First: `api/domApi-mapml-viewer.test.js`.**
2. `core/` (context menus, keyboard, features, search, history, ...).
3. Renderer-heavy specs: `layers/`, styling, tiles, `geojson/`.
4. The `*-leaflet.test.js` files, which need full rewrites.
5. The remaining `pending` port-specific tests: by then each is superseded,
   moved into a spec, or `kept` with a reason.

## Status vocabulary (porting.json)

- Specs: `not-started`, `in-progress`, `converted`.
- Port-specific tests: `pending`, `deleted` (with `supersededBy`), `kept`
  (with `notes` giving the reason; `tools/status.mjs` rejects a `kept` entry
  without one).
