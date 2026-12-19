/**
 * `FeatureIndexControl` — top-right toggle button for the feature-index
 * accessibility overlay ({@link FeatureIndexOverlay}). Opt-in via
 * `controlslist="featureindex"`, mirroring MapML-MapLibre's control (MapML.js
 * itself gates the overlay only on the global `featureIndexOverlayOption`
 * preference and ships no button).
 *
 * The button drives the viewer's public `featureIndex` property (never the
 * overlay internals) and re-renders on the viewer's `mapml:featureindexchanged`
 * event. When a user/UA preference (`M.options.featureIndexOverlayOption`)
 * forces the state, the button reflects that pressed state but is aria-disabled
 * and ignores clicks — an accessibility preference can't be overridden from
 * the map UI.
 */
import Control from 'ol/control/Control.js';
import { featureIndexPreference } from '../layers/FeatureIndexOverlay.js';

// Material Symbols `campaign` (megaphone): the index is on. Inlined with
// fill="currentColor" so the button's `color` tints it (greyed while
// disabled), and swapped with the crossed-out icon to show the state, as
// MapML.js does.
const CAMPAIGN_PATH =
  'M720-440v-80h160v80H720Zm48 280-128-96 48-64 128 96-48 64Zm-80-480-48-64 128-96 48 64-128 96ZM200-200v-160h-40q-33 0-56.5-23.5T80-440v-80q0-33 23.5-56.5T160-600h160l200-120v480L320-360h-40v160h-80Zm240-182v-196l-98 58H160v80h182l98 58Zm120 36v-268q27 24 43.5 58.5T620-480q0 41-16.5 75.5T560-346ZM300-480Z';
// The Material Symbols `*_off` slash, cut out of the megaphone: the index is off.
const SLASH_PATH = 'M792-56 56-792l56-56 736 736-56 56Z';
const SVG_OPEN =
  '<svg class="mapml-feature-index-button-icon" aria-hidden="true" xmlns="http://www.w3.org/2000/svg" height="24" width="24" viewBox="0 -960 960 960" fill="currentColor">';
const CAMPAIGN_SVG = `${SVG_OPEN}<path d="${CAMPAIGN_PATH}"/></svg>`;
const CAMPAIGN_OFF_SVG =
  SVG_OPEN +
  '<mask id="mapml-feature-index-off" maskUnits="userSpaceOnUse" x="0" y="-960" width="960" height="960">' +
  '<rect x="0" y="-960" width="960" height="960" fill="#fff"/>' +
  `<path d="${SLASH_PATH}" stroke="#000" stroke-width="80"/></mask>` +
  `<path d="${CAMPAIGN_PATH}" mask="url(#mapml-feature-index-off)"/>` +
  `<path d="${SLASH_PATH}"/></svg>`;

export class FeatureIndexControl extends Control {
  constructor(viewer) {
    const container = document.createElement('div');
    container.className = 'mapml-feature-index-button ol-control';

    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'mapml-button';

    container.appendChild(button);

    super({ element: container });

    this._viewer = viewer;
    this._button = button;

    this._onClick = (event) => {
      event.stopPropagation();
      // A user/UA preference overrides the map UI: can't toggle when forced.
      if (featureIndexPreference() !== undefined) return;
      this._viewer.featureIndex = !this._viewer.featureIndex;
      // Hand focus back to the map, as MapML.js's map buttons (fullscreen,
      // geolocation) do: the overlay shows only while the map has focus.
      this._viewer.map.getViewport().focus({ preventScroll: true });
    };
    this._onChanged = () => this._render();

    button.addEventListener('click', this._onClick);
    viewer.addEventListener('mapml:featureindexchanged', this._onChanged);
    this._render();
  }

  // Remove listeners when the control is uninstalled (controlslist change).
  destroy() {
    this._button.removeEventListener('click', this._onClick);
    this._viewer.removeEventListener(
      'mapml:featureindexchanged',
      this._onChanged
    );
  }

  _render() {
    const forced = featureIndexPreference() !== undefined;
    const active = this._viewer.featureIndex;
    const label = this._viewer.locale.btnFeatureIndex;
    this._button.title = label;
    this._button.setAttribute('aria-label', label);
    this._button.setAttribute('aria-pressed', String(active));
    this._button.innerHTML = active ? CAMPAIGN_SVG : CAMPAIGN_OFF_SVG;
    // aria-disabled, not disabled: a natively disabled button gets no mouse
    // events, so a click on it would focus the map around it instead.
    if (forced) this._button.setAttribute('aria-disabled', 'true');
    else this._button.removeAttribute('aria-disabled');
  }
}
