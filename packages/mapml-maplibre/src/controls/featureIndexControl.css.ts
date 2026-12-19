/**
 * Stylesheet for the {@link FeatureIndexControl} top-right button.
 *
 * Sizes the button to match the rest of our controls (40×40 with a 24px
 * glyph, per `viewControl.css` / `staticControl.css`). The glyph is an inline
 * SVG drawn in the button's `color`, so the disabled state greys it the way
 * MapML.js greys its disabled buttons.
 */

export const featureIndexControlCss = /* css */ `
.mapml-feature-index-button button.mapml-button {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 40px;
  height: 40px;
  padding: 0;
  color: #333;
}

/* MapML.js's disabled button: a #bbb glyph on #f4f4f4 (mapml.css). Disabled
   only when the user's preference sets the index, which the map can't
   change. */
.mapml-feature-index-button button.mapml-button[aria-disabled='true'],
.mapml-feature-index-button button.mapml-button[aria-disabled='true']:hover {
  cursor: not-allowed;
  color: #bbb;
  background-color: #f4f4f4;
}

.mapml-feature-index-button .mapml-feature-index-button-icon {
  display: block;
  width: 24px;
  height: 24px;
}
`;
