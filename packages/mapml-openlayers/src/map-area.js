/**
 * `<area is="map-area">` — client-side image-map areas drawn on the map.
 * Ported from MapML.js `src/map-area.js`.
 *
 * An `<area>` child of `<map is="web-map">` keeps its HTML image-map semantics
 * (pixel `coords` in the coordinate space of the `<img usemap>` poster, an
 * `href`, an `alt` accessible name) but is rendered as a shape on the map: the
 * pixel coordinates are converted to map coordinates against the map's INITIAL
 * view, so the resulting geometry is geographic and pans/zooms with the map.
 *
 * Differences from MapML.js, all forced by the renderer:
 *
 *  - Leaflet gives each area its own SVG path with per-path options; OpenLayers
 *    draws to a canvas, so the areas of one viewer share a single
 *    `ol/layer/Vector` (one `ol/Feature` per element) and the element's
 *    computed style is resolved to an `ol/style/Style` by the same
 *    `resolveFeatureStyle` probe the feature layers use. The author-facing CSS
 *    surface (`stroke`, `fill`, `stroke-width`, `fill-opacity`, …) is
 *    unchanged.
 *  - `alt` becomes a `title` tooltip on the map viewport rather than an
 *    `<svg:title>` child of the path (there is no per-feature DOM to carry it),
 *    and names the linked area's focus stop, a proxy in `FeatureIndex`.
 *  - Activation goes through the shared `Util._handleLink` pipeline instead of
 *    a bare `window.open`, so `target`/`type` are honoured and the URL is
 *    scheme-checked; the defaults (`_blank` + `text/html`) reproduce MapML.js's
 *    `window.open(this.href)`.
 */
import Feature from 'ol/Feature.js';
import VectorLayer from 'ol/layer/Vector.js';
import VectorSource from 'ol/source/Vector.js';
import Circle from 'ol/geom/Circle.js';
import Polygon, { fromExtent } from 'ol/geom/Polygon.js';
import { boundingExtent } from 'ol/extent.js';
import { resolveFeatureStyle } from './mapml/features/resolveStyle.js';
import { Util } from './mapml/utils/Util.js';

// Areas hyperlink the map, so they draw above its content (the OL analog of
// Leaflet adding them to the overlay pane); same value the query layer uses.
const AREA_LAYER_Z_INDEX = 1000;

// viewer element -> the shared areas layer + its map handlers.
const areaLayers = new WeakMap();

// The `<area is="map-area">` under a pixel, or null.
function areaAt(entry, pixel) {
  return entry.map.forEachFeatureAtPixel(
    pixel,
    (feature) => feature._areaEl ?? null,
    { layerFilter: (layer) => layer === entry.layer, hitTolerance: 4 }
  );
}

function areaLayerFor(viewer) {
  let entry = areaLayers.get(viewer);
  if (entry) return entry;
  const map = viewer.map;
  const layer = new VectorLayer({ source: new VectorSource() });
  layer.setZIndex(AREA_LAYER_Z_INDEX);
  map.addLayer(layer);
  entry = { map, layer, source: layer.getSource(), count: 0, hovered: null };
  entry.onPointerMove = (e) => {
    if (e.dragging) return;
    const areaEl = areaAt(entry, e.pixel);
    if (areaEl === entry.hovered) return;
    entry.hovered = areaEl;
    const viewport = map.getViewport();
    if (areaEl) {
      if (areaEl.href) {
        viewport.style.cursor = 'pointer';
        entry.cursorSet = true;
      }
      // The OL stand-in for MapML.js's <svg:title> child of the area's path.
      if (areaEl.alt) viewport.title = areaEl.alt;
      else viewport.removeAttribute('title');
    } else {
      if (entry.cursorSet) {
        viewport.style.cursor = '';
        entry.cursorSet = false;
      }
      viewport.removeAttribute('title');
    }
  };
  entry.onSingleClick = (e) => areaAt(entry, e.pixel)?._activate();
  map.on('pointermove', entry.onPointerMove);
  map.on('singleclick', entry.onSingleClick);
  areaLayers.set(viewer, entry);
  return entry;
}

function releaseAreaLayer(viewer) {
  const entry = areaLayers.get(viewer);
  if (!entry || entry.count > 0) return;
  entry.map.un('pointermove', entry.onPointerMove);
  entry.map.un('singleclick', entry.onSingleClick);
  entry.map.removeLayer(entry.layer);
  areaLayers.delete(viewer);
}

export class HTMLMapAreaElement extends HTMLAreaElement {
  static get observedAttributes() {
    return ['coords', 'alt', 'href', 'shape', 'rel', 'type', 'target'];
  }
  // The accessors are ported from MapML.js map-area.js; the setters there are
  // infinitely recursive (`set href(url) { this.href = url; }`) or write the
  // wrong attribute, so they reflect to the attribute here instead.
  get alt() {
    return this.hasAttribute('alt') ? this.getAttribute('alt') : '';
  }
  set alt(value) {
    this.setAttribute('alt', value);
  }
  get coords() {
    return this.hasAttribute('coords') ? this.getAttribute('coords') : '';
  }
  set coords(coordinates) {
    this.setAttribute('coords', coordinates);
  }
  get href() {
    return this.hasAttribute('href') ? this.getAttribute('href') : '';
  }
  set href(url) {
    this.setAttribute('href', url);
  }
  get shape() {
    return this.hasAttribute('shape') ? this.getAttribute('shape') : 'default';
  }
  set shape(shape) {
    if (/^(default|circle|rect|poly)$/.test(String(shape).toLowerCase())) {
      this.setAttribute('shape', String(shape).toLowerCase());
    }
  }
  get rel() {
    return this.hasAttribute('rel') ? this.getAttribute('rel') : '';
  }
  set rel(rel) {
    this.setAttribute('rel', rel);
  }
  get type() {
    return this.hasAttribute('type') ? this.getAttribute('type') : '';
  }
  set type(type) {
    this.setAttribute('type', type);
  }
  get target() {
    return this.hasAttribute('target') ? this.getAttribute('target') : '';
  }
  set target(target) {
    this.setAttribute('target', target);
  }

  attributeChangedCallback() {
    if (this._feature) this._render();
  }

  connectedCallback() {
    const viewer = this.parentElement;
    // A plain `<area>` in an ordinary client-side image map has no viewer
    // parent — leave it to the browser's own image-map machinery.
    if (!viewer || typeof viewer.whenReady !== 'function') return;
    this._viewer = viewer;
    viewer.whenReady().then(() => {
      if (this.isConnected) this._attachedToMap();
    });
  }

  disconnectedCallback() {
    const entry = this._viewer && areaLayers.get(this._viewer);
    if (entry && this._feature) {
      entry.source.removeFeature(this._feature);
      entry.count--;
      if (entry.hovered === this) entry.hovered = null;
      releaseAreaLayer(this._viewer);
      this._viewer._featureIndex?.scheduleRefresh();
    }
    this._feature = null;
    this._viewer = null;
  }

  _attachedToMap() {
    // need the map to convert container points to map coordinates
    this._map = this._viewer.map;
    if (!this._map) return;
    this._render();
  }

  _render() {
    // getCoordinateFromPixel needs a rendered frame; the map has none yet on
    // the turn it is created.
    if (!this._map?.getCoordinateFromPixel([0, 0])) {
      this._map?.once('postrender', () => {
        if (this.isConnected) this._render();
      });
      return;
    }
    const geometry = this._geometry();
    if (!geometry) return;
    if (!this._feature) {
      const entry = areaLayerFor(this._viewer);
      this._feature = new Feature();
      this._feature._areaEl = this;
      entry.source.addFeature(this._feature);
      entry.count++;
    }
    this._feature.setGeometry(geometry);
    this._feature.setStyle(resolveFeatureStyle(this, 'polygon'));
    // a linked area is a feature focus stop
    this._viewer._featureIndex?.scheduleRefresh();
  }

  // The area's shape in map coordinates, or null when `coords` don't describe
  // the declared shape. Ported from MapML.js map-area.js `_attachedToMap`.
  _geometry() {
    const map = this._map;
    const view = map.getView();
    const toCoords = (point) => map.getCoordinateFromPixel(point);
    let points = this.coords ? this._coordsToArray(this.coords) : null;
    // scale points if the poster exists because responsive areas
    if (points && this._viewer.poster) {
      const worig = this._viewer.poster.width,
        wresp = this._viewer.width,
        wadjstmnt = (worig - wresp) / 2,
        horig = this._viewer.poster.height,
        hresp = this._viewer.height,
        hadjstmnt = (horig - hresp) / 2;
      for (let i = 0; i < points.length; i++) {
        points[i][0] = points[i][0] - wadjstmnt;
        points[i][1] = points[i][1] - hadjstmnt;
      }
    }

    if (this.shape === 'circle') {
      const pixelRadius = parseInt(this.coords.split(',')[2], 10);
      if (!points?.length || !(pixelRadius > 0)) return null;
      // Leaflet takes a radius in metres (map.distance of a point on the
      // circle); the OL analog is the same pixel radius in map units.
      return new Circle(
        toCoords(points[0]),
        pixelRadius * view.getResolution()
      );
    } else if (this.shape === 'rect') {
      if (!points || points.length < 2) return null;
      return fromExtent(
        boundingExtent([toCoords(points[0]), toCoords(points[1])])
      );
    } else if (this.shape === 'poly') {
      if (!points || points.length < 3) return null;
      const ring = points.map(toCoords);
      ring.push(ring[0]);
      return new Polygon([ring]);
    }
    // whole initial area of map is a hyperlink
    return fromExtent(view.calculateExtent(map.getSize()));
  }

  // An area with no href is inert, as it is upstream (MapML.js only binds the
  // click handler when there is one).
  _activate() {
    if (!this.href) return;
    Util._handleLink(
      {
        url: this.href,
        target: this.target || '_blank',
        type: this.type || 'text/html'
      },
      this._viewer,
      null
    );
  }

  _coordsToArray(containerPoints) {
    // returns an array of arrays of coordinate pairs _coordsToArray("1,2,3,4") -> [[1,2],[3,4]]
    const coords = containerPoints.split(',');
    const points = [];
    for (let i = 1; i < coords.length; i += 2) {
      points.push([parseInt(coords[i - 1], 10), parseInt(coords[i], 10)]);
    }
    return points;
  }
}

if (!customElements.get('map-area')) {
  customElements.define('map-area', HTMLMapAreaElement, { extends: 'area' });
}
