/**
 * Stylesheet for the {@link StaticButton} top-right toggle control. Sized 40x40
 * with a 24px glyph to match the layer control and the other top-right controls.
 *
 * The viewer's column layout owns the vertical offset: the static button stacks
 * above the opt-in feature-index button and below the layer control, matching
 * MapML-MapLibre's top-right order (layer control, compass, view, static,
 * feature-index) so the stacking/tab order is identical across ports.
 */
export const staticControlCss = /* css */ `
.mapml-static-button {
  right: .5em;
  /* Match the layer control's box model exactly. As an .ol-control this element
     otherwise inherits ol.css's 2px padding + translucent background and loses
     the border/shadow. font-size must match too: 'right: .5em' resolves against
     the element's own font-size (16px inherited vs the layer control's 12px). */
  font-size: 12px;
  padding: 0;
  background-color: #fff;
  border: 1px solid #e3e3e3;
  border-radius: 4px;
  box-shadow: rgb(0 0 0 / 30%) 0px 1px 4px -1px;
}

.mapml-static-button button.mapml-button {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 40px;
  height: 40px;
  /* Cancel ol.css's .ol-control button margin (1px) so the container stays
     40px wide, aligned with the layer-control pill above it. */
  margin: 0;
  padding: 0;
  color: #333;
  background-color: #fff;
  border: none;
  border-radius: 4px;
  cursor: pointer;
}

.mapml-static-button button.mapml-button svg {
  display: block;
  width: 24px;
  height: 24px;
}

/* Drop ol.css's gray hover/focus outline and draw the shared focus ring. */
.mapml-static-button > button:hover,
.mapml-static-button > button:focus:not(:focus-visible) {
  outline: none;
}
.mapml-static-button > button:focus-visible {
  outline: 2px solid var(--mapml-focus-ring-color);
  outline-offset: 1px;
}
`;
