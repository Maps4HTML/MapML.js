import type { IControl, Map as MapLibreMap } from 'maplibre-gl';

import { M } from '../i18n/locale';
import type { MapmlViewer } from '../elements/mapml-viewer';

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

/**
 * `FeatureIndexControl` — top-right toggle button for the feature-index
 * accessibility overlay (the numbered "1..7" list of features overlapping
 * the map-centre reticle, ported in
 * {@link import('../renderer/FeatureIndexOverlay').FeatureIndexOverlay}).
 *
 * Opt-in via `controlslist="featureindex"` (default-off, like `view` /
 * `static`). Rendered in the `top-right` well, immediately below the
 * {@link StaticControl}. The icon is Material Symbols `campaign`
 * (megaphone), an inline SVG drawn in the button's `color`, crossed out
 * while the index is off.
 *
 * The button drives the viewer's public {@link MapmlViewer.featureIndex}
 * property (never the overlay internals), and re-renders on the viewer's
 * `mapml:featureindexchanged` event — mirroring how {@link StaticControl}
 * drives `viewer.static` and listens for `mapml:staticchanged`.
 *
 * When the user / UA preference `M.options.featureIndexOverlayOption` forces
 * the state (`'on'` / `'off'`), the button reflects that pressed state but
 * is `aria-disabled` (still focusable), and clicking is a no-op: an
 * accessibility preference can't be overridden from the map UI.
 */
export class FeatureIndexControl implements IControl {
  #container: HTMLDivElement | undefined;
  #button: HTMLButtonElement | undefined;
  readonly #viewer: MapmlViewer;
  #onFeatureIndexChanged: (() => void) | undefined;

  constructor(viewer: MapmlViewer) {
    this.#viewer = viewer;
  }

  getDefaultPosition(): 'top-right' {
    return 'top-right';
  }

  /**

   * The control's element while it is on a map. The viewer shows and hides

   * it (MapML.js `_setControlsVisibility`); see `MapmlViewer#controlElement`.

   */

  get container(): HTMLElement | undefined {

    return this.#container;

  }


  onAdd(_map: MapLibreMap): HTMLDivElement {
    const container = document.createElement('div');
    container.dataset.testid = 'feature-index-control';
    container.className =
      'maplibregl-ctrl maplibregl-ctrl-group mapml-feature-index-button';

    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'mapml-button';

    button.addEventListener('click', this.#onClick);

    container.appendChild(button);
    this.#container = container;
    this.#button = button;

    const onChanged = (): void => this.#render();
    this.#onFeatureIndexChanged = onChanged;
    this.#viewer.addEventListener('mapml:featureindexchanged', onChanged);
    this.#render();
    return container;
  }

  onRemove(): void {
    if (this.#onFeatureIndexChanged) {
      this.#viewer.removeEventListener(
        'mapml:featureindexchanged',
        this.#onFeatureIndexChanged
      );
      this.#onFeatureIndexChanged = undefined;
    }
    this.#button?.removeEventListener('click', this.#onClick);
    this.#container?.remove();
    this.#container = undefined;
    this.#button = undefined;
  }

  #onClick = (event: MouseEvent): void => {
    event.stopPropagation();
    // A user / UA preference overrides the map UI: can't toggle when forced.
    if (M.options.featureIndexOverlayOption) return;
    // Drive the viewer through its public `featureIndex` setter; the
    // property owns the overlay lifecycle + change event.
    this.#viewer.featureIndex = !this.#viewer.featureIndex;
    // Hand focus back to the map, as MapML.js's map buttons (fullscreen,
    // geolocation) do: the overlay shows only while the map has focus.
    this.#viewer.renderer.map?.getCanvas().focus({ preventScroll: true });
  };

  /** Sync the label + pressed / disabled state to the viewer's state. */
  #render(): void {
    if (!this.#button) return;
    const forced = M.options.featureIndexOverlayOption !== undefined;
    const active = this.#viewer.featureIndex;
    const label = this.#viewer.locale.btnFeatureIndex;
    this.#button.title = label;
    this.#button.setAttribute('aria-label', label);
    this.#button.setAttribute('aria-pressed', String(active));
    this.#button.innerHTML = active ? CAMPAIGN_SVG : CAMPAIGN_OFF_SVG;
    // aria-disabled, not disabled: a natively disabled button gets no mouse
    // events, so a click on it would fall through to whatever is around it.
    if (forced) this.#button.setAttribute('aria-disabled', 'true');
    else this.#button.removeAttribute('aria-disabled');
  }
}
