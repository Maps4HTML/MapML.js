# MapML-MapLibre — new feature ideas

Prospective features and enhancements (as opposed to the parity
inventory in [tests-migration.md](tests-migration.md) or the task list
in [TODO.md](TODO.md)). Each entry captures the motivating gap, the
relevant `src/…:line` pointers, and candidate work.

---

## FEATURE — inline `rel="alternate"` projection negotiation

### Gap

`<map-link rel="alternate" projection="OSMTILE" href="…">` is honoured
only for **remote** layers (`<map-layer src="…">`). An **inline** layer
with the same alternate link is never negotiated, even though the
console warning explicitly tells authors to add one
(`src/elements/mapml-viewer.ts:1203`).

### Semantics of `rel="alternate"` (important context)

`rel="alternate"` is **not** a MapML invention — it's a general web
content-negotiation relation with a defined meaning: it points at an
**alternative representation of the current resource**, normally
distinguished **by format** (i.e. by the link's `type` attribute — e.g.
the same document as `application/pdf` vs `text/html`).

Here we deliberately **omit `type`**, so the alternate is *not*
distinguished by format. Instead we're speculatively distinguishing it
by **`projection`** — a custom attribute — meaning "the same layer,
represented in a different projection." That's a non-standard extension
of `alternate`'s meaning and should be called out as such.

Consequently, an external- or `#`-fragment `projection` alternate would
have to point at a **layer resource** (not a document/format variant)
that is selected primarily by its `projection`. That target could be:

- a **remote** layer document (today's path), or
- an **inline** layer that is present but *not loaded/rendered* until
  selected — e.g. a child of a `<template>`, or some other
  not-yet-instantiated form (exact mechanism TBD).

When an alternate is selected, it **completely replaces the current
layer in the DOM** (currently) — the same "navigate in place" behaviour
as a `<map-a target="_self">`. So negotiation is a swap of the whole
layer resource, not a per-extent toggle within a single layer.

### Relevant code

- `src/elements/map-layer.ts` `#selectAlternate()` (~`:1991`) and
  `#getRemoteProjection()` (~`:1966`) read `this.shadowRoot` only, and
  `#selectAlternate` is called from the remote load path
  (`#loadRemote`). Inline layers never reach it.
- Upstream MapML.js handles both: `selectAlternateOrChangeProjection`
  uses `this.src ? this.shadowRoot : this`
  (`../MapML.js/src/layer.js:409`), so it also finds a `rel="alternate"`
  link in inline light DOM. It additionally throws `changeprojection`
  to *switch the viewer's projection* to a single layer's content
  projection — a path MapLibre can't take for `CBMTILE`/`APSTILE`
  (no non-Mercator tile grid; `src/core/projection.ts`), so for us the
  alternate-href branch is the only viable one.

### Candidate work

- Generalise `#selectAlternate` to run for inline layers too (query
  `this` when there's no `src`, mirroring upstream), resolving the
  alternate `href` against the host page base.
- **New idea to evaluate (from the experiment discussion):** allow the
  alternate `href` to be a **`#fragment`** pointing at an inline
  **layer resource** that is present but not yet loaded/rendered — e.g.
  a `<map-layer>` inside a `<template>` (or otherwise deferred), selected
  primarily by its `projection`. (Per the semantics note above, the
  alternate points at a *layer*, not a sibling `<map-extent>`.) This
  gives inline authors graceful degradation without a second network
  document. This is **new functionality** — confirm whether MapML.js
  resolves `#`-fragment alternates to inline content (it currently
  treats the alternate as a document URL via `getBase()`), and decide
  whether MapML-MapLibre should lead here.

### Decision needed

Two mechanisms can express "same layer, per-projection source":
(a) sibling `<map-extent>`s — **working today** (the viewer degrades to
the effective projection and the drawable extent is selected),
(b) `rel="alternate"` links — this feature. (`media="(map-projection:
…)"` is **not** a third option — it cannot un-disable the drawable
branch.) Pick the primary authoring pattern to support/document for v1
so the experiment and tests target one story.
