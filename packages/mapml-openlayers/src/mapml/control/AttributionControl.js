import Attribution from 'ol/control/Attribution.js';
import { layerAttribution } from '../utils/license.js';

/**
 * MapML-flavoured attribution control.
 *
 * Extends OpenLayers' `ol/control/Attribution` to force a fixed W3C
 * Community Group prefix left-most in the attribution row (OL merges
 * source attributions into an unordered Set, so we override
 * `collectSourceAttributions_` — the same private hook MapML-MapLibre's
 * `MapmlAttributionControl` overrides — to prepend the prefix and keep
 * the remaining source attributions in insertion order).
 *
 * The collapsed/expanded toggle is a circular info-outline disclosure
 * button styled by `attributionControl.css.js`; the labels are emptied
 * so only the icon shows.
 *
 * The expanded row also carries a left-most "Keyboard shortcuts" button
 * (localized via `locale.kbdShortcuts`) that opens a `<dialog>` listing
 * the MapKeyboard shortcuts, and the control element gets a localized
 * `aria-label` (`locale.btnAttribution`) — both ported from MapML.js's
 * `AttributionButton`.
 *
 * The fixed content is ported from MapML-MapLibre's viewer
 * (`MAPS4HTML_ATTRIBUTION_HTML`) minus the MapLibre wordmark link, which
 * does not apply to the OpenLayers port.
 */

// W3C Community-and-Business-Groups icon (base64), mirrored from MapML.js's
// AttributionButton so this port carries the same badge.
const MAPS4HTML_W3CCG_ICON =
  'data:image/x-icon;base64,AAABAAEAEBAAAAEAIABoBAAAFgAAACgAAAAQAAAAIAAAAAEAIAAAAAAAAAQAABMLAAATCwAAAAAAAAAAAAD///8A////AP///wD///8A6/X+N/3+/zL///8A////AP///wD///8A////AP///wD///8A////AP///wD///8A+fz/APn8/wD7/f8A5vP9EZDI+JPL5vyA////B////wD///8A////AP///wD///8A////AP///wD///8A////ADif8wA4n/MAO6DzACSW8msAdO7/MZzz8////yD///8L////Dv///wD///8A////AP///wD///8A////AP///wAOi/EADovxAA6L8QAUjvE3HZDx1Vqw9bF7vvelX7L2wsPg+zbAvPIg9PT9QP///wD///8A////Bv///wD///8A8/n+APP5/gDz+f4A4PD9B2y49p1AoPPXDojw9bjf/EjN3PkAIBvTSDs52PTY1/dwj43pfnp45cHy8fxH////ANvu/QDc7v0A4PD9BFmv9aMAfO//AHnu/5LL+Zb///8A////AKek7T4AAMr/SUXb4gcCzv4AAMj/paPtkf///wBOrf8AT67/AC+c/A1EpPRaJJbySQB97+vA4ft/////AO3s+xgzMdfSAADL/zs32OxNSdzeJyXUv9PT9iz///8A7tuqAO7cqwDi4tAi8fr/AJrQ/QAZjvVCmtD6VtLO9Sg7ONnRAADL/wQAzv8AAMz/V1Te3e7t/Br///8A////ANu9agDSrUQAzJwclfrw14P//vA74eroPsHU9hiBduc6MS7XWyci1UIhHdQ+AADLoC0p1vn///8k////AP///wD///8A////AM+oOozBjwr/xpYb++GvRNil59E+wPjnY/nv/wC6tvIAl5LrAIF26QBhXeFy/Pz+EP///wD///8A7uC6L+DGf5jfxXy9yZ0k5r+JAP/537Vbb+DQDg3Bmuue69e4///+Q////yC3+d9z3vnxN////wD///8A////AMKQBIe8hgD/yJsd+NOvSbfOpTL4////IoThzwAAv5baAL2T/yjKqPopyaftP9Cxx/T9+hT37uMA2reLAPLm1gLDkQccwI0AZty+bE/ew3YZwY0IuPjnx23L9fI1B8Ga+QK/l/8oyqjXRNCz0uf59UH///8A5s6yAKROAADfwZsBw5IIAMGOAADjy4oA4smGAMaGAAalrVQjGcyxeAjBmbQ1za2NQdCyxiHFofR63snM////Ff///wDAhD0A27mQAMOSCADBjgAA4smGAOHIhADKhwAAjqhNAAfIqQAZxqMAEMSeAAC/l70AvZL2UNS4pf///wn///8A5MqqANy7kwDDkggAwY4AAOLJhgDhyIQAyYcAAJGpTwALyasAGcajAAfCmwACwZllAL6WoHzeyk7///8B////AOjStwDdvJUA8/8AAOH/AADgfwAA4BsAAOCBAADBgQAAwQEAANgDAADAAwAAwPMAAAAHAAACBgAAAA4AAP';

const maps4htmlAttributionHtml = (locale) =>
  `<img src="${MAPS4HTML_W3CCG_ICON}" class="mapml-cg-logo" alt="${locale.altCGLogo}"> ` +
  `<a href="https://www.w3.org/community/maps4html/" target="_blank" rel="noopener">${locale.attrCG}</a>`;

// OpenLayers three-diamond brand mark (openlayers.org logo, base64 SVG), inlined
// so the attribution has no network dependency. Rendered inside the permanent
// openlayers.org link, to the right of the Maps4HTML entry.
const OPENLAYERS_LOGO_ICON =
  'data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iMTAwIiBoZWlnaHQ9IjEwMCIgdmlld0JveD0iMCAwIDEwMCAxMDAiIHhtbG5zPSJodHRwOi8vd3d3LnczLm9yZy8yMDAwL3N2ZyIgeG1sbnM6eGxpbms9Imh0dHA6Ly93d3cudzMub3JnLzE5OTkveGxpbmsiPiA8ZGVmcz4gPGcgaWQ9ImxheWVyIiB0cmFuc2Zvcm09InRyYW5zbGF0ZSg1MCA1MCkiPiA8ZyB0cmFuc2Zvcm09InNjYWxlKDAuNzA3MSAwLjUpIj4gPGcgdHJhbnNmb3JtPSJ0cmFuc2xhdGUoLTUwIC01MCkiPiA8cmVjdCB3aWR0aD0iMTAwIiBoZWlnaHQ9IjEwMCIgcng9IjE1IiB0cmFuc2Zvcm09InJvdGF0ZSg0NSA1MCA1MCkiIC8+IDwvZz4gPC9nPiA8L2c+IDwvZGVmcz4gPGcgZmlsbD0iIzMzMzMzMyIgdHJhbnNmb3JtPSJ0cmFuc2xhdGUoMCAxMCkiPiA8dXNlIHhsaW5rOmhyZWY9IiNsYXllciIvPiA8L2c+IDxnIGZpbGw9IiNGRkZGRkYiPiA8dXNlIHhsaW5rOmhyZWY9IiNsYXllciIvPiA8L2c+IDxnIGZpbGw9IiMwMEFBRkYiIHRyYW5zZm9ybT0idHJhbnNsYXRlKDAgLTEwKSI+IDx1c2UgeGxpbms6aHJlZj0iI2xheWVyIi8+IDwvZz48L3N2Zz4=';

const OPENLAYERS_ATTRIBUTION_HTML =
  `<a href="https://openlayers.org/" target="_blank" rel="noopener" title="OpenLayers">` +
  `<img src="${OPENLAYERS_LOGO_ICON}" class="mapml-ol-logo" alt="">OpenLayers</a>`;

// Fixed, always-present attributions in display order (left-to-right).
const fixedAttributions = (locale) => [
  maps4htmlAttributionHtml(locale),
  OPENLAYERS_ATTRIBUTION_HTML
];

export class AttributionControl extends Attribution {
  constructor(options = {}) {
    const { viewer, ...rest } = options;
    super({
      collapsible: true,
      // Empty labels — the circular info-outline icon comes from CSS.
      label: '',
      collapseLabel: '',
      ...rest
    });
    // Viewer supplies the resolved locale (see mapml-viewer _setLocale).
    this._viewer = viewer;
  }

  _locale() {
    return this._viewer?.locale || window.M.options.locale;
  }

  // Left-most entry: a button that opens the keyboard-shortcuts dialog. The
  // inline onclick (mirrors MapML.js's AttributionButton) survives OL's
  // innerHTML re-renders, unlike an attached listener.
  _shortcutsButtonHtml() {
    const locale = this._locale();
    return (
      `<button type="button" class="shortcuts-button mapml-button" ` +
      `onclick="this.closest('.mapml-container')?.querySelector('.shortcuts-dialog')?.showModal()">` +
      `${locale.kbdShortcuts}</button>`
    );
  }

  // Force the shortcuts button, then the fixed prefixes (W3C CG, then
  // OpenLayers) left-most, then the licenses of the checked layers, in DOM
  // order, then any other source attributions in insertion order.
  // Overrides OL's private hook (mirrors MapML-MapLibre).
  collectSourceAttributions_(frameState) {
    const fixed = fixedAttributions(this._locale());
    const sources = super
      .collectSourceAttributions_(frameState)
      .filter((a) => !fixed.includes(a));
    // As MapML.js (MapLayer.getAttribution), a checked layer's license shows
    // whatever the layer draws, and wherever it is: OL only lists the
    // attributions of the sources a frame draws.
    const licenses = [...(this._viewer?.layers ?? [])]
      .filter((layer) => layer.checked)
      .map(layerAttribution)
      .filter(Boolean);
    return [
      this._shortcutsButtonHtml(),
      ...fixed,
      ...new Set([...licenses, ...sources])
    ];
  }

  setMap(map) {
    super.setMap(map);
    if (map) {
      // role + aria-label mirror MapML.js's attribution container semantics.
      const label = this._locale().btnAttribution;
      this.element.setAttribute('role', 'group');
      this.element.setAttribute('aria-label', label);
      // OL's toggle tooltip/aria-label default to 'Attributions'; localize it.
      const button = this.element.querySelector('button');
      if (button) {
        button.title = label;
        button.setAttribute('aria-label', label);
      }
      this._ensureShortcutsDialog(map);
    } else {
      this._shortcutsDialog?.remove();
      this._shortcutsDialog = null;
    }
  }

  _ensureShortcutsDialog(map) {
    const target = map.getTargetElement();
    if (!target || this._shortcutsDialog?.isConnected) {
      return;
    }
    const locale = this._locale();
    const dialog = document.createElement('dialog');
    dialog.className = 'shortcuts-dialog';
    dialog.setAttribute('autofocus', '');
    dialog.addEventListener('click', (e) => {
      // Close on the ✕ button (same glyph as the layer control's remove
      // button); swallow clicks so they don't reach the map.
      if (e.target.closest('.shortcuts-close')) dialog.close();
      e.stopPropagation();
    });
    // The viewer's keyboard handling can preventDefault Escape (suppressing
    // the dialog's native cancel), so close explicitly here.
    dialog.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        dialog.close();
      }
    });
    // MapML.js's list (AttributionButton.js): MapKeyboard's pan and zoom
    // keys, and FeatureIndex's arrow keys between features.
    dialog.innerHTML =
      `<b>${locale.kbdShortcuts} </b>` +
      `<button type="button" aria-label="${locale.btnClose}" class="shortcuts-close mapml-button"><span aria-hidden="true">&#10005;</span></button>` +
      `<ul><b>${locale.kbdMovement}</b>` +
      `<li><kbd>&#8593;</kbd> ${locale.kbdPanUp}</li>` +
      `<li><kbd>&#8595;</kbd> ${locale.kbdPanDown}</li>` +
      `<li><kbd>&#8592;</kbd> ${locale.kbdPanLeft}</li>` +
      `<li><kbd>&#8594;</kbd> ${locale.kbdPanRight}</li>` +
      `<li><kbd>+</kbd> ${locale.btnZoomIn}</li>` +
      `<li><kbd>-</kbd> ${locale.btnZoomOut}</li>` +
      `<li><kbd>shift</kbd> + <kbd>&#8592;/&#8593;/&#8594;/&#8595;</kbd> 3x ${locale.kbdPanIncrement}</li>` +
      `<li><kbd>ctrl</kbd> + <kbd>&#8592;/&#8593;/&#8594;/&#8595;</kbd> 0.2x ${locale.kbdPanIncrement}</li>` +
      `<li><kbd>shift</kbd> + <kbd>+/-</kbd> ${locale.kbdZoom}</li>` +
      `</ul>` +
      `<ul><b>${locale.kbdFeature}</b>` +
      `<li><kbd>&#8592;/&#8593;</kbd> ${locale.kbdPrevFeature}</li>` +
      `<li><kbd>&#8594;/&#8595;</kbd> ${locale.kbdNextFeature}</li>` +
      `</ul>`;
    target.appendChild(dialog);
    this._shortcutsDialog = dialog;
  }
}
