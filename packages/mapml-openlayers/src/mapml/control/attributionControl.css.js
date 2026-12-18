/**
 * Attribution-control stylesheet.
 *
 * Restyles OpenLayers' `.ol-attribution` toggle into MapML.js's circular
 * info-outline disclosure button (ported from MapML-MapLibre's
 * `iconOverrides.css.ts`, itself verbatim from MapML.js's
 * `AttributionButton`). The button is a 30 × 30 white circle with the
 * Material Design info-outline glyph; the OL expand/collapse label spans
 * are hidden so only the icon shows in both states.
 */
export const attributionControlCss = /* css */ `
/* ol.css right-aligns the text; MapML.js and MapLibre start-align it. */
.ol-attribution {
  font-family: 'Helvetica Neue', Arial, Helvetica, sans-serif;
  font-size: 12px;
  text-align: start;
}

/* Collapsed: the whole control is just the circular button — strip OL's
   rounded-rectangle container so its corners are fully round. min dims keep
   a 30px box for the absolutely-positioned button (see below). */
.ol-attribution.ol-collapsed {
  background: transparent;
  border-radius: 50%;
  min-width: 30px;
  min-height: 30px;
}

/* Expanded: a tall white pill (MapML.js uses border-radius: 1.5em on a
   30px-min-height bar, so the rounded right end wraps the info circle).
   Flex-center the text so a single line sits level with the button; the
   button is taken out of flow (below) and pinned to the bottom-right. */
.ol-attribution:not(.ol-collapsed) {
  display: flex;
  flex-direction: row;
  align-items: center;
  border-radius: 1.5em;
  min-height: 30px;
  padding: 0;
}

/* Text/links container: pad the right side to clear the 30px button, mirror
   of MapML.js's .mapml-attribution-container padding. On a single line the
   30px-tall pill makes this top-padded text sit level with the button. */
.ol-attribution:not(.ol-collapsed) > ul {
  margin: 0;
  padding: 5px 35px 5px 10px;
}

/* Info toggle pinned to the pill's bottom-right corner (MapML.js positions
   its summary the same way: bottom: 0, flush right). .ol-attribution is
   already position: absolute, so it anchors this button. Staying at bottom
   keeps it from drifting as the text wraps on resize. */
.ol-attribution > button {
  position: absolute;
  bottom: 0;
  right: 0;
  margin: 0;
  background-color: #fff;
  /* MapML.js info-outline glyph (Material Design), baked to #000 fill. */
  background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='%23000'%3E%3Cpath d='M0 0h24v24H0V0z' fill='none'/%3E%3Cpath d='M11 7h2v2h-2zm0 4h2v6h-2zm1-9C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm0 18c-4.41 0-8-3.59-8-8s3.59-8 8-8 8 3.59 8 8-3.59 8-8 8z'/%3E%3C/svg%3E");
  background-repeat: no-repeat;
  background-position: center;
  /* Match MapML-MapLibre: glyph fills the 30px circle (was 24px). */
  background-size: 30px 30px;
  border-radius: 50%;
  width: 30px;
  height: 30px;
}

/* OL's ol.css puts a 1px solid subtle-gray outline on .ol-control button for
   both :hover and :focus, which renders as a thin gray ring on the info circle.
   Drop it and draw the shared focus ring so every control shows the same
   indicator (see --mapml-focus-ring-color on :host). */
.ol-attribution > button:hover,
.ol-attribution > button:focus:not(:focus-visible) {
  outline: none;
}
.ol-attribution > button:focus-visible {
  outline: 2px solid var(--mapml-focus-ring-color);
  outline-offset: 1px;
}

/* Hide the (emptied) OL expand/collapse label spans — the icon is the button. */
.ol-attribution > button span {
  display: none;
}

/* Separate entries with a pipe (MapML.js / MapLibre parity); OL defaults to a
   plain space. */
.ol-attribution ul li:not(:last-child)::after {
  content: ' | ';
}

/* OpenLayers brand mark sized inline in the openlayers.org attribution link. */
img.mapml-ol-logo {
  height: 16px;
  width: auto;
  vertical-align: middle;
  margin-right: 2px;
}

/* W3C Community Group badge aligned with its adjacent text. */
img.mapml-cg-logo {
  vertical-align: middle;
}

/* Keyboard-shortcuts button (left-most attribution entry) + its dialog,
   ported from MapML.js mapml.css (.shortcuts-button / .shortcuts-dialog).
   The compound selector outranks OL's own .ol-control button sizing rule
   (block, 1.375em square, white text), which would otherwise squash the
   label into a tiny circle, and its .ol-touch .ol-control button rule
   (font-size: 1.5em), which would enlarge the label on touch devices. */
.ol-control.ol-attribution .shortcuts-button {
  display: inline-block;
  width: auto;
  height: auto;
  margin: 0;
  padding: 0;
  line-height: inherit;
  vertical-align: baseline;
  color: inherit;
  font: inherit;
  text-align: inherit;
  background: none;
  border: none;
  cursor: pointer;
}

.shortcuts-dialog > button {
  font-size: inherit;
}

/* Modal dialog lives in .mapml-container (not .ol-attribution), so give it
   the same 12px/20px sans-serif face MapML.js/MapLibre inherit from the map
   container (the 20px line-height is what spaces the shortcut rows).
   position: relative anchors the ✕ close button in its top-right corner. */
.shortcuts-dialog {
  position: relative;
  font: 12px/20px 'Helvetica Neue', Arial, Helvetica, sans-serif;
}

.shortcuts-dialog > button.shortcuts-close {
  position: absolute;
  top: 8px;
  right: 8px;
}

.shortcuts-dialog > ul {
  padding: 0;
  list-style-type: none;
}

.shortcuts-dialog > ul > li > kbd {
  background-color: lightgrey;
  padding-right: 4px;
  padding-left: 4px;
  border-radius: 4px;
}
`;
