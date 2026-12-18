# History of the cross-port suite

Records of how the suite was built, from MapML.js's own e2e suite, kept as
they were when the work ended (2026-12-13). Nothing updates them any more.

- [porting.json](porting.json) and [PORTING.md](PORTING.md), the table
  generated from it: every spec's conversion, with notes on how it was
  converted and the bugs it found in each implementation, the last recorded
  results (`monorepo@812d6d9`, after the move to this repository), and every
  port-specific test's fate (`deleted`, with what superseded it, or `kept`,
  with why: those reasons are now at the top of each kept test).
- [FINISHING.md](FINISHING.md): what was left before the `cross-port-tests`
  branches could be merged.
- [triage/](triage/): the 2026-12-04 classification of every port-specific
  test, which FINISHING.md's batches worked through.

Links inside these files are as they were: some point to files that have
moved or gone since (`tools/status.mjs`, which generated `PORTING.md`, and the
other scripts in `tools/` are in git history).
