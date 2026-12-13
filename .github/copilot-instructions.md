# mapml-test: instructions for AI coding agents

This repository is MapML.js's e2e suite being turned into one suite for every
MapML.js-derived implementation (MapML.js, MapML-OpenLayers, MapML-MapLibre),
which are sibling checkouts on their `main` branches.

Before changing anything, read and follow:

- [docs/PLAN.md](../docs/PLAN.md): the plan of record. Its decisions (D1–D9)
  and the per-spec routine are canon.
- [docs/CONTRACT.md](../docs/CONTRACT.md): what specs may rely on. Never
  assert on renderer internals or renderer-specific DOM.
- [PORTING.md](../PORTING.md): where things stand. It is generated: edit
  `porting.json`, then run `node tools/status.mjs`.

Running: `node scripts/run.mjs <impl|all> [--no-build|--no-copy] [-- <playwright args>]`
(see [README.md](../README.md)).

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
the workspace (MapML.js, MapML-OpenLayers, MapML-MapLibre, ...). That includes
step 9 of the per-spec routine in [docs/PLAN.md](../docs/PLAN.md): prepare the
changes and the commit messages, then wait for approval before committing.
