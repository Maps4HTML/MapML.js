/**
 * Stylesheet for the {@link ScaleBar} bottom-left control. Ported from MapML.js
 * `mapml.css` `.mapml-control-scale` (bottom-left positioning, room for map-a
 * links) plus the visually hidden `.mapml-screen-reader-output-scale` live
 * region (ported from MapML.js `.mapml-screen-reader-output`).
 *
 * The wrapper keeps `.ol-control` only for OL's absolute corner positioning; its
 * translucent ol.css chrome is reset so only the scale line shows. The inner
 * `.ol-scale-line` (the bar's own markup, see ScaleBar.js) has its
 * ol.css absolute bottom-left positioning neutralized so it flows inside the
 * wrapper instead of pinning to the wrapper's own corner.
 *
 * NOTE: MapML.js also has a block-axis container query
 * (`@container leafletmap (max-height: 250px) { left: 45px }`) that nudges the
 * bar right on very short maps. The OL port declares only an `inline-size`
 * container on `.mapml-container` (see featureIndexOverlay.css.js), so that
 * block-axis query is intentionally not ported here.
 */
export const scaleBarCss = /* css */ `
.mapml-control-scale {
  bottom: 8px; /* Make room for map-a links */
  left: .5em; /* Match the top-left controls' inset from the map edge. */
  padding: 0;
  background: none;
  font-size: 12px;
}

.mapml-control-scale .ol-scale-line {
  position: relative;
  bottom: auto;
  left: auto;
  /* Drop ol.css's translucent pill (background/padding/border-radius) so only
     the inner bar shows, like Leaflet's single open-topped scale bracket. */
  background: none;
  padding: 0;
  border-radius: 0;
}

/* Port Leaflet's .leaflet-control-scale-line look (the reference MapML.js
   uses unchanged): a 2px bracket open at the top, translucent white fill and
   Helvetica typography. ol.css's inner defaults (thin border, 10px font, 1px
   margin) are overridden here. */
.mapml-control-scale .ol-scale-line-inner {
  border: 2px solid #777;
  border-top: none;
  border-radius: 0;
  margin: 0;
  padding: 2px 5px 1px;
  line-height: 1.1;
  box-sizing: border-box;
  background: rgba(255, 255, 255, 0.5);
  text-shadow: 1px 1px #fff;
  color: #333;
  font: 12px/1.5 'Helvetica Neue', Arial, Helvetica, sans-serif;
}

/* Visually hidden ARIA live region read by screen readers on move/focus. */
.mapml-screen-reader-output-scale {
  clip: rect(0 0 0 0);
  clip-path: inset(50%);
  height: 1px;
  overflow: hidden;
  position: absolute;
  white-space: nowrap;
  width: 1px;
}

/* Drop ol.css's gray focus outline on the tab-stop wrapper and draw the shared
   focus ring instead. */
.mapml-control-scale:focus:not(:focus-visible) {
  outline: none;
}
.mapml-control-scale:focus-visible {
  outline: 2px solid var(--mapml-focus-ring-color);
  outline-offset: 1px;
}
`;
