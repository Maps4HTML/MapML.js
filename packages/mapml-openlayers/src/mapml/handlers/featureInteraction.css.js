/**
 * Stylesheet for {@link FeatureInteraction}'s hover tooltip and click popup,
 * injected into the viewer's shadow root next to the other control styles.
 * The popup content wrapper keeps MapML.js's `.mapml-popup-content` class so
 * authored property markup styles the same across the sibling ports.
 */
export const featureInteractionCss = `
.mapml-feature-tooltip {
  padding: 2px 8px;
  background: #fff;
  border: 1px solid #b0b0b0;
  border-radius: 3px;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.4);
  font: 12px/1.4 system-ui, sans-serif;
  color: #222;
  white-space: nowrap;
  pointer-events: none;
}

.mapml-popup {
  position: relative;
  min-width: 165px;
  max-width: 280px;
  padding: 10px 14px 8px;
  background: #fff;
  border-radius: 6px;
  box-shadow: 0 3px 14px rgba(0, 0, 0, 0.4);
}

.mapml-popup-content {
  max-height: 200px;
  overflow: auto;
  font: 13px/1.4 system-ui, sans-serif;
  color: #222;
}

.mapml-popup-content table {
  border-collapse: collapse;
}

.mapml-popup-close-button {
  position: absolute;
  top: 2px;
  right: 4px;
  padding: 0 4px;
  border: none;
  background: transparent;
  font-size: 18px;
  line-height: 1;
  color: #6b6b6b;
  cursor: pointer;
}

.mapml-popup-close-button:hover {
  color: #222;
}

.mapml-zoom-link {
  display: block;
  margin-top: 8px;
  font: 13px/1.4 system-ui, sans-serif;
  color: #1a73e8;
  text-align: center;
}

/* --- Popup skip-button navigation bar (ported from MapML.js MapLayer.js) --- */
.mapml-popup-divider {
  margin: 8px 0 6px;
  border: none;
  border-top: 1px solid #ddd;
}

.mapml-focus-buttons {
  display: block;
  text-align: center;
  white-space: nowrap;
  user-select: none;
}

.mapml-focus-buttons button {
  display: inline-block;
  padding: 0;
  width: 44px;
  height: 44px;
  min-width: 44px;
  min-height: 44px;
  line-height: 44px;
}

.mapml-popup-button {
  padding: 0 4px;
  border: none;
  text-align: center;
  font: 16px/14px Tahoma, Verdana, sans-serif;
  color: inherit;
  text-decoration: none;
  font-weight: bold;
  background: transparent;
  white-space: nowrap;
  box-sizing: border-box;
  width: 44px;
  height: 44px;
  line-height: 44px;
  cursor: pointer;
}

.mapml-popup-button:hover {
  background: #f0f0f0;
}

.mapml-feature-count {
  display: inline;
  white-space: nowrap;
  text-align: center;
  padding: 0 5px;
  line-height: 44px;
}

/* --- Focusable proxies over canvas-rendered features (a11y) --- */
.mapml-feature-focus-layer {
  position: absolute;
  inset: 0;
  pointer-events: none;
  overflow: hidden;
}

.mapml-feature-focus-layer .mapml-feature-focus-proxy {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: 0;
  border: 0;
  background: transparent;
  color: transparent;
  overflow: hidden;
  transform: translate(-50%, -50%);
  outline: none;
}

.mapml-feature-focus-ring {
  position: absolute;
  box-sizing: border-box;
  outline: 2px solid var(--mapml-focus-ring-color);
  outline-offset: 2px;
  pointer-events: none;
}

/* --- Hover preview of a linked feature's href (ported from mapml.css) --- */
.mapml-link-preview {
  position: absolute;
  left: 0;
  bottom: 0;
  background-color: rgb(222, 225, 230);
  border-radius: 0 5px 0 0;
  z-index: 1050;
  max-width: 60%;
  pointer-events: none;
  /* Leaflet's UI font, which MapML.js's preview inherits from .leaflet-container */
  font: 12px/1.5 'Helvetica Neue', Arial, Helvetica, sans-serif;
}

.mapml-link-preview > p {
  margin: 3px 5px 2px 3px;
  color: rgb(60, 64, 67);
  text-overflow: ellipsis;
  overflow-x: hidden;
  white-space: nowrap;
}
`;
