/**
 * Layer-control stylesheet for the MapML-MapLibre LayerControl.
 *
 * Ported subset of `MapML.js/src/mapml.css` with the rules that are
 * MapML.js-specific (i.e. not provided by Leaflet's stylesheet). The
 * selectors are kept identical so authors familiar with MapML.js can
 * still target the same classes:
 *
 *   .mapml-layer-control                — the IControl container
 *   .leaflet-control-layers-toggle      — the collapsed pill icon
 *   .leaflet-control-layers-expanded    — modifier on the container
 *   .leaflet-control-layers-list        — list wrapper
 *   .mapml-layer-item                   — per-`<map-layer>` fieldset
 *   .mapml-layer-extent                 — per-`<map-extent>` fieldset
 *   .mapml-layer-grouped-extents        — wrapper of extent fieldsets
 *   .mapml-layer-item-properties        — name + controls row
 *   .mapml-layer-item-toggle            — checkbox + name label
 *   .mapml-layer-item-name              — layer name span
 *   .mapml-extent-item-name             — extent name span
 *   .mapml-layer-item-controls          — remove + settings button group
 *   .mapml-layer-item-remove-control    — remove button
 *   .mapml-layer-item-settings-control  — settings (gear) button
 *   .mapml-layer-item-settings          — collapsible settings panel
 *   .mapml-layer-item-opacity, .mapml-layer-item-details — opacity <details>
 *   .mapml-control-layers               — generic <details> in a settings panel
 *   .mapml-button                       — generic seamless button
 *   .mapml-button-icon                  — non-interactive icon wrapper
 *
 * Rules that depend on `.leaflet-container` ancestry have been replaced
 * with `.mapml-layer-control` ancestry, and Leaflet bar styles have been
 * inlined where they would otherwise be missing (we don't ship leaflet.css).
 */
export const layerControlCss = /* css */ `
.mapml-layer-control {
  color: #333;
  background-color: #fff;
  border: 1px solid #e3e3e3;
  border-radius: 4px;
  box-shadow: rgb(0 0 0 / 30%) 0px 1px 4px -1px;
}

/* The viewer hides a control by setting hidden on it and on its children
   (MapML.js _setControlsVisibility). Adding a layer clears hidden on this
   container alone, even while controls are off, leaving it with no visible
   children. MapML.js's layer control is then a 0x0 box; this one has a border
   and shadow, so it would show as a dot. Take it out of the layout instead. */
.mapml-layer-control:not(:has(> :not([hidden]))) {
  display: none;
}

.mapml-layer-control:not(.leaflet-control-layers-expanded)
  .leaflet-control-layers-list {
  display: none;
}

.mapml-layer-control.leaflet-control-layers-expanded
  .leaflet-control-layers-toggle {
  display: none;
}

.mapml-layer-control .leaflet-control-layers-toggle {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 40px;
  height: 40px;
  color: #333;
  text-decoration: none;
  /* MapML.js-parity icon: stacked-layers SVG data URI, verbatim from
     MapML.js/src/mapml.css (line 303). Scaled proportionally for our
     40 x 40 button (MapML.js uses 34px inside a 44px button). */
  background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' height='24' width='24'%3E%3Cpath d='M0 0h24v24H0V0z' fill='none'/%3E%3Cpath d='m11.99 18.54-7.37-5.73L3 14.07l9 7 9-7-1.63-1.27zM12 16l7.36-5.73L21 9l-9-7-9 7 1.63 1.27L12 16zm0-11.47L17.74 9 12 13.47 6.26 9 12 4.53z'/%3E%3C/svg%3E");
  background-repeat: no-repeat;
  background-position: center;
  background-size: 30px;
}

.mapml-layer-control.leaflet-control-layers-expanded {
  padding: 0;
}

.mapml-layer-control .leaflet-control-layers-list {
  padding: 0;
  min-width: 180px;
}

/* A list taller than the map scrolls (LayerControl #fitToMap); from
   leaflet.css. */
.mapml-layer-control .leaflet-control-layers-scrollbar {
  overflow-y: scroll;
  overflow-x: hidden;
  padding-right: 5px;
}

/* Neutralise the browser default <fieldset> border, padding, margin and
 * min-inline-size for every fieldset inside the layer control. MapML.js
 * gets this for free from leaflet.css; we don't ship leaflet.css so the
 * outer .leaflet-control-layers-overlays wrapper and inner items would
 * otherwise render with the UA's groove border and ~0.75em padding. */
.mapml-layer-control fieldset {
  border: none;
  margin: 0;
  padding: 0;
  min-inline-size: 0;
}

.mapml-layer-control .leaflet-control-layers-overlays {
  min-height: 0;
}

/* MapLibre's default '.maplibregl-ctrl-group' rules assume each control is
 * a stack of single 29x29 buttons. Our layer control places multiple
 * buttons side-by-side inside each layer row, so we have to neutralise
 * the rules that would otherwise paint a hairline border above every
 * adjacent button, force 'display: block', and shrink them to 29x29. */
.mapml-layer-control button + button {
  border-top: 0;
}

.mapml-layer-control button.mapml-button {
  display: flex;
  width: auto;
  height: auto;
}

.mapml-layer-control button.mapml-button:focus {
  box-shadow: none;
}

/* Restore a visible keyboard focus ring on the remove / settings buttons
 * inside each layer & extent fieldset. MapLibre's control CSS resets
 * outline and paints its own focus box-shadow; the .mapml-button reset
 * above then removes that box-shadow. Without this rule, tabbing from
 * the checkbox to the ✕ or the settings gear leaves no visible focus
 * marker. Uses :focus-visible so mouse clicks don't leave a persistent
 * ring, matching browser conventions. */
.mapml-layer-control button.mapml-button:focus-visible {
  outline: 2px solid -webkit-focus-ring-color;
  outline: 2px solid Highlight;
  outline-offset: -2px;
}

/* Draw the checkbox's keyboard focus ring around the whole
 * layer/sub-layer name label instead of just the tiny checkbox glyph.
 * The checkbox is nested inside label.mapml-layer-item-toggle, so
 * :has(:focus-visible) lifts the outline up to the label. The nested
 * checkbox's own outline is suppressed to avoid a doubled ring. */
label.mapml-layer-item-toggle:has(:focus-visible) {
  outline: 2px solid -webkit-focus-ring-color;
  outline: 2px solid Highlight;
  outline-offset: -2px;
  border-radius: 2px;
}
label.mapml-layer-item-toggle:has(:focus-visible)
  input[type='checkbox']:focus-visible {
  outline: none;
}

/* Per-layer / per-extent fieldsets */

.mapml-layer-item,
.mapml-layer-item * {
  box-sizing: border-box;
}

.mapml-layer-item,
.mapml-layer-grouped-extents,
.mapml-layer-extent {
  background-color: #fff;
  border: 1px solid #fff;
  margin: 0;
  padding: 0;
  /* 40px matches the collapsed toggle + standalone controls, so a single-layer
     control doesn't grow (shifting controls below) when expanded on hover. */
  min-height: 40px;
}

.mapml-layer-item:first-of-type,
.mapml-layer-extent:first-of-type {
  border-top-left-radius: 4px;
  border-top-right-radius: 4px;
}

.mapml-layer-item:last-of-type,
.mapml-layer-extent:last-of-type {
  border-bottom-left-radius: 4px;
  border-bottom-right-radius: 4px;
}

.mapml-layer-item:not(:last-of-type) {
  border-bottom: 1px solid #e3e3e3;
}

.mapml-layer-item-properties {
  align-items: center;
  display: flex;
  justify-content: space-between;
  padding-inline-start: 0.5rem;
}

.mapml-layer-item-controls {
  margin-inline-start: auto;
  align-items: center;
  display: flex;
  justify-content: center;
}

.mapml-layer-item-remove-control,
.mapml-layer-item-settings-control {
  align-items: center;
  display: flex;
  justify-content: center;
  min-height: 40px;
  min-width: 40px;
  height: 40px;
  width: 40px;
}

.mapml-layer-item-controls button span {
  font-size: large;
  font-weight: 900;
  vertical-align: middle;
}

.mapml-layer-item-controls button svg {
  vertical-align: text-bottom;
}

label.mapml-layer-item-toggle {
  display: inline-flex;
  align-items: center;
  width: 100%;
  min-height: 40px;
  cursor: pointer;
}

.mapml-layer-item-name,
.mapml-extent-item-name {
  word-break: break-word;
  padding-block-start: 0.25rem;
  padding-block-end: 0.25rem;
  padding-inline-start: 0.25rem;
  padding-inline-end: 1rem;
}

.mapml-layer-item-name a {
  color: revert;
}

.mapml-layer-item-legend-link {
  display: inline-block;
  margin-block-start: 0.25rem;
}

.mapml-layer-item-legend-image {
  display: block;
  max-width: min(100%, 16rem);
  height: auto;
  border: 1px solid #e3e3e3;
  border-radius: 2px;
}

/* Generic seamless button */
.mapml-button {
  background-color: transparent;
  border: none;
  border-radius: 0;
  color: inherit;
  font: inherit;
  line-height: inherit;
  margin: 0;
  padding: 0;
  overflow: hidden;
  text-align: inherit;
  text-transform: none;
  -webkit-appearance: none;
  -moz-appearance: none;
  appearance: none;
  cursor: pointer;
}

button.mapml-button:disabled,
.mapml-button[aria-disabled='true'] {
  color: #bbb;
}

.mapml-button-icon {
  pointer-events: none;
}

.mapml-button-icon svg {
  fill: currentColor;
}

/* Collapsible settings panel */

.mapml-layer-item-settings > * {
  display: block;
  padding-block-start: 0.25rem;
  padding-block-end: 0.25rem;
  padding-inline-start: 2rem;
  padding-inline-end: 1rem;
}

.mapml-control-layers > :not(summary) {
  display: block;
  margin-block-start: 5px;
  margin-inline-start: 15px;
  width: calc(100% - 15px);
}

.mapml-layer-item-settings summary {
  cursor: pointer;
  -webkit-user-select: none;
  -moz-user-select: none;
  -ms-user-select: none;
  user-select: none;
}

.mapml-layer-item-settings .mapml-control-layers summary label {
  pointer-events: none !important;
}

/* Extents inside settings */

.mapml-layer-item-settings .mapml-layer-extent {
  padding-inline-start: 1.8rem;
}

.mapml-layer-item-settings .mapml-layer-extent .mapml-layer-item-properties {
  padding-inline-start: 0;
}

.mapml-layer-item-settings .mapml-layer-extent .mapml-layer-item-details {
  padding-inline-start: 1.6rem;
}

/* Drag-reorder visual cue: while the user is dragging a layer or
 * extent fieldset, the parent container gets mapml-draggable so
 * every child (and its descendants) shows the row-resize cursor.
 * Matches MapML.js's mapml.css rule of the same name. */
.mapml-draggable,
.mapml-draggable * {
  cursor: row-resize;
}

/* Disabled layer/extent fieldsets show their name in italic. Matches
 * MapML.js's mapml.css rule but also targets .mapml-layer-item-disabled
 * (added by MapLayer/MapExtent.getLayerControlHTML) because we don't
 * put aria-disabled on the outer fieldset — that would cascade the
 * disabled state to descendants including the remove/settings buttons,
 * breaking the context-menu contract MapML.js preserves for disabled
 * layers. */
.leaflet-control-layers-overlays fieldset:disabled span.mapml-layer-item-name,
.leaflet-control-layers-overlays fieldset.mapml-layer-item-disabled span.mapml-layer-item-name,
.leaflet-control-layers-overlays fieldset.mapml-layer-item-disabled span.mapml-extent-item-name {
  font-style: italic;
}

/* Visually-hidden ARIA live region used by MapmlScaleControl to
 * announce the current scale to screen readers. Same rules as
 * MapML.js's mapml.css. */
.mapml-screen-reader-output-scale {
  clip: rect(0 0 0 0);
  clip-path: inset(50%);
  height: 1px;
  overflow: hidden;
  position: absolute;
  white-space: nowrap;
  width: 1px;
}

/* Visually-hidden ARIA live region used by the announceMovement
 * feature (M.options.announceMovement) to spell out zoom / pan /
 * bounds events. Same rules as MapML.js's .mapml-screen-reader-output
 * in mapml.css. Mounted directly under the viewer's shadow root
 * ahead of the container so shadowRoot.querySelector('output')
 * finds this one before the scale-control output. */
.mapml-screen-reader-output {
  clip: rect(0 0 0 0);
  clip-path: inset(50%);
  height: 1px;
  overflow: hidden;
  position: absolute;
  white-space: nowrap;
  width: 1px;
}

/* Scale control: keyboard focus ring. MapLibre's control CSS doesn't
 * paint a visible focus indicator; matches the pattern used by the
 * mapml-button rule above. */
.mapml-control-scale:focus-visible {
  outline: 2px solid -webkit-focus-ring-color;
  outline: 2px solid Highlight;
  outline-offset: 2px;
}

[hidden] {
  display: none !important;
}
`;
