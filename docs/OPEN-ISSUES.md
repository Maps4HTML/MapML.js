# Open issues

Problems found while converting specs that are bigger than one conversion:
they need a decision, then a fix in every implementation, then a spec. Each
is resolved by fixing it, or by deciding and recording it in
[CONTRACT.md](CONTRACT.md). Issues 1 to 5 had to be resolved before the
`cross-port-tests` branches were merged (they were, on 2026-12-13). Code
references are at the commits named, so they can be found again after the
code moves.

## Order

1 (location inputs with `units="gcrs"`), 2 (WGS84's pcrs defined as its
gcrs), 3 (the tile a vector tile `tref`'s `{z}`, `{x}`, `{y}` name), 4
(chrome that is English in every locale) and 5 (a CBMTILE extent's gcrs
isn't a box) are done: CONTRACT.md "Location inputs", "WGS84 extents",
"Vector tile zooms", "Localization" and "Extent gcrs". None is open. Each
fix follows the routine in [PLAN.md](PLAN.md): contract first, then each
implementation, with the evidence D9 asks for.
