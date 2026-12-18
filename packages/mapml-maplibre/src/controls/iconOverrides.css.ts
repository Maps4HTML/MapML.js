/**
 * MapML.js-parity overrides for MapLibre's built-in control icons.
 *
 * MapLibre paints its zoom + fullscreen buttons as SVG background-images
 * on the `.maplibregl-ctrl-icon` span inside each button. MapML.js
 * (Leaflet) uses:
 *
 *   - text glyphs `+` / `−` for the zoom in / out buttons, and
 *   - a distinctive fold-corner arrow sprite for enter / exit fullscreen
 *     (26 × 52 sprite in `src/mapml.css`, `.leaflet-control-fullscreen a`).
 *
 * These rules substitute MapML.js's assets in for MapLibre's defaults so
 * the visual identity carries over. Selectors are scoped through
 * `.maplibregl-ctrl` to avoid colliding with any non-control button that
 * might live under the viewer's shadow root.
 *
 * NOTE: MapLibre's `FullscreenControl` swaps the button's own class name
 * between `.maplibregl-ctrl-fullscreen` (enter) and `.maplibregl-ctrl-shrink`
 * (exit) — it does NOT keep the button and toggle a state class. So we
 * paint the same sprite on both classes, choosing the frame via
 * `background-position`.
 */

/**
 * MapML.js's fullscreen sprite, verbatim from
 * `MapML.js/src/mapml.css` (`.leaflet-control-fullscreen a`). The
 * artwork is 26 × 52: rows 0..25 are the "enter" state (arrows folding
 * outward), rows 26..51 are the "exit" state (arrows folding inward).
 * MapML.js up-scales it to 38 × 76 via `background-size` and positions
 * at `3px 3px` (enter) / `3px -35px` (exit).
 */
const FULLSCREEN_SPRITE_URL =
  // eslint-disable-next-line @typescript-eslint/quotes -- data URI must stay one string
  "url(\"data:image/svg+xml,%0A%3Csvg width='26' height='52' xmlns='http://www.w3.org/2000/svg' xmlns:xlink='http://www.w3.org/1999/xlink'%3E%3Cg transform='translate(0 -1000.4)'%3E%3Cuse transform='translate(0 26)' width='100%25' height='100%25' xlink:href='%23a'/%3E%3Cuse transform='translate(0 26)' width='100%25' height='100%25' xlink:href='%23b'/%3E%3Cuse transform='translate(0 26)' width='100%25' height='100%25' xlink:href='%23c'/%3E%3Cuse transform='translate(0 26)' width='100%25' height='100%25' xlink:href='%23d'/%3E%3Cpath id='a' transform='translate(0 1000.4)' d='M5 15v6h6v-2H7v-4z' color='%23000' fill='%23000'/%3E%3Cpath id='b' transform='translate(0 1000.4)' d='M21 15v6h-6v-2h4v-4z' color='%23000' fill='%23000'/%3E%3Cpath d='M10 1037.4v4l1 1h4l1-1v-4l-1-1h-4z' color='%23000' fill='%23000'/%3E%3Cpath id='d' d='M5 1011.4v-6h6v2H7v4z' color='%23000' fill='%23000'/%3E%3Cpath id='c' d='M21 1011.4v-6h-6v2h4v4z' color='%23000' fill='%23000'/%3E%3C/g%3E%3C/svg%3E\")";

/**
 * MapML.js's attribution-summary icon, verbatim from
 * `MapML.js/src/mapml/control/AttributionButton.js` `_update()`. It's
 * Material Design's info-outline glyph: a hollow circle with a solid
 * `i` inside. MapML.js embeds the SVG directly in the DOM using
 * `fill="currentColor"`; we serve it as a background-image so the fill
 * has to be an explicit colour — MapML.js's default `color: currentColor`
 * on `.leaflet-container .leaflet-control-attribution` resolves to
 * `#000` for its light chrome, so we bake in `#000` here.
 */
const ATTRIB_INFO_SVG_URL =
  // eslint-disable-next-line @typescript-eslint/quotes -- data URI must stay one string
  "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='%23000'%3E%3Cpath d='M0 0h24v24H0V0z' fill='none'/%3E%3Cpath d='M11 7h2v2h-2zm0 4h2v6h-2zm1-9C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm0 18c-4.41 0-8-3.59-8-8s3.59-8 8-8 8 3.59 8 8-3.59 8-8 8z'/%3E%3C/svg%3E\")";

/**
 * MapML.js-parity geolocate icon. MapML.js's `GeolocationButton` wraps
 * `leaflet.locatecontrol`, which renders FontAwesome's `location-arrow`
 * glyph — a solid paper-airplane pointing upper-right. Material
 * Design's `near_me` has the same silhouette, so we use it as a
 * dependency-free stand-in.
 *
 * `leaflet.locatecontrol` communicates state via fill colour on the
 * same silhouette (see its own CSS, `L.Control.Locate.css`):
 *   - OFF        → `black`
 *   - ACTIVE     → `rgb(32, 116, 182)`  (blue)   — Leaflet's `.active`
 *                                                  (tracking, not following)
 *   - FOLLOWING  → `rgb(252, 132, 40)`  (orange) — Leaflet's `.following`
 *                                                  (tracking + centred on user)
 *
 * MapLibre's `GeolocateControl` uses class modifiers on the button:
 *   - default (no modifier)              → OFF
 *   - `.maplibregl-ctrl-geolocate-active`     → FOLLOWING (ACTIVE_LOCK)
 *   - `.maplibregl-ctrl-geolocate-background` → ACTIVE, not following
 *                                                (user panned away)
 * so we emit three separately-tinted background-images and let the
 * later cascade rules for `-active` / `-background` win over the base
 * black icon. WAITING and ACTIVE_ERROR keep the black icon — MapML.js
 * doesn't distinguish those visually either (leaflet.locatecontrol
 * swaps to a black spinner glyph, but that's out of scope here).
 */
const GEOLOCATE_ARROW_SVG_URL_BLACK =
  // eslint-disable-next-line @typescript-eslint/quotes -- data URI must stay one string
  "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='%23000'%3E%3Cpath d='M21 3L3 10.53v.98l6.84 2.65L12.48 21h.98L21 3z'/%3E%3C/svg%3E\")";
// FOLLOWING (ACTIVE_LOCK): orange rgb(252, 132, 40) = #fc8428
const GEOLOCATE_ARROW_SVG_URL_ORANGE =
  // eslint-disable-next-line @typescript-eslint/quotes -- data URI must stay one string
  "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='%23fc8428'%3E%3Cpath d='M21 3L3 10.53v.98l6.84 2.65L12.48 21h.98L21 3z'/%3E%3C/svg%3E\")";
// BACKGROUND (last-known): blue rgb(32, 116, 182) = #2074b6
const GEOLOCATE_ARROW_SVG_URL_BLUE =
  // eslint-disable-next-line @typescript-eslint/quotes -- data URI must stay one string
  "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='%232074b6'%3E%3Cpath d='M21 3L3 10.53v.98l6.84 2.65L12.48 21h.98L21 3z'/%3E%3C/svg%3E\")";

export const iconOverridesCss = /* css */ `
/* MapML.js sizes its control buttons at 39 x 40 with a 1px border
   (Leaflet default), and MapLibre defaults to 29 x 29 with a 2px
   box-shadow ring. Split the difference at a uniform 40 x 40 and
   trim the ring to 1px to match MapML.js's border weight.

   The box-shadow selector must include :not(:empty) to out-specify
   MapLibre's own .maplibregl-ctrl-group:not(:empty) rule. */
.maplibregl-ctrl-group:not(:empty) {
  box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.1);
}
.maplibregl-ctrl-group button {
  width: 40px;
  height: 40px;
}

/* Zoom in / out: replace MapLibre's plus/minus SVG background on the
   icon span with MapML.js-parity text glyphs. Content goes through the
   span's own ::before so the button's default flex-centering (from
   MapLibre) keeps the glyph optically centred. */
.maplibregl-ctrl-group button.maplibregl-ctrl-zoom-in .maplibregl-ctrl-icon,
.maplibregl-ctrl-group button.maplibregl-ctrl-zoom-out .maplibregl-ctrl-icon {
  background-image: none;
  display: flex;
  align-items: center;
  justify-content: center;
  font-family: 'Lucida Console', Monaco, monospace;
  font-size: 30px;
  font-weight: 700;
  line-height: 1;
  color: #333;
}
.maplibregl-ctrl-group button.maplibregl-ctrl-zoom-in .maplibregl-ctrl-icon::before {
  content: '+';
}
.maplibregl-ctrl-group button.maplibregl-ctrl-zoom-out .maplibregl-ctrl-icon::before {
  content: '\\2212'; /* U+2212 MINUS SIGN — matches Leaflet's default glyph */
}

/* Fullscreen enter / exit: MapML.js's sprite. MapLibre swaps the button
   class between .maplibregl-ctrl-fullscreen (enter) and
   .maplibregl-ctrl-shrink (exit), so we set the same sprite on both and
   choose which half via background-position.

   Sizing: MapML.js/src/mapml.css uses background-size: 38px 76px inside
   its 44 x 44 button. Scaled proportionally for our 40 x 40 button:
   34 x 68 sprite, position 3px 3px (enter) / 3px -31px (exit). */
.maplibregl-ctrl-group button.maplibregl-ctrl-fullscreen .maplibregl-ctrl-icon,
.maplibregl-ctrl-group button.maplibregl-ctrl-shrink .maplibregl-ctrl-icon {
  background-image: ${FULLSCREEN_SPRITE_URL};
  background-repeat: no-repeat;
  background-size: 34px 68px;
}
.maplibregl-ctrl-group button.maplibregl-ctrl-fullscreen .maplibregl-ctrl-icon {
  background-position: 3px 3px;
}
.maplibregl-ctrl-group button.maplibregl-ctrl-shrink .maplibregl-ctrl-icon {
  background-position: 3px -31px;
}

/* Attribution summary button: MapML.js paints an info-outline glyph
   inside a 30 x 30 white circle (MapML.js/src/mapml.css lines 189-210).
   MapLibre's default is 24 x 24 with a semi-transparent-white bg and
   its own filled 'i' icon. Override to match MapML.js visually. */
.maplibregl-ctrl-attrib .maplibregl-ctrl-attrib-button {
  background-color: #fff;
  background-image: ${ATTRIB_INFO_SVG_URL};
  background-repeat: no-repeat;
  background-position: center;
  background-size: 30px 30px;
  border-radius: 50%;
  width: 30px;
  height: 30px;
}

/* Our 30px icon (above) is wider than MapLibre's stock 24px button, so
   MapLibre's open-popover right padding (28px) leaves the right-most
   link text underneath the icon. Widen it to clear the full 30px circle
   plus a small gap. */
.maplibregl-ctrl-bottom-right > .maplibregl-ctrl-attrib.maplibregl-compact-show,
.maplibregl-ctrl-attrib.maplibregl-compact-show {
  padding-right: 34px;
}

/* MapLibre pins the summary button to top:0, so when the map narrows and
   the attribution links wrap to multiple lines the icon drifts to the
   top of the pill. Pin it to the bottom-right corner instead so it stays
   put as the text block grows upward. */
.maplibregl-ctrl-attrib .maplibregl-ctrl-attrib-button {
  top: auto;
  bottom: 0;
}

/* Geolocate button: replace MapLibre's compass-crosshair SVG with
   MapML.js's paper-airplane arrow (Material Design near_me — same
   silhouette as leaflet.locatecontrol's FontAwesome location-arrow).
   Sized 24 x 24 centred inside the 40 x 40 button.

   MapML.js communicates tracking state via icon fill colour rather
   than glyph swap (see leaflet.locatecontrol's L.Control.Locate.css):
     - default   -> black arrow
     - active    (following, ACTIVE_LOCK) -> orange arrow
     - background (last-known, panned away) -> blue arrow

   SPECIFICITY NOTE: MapLibre's own maplibre-gl.css targets state
   variants with a compound selector:
     .maplibregl-ctrl button.maplibregl-ctrl-geolocate.maplibregl-ctrl-geolocate-active .maplibregl-ctrl-icon
   which is (0,4,1). We must match or exceed that — and appear later
   in source order — to win the cascade. Hence every state override
   below uses the same compound .maplibregl-ctrl-geolocate.<state>
   shape. The OFF-state rule only needs (0,3,1) because MapLibre's
   corresponding rule is also (0,3,1) and ours comes later. */
.maplibregl-ctrl-group button.maplibregl-ctrl-geolocate .maplibregl-ctrl-icon {
  background-image: ${GEOLOCATE_ARROW_SVG_URL_BLACK};
  background-repeat: no-repeat;
  background-position: center;
  background-size: 24px 24px;
}
.maplibregl-ctrl-group button.maplibregl-ctrl-geolocate.maplibregl-ctrl-geolocate-waiting .maplibregl-ctrl-icon,
.maplibregl-ctrl-group button.maplibregl-ctrl-geolocate.maplibregl-ctrl-geolocate-active-error .maplibregl-ctrl-icon,
.maplibregl-ctrl-group button.maplibregl-ctrl-geolocate.maplibregl-ctrl-geolocate-background-error .maplibregl-ctrl-icon {
  background-image: ${GEOLOCATE_ARROW_SVG_URL_BLACK};
  background-repeat: no-repeat;
  background-position: center;
  background-size: 24px 24px;
}
.maplibregl-ctrl-group button.maplibregl-ctrl-geolocate.maplibregl-ctrl-geolocate-active .maplibregl-ctrl-icon {
  background-image: ${GEOLOCATE_ARROW_SVG_URL_ORANGE};
  background-repeat: no-repeat;
  background-position: center;
  background-size: 24px 24px;
}
.maplibregl-ctrl-group button.maplibregl-ctrl-geolocate.maplibregl-ctrl-geolocate-background .maplibregl-ctrl-icon {
  background-image: ${GEOLOCATE_ARROW_SVG_URL_BLUE};
  background-repeat: no-repeat;
  background-position: center;
  background-size: 24px 24px;
}
`;
