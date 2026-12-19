/**
 * Stylesheet for the {@link ReloadButton} top-left control.
 *
 * MapLibre's default `.maplibregl-ctrl-group button` is a 29×29 px block
 * with no font size set on it, which makes the inherited `↺` glyph
 * render small and off-centre. These rules flex-centre the inner span
 * and size the button to match the rest of our controls (40×40 with a
 * 30px glyph — see `iconOverrides.css`).
 */
export const reloadButtonCss = /* css */ `
.mapml-reload-button button.mapml-button {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 40px;
  height: 40px;
  padding: 0;
  color: #333;
}

.mapml-reload-button .mapml-reload-button-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  height: 100%;
  font-size: 30px;
  font-weight: 700;
  line-height: 1;
}

/* As MapML.js (mapml.css): a disabled button is a #bbb glyph on #f4f4f4. */
.mapml-reload-button button.mapml-button[aria-disabled='true'],
.mapml-reload-button button.mapml-button:disabled {
  color: #bbb;
  background-color: #f4f4f4;
  cursor: default;
}
`;
