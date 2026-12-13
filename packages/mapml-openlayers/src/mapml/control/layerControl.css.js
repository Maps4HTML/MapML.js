/**
 * Layer-control stylesheet.
 *
 * Ported from MapML.js's `src/mapml.css` (the layer-control rules) with the
 * collapsed-toggle button sizing/styling taken from the MapML-MapLibre port
 * (40 x 40 pill, MapML.js stacked-layers icon scaled to fit). Class names are
 * kept identical to MapML.js / Leaflet so the same selectors keep working:
 *
 *   .mapml-layer-control                — the control container
 *   .leaflet-control-layers-toggle      — the collapsed pill icon
 *   .leaflet-control-layers-expanded    — modifier on the container
 *   .leaflet-control-layers-list        — expanded list wrapper
 *   .mapml-layer-item / .mapml-layer-extent — per-layer / per-extent fieldset
 *
 * Positioning is done here (top-right, absolute) because we don't ship
 * leaflet.css and don't tag the element with `.ol-control`.
 */
export const layerControlCss = /* css */ `
.mapml-layer-control {
  position: absolute;
  top: 0.5em;
  right: 0.5em;
  z-index: 1;
  /* Leaflet's default UI font, normally set on .leaflet-container by leaflet.css
     (which we don't ship in the OL port). */
  font-family: 'Helvetica Neue', Arial, Helvetica, sans-serif;
  font-size: 12px;
  line-height: 1.5;
  color: #333;
  background-color: #fff;
  border: 1px solid #e3e3e3;
  border-radius: 4px;
  box-shadow: rgb(0 0 0 / 30%) 0px 1px 4px -1px;
}

.mapml-layer-control[hidden] {
  display: none;
}

/* Shared focus ring (see --mapml-focus-ring-color on :host) so the layer
   control matches the other controls and the map/feature rings. */
.mapml-layer-control :is(a, button, input):focus-visible {
  outline: 2px solid var(--mapml-focus-ring-color);
  outline-offset: 1px;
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
  /* MapML.js stacked-layers icon (from mapml.css) scaled into the 40x40 pill. */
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

/* A list taller than the map scrolls (LayerControl _fitToMap); from
   leaflet.css. */
.mapml-layer-control .leaflet-control-layers-scrollbar {
  overflow-y: scroll;
  overflow-x: hidden;
  padding-right: 5px;
}

.mapml-layer-control fieldset {
  border: none;
  margin: 0;
  padding: 0;
  min-inline-size: 0;
}

.mapml-layer-control .leaflet-control-layers-overlays {
  min-height: 0;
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

/* While a layer/extent row is being dragged to reorder, show the row-resize
   cursor over the draggable container and its contents. Ported from MapML.js
   mapml.css. */
.mapml-draggable,
.mapml-draggable * {
  cursor: row-resize;
}

/* A <details> toggles when its <summary> is clicked, but the <map-select>
   summary wraps its name in a <label> (for/aria association with the <select>).
   <label> is "interactive content" in the HTML spec: clicking it runs the
   label's own behavior (activate/focus its control) and never reaches the
   summary's toggle, so clicking the name would look inert — only the padding /
   disclosure triangle beside it would open the panel. pointer-events:none takes
   the label out of hit-testing so clicks fall through to the summary and toggle
   the panel, while the label stays for accessibility. Ported from MapML.js
   mapml.css. */
.mapml-layer-item-settings .mapml-control-layers summary label {
  pointer-events: none;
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
`;
