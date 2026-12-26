/**
 * `<map-caption>` — human-readable caption for a `<mapml-viewer>`.
 *
 * The viewer's first child `<map-caption>` — of several in different
 * languages, the one in the map's language (`mapCaption` in
 * `core/hreflang.ts`) — contributes an
 * `aria-label` on the viewer host so assistive technology has a name
 * for the interactive map region (screen readers otherwise announce
 * only the generic role). The caption element itself has no visible
 * rendering here — its `textContent` is mirrored into the viewer's
 * `aria-label` attribute by {@link MapmlViewer}'s caption observer
 * (see `#syncCaptionAriaLabel` / `#installCaptionObserver`), which
 * also handles caption text changes, removal, and non-first captions.
 *
 * Ports `HTMLMapCaptionElement` from
 * `../MapML.js/src/map-caption.js`. Unlike MapML.js — where the
 * caption element itself installs a `MutationObserver` on the parent
 * viewer via a `setTimeout(0)` in its own `connectedCallback` — all
 * observation lives on the viewer here, so the caption class is a
 * bare tag with no side effects.
 */
export class MapCaption extends HTMLElement {}
