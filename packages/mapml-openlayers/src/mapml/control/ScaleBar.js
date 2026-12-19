/**
 * `ScaleBar` — bottom-left control showing the map scale, ported from MapML.js
 * `src/mapml/control/ScaleBar.js` (a Leaflet `Control.Scale` subclass) to an
 * OpenLayers `ol/control/Control`.
 *
 * The bar is Leaflet's `Control.Scale`, not `ol/control/ScaleLine`, so it reads
 * the same as MapML.js's (mapml-test docs/CONTRACT.md, "Scale bar"): the
 * great-circle distance across the 100px from the map's left edge, at half its
 * height, rounded down to 1, 2, 3 or 5 times a power of ten, the bar drawn that
 * fraction of 100px. ScaleLine measures at the view centre and rounds to 1, 2
 * or 5 with a 64px minimum, so in a conic CRS such as CBMTILE it announced e.g.
 * "3.5 centimeters to 5000 kilometers" where MapML.js says "1.8 centimeters to
 * 2000 kilometers".
 *
 * a11y contract (the reason MapML.js wraps the plain scale line): the outer
 * container is a tab stop (`tabindex=0`) carrying an `aria-label` that spells the
 * scale out in full words — e.g. "2.6 centimeters to 100 meters" — and a visually
 * hidden `role=status aria-live=polite` output (`.mapml-screen-reader-output-scale`)
 * re-announces it whenever the map is zoomed/panned or (re)focused, so screen
 * reader users hear the current scale. The unit abbreviations ("m", "km", "ft",
 * "mi") are expanded to words for that text.
 *
 * metric vs imperial follows `M.options.announceScale` (the MapML.js option),
 * normalized here the same way MapML.js normalizes it.
 */
import Control from 'ol/control/Control.js';
import { transform } from 'ol/proj.js';
import { getDistance } from 'ol/sphere.js';

// Leaflet's Control.Scale `maxWidth`, and Leaflet's `CRS.Earth.R`, which every
// MapML.js CRS uses for `map.distance`.
const MAX_WIDTH = 100;
const EARTH_RADIUS = 6371000;

export class ScaleBar extends Control {
  constructor(viewer) {
    const container = document.createElement('div');
    // `.ol-control` gives the wrapper OL's absolute corner positioning; the CSS
    // resets its chrome so only the scale line shows. `tabindex=0` makes it a
    // tab stop whose `aria-label` a screen reader reads (MapML.js does the same).
    container.className = 'mapml-control-scale ol-unselectable ol-control';
    container.setAttribute('tabindex', '0');
    super({ element: container });

    this._viewer = viewer;

    // Normalize M.options.announceScale exactly like MapML.js's viewer, then
    // pick one unit family (Leaflet could show two lines; the output, like
    // MapML.js's, reads the metric one whenever it is shown).
    let scaleValue = window.M.options.announceScale;
    if (scaleValue === 'metric') scaleValue = { metric: true, imperial: false };
    if (scaleValue === 'imperial')
      scaleValue = { metric: false, imperial: true };
    this._metric = !(scaleValue && scaleValue.metric === false);

    // Leaflet's scale line markup; the classes are ol.css's, restyled to
    // Leaflet's look by scaleBar.css.js.
    const line = document.createElement('div');
    line.className = 'ol-scale-line';
    this._line = document.createElement('div');
    this._line.className = 'ol-scale-line-inner';
    line.appendChild(this._line);
    container.appendChild(line);
  }

  setMap(map) {
    const prev = this.getMap();
    if (prev && !map) {
      this._teardown(prev);
    }
    super.setMap(map);
    if (map) {
      // Redraw the bar with every frame, as ScaleLine did (a resize moves the
      // left edge without a moveend).
      this._onPostRender = () => this._updateScale();
      map.on('postrender', this._onPostRender);

      // Visually hidden live region (the OL analog of MapML.js inserting the
      // output into map._container is the map viewport).
      const output = document.createElement('output');
      output.setAttribute('role', 'status');
      output.setAttribute('aria-live', 'polite');
      output.setAttribute('aria-atomic', 'true');
      output.className = 'mapml-screen-reader-output-scale';
      map.getViewport().appendChild(output);
      this._output = output;

      this._onMoveEnd = () => {
        // OL dispatches `moveend` from renderFrame_ BEFORE `postrender`, and
        // the bar redraws on `postrender` — so reading it now yields the
        // previous frame. Defer to this frame's postrender, which runs after
        // the bar's (registered earlier) has redrawn it.
        map.once('postrender', () => this._updateOutput());
      };
      map.on('moveend', this._onMoveEnd);

      // MapML.js re-announces on focus of map._container, which Leaflet focuses
      // from both keyboard and pointer. OL splits those: keyboard focus rests on
      // the viewer host, pointer focus on the viewport (tabindex=-1) — listen on
      // both so either entry point re-announces the scale like MapML.js.
      this._onFocus = () => this._focusOutput();
      this._viewer.addEventListener('focus', this._onFocus);
      map.getViewport().addEventListener('focus', this._onFocus);

      // Run once on load (the bar has no width until the first frame
      // renders).
      setTimeout(() => {
        this._updateOutput();
        this._focusOutput();
      }, 0);
    }
  }

  destroy() {
    const map = this.getMap();
    if (map) this._teardown(map);
    super.disposeInternal?.();
  }

  _teardown(map) {
    map.un('moveend', this._onMoveEnd);
    map.un('postrender', this._onPostRender);
    this._viewer.removeEventListener('focus', this._onFocus);
    map.getViewport().removeEventListener('focus', this._onFocus);
    this._output?.remove();
    this._output = null;
  }

  // Leaflet's Control.Scale `_update`: the distance across MAX_WIDTH px from
  // the map's left edge, at half its height.
  _updateScale() {
    const map = this.getMap();
    const size = map?.getSize();
    if (!size) return;
    const y = size[1] / 2;
    const left = map.getCoordinateFromPixel([0, y]);
    const right = map.getCoordinateFromPixel([MAX_WIDTH, y]);
    if (!left || !right) return;
    const projection = map.getView().getProjection();
    const maxMeters = getDistance(
      transform(left, projection, 'EPSG:4326'),
      transform(right, projection, 'EPSG:4326'),
      EARTH_RADIUS
    );
    if (!maxMeters) return;
    if (this._metric) {
      const meters = this._getRoundNum(maxMeters);
      const label = meters < 1000 ? meters + ' m' : meters / 1000 + ' km';
      this._setScale(label, meters / maxMeters);
    } else {
      const maxFeet = maxMeters * 3.2808399;
      if (maxFeet > 5280) {
        const maxMiles = maxFeet / 5280;
        const miles = this._getRoundNum(maxMiles);
        this._setScale(miles + ' mi', miles / maxMiles);
      } else {
        const feet = this._getRoundNum(maxFeet);
        this._setScale(feet + ' ft', feet / maxFeet);
      }
    }
  }

  _setScale(text, ratio) {
    const width = Math.round(MAX_WIDTH * ratio) + 'px';
    if (this._line.style.width !== width) this._line.style.width = width;
    if (this._line.textContent !== text) this._line.textContent = text;
  }

  // Leaflet's: 1, 2, 3 or 5 times a power of ten, at most num.
  _getRoundNum(num) {
    const pow10 = Math.pow(10, (Math.floor(num) + '').length - 1);
    let d = num / pow10;
    d = d >= 10 ? 10 : d >= 5 ? 5 : d >= 3 ? 3 : d >= 2 ? 2 : 1;
    return pow10 * d;
  }

  _pixelsToDistance(px, units) {
    const dpi = window.devicePixelRatio * 96; // default dpi
    if (units === 'metric') {
      return (px / dpi) * 2.54; // inches to cm
    }
    return px / dpi;
  }

  // Width, in CSS pixels, of the bar (its inline `style.width`, as the
  // Leaflet style MapML.js parses).
  _scaleLength(inner) {
    return parseInt(inner.style.width, 10) || inner.offsetWidth;
  }

  _focusOutput() {
    setTimeout(() => {
      if (!this._output) return;
      // Clear then re-set so the live region re-announces even when the text
      // is unchanged (MapML.js does the same two-step).
      this._output.textContent = '';
      setTimeout(() => {
        if (this._output) {
          this._output.textContent = this.element.getAttribute('aria-label');
        }
      }, 100);
    }, 0);
  }

  _updateOutput() {
    const inner = this._line;
    if (!inner.style.width) return;
    // The bar's text, such as "500 m", "2000 km", "500 ft" or "300 mi".
    const scaleText = inner.textContent.trim().match(/^(\d+)\s*(\w+)$/);
    if (!scaleText) return;
    const [, ground, unit] = scaleText;
    const locale = this._viewer.locale;
    const units = {
      m: locale.scaleMeters,
      km: locale.scaleKilometers,
      ft: locale.scaleFeet,
      mi: locale.scaleMiles
    };
    const px = this._scaleLength(inner);
    let output = '';
    if (this._metric) {
      const distance = parseFloat(
        this._pixelsToDistance(px, 'metric').toFixed(1)
      );
      output = `${distance} ${locale.scaleCentimetersTo} ${ground} ${units[unit]}`;
    } else {
      const distance = parseFloat(
        this._pixelsToDistance(px, 'imperial').toFixed(1)
      );
      output = `${distance} ${locale.scaleInchesTo} ${ground} ${units[unit]}`;
    }
    this.element.setAttribute('aria-label', output);
    if (this._output) this._output.textContent = output;
  }
}
