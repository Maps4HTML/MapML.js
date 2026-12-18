/**
 * Stylesheet for the {@link MapmlSearchControl} top-left control.
 *
 * Ports the `.mapml-search-*` block from MapML.js's
 * `src/mapml.css` so the two renderers present the same button,
 * slide-in panel, input, and results list. Two adaptations from
 * upstream:
 *
 *   1. **Selector specificity.** MapLibre's own `maplibre-gl.css`
 *      styles `.maplibregl-ctrl-group button` (specificity 0,1,1),
 *      which beats a bare `.mapml-search-button` class (0,1,0). We
 *      compound our selectors as `.mapml-search-control
 *      button.mapml-search-button` (0,2,1) so our sizing + flex
 *      centering win the cascade. Same trick
 *      [reloadButton.css.ts](./reloadButton.css) uses.
 *   2. **Button size 40×40** instead of MapML.js's 44×44, matching
 *      the rest of the MapML-MapLibre control set (see
 *      [iconOverrides.css.ts](./iconOverrides.css)) so the search
 *      button stacks visually flush with zoom / reload / fullscreen.
 *
 * Layout contract:
 *   - `.mapml-search-button` is a 40×40 button hosting a 24×24 SVG
 *     magnifier icon, flex-centred.
 *   - `.mapml-search-panel` slides in from the map's left edge
 *     (250px wide, full height) and lives *inside* the MapLibre
 *     `map.getContainer()` element so it clips to the map area.
 *   - `.mapml-search-close` is a small ledge on the panel's right
 *     edge that's only visible when the panel is open.
 */
export const searchControlCss = /* css */ `
/* Search control */
.mapml-search-control {
  z-index: 1000;
}
.mapml-search-control button.mapml-search-button {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 40px;
  height: 40px;
  padding: 0;
  cursor: pointer;
  background: #fff;
  border: none;
  border-radius: 4px;
  color: #333;
}
.mapml-search-control button.mapml-search-button svg {
  display: block;
}
.mapml-search-control button.mapml-search-button:hover {
  background: #f4f4f4;
}
.mapml-search-control button.mapml-search-button[aria-disabled='true'] {
  cursor: default;
  color: #bbb;
}
.mapml-search-control button.mapml-search-button[aria-disabled='true']:hover {
  background: #fff;
}
.mapml-search-panel[hidden] {
  display: none !important;
}
.mapml-search-panel {
  position: absolute;
  top: 0;
  left: 0;
  width: 250px;
  height: 100%;
  background: #fff;
  box-shadow: 2px 0 5px rgba(0, 0, 0, 0.2);
  display: flex;
  flex-direction: column;
  transform: translateX(-100%);
  transition: transform 0.2s ease-in-out;
  z-index: 10000;
}
.mapml-search-panel-open {
  transform: translateX(0);
}
.mapml-search-input {
  width: calc(100% - 16px);
  margin: 8px;
  padding: 6px 8px;
  border: 1px solid #ccc;
  border-radius: 4px;
  font-size: 14px;
  box-sizing: border-box;
}
.mapml-search-input:focus {
  outline: 2px solid #4a90d9;
  border-color: #4a90d9;
}
.mapml-search-results {
  flex: 1;
  overflow-y: auto;
  padding: 0 8px 8px;
}
.mapml-search-result {
  display: block;
  width: 100%;
  padding: 8px;
  border: none;
  border-bottom: 1px solid #eee;
  background: #fff;
  text-align: left;
  font-size: 13px;
  cursor: pointer;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.mapml-search-result:hover {
  background: #f0f0f0;
}
.mapml-search-result:focus {
  outline: 2px solid #4a90d9;
  outline-offset: -2px;
}
.mapml-search-panel button.mapml-search-close {
  position: absolute;
  right: -24px;
  top: 50%;
  transform: translateY(-50%);
  width: 24px;
  height: 36px;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 0;
  cursor: pointer;
  background: #fff;
  border: 1px solid #ccc;
  border-left: none;
  border-radius: 0 4px 4px 0;
  box-shadow: 2px 0 3px rgba(0, 0, 0, 0.1);
  visibility: hidden;
  color: #333;
}
.mapml-search-panel button.mapml-search-close svg {
  display: block;
}
.mapml-search-panel-open button.mapml-search-close {
  visibility: visible;
}
`;
