/**
 * Crosshair reticle — the SVG icon and stylesheet for the keyboard-
 * query centre indicator.
 *
 * When a `<mapml-viewer>` has one or more registered
 * `<map-link rel="query">` links (see
 * {@link MapmlViewer.registerQueryLink}) AND the map canvas has
 * keyboard focus, a crosshair reticle is drawn on top of the map at
 * dead centre. Space or Enter then fires a synthetic click at that
 * centre point through the same query-click coordinator that mouse
 * clicks flow through \u2014 so a keyboard user can identify features at
 * the map centre without a pointing device.
 *
 * Behaviour ported from MapML.js's `src/mapml/layers/Crosshair.js` +
 * `QueryHandler._queryTopLayerAtMapCenter`. The SVG shape is the
 * same Leaflet.MapCenterCoord glyph MapML.js re-uses.
 *
 * See BEHAVIOURS.md Q.28.* for the observable-behaviour contract.
 */

/**
 * SVG glyph shown as the centre-of-map indicator. Sourced from
 * `xguaita/Leaflet.MapCenterCoord`'s
 * `src/icons/MapCenterCoordIcon1.svg` and optimised via SVGOMG,
 * matching MapML.js's Crosshair.js byte-for-byte.
 */
export const crosshairSvg = /* html */ `<svg xmlns="http://www.w3.org/2000/svg" xml:space="preserve" viewBox="0 0 100 100"><g stroke="#fff" stroke-linecap="round" stroke-linejoin="round"><circle cx="50.028" cy="50.219" r="3.923" stroke-width="2" color="currentColor" overflow="visible"/><path stroke-width="3" d="M4.973 54.424h31.768a4.204 4.204 0 1 0 0-8.409H4.973A4.203 4.203 0 0 0 .77 50.22a4.203 4.203 0 0 0 4.204 4.205z" color="currentColor" overflow="visible"/><path stroke-width="3" d="M54.232 5.165a4.204 4.204 0 1 0-8.408 0v31.767a4.204 4.204 0 1 0 8.408 0V5.165z"/><path stroke-width="3" d="M99.288 50.22a4.204 4.204 0 0 0-4.204-4.205H63.317a4.204 4.204 0 1 0 0 8.409h31.767a4.205 4.205 0 0 0 4.204-4.205zM45.823 95.274a4.204 4.204 0 1 0 8.409 0V63.506a4.204 4.204 0 1 0-8.409 0v31.768z" color="currentColor" overflow="visible"/></g></svg>`;

/**
 * Stylesheet for the `.mapml-crosshair` reticle. Injected into the
 * viewer's shadow root alongside the other renderer-adjacent
 * stylesheets. Position + size match MapML.js's `mapml.css`
 * (`72px \u00d7 72px` centred at 50%/50% with negative margins for
 * pixel-perfect centring). `pointer-events: none` keeps the reticle
 * from intercepting map interactions.
 *
 * Visibility is controlled by the `hidden` attribute, set by
 * {@link MapmlViewer} whenever keyboard-focus + queryable-layer
 * conditions change \u2014 not by CSS. Simpler, and lets the same
 * install work whether the canvas has native `tabindex` focus, a
 * synthesized proxy focus, or something else in the future.
 */
export const crosshairCss = /* css */ `
.mapml-crosshair {
  position: absolute;
  top: 50%;
  left: 50%;
  width: 72px;
  height: 72px;
  margin: -36px 0 0 -36px;
  pointer-events: none;
  /* Sit above the canvas but below MapLibre's popups (z-index: 3)
     and controls (z-index: 2 / \u2265 3). MapLibre's canvas has no
     explicit z-index so \`1\` puts us just above it. */
  z-index: 1;
}
/* The map's focus ring (MapML.js mapml.css), inset, as MapLibre's
   container clips its overflow. The canvas's own outline is off: the ring
   stands for it. */
.mapml-outline {
  position: absolute;
  inset: 0;
  outline-style: auto;
  outline-offset: -2px;
  pointer-events: none;
  color: initial;
  z-index: 1;
}
.maplibregl-canvas:focus {
  outline: none;
}
`;
