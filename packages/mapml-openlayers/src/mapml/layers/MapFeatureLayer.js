/**
 * `MapFeatureLayer` — the OpenLayers analog of MapML.js's
 * `src/mapml/layers/MapFeatureLayer.js` (a Leaflet `FeatureGroup`). One
 * instance per `<map-layer>` holds that layer's static `<map-feature>`
 * geometries; it is added to the layer's `ol/layer/Group` (the `_mapmlvectors`
 * member read by `HTMLLayerElement._calculateBounds`).
 *
 * Rendering is re-architected onto `ol/layer/Vector` + `ol/source/Vector`
 * (canvas) rather than Leaflet's SVG renderer. `createGeometry` mirrors the
 * upstream method name: it parses a `<map-feature>`'s `<map-geometry>` into an
 * `ol/Feature` (PCRS coordinates); `addLayer`/`removeLayer` add/remove that
 * feature and recompute `layerBounds`/`zoomBounds`.
 *
 * First slice: static features only, a single default style. Per-feature
 * styling (class -> style), interactivity, popups and a11y focus land later.
 *
 * Feature styling: OpenLayers renders features to a canvas (no per-feature DOM
 * for CSS to select), so author `<map-style>`/`<map-link rel=stylesheet>` CSS is
 * applied via hidden per-feature "probe" elements (see resolveStyle.js). Until
 * an author style is rendered, features keep the layer DEFAULT_STYLE.
 */
import VectorLayer from 'ol/layer/Vector.js';
import VectorSource from 'ol/source/Vector.js';
import Feature from 'ol/Feature.js';
import Style from 'ol/style/Style.js';
import Stroke from 'ol/style/Stroke.js';
import Fill from 'ol/style/Fill.js';
import CircleStyle from 'ol/style/Circle.js';
import { parseGeometry } from '../features/parseGeometry.js';
import {
  resolveFeatureStyle,
  resolveSpanFeatureStyle,
  geomKindFor
} from '../features/resolveStyle.js';
import { renderStyles } from '../elementSupport/layers/renderStyles.js';
import { toBounds as bounds } from '../geometry/Bounds.js';
import { Util } from '../utils/Util.js';
import { toPoint as point } from '../geometry/Point.js';

const SVG_NS = 'http://www.w3.org/2000/svg';

// Resolve a feature's effective style class. MapML.js renders one SVG path per
// geometry child, so authors (and geojson2mapml's geometryFunction) put the
// class on the geometry element (<map-polygon class>, <map-multipolygon>'s
// child <map-polygon>s), NOT on <map-feature>. Read the geometry shape's class
// first (unwrapping <map-a>/<map-span>, hoisting a multi-* wrapper's first
// classed child), then fall back to a class on <map-feature> itself.
function featureStyleClass(featureEl) {
  let shape = featureEl?.querySelector('map-geometry')?.firstElementChild;
  while (shape && (shape.nodeName === 'MAP-A' || shape.nodeName === 'MAP-SPAN')) {
    shape = shape.firstElementChild;
  }
  let cls = shape?.getAttribute('class');
  if (!cls && shape) {
    // Only a multi-*/collection wrapper's own child shapes; NOT a descendant
    // search, which would pick up a <map-span class> inside <map-coordinates>
    // (GeoServer marks tile-clip edges that way).
    cls =
      [...shape.children]
        .find((child) => child.hasAttribute('class'))
        ?.getAttribute('class') || null;
  }
  return cls || featureEl?.getAttribute('class') || null;
}

// MapML.js's link colours (featureRenderer.js, path.js).
export const LINK_COLOR = '#0000EE';
export const VISITED_COLOR = '#6c00a2';

// MapML.js default feature style (src/mapml/features/path.js defaults):
// #3388ff stroke, translucent fill, radius-6 point markers.
const DEFAULT_STYLE = new Style({
  stroke: new Stroke({ color: '#3388ff', width: 3 }),
  fill: new Fill({ color: 'rgba(51, 136, 255, 0.2)' }),
  image: new CircleStyle({
    radius: 6,
    stroke: new Stroke({ color: '#3388ff', width: 3 }),
    fill: new Fill({ color: 'rgba(51, 136, 255, 0.2)' })
  })
});

export class MapFeatureLayer extends VectorLayer {
  constructor(options = {}) {
    super({ source: new VectorSource(), style: DEFAULT_STYLE });
    this._projection = options.projection;
    this._mapEl = options.mapEl;
    // MapML.js's `_context === 'static'`: only the inline <map-feature> layer
    // prunes its rendering by zoom (see _validateRendering).
    this._static = options.static === true;
    this._query = options.query === true;
    // ol/Feature instances added via addLayer, for bounds recomputation.
    this._features = [];
    // Set true once an author `<map-style>`/`rel=stylesheet` is rendered; until
    // then features keep the layer's DEFAULT_STYLE (no per-feature resolution).
    this._hasAuthorStyles = false;
  }

  // Lazily build the hidden shadow-DOM container that holds the injected author
  // CSS and the per-feature style probes. getComputedStyle over the probes
  // resolves each feature's style through the real cascade (see resolveStyle.js).
  _ensureContainer() {
    if (this._container) return;
    const host = this._mapEl?._container;
    if (!host) return;
    const div = document.createElement('div');
    div.className = 'mapml-style-container';
    div.setAttribute('aria-hidden', 'true');
    div.style.cssText =
      'position:absolute;width:0;height:0;overflow:hidden;visibility:hidden;pointer-events:none;';
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('class', 'mapml-style-probe');
    div.appendChild(svg);
    host.appendChild(div);
    this._container = div;
    this._probeSvg = svg;
  }

  // Insert a <map-style>/<map-link rel=stylesheet>-generated <style>/<link>
  // into the container, then re-resolve every feature's style. Called by
  // map-style._connect / map-link._createStylesheetLink (== MapML.js
  // layer.renderStyles).
  renderStyles(styleOrLink) {
    this._ensureContainer();
    if (!this._container) return;
    this._hasAuthorStyles = true;
    renderStyles.call(this, styleOrLink);
    this._restyleFeatures();
  }

  // Ensure a hidden probe element (carrying the feature's class/id) exists for
  // a feature, so its computed style can be read.
  //
  // The probe DOM mirrors the SVG MapML.js renders, because author CSS is
  // written against THAT shape: one `<g data-fid="{map-feature id}">` per
  // feature (MapML.js features/geometry.js) wrapping one `<path>` per geometry
  // part — so selectors like `g[data-fid="fclass.2"] > path` resolve here too.
  // Points are `<path>` as well; Leaflet's SVG renderer draws circle markers
  // with an arc `d`, so `path` selectors must match them.
  _ensureProbe(olFeature) {
    this._ensureContainer();
    if (!this._probeSvg) return;
    const featureEl = olFeature._featureEl;
    const kind = geomKindFor(olFeature.getGeometry());
    if (!olFeature._probeGroup) {
      olFeature._probeGroup = document.createElementNS(SVG_NS, 'g');
      this._probeSvg.appendChild(olFeature._probeGroup);
    }
    const id = featureEl?.getAttribute('id');
    if (id) olFeature._probeGroup.setAttribute('data-fid', id);
    else olFeature._probeGroup.removeAttribute('data-fid');
    if (!olFeature._probe) {
      const el = document.createElementNS(SVG_NS, 'path');
      el.setAttribute('stroke', '#3388ff');
      el.setAttribute('stroke-opacity', '1');
      el.setAttribute('stroke-width', '3');
      el.setAttribute('stroke-linecap', 'round');
      el.setAttribute('stroke-linejoin', 'round');
      if (kind === 'point' || kind === 'polygon') {
        el.setAttribute('fill', '#3388ff');
        el.setAttribute('fill-opacity', '0.2');
      } else {
        el.setAttribute('fill', 'none');
      }
      olFeature._probe = el;
      olFeature._probeGroup.appendChild(el);
    }
    const cls = featureStyleClass(featureEl);
    if (cls) olFeature._probe.setAttribute('class', cls);
    else olFeature._probe.removeAttribute('class');
    if (id) olFeature._probe.setAttribute('id', id);
    else olFeature._probe.removeAttribute('id');
    // A linked feature is drawn as MapML.js draws its path (featureRenderer
    // `_updatePathStyle`, path.js `attachLinkHandler`): a solid 1px #0000EE
    // stroke, #6c00a2 once followed, as presentation attributes, so the
    // author's CSS still wins.
    const link = olFeature._featureLink;
    if (link) {
      const probe = olFeature._probe;
      probe.setAttribute('stroke', link.visited ? VISITED_COLOR : LINK_COLOR);
      probe.setAttribute('stroke-opacity', '1');
      probe.setAttribute('stroke-width', '1px');
      probe.setAttribute('stroke-dasharray', 'none');
      probe.classList.add('map-a');
      probe.classList.toggle('map-a-visited', !!link.visited);
    }
    // A span-split boundary (tile-clip runs) needs one probe per <map-span>
    // run, carrying that span's class so `.bbox { display:none }` resolves.
    if (olFeature._spanOutline) {
      for (const seg of olFeature._spanOutline.segments) {
        if (!seg._probe) {
          const el = document.createElementNS(SVG_NS, 'path');
          el.setAttribute('stroke', '#3388ff');
          el.setAttribute('stroke-opacity', '1');
          el.setAttribute('stroke-width', '3');
          el.setAttribute('stroke-linecap', 'round');
          el.setAttribute('stroke-linejoin', 'round');
          el.setAttribute('fill', 'none');
          seg._probe = el;
          olFeature._probeGroup.appendChild(el);
        }
        const scls = seg.className || cls;
        if (scls) seg._probe.setAttribute('class', scls);
        else seg._probe.removeAttribute('class');
        // The rest of the sub-part's attributes go on the probe as MapML.js
        // puts them on the run's path (featureRenderer `_createPath`, which
        // likewise skips `id`/`tabindex`), so an inline `style` cascades.
        for (const [name, value] of Object.entries(seg.attrs ?? {})) {
          if (name === 'tabindex') continue;
          seg._probe.setAttribute(name, value);
        }
      }
    }
  }

  // Resolve and apply a feature's ol/style from its probe(s): a style ARRAY for
  // a span-split boundary (fill + outline + visible spans), else a single style.
  _applyStyle(olFeature) {
    this._ensureProbe(olFeature);
    if (!olFeature._probe) return;
    if (olFeature._spanOutline) {
      olFeature.setStyle(
        resolveSpanFeatureStyle(olFeature._probe, olFeature._spanOutline)
      );
    } else {
      olFeature.setStyle(
        resolveFeatureStyle(olFeature._probe, geomKindFor(olFeature.getGeometry()))
      );
    }
  }

  // Whether a feature's style has to be resolved from its probe(s): once the
  // layer has author CSS, or when a sub-part carries an inline `style`.
  _isStyled(olFeature) {
    return (
      this._hasAuthorStyles ||
      olFeature._inlineStyled === true ||
      !!olFeature._featureLink
    );
  }

  // Re-resolve every styled feature's ol/style from its probe's computed style.
  _restyleFeatures() {
    let restyled = false;
    for (const f of this._features) {
      if (!this._isStyled(f)) continue;
      this._applyStyle(f);
      restyled = true;
    }
    if (!restyled) return;
    this.changed();
  }

  // Parse a <map-feature> into an ol/Feature (PCRS coords). Mirrors the
  // upstream MapFeatureLayer.createGeometry signature.
  createGeometry(featureEl, fallbackCS) {
    const geomEl = featureEl.querySelector('map-geometry');
    if (!geomEl) return null;
    const {
      geometry,
      bounds: pcrsBounds,
      link,
      spanOutline,
      linkedParts
    } = parseGeometry(geomEl, {
      projection: this._projection,
      zoom: featureEl.zoom,
      fallbackCS
    });
    if (!geometry) return null;
    const olFeature = new Feature({ geometry });
    olFeature._featureEl = featureEl;
    // Upstream takes a static/query feature's bounds from `feature.extent`,
    // which pads a lone <map-point> out to a tile-sized box centred on the
    // point; the parsed geometry's own bounds are empty for a point.
    const elExtent = this._static || this._query ? featureEl.extent : null;
    olFeature._pcrsBounds = elExtent
      ? Util.extentToBounds(elExtent, 'pcrs')
      : pcrsBounds;
    olFeature._zoomBounds = featureEl._getZoomBounds();
    // A <map-a>-wrapped geometry is a hyperlink: stamp the link so
    // FeatureInteraction dispatches Util._handleLink on click instead of a popup.
    if (link) olFeature._featureLink = link;
    if (linkedParts.length) olFeature._linkedParts = linkedParts;
    if (spanOutline) {
      olFeature._spanOutline = spanOutline;
      // An inline `style` on a sub-part must render with no author stylesheet
      // in the document at all — upstream copies it onto the run's path.
      olFeature._inlineStyled = spanOutline.segments.some((s) => s.attrs?.style);
    }
    return olFeature;
  }

  addLayer(olFeature) {
    this.getSource().addFeature(olFeature);
    olFeature._rendered = true;
    this._features.push(olFeature);
    if (this._isStyled(olFeature)) {
      this._applyStyle(olFeature);
    }
    this._calculateLayerBounds();
    this._validateRendering();
    this._mapEl?._featureIndex?.scheduleRefresh();
  }

  removeLayer(olFeature) {
    if (olFeature._rendered !== false) {
      this.getSource().removeFeature(olFeature);
    }
    this._features = this._features.filter((f) => f !== olFeature);
    if (olFeature._probeGroup) {
      olFeature._probeGroup.remove();
      delete olFeature._probeGroup;
      delete olFeature._probe;
    }
    if (olFeature._spanOutline) {
      for (const seg of olFeature._spanOutline.segments) {
        delete seg._probe;
      }
    }
    this._calculateLayerBounds();
    this._mapEl?._featureIndex?.scheduleRefresh();
  }

  // Union of member features' PCRS bounds + zoom bounds. Read by
  // HTMLLayerElement._calculateBounds to build the layer extent.
  _calculateLayerBounds() {
    let bnds, zoomBounds;
    for (const f of this._features) {
      if (f._pcrsBounds) {
        if (!bnds) {
          bnds = bounds(f._pcrsBounds.min, f._pcrsBounds.max);
        } else {
          bnds.extend(f._pcrsBounds);
        }
      }
      if (f._zoomBounds) {
        if (!zoomBounds) {
          zoomBounds = Object.assign({}, f._zoomBounds);
        } else {
          zoomBounds.minZoom = Math.min(zoomBounds.minZoom, f._zoomBounds.minZoom);
          zoomBounds.maxZoom = Math.max(zoomBounds.maxZoom, f._zoomBounds.maxZoom);
          zoomBounds.minNativeZoom = Math.min(
            zoomBounds.minNativeZoom,
            f._zoomBounds.minNativeZoom
          );
          zoomBounds.maxNativeZoom = Math.max(
            zoomBounds.maxNativeZoom,
            f._zoomBounds.maxNativeZoom
          );
        }
      }
    }
    this.layerBounds = bnds;
    this.zoomBounds = zoomBounds;
  }

  // Add or remove each feature's RENDERING (not the feature itself) as the map
  // zoom enters/leaves the layer's zoom bounds and the feature's own min/max.
  // Ported from MapML.js MapFeatureLayer._validateRendering, which is bound to
  // Leaflet's `zoomend` for the static context only (a query or templated run
  // is added/removed as a whole). OL has no per-feature DOM to detach, so "not
  // rendered" means "not in the vector source" — which also takes the feature
  // out of hit-testing and the feature index, as upstream's cleanIndex does.
  _validateRendering() {
    if (!this._static || !this.zoomBounds) return;
    const zoom = this._mapEl?.map?.getView().getZoom();
    if (zoom === undefined) return;
    const mapZoom = Math.round(zoom);
    const source = this.getSource();
    let changed = false;
    for (const f of this._features) {
      const renderable = this._checkRender(f, mapZoom);
      if (renderable === (f._rendered !== false)) continue;
      f._rendered = renderable;
      if (renderable) source.addFeature(f);
      else source.removeFeature(f);
      changed = true;
    }
    if (changed) this._mapEl?._featureIndex?.scheduleRefresh();
  }

  // Whether a feature should render at `mapZoom`. Ported from MapML.js
  // features/geometry.js `_checkRender`: the layer's zoom bounds gate first,
  // then the feature's own min/max (already folded into its `_zoomBounds` by
  // map-feature's min/max getters).
  _checkRender(olFeature, mapZoom) {
    if (mapZoom < this.zoomBounds.minZoom || mapZoom > this.zoomBounds.maxZoom) {
      return false;
    }
    const fb = olFeature._zoomBounds;
    if (fb && (mapZoom < fb.minZoom || mapZoom > fb.maxZoom)) return false;
    return true;
  }

  // Whether this feature run is within zoom range and overlaps the current
  // view. Ported from MapML.js MapFeatureLayer.isVisible; OL's view extent is
  // already PCRS. Named `_isVisible` (not `isVisible`) for the same reason as
  // MapTileLayer: ol/layer/Layer already defines an `isVisible(view)` used by
  // getAttributions.
  _isVisible(map) {
    if (!this.layerBounds || !this.zoomBounds) return false;
    const view = map.getView();
    const zoom = Math.round(view.getZoom());
    if (zoom < this.zoomBounds.minZoom || zoom > this.zoomBounds.maxZoom) {
      return false;
    }
    const [minX, minY, maxX, maxY] = view.calculateExtent(map.getSize());
    return this.layerBounds.overlaps(bounds(point(minX, minY), point(maxX, maxY)));
  }
}
