// First, so that no element is defined before mapml-extension's options are in
import './mapml/mapOptionsReady.js';
import { HTMLMapmlViewerElement } from './mapml-viewer.js';
import { HTMLWebMapElement } from './web-map.js';
import { HTMLMapAreaElement } from './map-area.js';
import { HTMLLayerElement } from './map-layer.js';
import { HTMLExtentElement } from './map-extent.js';
import { HTMLInputElement } from './map-input.js';
import { HTMLSelectElement } from './map-select.js';
import { HTMLLinkElement } from './map-link.js';
import { HTMLMapCaptionElement } from './map-caption.js';
import { HTMLMapMetaElement } from './map-meta.js';
import { HTMLFeatureElement } from './map-feature.js';
import { HTMLGeometryElement } from './map-geometry.js';
import { HTMLPropertiesElement } from './map-properties.js';
import { HTMLSpanElement } from './map-span.js';
import { HTMLStyleElement } from './map-style.js';
import { HTMLAnchorElement } from './map-a.js';
import { HTMLTileElement } from './map-tile.js';

// After web-map, which web-map.js defines as it's imported: a <mapml-viewer>
// in a <map is="web-map"> is its fallback, and sees whether that map became a
// viewer as it connects (Util.isFallbackMap).
if (!customElements.get('mapml-viewer')) {
  customElements.define('mapml-viewer', HTMLMapmlViewerElement);
}
if (!customElements.get('map-layer')) {
  customElements.define('map-layer', HTMLLayerElement);
}
if (!customElements.get('map-extent')) {
  customElements.define('map-extent', HTMLExtentElement);
}
if (!customElements.get('map-input')) {
  customElements.define('map-input', HTMLInputElement);
}
if (!customElements.get('map-select')) {
  customElements.define('map-select', HTMLSelectElement);
}
if (!customElements.get('map-link')) {
  customElements.define('map-link', HTMLLinkElement);
}
if (!customElements.get('map-caption')) {
  customElements.define('map-caption', HTMLMapCaptionElement);
}
if (!customElements.get('map-meta')) {
  customElements.define('map-meta', HTMLMapMetaElement);
}
if (!customElements.get('map-feature')) {
  customElements.define('map-feature', HTMLFeatureElement);
}
if (!customElements.get('map-geometry')) {
  customElements.define('map-geometry', HTMLGeometryElement);
}
if (!customElements.get('map-properties')) {
  customElements.define('map-properties', HTMLPropertiesElement);
}
if (!customElements.get('map-span')) {
  customElements.define('map-span', HTMLSpanElement);
}
if (!customElements.get('map-style')) {
  customElements.define('map-style', HTMLStyleElement);
}
if (!customElements.get('map-a')) {
  customElements.define('map-a', HTMLAnchorElement);
}
if (!customElements.get('map-tile')) {
  customElements.define('map-tile', HTMLTileElement);
}

export {
  HTMLMapmlViewerElement,
  HTMLWebMapElement,
  HTMLMapAreaElement,
  HTMLLayerElement,
  HTMLExtentElement,
  HTMLInputElement,
  HTMLSelectElement,
  HTMLLinkElement,
  HTMLMapCaptionElement,
  HTMLMapMetaElement,
  HTMLFeatureElement,
  HTMLGeometryElement,
  HTMLPropertiesElement,
  HTMLSpanElement,
  HTMLStyleElement,
  HTMLAnchorElement,
  HTMLTileElement
};
