/**
 * `<map-feature>` — a single vector feature. Ported from MapML.js
 * `src/map-feature.js` (the custom-element surface: `zoom`/`min`/`max`/`extent`
 * getters, lifecycle, native-zoom bounds). Rendering is re-architected: instead
 * of a Leaflet SVG `Geometry`, a `<map-feature>` contributes one `ol/Feature`
 * to a `MapFeatureLayer` (an `ol/layer/Vector`).
 *
 * A feature renders into its `<map-layer>`'s feature layer when authored inline,
 * or into a `<map-link rel=features>`'s templated feature layer when grafted
 * into that link's shadow root (the MAP-LINK branch of `connectedCallback`).
 * Attribute changes (`zoom`/`min`/`max`) re-render via `attributeChangedCallback`,
 * subtree changes via a MutationObserver. Hover tooltip + click popup
 * interactivity is handled at the map level by `FeatureInteraction`; the
 * feature's `focus`/`blur` events are re-dispatched from its `FeatureIndex` proxy.
 */
import { Util } from './mapml/utils/Util.js';
import { toPoint as point } from './mapml/geometry/Point.js';
import { toBounds as bounds } from './mapml/geometry/Bounds.js';
import {
  calculatePosition,
  repositionContent
} from './mapml/elementSupport/layers/calculatePosition.js';
import { MapFeatureLayer } from './mapml/layers/MapFeatureLayer.js';
import { getCenter } from 'ol/extent.js';

// The `<map-meta name={name} content>` a templated response contributed to
// `link`'s shadow root. The controller grafts a response's metas as direct
// children of that root (TemplatedFeaturesOrTilesLayer `_graft`), so only the
// children are scanned: MapML.js's descendant querySelector walks every node
// of every grafted feature, once per call, for each feature, which took
// seconds for a large tile response with no such meta.
function linkMeta(link, name) {
  for (const child of link.shadowRoot?.children ?? []) {
    if (
      child.localName === 'map-meta' &&
      child.getAttribute('name') === name &&
      child.hasAttribute('content')
    ) {
      return child;
    }
  }
  return null;
}

export class HTMLFeatureElement extends HTMLElement {
  static get observedAttributes() {
    return ['zoom', 'min', 'max'];
  }

  // Native zoom the feature's coordinates are authored at. For static features:
  // the `zoom` attribute, else the map's zoom when the feature connected.
  get zoom() {
    // for templated or queried features ** native zoom is only used for zoomTo() **
    let meta = {},
      metaEl = this.getMeta('zoom');
    if (metaEl)
      meta = Util._metaContentToObject(metaEl.getAttribute('content'));
    if (this._parentEl?.nodeName === 'MAP-LINK') {
      // nativeZoom = zoom attribute || (sd.map-meta zoom 'value'  || 'max') || this._initialZoom
      return +(this.hasAttribute('zoom')
        ? this.getAttribute('zoom')
        : meta.value
        ? meta.value
        : meta.max
        ? meta.max
        : this._initialZoom);
    } else {
      // for "static" features
      // nativeZoom zoom attribute || this._initialZoom
      // NOTE we don't use map-meta here, because the map-meta is the minimum
      // zoom bounds for the layer, and is extended by additional features
      // if added / removed during layer lifetime
      return +(this.hasAttribute('zoom')
        ? this.getAttribute('zoom')
        : this._initialZoom);
    }
  }
  set zoom(val) {
    var parsedVal = parseInt(val, 10);
    if (!isNaN(parsedVal) && parsedVal >= this.min && parsedVal <= this.max) {
      this.setAttribute('zoom', parsedVal);
    }
  }

  get min() {
    let meta = {},
      metaEl = this.getMeta('zoom');
    if (metaEl) meta = Util._metaContentToObject(metaEl.getAttribute('content'));
    let projectionMinZoom = 0;
    // min attribute || map-meta zoom min || projection minZoom
    return +(this.hasAttribute('min')
      ? this.getAttribute('min')
      : meta.min
      ? meta.min
      : projectionMinZoom);
  }

  get max() {
    let meta = {},
      metaEl = this.getMeta('zoom');
    if (metaEl) meta = Util._metaContentToObject(metaEl.getAttribute('content'));
    const projection = this.getLayerEl().getProjection();
    let projectionMaxZoom =
      window.M[projection].options.resolutions.length - 1;
    // max attribute || map-meta zoom max || projection maxZoom
    return +(this.hasAttribute('max')
      ? this.getAttribute('max')
      : meta.max
      ? meta.max
      : projectionMaxZoom);
  }

  get extent() {
    if (!this.isConnected) {
      return undefined;
    }
    if (!this._getFeatureExtent) {
      this._getFeatureExtent = this._memoizeExtent();
    }
    return this._getFeatureExtent();
  }

  // Sequence position among sibling map-tile/map-feature/map-extent runs; keys
  // this feature's sub-layer in the link's `_layerRegistry` (MAP-LINK branch).
  get position() {
    return calculatePosition(this);
  }

  getMapEl() {
    return Util.getClosest(this, 'mapml-viewer,map[is=web-map]');
  }
  getLayerEl() {
    return Util.getClosest(this, 'map-layer,layer-');
  }

  attributeChangedCallback(name, oldValue, newValue) {
    if (this._hasConnected) {
      switch (name) {
        case 'min':
        case 'max':
        case 'zoom':
          if (oldValue !== newValue) {
            this.reRender(this._featureLayer);
          }
          break;
      }
    }
  }

  constructor() {
    super();
  }

  async connectedCallback() {
    // Skip re-init while a layer-control drag-reorder relocates the owning
    // layer or extent (their subtree moves as a unit). Ported from MapML.js
    // map-feature.js.
    if (
      this.getLayerEl()?.hasAttribute('data-moving') ||
      this.closest('map-extent')?.hasAttribute('data-moving')
    ) {
      return;
    }
    if (Util.isFallbackMap(this.getMapEl())) return;
    this._hasConnected = true;
    // Resolve the owning element: a light-DOM <map-layer>, or — when this
    // feature was grafted into a <map-link rel=features> shadow root — the
    // shadow host (the <map-link>). Ported from MapML.js map-feature.js.
    this._parentEl =
      this.parentNode.nodeName === 'MAP-LAYER' ||
      this.parentNode.nodeName === 'MAP-LINK'
        ? this.parentNode
        : this.parentNode.host;
    if (
      this._parentEl?.nodeName !== 'MAP-LAYER' &&
      this._parentEl?.nodeName !== 'MAP-LINK'
    ) {
      return;
    }
    // use observer to monitor the changes in mapFeature's subtree
    // (i.e. map-properties, map-featurecaption, map-coordinates). Ported from
    // MapML.js map-feature.js connectedCallback.
    this._observer?.disconnect();
    this._observer = new MutationObserver((mutationList) => {
      // the attributes changes of <map-feature> element should be handled by
      // attributeChangedCallback()
      if (
        mutationList.some(
          (mutation) =>
            !(mutation.type === 'attributes' && mutation.target === this)
        )
      ) {
        this.reRender(this._featureLayer);
      }
    });
    this._observer.observe(this, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeOldValue: true,
      characterData: true
    });
    this._viewer = this.getMapEl();
    // initial zoom is the fallback native zoom for features without a zoom attr
    this._initialZoom = this._viewer?.zoom ?? 0;
    await this._viewer.whenReady();
    if (!this.isConnected) {
      return;
    }
    if (this._parentEl.nodeName === 'MAP-LINK') {
      // Templated feature grafted into a <map-link rel=features> shadow root:
      // look up / create the MapFeatureLayer for this feature's run via the
      // link's position-keyed registry, so it interleaves with <map-tile> runs
      // and keeps DOM z-order. Ported from MapML.js map-feature.js
      // `_createOrGetFeatureLayer` (MAP-LINK branch).
      const featureLayer = this._createOrGetFeatureLayer();
      if (featureLayer) {
        this.addFeature(featureLayer);
      }
    } else {
      // ensure the layer's ol/Group exists, then attach to the MapFeatureLayer
      // of this feature's run, and put the layer's runs back in DOM order
      this._parentEl.getLayerGroup();
      const featureLayer = this._createOrGetFeatureLayer();
      if (featureLayer) {
        this.addFeature(featureLayer);
      }
      repositionContent(this._parentEl);
    }
  }

  isFirst() {
    return !this._parentEl._layerRegistry.has(this.position);
  }

  // Look up (or create) the MapFeatureLayer for this feature's run, in the
  // position-keyed registry of its <map-link> (a templated response) or
  // <map-layer> (inline content). == MapML.js map-feature.js
  // `_createOrGetFeatureLayer`, adapted to the controller's or layer's
  // ol/layer/Group.
  _createOrGetFeatureLayer() {
    const parent = this._parentEl;
    const isLink = parent.nodeName === 'MAP-LINK';
    const controller = parent._featuresLayer;
    if (isLink && !controller) return null;
    const registry = isLink
      ? parent._layerRegistry
      : (parent._layerRegistry ??= new Map());
    if (!registry) return null;
    if (this.isFirst()) {
      const position = this.position;
      let featureLayer;
      if (isLink) {
        featureLayer = new MapFeatureLayer({
          projection: this._viewer.projection,
          mapEl: this._viewer
        });
        // No explicit zIndex: the run renders in the controller group's
        // collection order, which the controller keeps in its response's
        // DOM order.
        controller.addLayer(featureLayer, this);
      } else {
        featureLayer = parent._createFeatureLayer(() => position);
      }
      registry.set(position, { layer: featureLayer, count: 1 });
      return featureLayer;
    }
    const entry = registry.get(this.position);
    if (entry) entry.count++;
    return entry?.layer ?? null;
  }

  disconnectedCallback() {
    // Skip teardown while a drag-reorder relocates the owning layer/extent
    // (see connectedCallback). Ported from MapML.js map-feature.js.
    if (
      this.getLayerEl()?.hasAttribute('data-moving') ||
      this.closest('map-extent')?.hasAttribute('data-moving')
    ) {
      return;
    }
    this._observer?.disconnect();
    if (this._featureLayer && this._olFeature) {
      this.removeFeature(this._featureLayer);
    }
    // Templated feature: decrement the link's registry for this run and drop
    // the sub-layer once its last feature leaves. == MapML.js map-feature.js
    // disconnectedCallback.
    if (this._parentEl?.nodeName === 'MAP-LINK') {
      const registry = this._parentEl._layerRegistry;
      const entry = registry?.get(this.position);
      if (entry) {
        entry.count--;
        if (entry.count === 0) {
          registry.delete(this.position);
        }
      }
      if (this._featureLayer && this._featureLayer._features.length === 0) {
        this._parentEl._featuresLayer?.removeLayer(this._featureLayer);
      }
    } else if (this._parentEl?.nodeName === 'MAP-LAYER') {
      // Inline feature: drop its run's layer once empty, and put the layer's
      // remaining runs back in DOM order (calculatePosition.js `reposition`
      // rebuilds the registry).
      if (this._featureLayer && this._featureLayer._features.length === 0) {
        this._parentEl._removeContentLayer(this._featureLayer);
      }
      // Forget the run's layer: a feature that moves with its layer (e.g.
      // the layer appended again) would otherwise be put back by
      // `reposition` into the layer just dropped, whose style container is
      // gone, and drawn unstyled. It finds or makes a layer as it connects.
      delete this._featureLayer;
      repositionContent(this._parentEl);
    }
  }

  reRender(layerToRenderOn) {
    if (!layerToRenderOn || !this.isConnected) return;
    if (this._olFeature) {
      layerToRenderOn.removeLayer(this._olFeature);
    }
    delete this._getFeatureExtent;
    this.addFeature(layerToRenderOn);
  }

  addFeature(layerToAddTo) {
    this._featureLayer = layerToAddTo;
    if (!this.querySelector('map-geometry')) return;
    const fallbackCS = this._getFallbackCS();
    this._olFeature = layerToAddTo.createGeometry(this, fallbackCS);
    if (!this._olFeature) return;
    layerToAddTo.addLayer(this._olFeature);
  }

  removeFeature(layerToRemoveFrom) {
    layerToRemoveFrom.removeLayer(this._olFeature);
    this._olFeature = null;
    if (this._getFeatureExtent) delete this._getFeatureExtent;
  }

  // Simulate a user click: dispatch a cancelable `click` on this element (so
  // `addEventListener('click')` handlers run) and toggle this feature's
  // properties popup, unless a handler called `originalEvent.stopPropagation()`.
  // Ported from MapML.js `map-feature.click`, re-routed through the map-level
  // FeatureInteraction handler since OL has no per-feature DOM to click.
  click() {
    const map = this._viewer?._map,
      geometry = this._olFeature?.getGeometry(),
      pixel =
        geometry &&
        map?.getPixelFromCoordinate(getCenter(geometry.getExtent())),
      rect = map?.getViewport().getBoundingClientRect();
    const event = new MouseEvent('click', {
      clientX: pixel && rect ? rect.x + pixel[0] : 0,
      clientY: pixel && rect ? rect.y + pixel[1] : 0,
      button: 0
    });
    const clickEv = new PointerEvent('click', { cancelable: true });
    clickEv.originalEvent = event;
    this.dispatchEvent(clickEv);
    if (clickEv.defaultPrevented || !this.isConnected) return;
    // A <map-a>-wrapped feature is a hyperlink: traverse instead of popping up.
    const link = this._olFeature?._featureLink;
    if (link) {
      const featureInteraction = this._viewer?._featureInteraction;
      if (featureInteraction) {
        // marks it visited (drawn in the visited colour) and follows it
        featureInteraction.activateLink(this._olFeature);
      } else {
        link.visited = true;
        Util._handleLink(link, this._viewer, this.getLayerEl());
      }
      return;
    }
    const featureInteraction = this._viewer?._featureInteraction;
    if (!this.querySelector('map-properties') || !featureInteraction) {
      return;
    }
    if (featureInteraction.isPopupOpenFor(this)) {
      featureInteraction.closePopup();
    } else if (!clickEv.originalEvent.cancelBubble) {
      // If stopPropagation is not set on originalEvent by user
      featureInteraction.openPopup(this);
    }
  }

  // Move keyboard focus to this feature (the OL analog of MapML.js focusing the
  // SVG <g>): focus this feature's FeatureIndex proxy, which reveals the focus
  // ring. Ported from MapML.js map-feature.js `focus`. No-op if the feature is
  // not currently indexed (out of view / zoom range).
  focus(options) {
    this._viewer?._featureIndex?.focusFeature(this, options);
  }

  // Blur this feature and return focus to the map, but only while the feature
  // holds focus. Ported from MapML.js map-feature.js `blur`.
  blur() {
    this._viewer?._featureIndex?.blurFeature(this);
  }

  // Centre the viewport on this feature's extent, at `getZoomToZoom()`.
  // Ported from MapML.js `map-feature.zoomTo`.
  zoomTo() {
    const target = this.zoomToTarget();
    if (!target) return;
    const viewer = this.getMapEl(),
      view = viewer._map.getView();
    view.setCenter(target.center);
    view.setZoom(target.zoom);
    viewer._updateMapCenter();
  }

  // Where zoomTo() goes: the centre of the extent (in the map's CRS, the
  // view's) and getZoomToZoom(), or null when the feature has no map. A
  // popup keeps it for its "Zoom to here" link, which must work after the
  // feature it was opened on is replaced (a templated layer re-fetches when
  // the popup pans the map into view).
  zoomToTarget() {
    let extent = this.extent,
      viewer = this.getMapEl();
    if (!extent || !viewer?._map) return null;
    let tL = extent.topLeft.pcrs,
      bR = extent.bottomRight.pcrs,
      bound = bounds(
        point(tL.horizontal, tL.vertical),
        point(bR.horizontal, bR.vertical)
      ),
      center = bound.getCenter(true);
    return { center: [center.x, center.y], zoom: this.getZoomToZoom() };
  }

  // Ported 1:1 from MapML.js map-feature.js `getZoomToZoom`.
  getZoomToZoom() {
    let tL = this.extent.topLeft.pcrs,
      bR = this.extent.bottomRight.pcrs,
      bound = bounds(
        point(tL.horizontal, tL.vertical),
        point(bR.horizontal, bR.vertical)
      );
    let projection = this.getMapEl().projection,
      layerZoomBounds = this.getLayerEl().extent.zoom,
      minZoom = layerZoomBounds.minZoom ? layerZoomBounds.minZoom : 0,
      maxZoom = layerZoomBounds.maxZoom
        ? layerZoomBounds.maxZoom
        : window.M[projection].options.resolutions.length - 1;
    let newZoom;
    if (this.hasAttribute('zoom')) {
      // if there is a zoom attribute set to the map-feature, zoom to the zoom attribute value
      newZoom = this.zoom;
    } else {
      // if not, calculate the maximum zoom level that can show the feature completely
      newZoom = Util.getMaxZoom(bound, this.getMapEl(), minZoom, maxZoom);
      if (this.max < newZoom) {
        // if the calculated zoom is greater than the value of max zoom attribute, go with max zoom attribute
        newZoom = this.max;
      } else if (this.min > newZoom) {
        // if the calculated zoom is less than the value of min zoom attribute, go with min zoom attribute
        newZoom = this.min;
      }
    }
    // prevent overzooming / underzooming
    if (newZoom < minZoom) {
      newZoom = minZoom;
    } else if (newZoom > maxZoom) {
      newZoom = maxZoom;
    }
    return newZoom;
  }

  // native cs: the fallback cs for <map-geometry> when its cs attribute is
  // absent. Static path: the layer's map-meta[name=cs]; templated path: the
  // response cs meta in the link's shadow root, else the extent's. Else 'gcrs'.
  // Ported from MapML.js map-feature.js `_getFallbackCS`.
  _getFallbackCS() {
    let csMeta;
    if (this._parentEl?.nodeName === 'MAP-LINK') {
      csMeta =
        linkMeta(this._parentEl, 'cs') || this._parentEl._extent?.getMeta('cs');
    } else {
      const layerEl = this.getLayerEl();
      csMeta = layerEl?.src
        ? layerEl.shadowRoot?.querySelector('map-meta[name=cs][content]')
        : layerEl?.querySelector('map-meta[name=cs][content]');
    }
    return csMeta
      ? Util._metaContentToObject(csMeta.getAttribute('content')).content
      : 'gcrs';
  }

  _getZoomBounds() {
    // ** native zoom is only used for zoomTo() **
    return {
      minZoom: this.min,
      maxZoom: this.max,
      minNativeZoom: this.zoom,
      maxNativeZoom: this.zoom
    };
  }

  getMeta(metaName) {
    let name = metaName.toLowerCase();
    if (name !== 'cs' && name !== 'zoom' && name !== 'projection') return;
    if (this._parentEl?.nodeName === 'MAP-LINK') {
      // Templated feature: link shadow-root meta, else the extent's. Ported
      // from MapML.js map-feature.js getMeta MAP-LINK branch.
      return (
        linkMeta(this._parentEl, name) || this._parentEl._extent?.getMeta(name)
      );
    }
    const layerEl = this.getLayerEl();
    return layerEl?.src
      ? layerEl.shadowRoot?.querySelector(`map-meta[name=${name}][content]`)
      : layerEl?.querySelector(`:scope > map-meta[name=${name}][content]`);
  }

  // Return a GeoJSON representation of this <map-feature>'s geometry.
  // Ported from MapML.js map-feature.js mapml2geojson. The `transform` option
  // (default true) converts the coordinates from the feature's cs (at its
  // native zoom, for tcrs and tilematrix) to gcrs.
  mapml2geojson(options = {}) {
    let defaults = {
      propertyFunction: null,
      transform: true
    };
    // assign default values for undefined options
    options = Object.assign({}, defaults, options);

    let json = {
      type: 'Feature',
      properties: {},
      geometry: {}
    };
    let el = this.querySelector('map-properties');
    if (!el) {
      json.properties = null;
    } else if (typeof options.propertyFunction === 'function') {
      json.properties = options.propertyFunction(el);
    } else if (el.querySelector('table')) {
      // setting properties when table presented
      let table = el.querySelector('table').cloneNode(true);
      json.properties = Util._table2properties(table);
    } else {
      // when no table present, strip any possible html tags to only get text
      json.properties = {
        prop0: el.innerHTML.replace(/(<([^>]+)>)/gi, '').replace(/\s/g, '')
      };
    }

    // transform to gcrs from the feature's cs if options.transform = true
    // (default)
    let toGcrs = options.transform
      ? Util._toGcrsFunction(this, this.getLayerEl().getProjection())
      : null;

    let collection = this.querySelector('map-geometry').querySelector(
        'map-geometrycollection'
      ),
      shapes = this.querySelector('map-geometry').querySelectorAll(
        'map-point, map-polygon, map-linestring, map-multipoint, map-multipolygon, map-multilinestring'
      );

    if (collection) {
      json.geometry.type = 'GeometryCollection';
      json.geometry.geometries = [];
      for (let shape of shapes) {
        json.geometry.geometries.push(Util._geometry2geojson(shape, toGcrs));
      }
    } else {
      json.geometry = Util._geometry2geojson(shapes[0], toGcrs);
    }
    return json;
  }

  // Compute + memoize the feature's extent (PCRS bounds -> {gcrs,pcrs,tcrs,
  // tilematrix, zoom}). Ported from MapML.js `_memoizeExtent`.
  _memoizeExtent() {
    let extentCache;
    return function () {
      if (extentCache && this._getFeatureExtent) {
        return extentCache;
      }
      let projection = this.getLayerEl().getProjection(),
        crs = window.M[projection],
        geometry = this.querySelector('map-geometry'),
        cs = geometry.getAttribute('cs') || this._getFallbackCS(),
        zoom = this.zoom,
        shapes = geometry.querySelectorAll(
          'map-point, map-linestring, map-polygon, map-multipoint, map-multilinestring'
        ),
        bboxExtent = [
          Infinity,
          Infinity,
          Number.NEGATIVE_INFINITY,
          Number.NEGATIVE_INFINITY
        ];
      for (let shape of shapes) {
        let coord = shape.querySelectorAll('map-coordinates');
        for (let i = 0; i < coord.length; ++i) {
          bboxExtent = _updateExtent(shape, coord[i], bboxExtent);
        }
      }
      let topLeft = point(bboxExtent[0], bboxExtent[1]);
      let bottomRight = point(bboxExtent[2], bboxExtent[3]);
      let pcrsBound = Util.boundsToPCRSBounds(
        bounds(topLeft, bottomRight),
        zoom,
        projection,
        cs
      );
      if (shapes.length === 1 && shapes[0].tagName.toUpperCase() === 'MAP-POINT') {
        let maxZoom = this.hasAttribute('max')
            ? +this.getAttribute('max')
            : crs.options.resolutions.length - 1,
          tileCenter = crs.options.crs.tile.bounds.getCenter(),
          pixel = crs.transformation.transform(
            pcrsBound.min,
            crs.scale(+this.zoom || maxZoom)
          );
        pcrsBound = Util.pixelToPCRSBounds(
          bounds(pixel.subtract(tileCenter), pixel.add(tileCenter)),
          this.zoom || maxZoom,
          projection
        );
      }
      let result = Object.assign(
        Util._convertAndFormatPCRS(pcrsBound, crs, projection),
        { zoom: this._getZoomBounds() }
      );
      extentCache = result;
      return result;
    };

    function _updateExtent(shape, coord, bboxExtent) {
      let data = coord.innerHTML
        .trim()
        .replace(/<[^>]+>/g, '')
        .replace(/\s+/g, ' ')
        .split(/[<> ]/g);
      switch (shape.tagName.toUpperCase()) {
        case 'MAP-POINT':
          bboxExtent = Util._updateExtent(bboxExtent, +data[0], +data[1]);
          break;
        case 'MAP-LINESTRING':
        case 'MAP-POLYGON':
        case 'MAP-MULTIPOINT':
        case 'MAP-MULTILINESTRING':
          for (let i = 0; i < data.length; i += 2) {
            bboxExtent = Util._updateExtent(bboxExtent, +data[i], +data[i + 1]);
          }
          break;
        default:
          break;
      }
      return bboxExtent;
    }
  }
}
