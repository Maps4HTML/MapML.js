/**
 * `<map is="web-map">` — the legacy customized built-in viewer element.
 *
 * MapML.js ships this as a full duplicate of `mapml-viewer.js`; the OpenLayers
 * port instead shares the viewer core via `MapmlViewerMixin` and overrides only
 * the seams that differ from the autonomous `<mapml-viewer>`:
 *
 *  - a `<map>` element cannot host a shadow root, so the map chrome lives on a
 *    child `<div class="mapml-web-map">` (display:contents) whose shadow root is
 *    exposed through the shared `renderRoot` accessor;
 *  - the default object size + author width/height are applied to the `<map>`
 *    element itself (light-DOM style) rather than the shadow host;
 *  - `layers` / `areas` mirror MapML.js web-map.js (getElementsByTagName).
 *
 * Registered as a customized built-in (`{ extends: 'map' }`) in the same bundle
 * as `<mapml-viewer>`, matching MapML.js.
 */
import { MapmlViewerMixin } from './mapml-viewer.js';

const WEB_MAP_DEFAULT_STYLE_ID = 'web-map-default-style';

export class HTMLWebMapElement extends MapmlViewerMixin(HTMLMapElement) {
  // The `<map-layer>` children (ported from MapML.js web-map.js `get layers`,
  // which uses getElementsByTagName). Overrides the autonomous viewer's
  // `:scope > map-layer` because web-map wraps its shadow host in a child div.
  get layers() {
    return Array.from(this.getElementsByTagName('map-layer'));
  }

  get areas() {
    return this.getElementsByTagName('area');
  }

  // Seam override: a `<map>` element can't attach a shadow root, so host the map
  // chrome on a child `<div class="mapml-web-map">` (ported from MapML.js
  // web-map.js _initShadowRoot).
  _attachShadowRoot() {
    let rootDiv = this.querySelector(':scope > div.mapml-web-map');
    if (!rootDiv) {
      rootDiv = document.createElement('div');
      rootDiv.className = 'mapml-web-map';
      this.appendChild(rootDiv);
    }
    this._webMapRoot = rootDiv;
    return rootDiv.shadowRoot || rootDiv.attachShadow({ mode: 'open' });
  }

  // Seam override: install the shared default-object-size stylesheet keyed to
  // `[is="web-map"]` (ported from MapML.js web-map.js's `web-map-default-style`).
  // The autonomous viewer sizes its shadow host via a mutable `:host` rule;
  // web-map sizes the `<map>` element itself (see _changeWidth/_changeHeight),
  // so this style only provides the 300x150 default plus the display:contents
  // rule that keeps the shadow-host div out of layout.
  _createSizeStyle() {
    const root = this.getRootNode();
    const inShadow = root instanceof ShadowRoot;
    const existing = inShadow
      ? root.getElementById(WEB_MAP_DEFAULT_STYLE_ID)
      : document.getElementById(WEB_MAP_DEFAULT_STYLE_ID);
    if (existing) return;
    const sizeStyle = document.createElement('style');
    sizeStyle.id = WEB_MAP_DEFAULT_STYLE_ID;
    sizeStyle.textContent = [
      '[is="web-map"] {',
      '  all: initial;',
      '  contain: layout size;',
      '  display: inline-block;',
      '  width: 300px;',
      '  height: 150px;',
      '  border-width: 2px;',
      '  border-style: inset;',
      '  box-sizing: inherit;',
      '}',
      '[is="web-map"][frameborder="0"] { border-width: 0; }',
      '[is="web-map"][hidden] { display: none !important; }',
      '[is="web-map"] > .mapml-web-map { display: contents; }'
    ].join('\n');
    if (inShadow) {
      root.prepend(sizeStyle);
    } else {
      document.head.prepend(sizeStyle);
    }
  }

  // Build the shared shadow chrome, then hide the light-DOM children of the
  // `<map>` element (everything except `<area>` and the shadow-host div), ported
  // from MapML.js web-map.js's hideElementsCSS.
  _initShadowRoot() {
    super._initShadowRoot();
    if (!this.querySelector(':scope > style.mapml-web-map-hidden-children')) {
      const hide = document.createElement('style');
      hide.className = 'mapml-web-map-hidden-children';
      hide.textContent =
        '[is="web-map"] > :not(area):not(.mapml-web-map) { display: none !important; }';
      this.appendChild(hide);
    }
  }

  // Adopt the client-side image map's poster (ported from MapML.js web-map.js
  // _createMap): the `<img usemap="#name">` is the no-script fallback, so it is
  // hidden once the map takes over, and `<area is="map-area">` children scale
  // their pixel coords against its intrinsic size.
  _connect() {
    super._connect();
    const name = this.getAttribute('name');
    if (!name) return;
    this.poster = document.querySelector(`img[usemap="#${CSS.escape(name)}"]`);
    if (this.poster) this.poster.setAttribute('hidden', '');
  }

  // OpenLayers listens for keys on its target's shadow host and only acts on
  // events targeted at that host or inside its shadow root. Here the host is
  // the inner div, but focus rests on the `<map>`, so its arrow/+/- presses
  // never moved the map. Pass the `<map>`'s own key presses on to the div
  // (not bubbling, so they don't come back here).
  _setUpEvents() {
    super._setUpEvents();
    this._boundKeydownForwarder = (e) => {
      if (e.target !== this || !this._webMapRoot) return;
      const forwarded = new KeyboardEvent('keydown', {
        key: e.key,
        code: e.code,
        location: e.location,
        repeat: e.repeat,
        shiftKey: e.shiftKey,
        ctrlKey: e.ctrlKey,
        altKey: e.altKey,
        metaKey: e.metaKey,
        cancelable: true
      });
      if (!this._webMapRoot.dispatchEvent(forwarded)) e.preventDefault();
    };
    this.addEventListener('keydown', this._boundKeydownForwarder);
  }

  _removeEvents() {
    super._removeEvents();
    if (this._boundKeydownForwarder) {
      this.removeEventListener('keydown', this._boundKeydownForwarder);
      this._boundKeydownForwarder = null;
    }
  }

  // Seam override: size the `<map>` element itself (ported from MapML.js
  // web-map.js _changeWidth/_changeHeight, which sets an inline style on the
  // element) plus the inner OpenLayers container, then updateSize.
  _changeWidth(width) {
    this.style.width = width + 'px';
    if (this._container) {
      this._container.style.width = width + 'px';
    }
    this._map?.updateSize();
  }

  _changeHeight(height) {
    this.style.height = height + 'px';
    if (this._container) {
      this._container.style.height = height + 'px';
    }
    this._map?.updateSize();
  }

  // Tear down the shadow-host div in addition to the shared map teardown.
  disconnectedCallback() {
    super.disconnectedCallback();
    const rootDiv = this.querySelector(':scope > div.mapml-web-map');
    if (rootDiv) {
      while (rootDiv.shadowRoot && rootDiv.shadowRoot.firstChild) {
        rootDiv.shadowRoot.removeChild(rootDiv.shadowRoot.firstChild);
      }
      rootDiv.remove();
    }
    this._webMapRoot = null;
    this._renderRoot = null;
  }
}

if (!customElements.get('web-map')) {
  customElements.define('web-map', HTMLWebMapElement, { extends: 'map' });
}
