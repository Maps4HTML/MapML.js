import * as maplibregl from 'maplibre-gl';
import type { Map as MapLibreMap } from 'maplibre-gl';
import type { Locale } from '../i18n/locale';

/**
 * `MapmlScaleControl` — MapLibre `ScaleControl` with the MapML.js
 * accessibility affordances layered on top:
 *
 *   1. **Focusable.** `tabindex="0"` on the control container so the
 *      scale enters the keyboard tab order between the layer control
 *      and the attribution control, matching MapML.js's tab sequence.
 *   2. **Spoken `aria-label`.** After MapLibre paints the ruler text
 *      (e.g. `500 m` / `1 mi`), we compute a full-sentence description
 *      (e.g. `1.2 centimeters to 500 meters`) and mirror it onto the
 *      container's `aria-label` so a screen reader announces it when
 *      the user tabs to the scale.
 *   3. **Live-region announcement.** A visually-hidden
 *      `<output role="status" aria-live="polite" aria-atomic="true">`
 *      is appended to the map container. Its text is refreshed on
 *      every `zoomend` / `moveend` (via the parent's own `_onMove`)
 *      and on map-canvas focus, so screen-reader users hear the
 *      current scale each time they enter the map or pan/zoom.
 *
 * Port of `MapML.js/src/mapml/control/ScaleBar.js`. The class name of
 * the hidden output element (`mapml-screen-reader-output-scale`) is
 * kept identical so existing CSS and Playwright selectors carry over.
 *
 * The ruler is measured and rounded as Leaflet's `Control.Scale` does
 * (mapml-test docs/CONTRACT.md, "Scale bar"), not as MapLibre's: the
 * distance across `maxWidth` px from the map's LEFT edge, at half its
 * height, where MapLibre measures `maxWidth` px centred on the map. In
 * a conic CRS the scale varies across the view, so in CBMTILE at zoom 0
 * MapLibre's ruler read 3000 km where MapML.js's reads 2000 km.
 *
 * On a globe the ruler is measured centred, as MapLibre does (contract
 * "View modes"): the left edge is near the globe's limb, where the
 * surface is foreshortened (zoom 5 over Canada read 2000 km), or off the
 * globe, where both points fall on the horizon and the ruler read `1 m`,
 * millions of pixels long.
 */
/** Leaflet's `CRS.Earth.R`, which every MapML.js CRS uses for `map.distance`. */
const EARTH_RADIUS = 6371000;

export class MapmlScaleControl extends maplibregl.ScaleControl {
  #locale: Locale;

  constructor(options: { unit: 'metric' | 'imperial'; locale: Locale }) {
    super({ unit: options.unit });
    this.#locale = options.locale;
  }

  /**
   * Leaflet's `Control.Scale._update`, replacing MapLibre's centred
   * measurement. MapLibre's `onAdd` binds this to `move`.
   */
  override _onMove = (): void => {
    const map = this._map;
    const container = this._container;
    if (!map || !container) return;
    const maxWidth = this.options.maxWidth ?? 100;
    const y = map.getContainer().clientHeight / 2;
    const x =
      map.getProjection()?.type === 'globe'
        ? (map.getContainer().clientWidth - maxWidth) / 2
        : 0;
    const maxMeters = leafletDistance(
      map.unproject([x, y]),
      map.unproject([x + maxWidth, y])
    );
    if (!maxMeters) return;
    if (this.options.unit === 'imperial') {
      const maxFeet = maxMeters * 3.2808399;
      if (maxFeet > 5280) {
        const maxMiles = maxFeet / 5280;
        const miles = getRoundNum(maxMiles);
        setScale(container, maxWidth, `${miles} mi`, miles / maxMiles);
      } else {
        const feet = getRoundNum(maxFeet);
        setScale(container, maxWidth, `${feet} ft`, feet / maxFeet);
      }
    } else {
      const meters = getRoundNum(maxMeters);
      const label = meters < 1000 ? `${meters} m` : `${meters / 1000} km`;
      setScale(container, maxWidth, label, meters / maxMeters);
    }
  };

  #output: HTMLOutputElement | undefined;
  #canvasFocusHandler: (() => void) | undefined;
  #moveHandler: (() => void) | undefined;
  #projectionHandler: (() => void) | undefined;
  #mapForCleanup: MapLibreMap | undefined;

  override onAdd(map: MapLibreMap): HTMLElement {
    const container = super.onAdd(map);
    container.dataset.testid = 'scale-control';
    this.#mapForCleanup = map;

    container.classList.add('mapml-control-scale');
    container.tabIndex = 0;
    container.setAttribute('role', 'group');

    // Live region — sibling of MapLibre's own DOM inside the map
    // container so a screen reader treats it as belonging to the map
    // region. Visually hidden via CSS (see layerControl.css.ts).
    const output = document.createElement('output');
    output.className = 'mapml-screen-reader-output-scale';
    output.setAttribute('role', 'status');
    output.setAttribute('aria-live', 'polite');
    output.setAttribute('aria-atomic', 'true');
    map.getContainer().appendChild(output);
    this.#output = output;

    // Initial paint of the ruler happens in super.onAdd()'s
    // synchronous `_onMove()` call; run our refresh in a microtask so
    // the container has non-empty text when we read it.
    queueMicrotask(() => this.#refresh());

    // Refresh on every subsequent `move`. MapLibre's own `_onMove` was
    // wired up first (in super.onAdd), so by the time our handler
    // runs the ruler has already been repainted for this frame.
    // Matches MapML.js's `zoomend moveend` binding (MapLibre doesn't
    // fire those on ScaleControl itself, so we take `move` instead).
    this.#moveHandler = (): void => this.#refresh();
    map.on('move', this.#moveHandler);
    // Switching to or from the globe changes where the ruler is measured,
    // and needn't move the camera.
    this.#projectionHandler = (): void => {
      this._onMove();
      this.#refresh();
    };
    map.on('projectiontransition', this.#projectionHandler);

    // Re-announce on canvas focus (matches MapML.js which listens on
    // `map._container` focus). Screen-reader users hear the current
    // scale when they enter the map.
    this.#canvasFocusHandler = (): void => this.#announce();
    map.getCanvas().addEventListener('focus', this.#canvasFocusHandler);

    return container;
  }

  override onRemove(): void {
    const map = this.#mapForCleanup;
    if (map) {
      if (this.#moveHandler) map.off('move', this.#moveHandler);
      if (this.#projectionHandler) map.off('projectiontransition', this.#projectionHandler);
      if (this.#canvasFocusHandler) {
        map.getCanvas().removeEventListener('focus', this.#canvasFocusHandler);
      }
    }
    this.#moveHandler = undefined;
    this.#projectionHandler = undefined;
    this.#canvasFocusHandler = undefined;
    this.#output?.remove();
    this.#output = undefined;
    this.#mapForCleanup = undefined;
    super.onRemove();
  }

  /**
   * Rebuild the spoken scale description from MapLibre's current
   * ruler element, mirror it onto the container's `aria-label`, and
   * push it into the live region. Called after MapLibre updates the
   * ruler and on map focus.
   */
  #refresh(): void {
    const container = this._container;
    if (!container) return;
    // MapLibre writes the ruler text directly into the container itself
    // (no inner element): `e.innerHTML = "10\u00A0km"` where `e` is
    // `this._container`. So read text and width from the container.
    const rulerText = (container.textContent ?? '').replace(/\u00A0/g, ' ').trim();
    if (!rulerText) return;

    // The ruler's width as set, as MapML.js reads Leaflet's.
    const widthPx = parseFloat(container.style.width);
    const unit = this.options.unit === 'imperial' ? 'imperial' : 'metric';
    const description = formatScaleDescription(widthPx, rulerText, unit, this.#locale);
    if (!description) return;

    container.setAttribute('aria-label', description);
    if (this.#output) this.#output.textContent = description;
  }

  /**
   * Force the live region to re-fire even when the text hasn't
   * changed. Matches MapML.js's `_focusOutput` trick: clear, wait a
   * tick, then re-set — some screen readers won't announce an
   * identical string otherwise.
   */
  #announce(): void {
    const out = this.#output;
    if (!out) return;
    if (!this._container?.getAttribute('aria-label')) return;
    out.textContent = '';
    // The label as it is then: a move in the meantime (a key zoom right
    // after focus) has already announced the new scale.
    setTimeout(() => {
      const label = this._container?.getAttribute('aria-label') ?? '';
      if (this.#output === out && label) out.textContent = label;
    }, 100);
  }
}

/**
 * Produce a spoken-form scale description from MapLibre's ruler text
 * and pixel width. Reproduces the sentence shapes MapML.js's ScaleBar
 * builds (`"<paper distance> <scaleCentimetersTo> <ground distance>"` /
 * `"<paper distance> <scaleInchesTo> <ground distance>"`), with the unit
 * of the ground distance in words, so screen readers pronounce them.
 *
 * The paper-distance conversion mirrors MapML.js: `px / (devicePixelRatio * 96)`
 * inches, times 2.54 for centimeters. Values are rounded to one
 * decimal, matching the upstream tests.
 *
 * Exported for direct unit-testing (Playwright/Vitest can call it
 * without spinning up a map).
 */
export function formatScaleDescription(
  widthPx: number,
  rulerText: string,
  unit: 'metric' | 'imperial',
  locale: Locale
): string {
  // The ruler's text, such as "500 m", "2000 km", "500 ft" or "300 mi".
  const ruler = rulerText.match(/^(\d+(?:\.\d+)?)\s*(\w+)$/);
  if (!ruler) return '';
  const ground = ruler[1];
  const units: Record<string, string> = {
    m: locale.scaleMeters,
    km: locale.scaleKilometers,
    ft: locale.scaleFeet,
    mi: locale.scaleMiles
  };
  const unitWords = units[ruler[2] as string];
  const dpi = (typeof window !== 'undefined' ? window.devicePixelRatio : 1) * 96;
  if (unit === 'imperial') {
    const inches = round1(widthPx / dpi);
    return `${inches} ${locale.scaleInchesTo} ${ground} ${unitWords}`;
  }
  const cm = round1((widthPx / dpi) * 2.54);
  return `${cm} ${locale.scaleCentimetersTo} ${ground} ${unitWords}`;
}

/** Leaflet's `CRS.Earth.distance` (haversine). */
function leafletDistance(a: maplibregl.LngLat, b: maplibregl.LngLat): number {
  const rad = Math.PI / 180;
  const lat1 = a.lat * rad;
  const lat2 = b.lat * rad;
  const sinDLat = Math.sin(((b.lat - a.lat) * rad) / 2);
  const sinDLon = Math.sin(((b.lng - a.lng) * rad) / 2);
  const h = sinDLat * sinDLat + Math.cos(lat1) * Math.cos(lat2) * sinDLon * sinDLon;
  return EARTH_RADIUS * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

/** Leaflet's `Control.Scale._getRoundNum`: 1, 2, 3 or 5 times a power of ten. */
function getRoundNum(num: number): number {
  const pow10 = Math.pow(10, `${Math.floor(num)}`.length - 1);
  let d = num / pow10;
  d = d >= 10 ? 10 : d >= 5 ? 5 : d >= 3 ? 3 : d >= 2 ? 2 : 1;
  return pow10 * d;
}

/** Leaflet's `Control.Scale._updateScale`, with MapLibre's non-breaking space. */
function setScale(container: HTMLElement, maxWidth: number, label: string, ratio: number): void {
  const width = `${Math.round(maxWidth * ratio)}px`;
  if (container.style.width !== width) container.style.width = width;
  const text = label.replace(' ', '\u00a0');
  if (container.textContent !== text) container.textContent = text;
}

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}
