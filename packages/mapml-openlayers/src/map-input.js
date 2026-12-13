/**
 * `<map-input>` — declarative variable referenced by a sibling `<map-link>`'s
 * `tref`. Metadata only; it renders nothing. Named `HTMLInputElement` to match
 * MapML.js (module-scoped, deliberately shadowing the built-in interface).
 *
 * Phase 1 reads only the subset needed for OSMTILE raster tile templates:
 * `type="zoom"` and `type="location" axis="column|row" units="tilematrix"`.
 * Templated BBOX/WMS-GetMap tiles additionally use
 * `type="location" axis="easting|northing" units="tilematrix" position="…"`,
 * whose `position`/`axis` are read directly by `map-link` (see
 * `_setUpTileTemplateVars`).
 */
import { Util } from './mapml/utils/Util.js';

export class HTMLInputElement extends HTMLElement {
  static get observedAttributes() {
    return ['name', 'type', 'axis', 'units', 'min', 'max', 'value'];
  }

  get name() {
    return this.getAttribute('name') || '';
  }
  get type() {
    return this.getAttribute('type') || '';
  }
  get axis() {
    return this.getAttribute('axis') || '';
  }
  get units() {
    return this.getAttribute('units') || '';
  }
  get min() {
    switch (this.type) {
      case 'zoom':
        if (this.hasAttribute('min')) {
          return this.getAttribute('min');
          // min attribute can apply to: type=location, type=zoom
          // for zoom, it should fall back via upward document search: 1) this element,
          // 2) map-meta within the parent extent, 3) map-meta within the parent layer,
          // or finally 4) the map projection crs min/min
          // for location, it should fall back by searching upwards: same as for zoom
        } else if (this.parentElement.querySelector('map-meta[name=zoom]')) {
          // fallback map-meta on layer
          return Util._metaContentToObject(
            this.parentElement
              .querySelector('map-meta[name=zoom]')
              .getAttribute('content')
          ).min;
        } else {
          // fallback map min
          return this.getLayerEl().extent?.zoom.minZoom.toString();
        }
      // every type=zoom branch returns above; type=location falls back by
      // searching upwards (not yet needed), so returns undefined for now.
      case 'location':
      default:
        return undefined;
    }
  }
  set min(val) {
    if (val) {
      this.setAttribute('min', val);
    }
  }
  get max() {
    switch (this.type) {
      case 'zoom':
        if (this.hasAttribute('max')) {
          return this.getAttribute('max');
          // max attribute can apply to: type=location, type=zoom
          // for zoom, it should fall back via upward document search: 1) this element,
          // 2) map-meta within the parent extent, 3) map-meta within the parent layer,
          // or finally 4) the map projection crs min/max
          // for location, it should fall back by searching upwards: same as for zoom
        } else if (this.parentElement.querySelector('map-meta[name=zoom]')) {
          // fallback map-meta on layer
          return Util._metaContentToObject(
            this.parentElement
              .querySelector('map-meta[name=zoom]')
              .getAttribute('content')
          ).max;
        } else {
          // fallback map max
          return this.getLayerEl().extent?.zoom.maxZoom.toString();
        }
      // every type=zoom branch returns above; type=location falls back by
      // searching upwards (not yet needed), so returns undefined for now.
      case 'location':
      default:
        return undefined;
    }
  }
  set max(val) {
    if (val) {
      this.setAttribute('max', val);
    }
  }
  getMapEl() {
    return Util.getClosest(this, 'mapml-viewer,map[is=web-map]');
  }
  getLayerEl() {
    return Util.getClosest(this, 'map-layer,layer-');
  }
}
