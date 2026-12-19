/**
 * Stylesheet for the {@link Crosshair}, ported 1:1 from MapML.js's
 * src/mapml.css (`.mapml-crosshair`), positioned against the OL viewport the
 * crosshair is appended to, plus `pointer-events: none` (as the feature index
 * box has) so it never takes a click meant for the map. Its hiding is the
 * `[hidden]` rule in the viewer's shadow styles.
 *
 * The map's focus ring, `.mapml-outline`, is MapML.js's, inset over the map,
 * in the viewer's own focus ring colour. The viewport's own outline is off:
 * the ring stands for it.
 */
export const crosshairCss = /* css */ `
.mapml-crosshair {
  margin: -36px 0 0 -36px;
  width: 72px;
  height: 72px;
  left: 50%;
  top: 50%;
  position: absolute;
  z-index: 10000;
  pointer-events: none;
}
.mapml-outline {
  position: absolute;
  inset: 0;
  pointer-events: none;
  outline: 2px solid var(--mapml-focus-ring-color);
  outline-offset: -3px;
}
.ol-viewport:focus {
  outline: none;
}
`;
