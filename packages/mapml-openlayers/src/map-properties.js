/**
 * `<map-properties>` — holds a feature's metadata (a property table or freeform
 * HTML), rendered into the feature popup by `FeatureInteraction`. Ported from
 * MapML.js `src/map-properties.js`.
 */
export class HTMLPropertiesElement extends HTMLElement {
  static get observedAttributes() {
    return [];
  }

  attributeChangedCallback() {}
  constructor() {
    super();
  }
  connectedCallback() {}
  disconnectedCallback() {}
}
