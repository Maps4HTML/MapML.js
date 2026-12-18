/**
 * Stylesheet for the `<map-feature>` click-popup content built by
 * {@link MapLibreRenderer.#buildFeatureContentDom}.
 *
 * The renderer owns the entire popup content DOM (heading, properties
 * wrapper, zoom-link, divider, nav bar), so we ship a base stylesheet
 * with sensible typography + layout defaults. Everything is
 * unopinionated (no `!important`) so page-level stylesheets can
 * override any rule — matches MapML.js's `mapml.css` policy of
 * shipping cosmetics but not enforcing them.
 *
 * Popups live inside the viewer's shadow root (MapLibre appends them
 * to the map container, which is a child of `<mapml-viewer>`'s
 * `.container`), so this stylesheet is scoped to that shadow root and
 * doesn't leak into the host page.
 *
 * Structural rules that MUST survive across popup shapes:
 *
 *   - `<hr class="mapml-popup-divider">` renders as a visible horizontal
 *     rule between the properties body and the feature-nav bar. Native
 *     `<hr>` is a `block` element with `overflow: hidden` in some UAs
 *     and inherits the popup's white background, which makes it
 *     invisible — hence the explicit border + margins here.
 *   - `<nav class="mapml-focus-buttons">` lays its five children
 *     (four buttons + one `<p>` counter) into a single centred row
 *     with a small gap. Without this rule the counter's `<p>` is a
 *     block element and the buttons wrap to three lines
 *     (button-button / counter / button-button).
 *   - As in MapML.js, `.mapml-popup-content` holds the feature's
 *     content only; the zoom-link, divider and nav bar follow it in
 *     MapLibre's `.maplibregl-popup-content`, a flex column. Its
 *     *body* (the properties wrapper or the query-response iframe
 *     wrapper) shrinks + scrolls internally when it would exceed the
 *     popup's `max-height`. The zoom-link, divider, and nav bar stay
 *     pinned to the bottom of the popup regardless of how long the
 *     properties body is — matches MapML.js's Leaflet popup which
 *     applies `maxHeight` to the popup container and lets Leaflet
 *     scroll the whole popup, we go one better and keep the nav
 *     controls always in view.
 */
export const featurePopupCss = /* css */ `
.maplibregl-popup.mapml-feature-content-popup .maplibregl-popup-content {
  /* Keep MapLibre's default padding, but ensure our block elements
     don't collapse each other's margins into a jumbled stack. */
  padding: 10px 12px;
  /* Cap the popup's growth in the vertical direction. Combined with
     the popup's constructor-level maxWidth, this gives us a hard
     bounding box; the body scrolls internally. 60vh keeps the popup
     readable on both mobile and desktop viewports. */
  max-height: 60vh;
  /* Explicit box-sizing prevents the padding from double-counting
     when the flex layout below computes its column heights. */
  box-sizing: border-box;
  /* A flex column, so the cap above reaches the \`.mapml-popup-content\`
     child: a percentage \`max-height\` can't resolve against a parent
     that only has a \`max-height\`, which let the content overflow and
     pushed the nav bar out of the panel. (MapLibre's absolutely
     positioned close button is unaffected.) */
  display: flex;
  flex-direction: column;
}

/*
 * The first child of the maplibregl popup-content div is our own
 * \`.mapml-popup-content\` wrapper. Lay it out as a flex column so its
 * body (properties / query-response iframe) can shrink and scroll
 * while the zoom-link, divider, and nav bar after it stay at their
 * natural size.
 */
.mapml-popup-content {
  display: flex;
  flex-direction: column;
  /* Shrink to the popup-content's capped height (\`min-height: 0\` lets
     a flex item go below its content size) so the flex column has a
     concrete height to distribute. */
  flex: 0 1 auto;
  min-height: 0;
}

.mapml-popup-content > * + * {
  margin-top: 0.25rem;
}

/*
 * Author-facing typography defaults for the popup body. These target
 * the DOM {@link MapLibreRenderer.#buildFeatureContentDom} emits: a
 * \`.mapml-popup-properties\` wrapper holding the author's
 * \`<map-properties>\` innerHTML verbatim, and the \`.mapml-zoom-link\`
 * anchor after it. All rules are unopinionated (no !important) so page-level
 * stylesheets can override any of them.
 */
.mapml-popup-content .mapml-popup-properties {
  margin: 0 0 0.25rem;
  font-size: 0.9rem;
  /* The properties body is the flex column's scrollable region.
     \`min-height: 0\` is the critical rule that lets a flex item
     shrink *below* its content size — without it, browsers refuse
     to shrink and the popup grows to fit the whole table. */
  flex: 1 1 auto;
  min-height: 0;
  overflow: auto;
}

.mapml-popup-content .mapml-popup-properties table {
  border-collapse: collapse;
  /* Long-tail defence: a wide table gets a horizontal scrollbar
     inside the properties wrapper rather than bursting the popup.
     \`max-width: 100%\` keeps a narrow table from overflowing;
     the parent's \`overflow: auto\` handles a wider one. */
  max-width: 100%;
}

.mapml-popup-content .mapml-popup-properties th,
.mapml-popup-content .mapml-popup-properties td {
  border: 1px solid #ccc;
  padding: 2px 6px;
  text-align: left;
  /* Break long single-word values (URLs, IDs) so they don't force
     horizontal scroll on the parent. */
  word-break: break-word;
  overflow-wrap: anywhere;
}

/*
 * Query-response popup body (produced by \`<map-link rel="query">\`
 * via \`parseQueryResponse\`): an \`<iframe>\`, for every kind of
 * response. It needs bounded dimensions so the popup as a whole
 * stays predictable.
 */
.mapml-popup-content .mapml-query-response {
  flex: 1 1 auto;
  min-height: 0;
  /* The iframe handles its own scroll. The wrapper just clips. */
  overflow: hidden;
  display: flex;
  flex-direction: column;
}

.mapml-popup-content .mapml-query-response iframe {
  /* Fill the wrapper's width; give the iframe a reasonable initial
     height so a short response doesn't leave a wall of whitespace
     and a long response has room to grow (its own scrollbar takes
     over from there). */
  width: 100%;
  height: 260px;
  min-height: 120px;
  border: 0;
  display: block;
  /* Let the iframe shrink when the popup itself is height-bounded
     on small viewports. */
  flex: 1 1 auto;
}

/* Centred on its own row, as MapML.js's mapml.css has it. */
.mapml-feature-content-popup .mapml-zoom-link {
  display: block;
  text-align: center;
  margin-top: 0.25rem;
  /* Pinned to the natural row below the scrollable body; never
     shrinks, never grows. */
  flex: 0 0 auto;
}

.mapml-feature-content-popup .mapml-popup-divider {
  border: 0;
  border-top: 1px solid #ccc;
  margin: 0.5rem 0 0.25rem;
  width: 100%;
  flex: 0 0 auto;
}

.mapml-feature-content-popup nav.mapml-focus-buttons {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  /* Cancel the sibling-spacing rule above — the divider already sits
     immediately before the nav, so we don't need extra top margin. */
  margin-top: 0;
  /* Nav bar always visible at the bottom of the popup regardless of
     how long the properties body is. */
  flex: 0 0 auto;
}

.mapml-feature-content-popup nav.mapml-focus-buttons .mapml-popup-button {
  /* Small square buttons matching the arrow-glyph aspect ratio. */
  min-width: 24px;
  height: 24px;
  padding: 0 6px;
  border: 1px solid #ccc;
  border-radius: 3px;
  background: #f7f7f7;
  color: #333;
  font: inherit;
  line-height: 1;
  cursor: pointer;
}

.mapml-feature-content-popup nav.mapml-focus-buttons .mapml-popup-button:hover:not([disabled]) {
  background: #ececec;
}

.mapml-feature-content-popup nav.mapml-focus-buttons .mapml-popup-button:disabled {
  color: #bbb;
  cursor: default;
}

.mapml-feature-content-popup nav.mapml-focus-buttons .mapml-feature-count {
  /* Kill the browser default \`p\` block margin so the counter sits on
     the same baseline as the buttons instead of wrapping to its own
     row. Small horizontal padding keeps it visually separated. */
  margin: 0;
  padding: 0 4px;
  font-variant-numeric: tabular-nums;
  color: #555;
  min-width: 3ch;
  text-align: center;
}
`;
