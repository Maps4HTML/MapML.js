/**
 * `<map-style>` — inline CSS that styles a layer's features. Ported from
 * MapML.js `src/map-style.js` (`HTMLStyleElement`).
 *
 * The element mirrors its `textContent` into a generated `<style>`
 * (`this.styleElement`) that is rendered — via the owning layer's
 * `renderStyles` — into that layer's shadow-DOM container, alongside the hidden
 * per-feature style probes (see `resolveStyle.js`). A `MutationObserver` keeps
 * the generated `<style>` in sync when the author edits the CSS at runtime.
 *
 * A `media` attribute gates whether the style connects: it is registered as a
 * viewer `matchMedia(query)` matcher, and the generated `<style>` is only
 * rendered while the query matches (re-evaluated on the matcher's `change`
 * event). Ported from MapML.js map-style.js `_registerMediaQuery`.
 */
import { Util } from './mapml/utils/Util.js';
import {
  removeRenderedStyles,
  syncRenderedStyles
} from './mapml/elementSupport/layers/renderStyles.js';

export class HTMLStyleElement extends HTMLElement {
  static get observedAttributes() {
    return ['media'];
  }

  get media() {
    return this.getAttribute('media');
  }
  set media(val) {
    this.setAttribute('media', val);
  }

  async attributeChangedCallback(name, oldValue, newValue) {
    if (!this._hasConnected) return;
    if (name === 'media' && oldValue !== newValue) {
      await this._registerMediaQuery(newValue);
    }
  }

  // Register (or clear) a viewer `matchMedia` matcher for the `media` attribute:
  // while the query matches the style connects, otherwise it disconnects.
  // Ported from MapML.js map-style.js `_registerMediaQuery`.
  async _registerMediaQuery(mq) {
    if (!this._changeHandler) {
      this._changeHandler = () => {
        this._disconnect();
        if (this._mql.matches) {
          this._connect();
        }
      };
    }
    if (mq) {
      const map = this.getMapEl();
      if (!map) return;
      // matchMedia's map-scoped features need a ready (extent-bearing) map.
      await map.whenReady();
      if (this._mql) {
        this._mql.removeEventListener('change', this._changeHandler);
      }
      this._mql = map.matchMedia(mq);
      this._changeHandler();
      this._mql.addEventListener('change', this._changeHandler);
    } else if (this._mql) {
      this._mql.removeEventListener('change', this._changeHandler);
      delete this._mql;
      this._disconnect();
      this._connect();
    }
  }

  getMapEl() {
    return Util.getClosest(this, 'mapml-viewer,map[is=web-map]');
  }

  constructor() {
    super();
  }

  _connect() {
    this.styleElement = document.createElement('style');
    this.styleElement.mapStyle = this;
    this.styleElement.textContent = this.textContent;
    copyAttributes(this, this.styleElement);

    const host = this._stylesheetHost;
    const layer = _renderStylesTarget(host);
    if (layer) {
      layer.renderStyles(this);
      layer._restyleFeatures?.();
    }

    // Keep the generated <style> in sync with author edits to the map-style
    // textContent (ported from MapML.js), then restyle.
    this._observer = new MutationObserver(() => {
      this.styleElement.textContent = this.textContent;
      syncRenderedStyles(this, this.textContent);
      _renderStylesTarget(this._stylesheetHost)?._restyleFeatures?.();
    });
    this._observer.observe(this, {
      childList: true,
      subtree: true,
      characterData: true
    });

    function copyAttributes(source, target) {
      return Array.from(source.attributes).forEach((attribute) => {
        if (
          attribute.nodeName !== 'media' &&
          attribute.nodeName !== 'data-testid'
        ) {
          target.setAttribute(attribute.nodeName, attribute.nodeValue);
        }
      });
    }
  }

  _disconnect() {
    if (this._observer) {
      this._observer.disconnect();
    }
    if (this.styleElement) {
      this.styleElement.remove();
      removeRenderedStyles(this);
      delete this.styleElement;
      // Skip the restyle when the host layer is being torn down (e.g. a live
      // projection switch re-attaches the layer): it would recreate the feature
      // layer we're removing and read the detached layer's projection.
      if (this._stylesheetHost?.isConnected) {
        _renderStylesTarget(this._stylesheetHost)?._restyleFeatures?.();
      }
    }
  }

  async connectedCallback() {
    if (Util.isFallbackMap(this.getMapEl())) return;
    this._hasConnected = true;
    // If the parent is a shadow root, the host (a <map-layer> or <map-link>) is
    // the styling target; otherwise the light-DOM parent element.
    this._stylesheetHost =
      this.getRootNode() instanceof ShadowRoot
        ? this.getRootNode().host
        : this.parentElement;
    if (!this._stylesheetHost) return;

    // Ensure the owning layer (and its feature/style container) exists before
    // rendering. For a <map-layer> host this needs the viewer to be ready.
    const viewer = this.getMapEl();
    if (viewer) await viewer.whenReady();
    if (!this.isConnected) return;
    if (this.media) {
      await this._registerMediaQuery(this.media);
    } else {
      this._connect();
    }
  }

  disconnectedCallback() {
    if (this._mql && this._changeHandler) {
      this._mql.removeEventListener('change', this._changeHandler);
      delete this._mql;
    }
    this._disconnect();
  }
}

// Resolve the renderStyles-capable target for a styling host element.
// <map-layer> -> the element itself, which fans the style out to its own
// MapFeatureLayer AND to any templated <map-link> controllers it contains;
// <map-extent> -> the element itself, which fans out to its templated
// <map-link> controllers; <map-link rel=features|tile> -> its templated
// feature layer.
export function _renderStylesTarget(host) {
  if (!host) return undefined;
  const tag = host.tagName;
  if (tag === 'MAP-LAYER' || tag === 'MAP-EXTENT') {
    return host.renderStyles ? host : undefined;
  }
  if (tag === 'MAP-LINK') {
    return host._getTemplatedFeatureLayer?.();
  }
  return undefined;
}
