/**
 * `TemplatedFeaturesOrTilesLayer` — the OpenLayers analog of MapML.js
 * `src/mapml/layers/TemplatedFeaturesOrTilesLayer.js`. It backs a
 * `<map-link rel="features" tref="...">`: on the initial add and every map
 * `moveend` it substitutes the current view (bounds/size/zoom) into the `tref`,
 * fetches the `text/mapml` response, and grafts the returned content into the
 * LINK's own shadow root. A single templated response may mix `<map-tile>` and
 * `<map-feature>` elements (alongside `map-meta`/`map-style`/`map-link`) — a
 * GeoServer layer-group with rasters is the canonical case — which is why, like
 * the reference, this is a features-OR-tiles layer. The grafted elements render
 * themselves (the MAP-LINK branches of `map-feature.js`/`map-tile.js`
 * connectedCallback), so this controller only fetches + grafts, matching MapML.js.
 *
 * Rendering is re-architected onto OpenLayers rather than Leaflet's SVG/Grid
 * renderers, but the LayerGroup shape is preserved: this controller owns ONE
 * `ol/layer/Group` (`_group`, nested in the owning `<map-extent>`'s group so it
 * inherits visibility/opacity/z-order) whose children VARY — a `MapFeatureLayer`
 * for each contiguous `<map-feature>` run, a `MapTileLayer` for each contiguous
 * `<map-tile>` run. The grafted elements look up / create their sub-layer via
 * the link's position-keyed `_layerRegistry` (`calculatePosition`), so an
 * interleaved response keeps DOM-order stacking (zIndex = position). This is the
 * OL analog of MapML.js's `TemplatedFeaturesOrTilesLayer` (a Leaflet LayerGroup
 * whose `_layers[]` hold MapFeatureLayer/MapTileLayer instances by position).
 */
import LayerGroup from 'ol/layer/Group.js';
import { MapFeatureLayer } from './MapFeatureLayer.js';
import { insertByPosition } from '../elementSupport/layers/calculatePosition.js';
import { toBounds as bounds } from '../geometry/Bounds.js';
import { toPoint as point } from '../geometry/Point.js';
import { Util } from '../utils/Util.js';

// Substitute `{name}` tokens, invoking function-valued members (select/hidden
// query vars). Port of Leaflet's `Util.template` used by the reference layer.
function template(str, data) {
  return str.replace(/\{ *([\w_ -]+) *\}/g, (match, key) => {
    let value = data[key];
    if (value === undefined) {
      return match;
    }
    if (typeof value === 'function') {
      value = value();
    }
    return value;
  });
}

/**
 * What a templated features or image link fetches for when its zoom input
 * has a `step` (MapML.js TemplatedFeaturesOrTilesLayer `_onMoveEnd`,
 * TemplatedImageLayer `_onAdd`/`_onMoveEnd`): the multiple of `step` at or
 * below the map's zoom, and the map's size around the view's centre at that
 * zoom's resolution, so between multiples it takes in more than the view.
 * Null without a step.
 */
export function steppedView(view, size, step) {
  if (!(step > 1)) {
    return null;
  }
  const zoom = Math.floor(Math.round(view.getZoom()) / step) * step;
  const resolution = view.getResolutionForZoom(zoom);
  const [x, y] = view.getCenter();
  const [w, h] = [(size[0] / 2) * resolution, (size[1] / 2) * resolution];
  return { zoom, resolution, extent: [x - w, y - h, x + w, y + h] };
}

export class TemplatedFeaturesOrTilesLayer {
  constructor(linkEl, templateVars, options) {
    this._linkEl = linkEl;
    this._template = templateVars;
    this._viewer = options.viewer;
    this._map = this._viewer.map;
    this._projection = options.projection;
    this.zoomBounds = options.zoomBounds;
    // PCRS Bounds of the template's declared extent (from the map-link inputs).
    this.extentBounds = options.extentBounds;
    this._param = this._setUpTemplateVars(templateVars);
    // Position-keyed sub-layers (MapFeatureLayer | MapTileLayer) live in this
    // ol/layer/Group; the grafted <map-feature>/<map-tile> elements create and
    // register them via the link's `_layerRegistry`, so an interleaved response
    // (tile-run, feature-run, tile-run…) keeps DOM z-order. This is the OL
    // analog of MapML.js's TemplatedFeaturesOrTilesLayer (a Leaflet LayerGroup).
    this._group = new LayerGroup({ layers: [] });
    // Author <map-style>/<map-link rel=stylesheet> contributions grafted with
    // the response, replayed into every feature sub-layer (present and future).
    // Seeded with the owning layer's and extent's already-rendered styles,
    // which a tiled response relies on entirely when, as GeoServer's, its tile
    // documents carry no styles.
    this._styleContributors = this._layerStyleContributors();
    this._lastZoom = Math.round(this._map.getView().getZoom());
    this._onMoveEnd = this._onMoveEnd.bind(this);
    this._map.on('moveend', this._onMoveEnd);
    // Deferred a microtask so a subclass constructor finishes initialising its
    // own fields before the (overridable) first `_load` reads them.
    void Promise.resolve().then(() => {
      this._loadedView = this._viewKey();
      void this._load();
    });
  }

  // The view a load is made for: centre, resolution, rotation and map size.
  // Null before the map has a size.
  _viewKey() {
    const view = this._map.getView();
    const size = this._map.getSize();
    if (!size || !view.getCenter()) {
      return null;
    }
    return [
      ...view.getCenter(),
      view.getResolution(),
      view.getRotation(),
      ...size
    ].join();
  }

  // The ol/layer/Group nested into the extent's group.
  getLayer() {
    return this._group;
  }

  // Add a position-keyed sub-layer (feature or tile) to the group, for the run
  // `first` (its first <map-tile>/<map-feature>) starts. Replays any grafted
  // style contributions into a new feature sub-layer so styles that arrived
  // before it still apply. Called by map-feature/map-tile.
  //
  // Sub-layers carry no leaf zIndex (that would leak into OL's global flat
  // sort — see calculatePosition.js), so the group paints them in collection
  // order, which is kept in the order of each run within its document
  // (`_docRun`, stamped by `_graft`): a response draws in DOM order, as
  // MapML.js, whatever order its runs' sub-layers are created in. The
  // text/mapml tile documents a TemplatedTileLayer grafts side by side then
  // draw their first runs, then their second runs, and so on: each tile in
  // its DOM order (MapML.js draws each in its own SVG), without one tile's
  // raster covering the edges of its neighbours' features.
  addLayer(subLayer, first) {
    const key = first?._docRun ?? 0;
    insertByPosition(this._group.getLayers(), subLayer, () => key);
    if (subLayer instanceof MapFeatureLayer) {
      for (const contributor of this._styleContributors) {
        subLayer.renderStyles(contributor);
      }
    }
  }

  removeLayer(subLayer) {
    this._group.getLayers().remove(subLayer);
  }

  // Style fan-out: a grafted <map-style>/<map-link rel=stylesheet> targets the
  // controller; apply it to every feature sub-layer and remember it for ones
  // created later. Ported from MapML.js TemplatedFeaturesOrTilesLayer.renderStyles.
  renderStyles(styleOrLink) {
    this._styleContributors.push(styleOrLink);
    for (const layer of this._featureLayers()) {
      layer.renderStyles(styleOrLink);
    }
  }

  _restyleFeatures() {
    for (const layer of this._featureLayers()) {
      layer._restyleFeatures();
    }
  }

  _featureLayers() {
    return this._group
      .getLayers()
      .getArray()
      .filter((l) => l instanceof MapFeatureLayer);
  }

  // Only fetch/render when the current zoom is within the template's zoom
  // bounds and its extent overlaps the view. Ported from
  // TemplatedFeaturesOrTilesLayer.isVisible (OL's view extent is already PCRS).
  isVisible() {
    const zoom = Math.round(this._map.getView().getZoom());
    if (zoom < this.zoomBounds.minZoom || zoom > this.zoomBounds.maxZoom) {
      return false;
    }
    const [minX, minY, maxX, maxY] = this._map
      .getView()
      .calculateExtent(this._map.getSize());
    const viewBounds = bounds(point(minX, minY), point(maxX, maxY));
    return this.extentBounds.overlaps(viewBounds);
  }

  redraw() {
    void this._load();
  }

  _onMoveEnd() {
    // OL's first moveend, at the map's first rendered frame, comes with
    // nothing moved. Leaflet fires none, so MapML.js fetches only once, when
    // the layer is added; fetching again would replace that response.
    const view = this._viewKey();
    if (view !== null && view === this._loadedView) {
      return;
    }
    this._loadedView = view;
    if (this._zoomedWithinStep()) {
      return;
    }
    void this._load();
  }

  // Whether the move changed the zoom within one step of the zoom input, to a
  // zoom that isn't its multiple: MapML.js `_onMoveEnd` then fetches nothing,
  // and the features already fetched stay.
  _zoomedWithinStep() {
    const step = this._template.step;
    const zoom = Math.round(this._map.getView().getZoom());
    const last = this._lastZoom;
    this._lastZoom = zoom;
    return (
      step > 1 &&
      zoom !== last &&
      Math.floor(zoom / step) === Math.floor(last / step) &&
      zoom % step !== 0
    );
  }

  // Discard the previously rendered content and empty the link's shadow root,
  // mirroring TemplatedFeaturesOrTilesLayer._onMoveEnd's clean-up. Emptying the
  // shadow root first lets each grafted <map-feature>/<map-tile> self-remove
  // (its disconnectedCallback drops its sub-layer + registry entry); clearing
  // the group, registry and style contributors is a belt-and-suspenders reset.
  _clear() {
    if (this._linkEl.shadowRoot) {
      this._linkEl.shadowRoot.replaceChildren();
    }
    this._group.getLayers().clear();
    this._linkEl._layerRegistry?.clear();
    // Response-scoped contributions go with the response; layer-scoped ones
    // outlive it.
    this._styleContributors = this._layerStyleContributors();
  }

  _layerStyleContributors() {
    return [
      ...(this._linkEl.getLayerEl()?._connectedStyleContributors?.() ?? []),
      ...(this._linkEl._extent?._connectedStyleContributors?.() ?? [])
    ];
  }

  // Substitute the current view into `tref`. width/height are the map size in
  // CSS pixels; left/right/top/bottom are the view extent in PCRS metres (the
  // view projection). Ported from TemplatedFeaturesOrTilesLayer._onMoveEnd.
  _buildUrl() {
    const view = this._map.getView();
    const size = this._map.getSize();
    const stepped = steppedView(view, size, this._template.step);
    const zoom = stepped ? stepped.zoom : Math.round(view.getZoom());
    const [minX, minY, maxX, maxY] = stepped
      ? stepped.extent
      : view.calculateExtent(size);
    const p = this._param;
    const obj = {};
    if (p.zoom) obj[p.zoom] = zoom;
    if (p.width) obj[p.width] = size[0];
    if (p.height) obj[p.height] = size[1];
    if (p.left) obj[p.left] = minX;
    if (p.right) obj[p.right] = maxX;
    if (p.top) obj[p.top] = maxY;
    if (p.bottom) obj[p.bottom] = minY;
    const gcrs = Util.pcrsBoundsToGcrsBounds(
      bounds(point(minX, minY), point(maxX, maxY)),
      window.M[this._projection]
    );
    obj[p.gcrsleft] = gcrs.min.x;
    obj[p.gcrsright] = gcrs.max.x;
    obj[p.gcrstop] = gcrs.max.y;
    obj[p.gcrsbottom] = gcrs.min.y;
    const reserved = [
      'width',
      'height',
      'left',
      'right',
      'top',
      'bottom',
      'gcrsleft',
      'gcrsright',
      'gcrstop',
      'gcrsbottom',
      'zoom'
    ];
    for (const v in p) {
      if (reserved.indexOf(v) < 0) {
        obj[v] = typeof p[v] === 'function' ? p[v]() : p[v];
      }
    }
    return template(this._template.template, obj);
  }

  async _load() {
    // Guard against overlapping loads: multiple moveends (e.g. while a remote
    // <map-layer src> settles) can start several _loads whose fetches resolve
    // out of order. Each captures a token; a fetch that resolves after a newer
    // _load began is stale and must not graft, else both grafts stack into the
    // shadow root (duplicate tile/feature runs at positions 3,4…).
    const token = (this._loadToken = (this._loadToken || 0) + 1);
    this._clear();
    if (!this.isVisible()) {
      return;
    }
    const url = this._buildUrl();
    let text, responseURL;
    try {
      const response = await fetch(url, {
        redirect: 'follow',
        headers: new Headers({ Accept: 'text/mapml' })
      });
      responseURL = response.url;
      text = await response.text();
    } catch (error) {
      console.log(error);
      return;
    }
    if (token !== this._loadToken) {
      return;
    }
    const mapml = new DOMParser().parseFromString(text, 'application/xml');
    if (mapml.querySelector('parsererror')) {
      return;
    }
    this._graft(mapml, { url: responseURL });
  }

  // Move the renderable content of a parsed response into the link's shadow
  // root. Grafting the <map-feature>s/<map-tile>s triggers their
  // connectedCallback, which renders each into this link's sub-layers (the
  // MAP-LINK branch of map-feature.js/map-tile.js). The controller only
  // fetches + grafts, matching MapML.js. `clone` imports copies instead of
  // moving the originals, so a cached parse can be grafted more than once.
  // `url` is the response's, which a <map-tile>'s src is relative to.
  _graft(mapml, { includeMeta = true, clone = false, url } = {}) {
    if (!this._linkEl.shadowRoot) {
      return;
    }
    const frag = document.createDocumentFragment();
    // Legal content mirrors the reference query (map-extent excluded).
    const selector =
      'map-head > map-link, map-body > map-link, ' +
      (includeMeta ? 'map-head > map-meta, map-body > map-meta, ' : '') +
      'map-head > map-style, map-body > map-style, ' +
      'map-tile, map-feature';
    // Each <map-tile>/<map-feature> carries the index of its run in this
    // document (see addLayer).
    let run = 0;
    let lastTag = null;
    for (const el of mapml.querySelectorAll(selector)) {
      const node = clone ? document.importNode(el, true) : el;
      if (node.localName === 'map-tile' || node.localName === 'map-feature') {
        if (node.localName !== lastTag) run++;
        lastTag = node.localName;
        node._docRun = run;
      }
      if (node.localName === 'map-tile') {
        node._responseURL = url;
      }
      frag.appendChild(node);
    }
    this._linkEl.shadowRoot.appendChild(frag);
  }

  destroy() {
    this._map.un('moveend', this._onMoveEnd);
    this._clear();
  }

  // Port of TemplatedFeaturesOrTilesLayer._setUpTemplateVars: build a `param`
  // map keyed role -> author input NAME (width/height/zoom, left/right/top/
  // bottom by axis+position, plus function-valued select/hidden variables).
  _setUpTemplateVars(templateVars) {
    const param = {};
    const inputs = templateVars.values;
    for (let i = 0; i < inputs.length; i++) {
      const type = inputs[i].getAttribute('type'),
        units = inputs[i].getAttribute('units'),
        axis = inputs[i].getAttribute('axis'),
        name = inputs[i].getAttribute('name'),
        position = inputs[i].getAttribute('position'),
        select = inputs[i].tagName.toLowerCase() === 'map-select';
      if (type === 'width') {
        param.width = name;
      } else if (type === 'height') {
        param.height = name;
      } else if (type === 'zoom') {
        param.zoom = name;
      } else if (
        type === 'location' &&
        (units === 'pcrs' || units === 'gcrs')
      ) {
        // the axis names the coordinate system: longitude and latitude are
        // filled from the gcrs box of the view, easting and northing from its
        // pcrs box
        const cs = axis === 'longitude' || axis === 'latitude' ? 'gcrs' : '';
        switch (axis) {
          case 'x':
          case 'longitude':
          case 'easting':
            if (position) {
              if (position.match(/.*?-left/i)) {
                param[cs + 'left'] = name;
              } else if (position.match(/.*?-right/i)) {
                param[cs + 'right'] = name;
              }
            }
            break;
          case 'y':
          case 'latitude':
          case 'northing':
            if (position) {
              if (position.match(/top-.*?/i)) {
                param[cs + 'top'] = name;
              } else if (position.match(/bottom-.*?/i)) {
                param[cs + 'bottom'] = name;
              }
            }
            break;
        }
      } else if (select) {
        const parsedselect = inputs[i];
        param[name] = function () {
          return parsedselect.htmlselect?.value;
        };
      } else {
        const input = inputs[i];
        param[name] = function () {
          return input.getAttribute('value');
        };
      }
    }
    return param;
  }
}
