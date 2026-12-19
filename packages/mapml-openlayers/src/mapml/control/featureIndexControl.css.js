/**
 * Stylesheet for the {@link FeatureIndexControl} top-right megaphone button.
 * Sized 40x40 with a 24px glyph to match the other controls. The glyph is an
 * inline SVG drawn in the button's `color`, so the disabled state greys it
 * the way MapML.js greys its disabled buttons.
 */

export const featureIndexControlCss = /* css */ `
.mapml-feature-index-button {
  /* The viewer's column layout owns the vertical offset (stacked below the
     other top-right controls); this file only styles the box. */
  right: .5em;
  /* Match the layer control's box model exactly. As an .ol-control this element
     otherwise inherits ol.css's 2px padding + translucent background and loses
     the border/shadow, so it looks different from and sits misaligned with the
     layer control pill above it. font-size must match too: 'right: .5em'
     resolves against the element's own font-size (16px inherited vs the layer
     control's 12px), which otherwise offsets the right edge by 2px. */
  font-size: 12px;
  padding: 0;
  background-color: #fff;
  border: 1px solid #e3e3e3;
  border-radius: 4px;
  box-shadow: rgb(0 0 0 / 30%) 0px 1px 4px -1px;
}

.mapml-feature-index-button button.mapml-button {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 40px;
  height: 40px;
  /* Cancel ol.css's .ol-control button margin (1px), which otherwise makes
     the container 2px wider than the 40px layer-control pill. */
  margin: 0;
  padding: 0;
  color: #333;
  background-color: #fff;
  border: none;
  border-radius: 4px;
  cursor: pointer;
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

/* OL's ol.css puts a 1px solid subtle-gray outline on .ol-control button for
   both :hover and :focus. Drop it and draw the shared focus ring so every
   control shows the same indicator (see --mapml-focus-ring-color on :host). */
.mapml-feature-index-button > button:hover,
.mapml-feature-index-button > button:focus:not(:focus-visible) {
  outline: none;
}
.mapml-feature-index-button > button:focus-visible {
  outline: 2px solid var(--mapml-focus-ring-color);
  outline-offset: 1px;
}

.mapml-feature-index-button .mapml-feature-index-button-icon {
  display: block;
  width: 24px;
  height: 24px;
}
`;
