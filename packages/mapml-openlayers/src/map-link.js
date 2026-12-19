/**
 * `<map-link>` — Phase 1 supports `rel="tile" type="image/*"` inside a
 * `<map-extent>`. Named `HTMLLinkElement` to match MapML.js (module-scoped,
 * deliberately shadowing the built-in interface).
 *
 * It rewrites the author's `tref` variable names to OpenLayers `{x}/{y}/{z}`
 * tokens (using the sibling `<map-input>` axis/type metadata) and adds an
 * `ol/layer/Tile` backed by the projection + tile grid derived from the
 * `M[projection]` tables. Other `rel` values are recognised but no-ops.
 */
/* global M */
import TileLayer from 'ol/layer/Tile.js';
import ImageLayer from 'ol/layer/Image.js';
import XYZ from 'ol/source/XYZ.js';
import TileGrid from 'ol/tilegrid/TileGrid.js';
import ImageSource from 'ol/source/Image.js';
import { decode } from 'ol/Image.js';
import { getHeight, getWidth } from 'ol/extent.js';

import { getProjection, getTileGrid } from './mapml/geo/crs/olcrs.js';
import { Util } from './mapml/utils/Util.js';
import { contentRoot } from './mapml/utils/contentRoot.js';
import { layerAttribution } from './mapml/utils/license.js';
import {
  TemplatedFeaturesOrTilesLayer,
  steppedView
} from './mapml/layers/TemplatedFeaturesOrTilesLayer.js';
import {
  TemplatedTileLayer,
  templatedTileGrid
} from './mapml/layers/TemplatedTileLayer.js';
import { CustomTileLayer } from './mapml/layers/CustomTileLayer.js';
import { TemplatedPMTilesLayer } from './mapml/layers/TemplatedPMTilesLayer.js';
import { _renderStylesTarget } from './map-style.js';
import { nextControlId } from './mapml/elementSupport/layers/layerControlUtils.js';
import { insertByPosition } from './mapml/elementSupport/layers/calculatePosition.js';
import { removeRenderedStyles } from './mapml/elementSupport/layers/renderStyles.js';
import { toBounds as bounds } from './mapml/geometry/Bounds.js';
import { toPoint as point } from './mapml/geometry/Point.js';

const RASTER_IMAGE_TYPES = /^image\/(png|jpeg|jpg|webp|gif|avif|\*)$/i;
// Vector-tile MIME types (MapML-MapLibre contract). `application/pmtiles` = a
// pmtiles archive; the style JSON below drives its rendering. (MVT XYZ tiles,
// `application/vnd.mapbox-vector-tile`, are a planned follow-up.)
const PMTILES_TYPE = 'application/pmtiles';
const MVT_TYPE = 'application/vnd.mapbox-vector-tile';
// A templated link whose response is a MapML document rather than an image.
const MAPML_TYPE = 'text/mapml';
// Invented MIME for a Mapbox/MapLibre style-spec object, adopted from the
// MapML-MapLibre port (its analog of MapML.js's `application/pmtiles+stylesheet`).
const MAPLIBRE_STYLE_JSON_TYPE = 'application/vnd.maplibre-style+json';
// Discovery selector for the sibling style link a vector-tile link paints with.
const STYLE_JSON_SELECTOR =
  'map-link[rel="stylesheet"][type="application/vnd.maplibre-style+json"]:not([disabled])';

// rel's link types, lowercased and in a set order, to compare rels by.
// Ported from MapML.js map-link.js.
const normalizeRel = (rel) =>
  (rel || '').toLowerCase().split(/\s+/).filter(Boolean).sort().join(' ');

export class HTMLLinkElement extends HTMLElement {
  static get observedAttributes() {
    return ['rel', 'tref', 'type', 'tms', 'media', 'hreflang', 'disabled'];
  }

  get rel() {
    return (this.getAttribute('rel') || '').toLowerCase();
  }
  get tref() {
    return this.getAttribute('tref') || '';
  }
  get type() {
    return this.getAttribute('type') || 'image/*';
  }
  // When present, tile row addressing uses the TMS convention (y increases
  // northward, so row 0 is the bottom tile) instead of the default top-origin
  // XYZ scheme. Ported from MapML.js map-link.js.
  get tms() {
    return this.hasAttribute('tms');
  }
  set tms(val) {
    if (val) {
      this.setAttribute('tms', '');
    } else {
      this.removeAttribute('tms');
    }
  }
  // A media query gating the link: while it matches the link is enabled,
  // otherwise it is disabled. Ported from MapML.js map-link.js.
  get media() {
    return this.getAttribute('media');
  }
  set media(val) {
    this.setAttribute('media', val);
  }
  get href() {
    if (this.hasAttribute('href')) {
      return new URL(this.getAttribute('href'), this.getBase()).href;
    }
    return undefined;
  }
  get disabled() {
    return this.hasAttribute('disabled');
  }
  // Unlike map-layer.disabled, map-link.disabled is an observed attribute whose
  // change enables/disables the link's renderer. Ported from MapML.js map-link.js.
  set disabled(val) {
    if (val) {
      this.setAttribute('disabled', '');
    } else {
      this.removeAttribute('disabled');
    }
  }

  // The template link's content envelope (pcrs/gcrs/tcrs/tilematrix corners +
  // zoom), ported from MapML.js map-link.js `get extent`. `_templateVars`
  // exists for both templated layers (tile/image/features) and query links;
  // absent for plain (non-templated) links, which have no calculable extent.
  // The owning `<map-extent>` (MapML.js `parentExtent`) is `this._extent`.
  get extent() {
    return this._templateVars
      ? Object.assign(
          Util._convertAndFormatPCRS(
            this.getBounds(),
            M[this._extent.units],
            this._extent.units
          ),
          { zoom: this.getZoomBounds() }
        )
      : null;
  }

  // Ported from MapML.js map-link.js `zoomTo`: centre on the extent at the
  // deepest zoom that shows all of it (Util.getMaxZoom).
  zoomTo() {
    const extent = this.extent;
    if (!extent) return;
    const tL = extent.topLeft.pcrs,
      bR = extent.bottomRight.pcrs;
    Util.zoomToBounds(
      bounds([tL.horizontal, bR.vertical], [bR.horizontal, tL.vertical]),
      this.getMapEl(),
      extent.zoom.minZoom,
      extent.zoom.maxZoom
    );
  }

  getMapEl() {
    return Util.getClosest(this, 'mapml-viewer,map[is=web-map]');
  }
  getLayerEl() {
    return Util.getClosest(this, 'map-layer,layer-');
  }
  // Resolve the base URL for the link's href/tref. For grafted (remote) links
  // the base is the owning <map-layer src>; otherwise the document baseURI.
  // Ported (simplified) from MapML.js map-link.js `getBase`.
  getBase() {
    const root = this.getRootNode();
    if (root instanceof ShadowRoot) {
      const layer = root.host;
      return new URL(layer.src, layer.baseURI).href;
    }
    return this.baseURI;
  }

  // Skip the initial attribute upgrade (fires before connectedCallback); once
  // connected, routes an author/script `disabled` toggle to enable/disable the
  // renderer. Ported from MapML.js map-link.js.
  attributeChangedCallback(name, oldValue, newValue) {
    if (!this._hasConnected) return;
    if (name === 'media') {
      if (oldValue !== newValue) {
        void this._registerMediaQuery(newValue);
      }
    } else if (name === 'hreflang') {
      if (oldValue !== newValue && this.isConnected) {
        this._applyEnabledState();
        this._refreshHreflangGroup(this.parentNode);
      }
    } else if (name === 'disabled') {
      if (typeof newValue === 'string') {
        this._disableLink();
      } else {
        void this._enableLink();
      }
    }
  }

  connectedCallback() {
    // Skip re-init while a layer-control drag-reorder relocates the owning
    // layer or extent (their subtree moves as a unit). Ported from MapML.js
    // map-link.js.
    if (
      this.getLayerEl()?.hasAttribute('data-moving') ||
      this.closest('map-extent')?.hasAttribute('data-moving')
    ) {
      return;
    }
    if (Util.isFallbackMap(this.getMapEl())) return;
    // Before the link loads anything: the first time it connects, while
    // _hasConnected is false, without the side effects of disabling it.
    // Ported from MapML.js map-link.js.
    if (this.hasAttribute('hreflang')) {
      this._applyEnabledState();
      this._refreshHreflangGroup(this.parentNode);
    }
    this._hreflangParent = this.parentNode;
    this._hasConnected = true;
    this._viewer = Util.getClosest(this, 'mapml-viewer,map[is="web-map"]');
    this._extent = this.closest('map-extent');
    // The attributeChangedCallback is skipped until _hasConnected, so respect
    // an author `disabled` attribute set before upgrade: a disabled link has no
    // template vars, hence no `extent`, and contributes no bounds to its
    // <map-extent>. Ported from MapML.js map-link.js connectedCallback.
    if (!this.disabled) {
      this._setupTemplateVars();
      void this._apply();
    }
    // The media attribute uses/overrides `disabled` to enable or disable the
    // link; _hasConnected is already true so the disabled reflection takes
    // effect. Ported from MapML.js map-link.js.
    void this._registerMediaQuery(this.media);
  }

  // Associate this link's template variables; a query link additionally gets
  // the query role map and a shadow root to hold its queried <map-feature>s
  // (mirrors MapML.js map-link.js `_processTemplate`). Shared by
  // connectedCallback and `_enableLink`.
  _setupTemplateVars() {
    if (!this._extent) return;
    this._initTemplateVars();
    if (this.rel === 'query' && this._templateVars) {
      Object.assign(this._templateVars, this._setupQueryVars(this._templateVars));
      this._templateVars.linkEl = this;
      if (!this.shadowRoot) {
        this.attachShadow({ mode: 'open' });
      }
    }
  }

  // Tear down the link's renderer artefact, leaving the element in the DOM so a
  // later `disabled` removal can re-create it. Ported from MapML.js map-link.js
  // `_disableLink`.
  _disableLink() {
    if (this._featuresLayer) {
      this._featuresLayer.destroy();
      this._featuresLayer = null;
      this._layerRegistry = null;
    }
    if (this._pmtilesLayer) {
      this._pmtilesLayer.destroy();
      this._pmtilesLayer = null;
    }
    if (this.link) {
      this.link.remove();
      removeRenderedStyles(this);
      delete this.link;
      // Leaflet restyles the SVG feature DOM the moment the <link> goes; the
      // canvas port must re-resolve each feature's style explicitly.
      if (this._stylesheetHost?.isConnected) {
        _renderStylesTarget(this._stylesheetHost)?._restyleFeatures?.();
      }
    }
    if (this._layer && this._targetCollection) {
      this._targetCollection.remove(this._layer);
    }
    this._layer = null;
    this._targetCollection = null;
    if (this.rel === 'query') {
      this._templateVars = null;
    }
    if (this.shadowRoot) {
      this.shadowRoot.innerHTML = '';
    }
    this.getLayerEl()?._validateDisabled?.();
  }

  // Re-create the link's renderer artefact after a `disabled` removal. Ported
  // from MapML.js map-link.js `_enableLink`.
  async _enableLink() {
    this._setupTemplateVars();
    await this._apply();
    this.getLayerEl()?._validateDisabled?.();
  }

  // Register (or clear) a viewer `matchMedia` matcher for the `media` attribute,
  // toggling the link's `disabled` state as the query matches/unmatches (and on
  // the matcher's `change` event). Ported from MapML.js map-link.js
  // `_registerMediaQuery`.
  async _registerMediaQuery(mq) {
    if (!this._changeHandler) {
      this._changeHandler = () => {
        this._applyEnabledState();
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
      // Unlike map-layer.disabled, map-link.disabled is an observed attribute.
      this._applyEnabledState();
    }
  }

  // The media and hreflang attributes decide together whether the link is
  // enabled, overriding the disabled attribute. Ported from MapML.js
  // map-link.js.
  _applyEnabledState() {
    const disabled =
      (this._mql && !this._mql.matches) || !this._isHreflangSelected();
    // setting it again would disable the link again, with side effects
    if (this.disabled !== disabled) this.disabled = disabled;
  }
  // A link with hreflang is one of the alternatives its siblings of the same
  // rel with hreflang offer in different languages: only those in the
  // language that best suits the viewer's are enabled. rel=alternate links
  // are left to their layer, which loads the document of the one it chooses.
  // Ported from MapML.js map-link.js.
  _hreflangGroup(parent) {
    const rel = normalizeRel(this.getAttribute('rel'));
    if (!parent || rel === 'alternate') return [];
    return Array.from(parent.children).filter(
      (link) =>
        link.nodeName === 'MAP-LINK' &&
        link.hasAttribute('hreflang') &&
        normalizeRel(link.getAttribute('rel')) === rel
    );
  }
  _isHreflangSelected() {
    if (!this.hasAttribute('hreflang')) return true;
    const group = this._hreflangGroup(this.parentNode);
    if (group.length === 0) return true;
    const selected = Util.selectHreflang(
      group.map((link) => link.getAttribute('hreflang')),
      Util.getOperatingLanguage(this.getMapEl())
    );
    return this.getAttribute('hreflang').trim().toLowerCase() === selected;
  }
  // a link with hreflang joined or left the group, or changed language
  _refreshHreflangGroup(parent) {
    for (const link of this._hreflangGroup(parent)) {
      // only links that have connected, and not this one
      if (link !== this && link._hreflangParent === parent) {
        link._applyEnabledState();
      }
    }
  }

  disconnectedCallback() {
    // Skip teardown while a drag-reorder relocates the owning layer/extent
    // (see connectedCallback). Ported from MapML.js map-link.js.
    if (
      this.getLayerEl()?.hasAttribute('data-moving') ||
      this._extent?.hasAttribute('data-moving') ||
      this.closest('map-extent')?.hasAttribute('data-moving')
    ) {
      return;
    }
    // The alternatives left may include a better one for the viewer's
    // language; not so if the whole layer is being removed. Ported from
    // MapML.js map-link.js.
    const formerParent = this._hreflangParent;
    delete this._hreflangParent;
    if (this.hasAttribute('hreflang') && formerParent?.isConnected) {
      this._refreshHreflangGroup(formerParent);
    }
    if (this._mql && this._changeHandler) {
      this._mql.removeEventListener('change', this._changeHandler);
      delete this._mql;
    }
    if (this._featuresLayer) {
      this._featuresLayer.destroy();
      this._featuresLayer = null;
      this._layerRegistry = null;
    }
    if (this._pmtilesLayer) {
      this._pmtilesLayer.destroy();
      this._pmtilesLayer = null;
    }
    if (this.link) {
      this.link.remove();
      removeRenderedStyles(this);
      delete this.link;
      // Skip the restyle when the host layer is being torn down (see map-style).
      if (this._stylesheetHost?.isConnected) {
        _renderStylesTarget(this._stylesheetHost)?._restyleFeatures?.();
      }
    }
    if (this._layer && this._targetCollection) {
      this._targetCollection.remove(this._layer);
    }
    this._layer = null;
    this._targetCollection = null;
  }

  // Tear down this link's renderer artefact and re-apply it, so a changed
  // template variable (e.g. a sibling <map-select> value) takes effect. OL
  // analog of MapML.js map-select redrawing the extent's `_extentLayer`.
  refresh() {
    if (this._featuresLayer) {
      this._featuresLayer.destroy();
      this._featuresLayer = null;
      this._layerRegistry = null;
    }
    if (this._pmtilesLayer) {
      this._pmtilesLayer.destroy();
      this._pmtilesLayer = null;
    }
    if (this._layer && this._targetCollection) {
      this._targetCollection.remove(this._layer);
    }
    this._layer = null;
    this._targetCollection = null;
    return this._apply();
  }

  _apply() {
    if (this.rel === 'tile') {
      return this._applyTile();
    }
    if (this.rel === 'image') {
      return this._applyImage();
    }
    if (this.rel === 'features') {
      return this._applyFeatures();
    }
    if (this.rel === 'stylesheet') {
      return this._applyStylesheet();
    }
    if (
      this.rel === 'style' ||
      this.rel === 'self' ||
      this.rel === 'self style' ||
      this.rel === 'style self'
    ) {
      return this._createSelfOrStyleLink();
    }
  }

  // `rel="style" | "self style" | "style self"` — a named alternate style of
  // the owning layer, surfaced as a radio option in the layer control. Clicking
  // it dispatches `changestyle` on the <map-layer>, which swaps its `src` to the
  // alternate document. Ported from MapML.js map-link.js `_createSelfOrStyleLink`.
  _createSelfOrStyleLink() {
    const layerEl = this.getLayerEl();
    if (!layerEl) return;
    const changeStyle = (e) => {
      e.preventDefault();
      e.stopPropagation();
      layerEl.dispatchEvent(
        new CustomEvent('changestyle', {
          detail: { src: e.target.getAttribute('data-href') }
        })
      );
    };

    const styleOption = document.createElement('div');
    const styleOptionInput = styleOption.appendChild(
      document.createElement('input')
    );
    styleOptionInput.setAttribute('type', 'radio');
    styleOptionInput.setAttribute('id', 'rad-' + nextControlId());
    // All style radios of one layer share a name so they form a single group.
    // (MapML.js stamps each option div separately, which does not group them;
    // grouping per layer matches the intended single-selection behaviour.)
    layerEl._styleGroupName =
      layerEl._styleGroupName || 'styles-' + nextControlId();
    styleOptionInput.setAttribute('name', layerEl._styleGroupName);
    styleOptionInput.setAttribute('value', this.getAttribute('title'));
    styleOptionInput.setAttribute('data-href', this.href);
    const styleOptionLabel = styleOption.appendChild(
      document.createElement('label')
    );
    styleOptionLabel.setAttribute('for', styleOptionInput.getAttribute('id'));
    styleOptionLabel.innerText = this.title;
    if (this.rel === 'style self' || this.rel === 'self style') {
      styleOptionInput.checked = true;
    }
    this._styleOption = styleOption;
    styleOptionInput.addEventListener('click', changeStyle);
  }

  getLayerControlOption() {
    return this._styleOption;
  }

  // `rel="stylesheet"` — import an author CSS stylesheet that styles the owning
  // layer's features. Ported from MapML.js map-link.js `_createStylesheetLink`
  // (non-pmtiles branch). The generated <link> is rendered into the owning
  // layer's shadow-DOM style container; feature styles resolve through it.
  async _applyStylesheet() {
    if (this.disabled || !this.hasAttribute('href')) return;
    if (this.type === MAPLIBRE_STYLE_JSON_TYPE) {
      this._applyVectorStyleSheet();
      return;
    }
    const viewer = this.getMapEl();
    if (viewer) await viewer.whenReady();
    if (!this.isConnected) return;
    this._createStylesheetLink();
  }

  // `rel="stylesheet" type="application/vnd.maplibre-style+json"` — fetch a
  // Mapbox/MapLibre style-spec object once and cache it; sibling pmtiles/MVT
  // tile links await `whenStyleReady()` before building their vector layer.
  // OL analog of MapML.js map-link.js `_createStylesheetLink`'s
  // `application/pmtiles+stylesheet` branch, using the MapML-MapLibre format.
  _applyVectorStyleSheet() {
    this._styleReady = fetch(this.href, { credentials: 'same-origin' })
      .then((res) => {
        if (!res.ok) {
          throw new Error(`HTTP ${res.status} fetching ${this.href}`);
        }
        return res.json();
      })
      .then((glStyle) => {
        this._glStyle = glStyle;
        return glStyle;
      })
      .catch((reason) => {
        console.error('Error importing MapLibre style stylesheet: \n' + reason);
        return null;
      });
    return this._styleReady;
  }

  whenStyleReady() {
    return this._styleReady ?? Promise.resolve(this._glStyle ?? null);
  }

  _createStylesheetLink() {
    this._stylesheetHost =
      this.getRootNode() instanceof ShadowRoot
        ? this.getRootNode().host
        : this.parentElement;
    if (!this._stylesheetHost) return;

    this.link = document.createElement('link');
    this.link.mapLink = this;
    this.link.setAttribute('rel', 'stylesheet');
    this.link.setAttribute('href', this.href);
    copyAttributes(this, this.link);

    const layer = _renderStylesTarget(this._stylesheetHost);
    if (layer) layer.renderStyles(this);
    // The <link> CSS loads asynchronously; re-resolve feature styles once it
    // has (getComputedStyle only reflects the rules after load).
    this.link.addEventListener('load', () => {
      _renderStylesTarget(this._stylesheetHost)?._restyleFeatures?.();
    });

    function copyAttributes(source, target) {
      return Array.from(source.attributes).forEach((attribute) => {
        if (attribute.nodeName !== 'href' && attribute.nodeName !== 'media')
          target.setAttribute(attribute.nodeName, attribute.nodeValue);
      });
    }
  }

  async _applyTile() {
    if (!this.hasAttribute('tref')) {
      return this._applyCustomTile();
    }
    if (this.type === PMTILES_TYPE) {
      return this._applyVectorTile('pmtiles');
    }
    if (this.type === MVT_TYPE) {
      return this._applyVectorTile('mvt');
    }
    if (this.type === MAPML_TYPE) {
      return this._applyMapmlTile();
    }
    if (!RASTER_IMAGE_TYPES.test(this.type)) {
      console.warn(
        `<map-link rel="tile">: unsupported type ${JSON.stringify(this.type)}.`
      );
      return;
    }
    if (!this.tref || !this._extent || !this._viewer) {
      return;
    }

    const viewer = this._viewer;
    await viewer.whenReady();
    if (!this.isConnected) {
      return;
    }

    const mProj = window.M[viewer.projection];
    // DOM-order z-index among the renderable links in this extent, matching
    // MapML.js: Array.from(parentExtent.querySelectorAll(...)).indexOf(this).
    this.zIndex = Array.from(
      this._extent.querySelectorAll(
        'map-link[rel=image],map-link[rel=tile],map-link[rel=features]'
      )
    ).indexOf(this);
    const tileGrid = this._templateVars
      ? templatedTileGrid(
          mProj,
          this._tileZoomBounds(),
          this._templateVars.step
        )
      : getTileGrid(mProj);
    const sourceOptions = {
      projection: getProjection(mProj),
      tileGrid,
      attributions: this._attribution()
    };
    // A tref that only references zoom/column/row maps 1:1 onto OL's `{z}/{x}/{y}`
    // URL template. A BBOX/WMS-GetMap tref (corner inputs, on easting/northing
    // or longitude/latitude axes) or one
    // with a <map-select>/hidden variable needs the tile's PCRS corners computed
    // per request, so build a tileUrlFunction. Port of MapML.js
    // TemplatedTileLayer.getTileUrl (`_tileMatrixToPCRSPosition` per corner).
    const tileVars = this._templateVars
      ? this._setUpTileTemplateVars(this._templateVars)
      : null;
    if (
      tileVars &&
      (['left', 'right', 'top', 'bottom'].some(
        (edge) => tileVars[edge] || tileVars['gcrs' + edge]
      ) ||
        Object.keys(tileVars.extras).length)
    ) {
      sourceOptions.tileUrlFunction = (tileCoord) =>
        this._tileUrl(tileVars, tileCoord, tileGrid);
    } else {
      sourceOptions.url = this._toOLTemplate(this.tref, this._extent.getInputs());
    }
    const source = new XYZ(sourceOptions);
    const layerOptions = { source };
    // Constrain display zoom from the extent's derived bounds, mirroring
    // MapML.js's TemplatedTileLayer (zoomBounds -> GridLayer min/maxZoom).
    // OL's layer minZoom is exclusive, so subtract 1 to keep the inclusive
    // MapML minZoom visible.
    if (this._templateVars) {
      const zoomBounds = this.getZoomBounds();
      layerOptions.minZoom = zoomBounds.minZoom - 1;
      layerOptions.maxZoom = zoomBounds.maxZoom;
      // As MapML.js's getTileUrl, a tile is requested only if it overlaps the
      // link's extent, and then drawn whole. Not the layer `extent`: OL would
      // clip the drawing to it, cutting off the tiles along its edges. Nor the
      // tile grid's: TMS rows are inverted with the grid's full tile range.
      const { min, max } = this.getBounds();
      const extent = [min.x, min.y, max.x, max.y];
      const tileUrl = source.getTileUrlFunction();
      source.setTileUrlFunction((tileCoord, pixelRatio, projection) =>
        tileGrid
          .getTileRangeForExtentAndZ(extent, tileCoord[0])
          .containsXY(tileCoord[1], tileCoord[2])
          ? tileUrl(tileCoord, pixelRatio, projection)
          : undefined
      );
    }
    this._layer = new TileLayer(layerOptions);
    // No explicit zIndex: renders in the extent group's collection order (see
    // map-extent.getLayerGroup); insert at this link's DOM-order slot among the
    // extent's renderable links.
    this._targetCollection = this._extent.getLayerGroup().getLayers();
    insertByPosition(this._targetCollection, this._layer, () => this.zIndex);
  }

  // `rel="tile"` without a `tref`: tiles drawn by the author, who is sent a
  // `tileloadstart` event for each (see CustomTileLayer).
  async _applyCustomTile() {
    if (!this._extent || !this._viewer || !this._templateVars) {
      return;
    }
    const viewer = this._viewer;
    await viewer.whenReady();
    if (!this.isConnected) {
      return;
    }
    this.zIndex = Array.from(
      this._extent.querySelectorAll(
        'map-link[rel=image],map-link[rel=tile],map-link[rel=features]'
      )
    ).indexOf(this);
    this._layer = new CustomTileLayer(this, {
      projection: viewer.projection,
      zoomBounds: this._tileZoomBounds(),
      step: this._templateVars.step,
      extentBounds: this.getBounds()
    });
    this._targetCollection = this._extent.getLayerGroup().getLayers();
    insertByPosition(this._targetCollection, this._layer, () => this.zIndex);
  }

  // `rel="tile" type="text/mapml"` — each tile URL resolves to a per-tile MapML
  // DOCUMENT (raster `<map-tile>` runs and/or `<map-feature>`s clipped to the
  // tile) rather than an image. Ported from the `text/mapml` branch of MapML.js
  // TemplatedTileLayer (`createTile` -> `_fetchTile` -> `_createFeatures`). The
  // fetch/graft cycle lives in the `TemplatedTileLayer` controller; grafted
  // elements then render themselves exactly as a `rel="features"` response does,
  // which is why this shares `_featuresLayer`/`_layerRegistry` with that path
  // (and therefore its teardown, refresh and style-target plumbing).
  async _applyMapmlTile() {
    if (!this.tref || !this._extent || !this._viewer || !this._templateVars) {
      return;
    }

    const viewer = this._viewer;
    await viewer.whenReady();
    if (!this.isConnected) {
      return;
    }

    if (!this.shadowRoot) {
      this.attachShadow({ mode: 'open' });
    }
    this.zIndex = Array.from(
      this._extent.querySelectorAll(
        'map-link[rel=image],map-link[rel=tile],map-link[rel=features]'
      )
    ).indexOf(this);
    this._layerRegistry = new Map();
    this._featuresLayer = new TemplatedTileLayer(this, this._templateVars, {
      viewer,
      projection: viewer.projection,
      zoomBounds: this.getZoomBounds(),
      extentBounds: this.getBounds(),
      zIndex: this.zIndex
    });
    this._layer = this._featuresLayer.getLayer();
    this._targetCollection = this._extent.getLayerGroup().getLayers();
    insertByPosition(this._targetCollection, this._layer, () => this.zIndex);
  }

  // `rel="tile"` VECTOR flavours — `type="application/pmtiles"` (a pmtiles
  // archive) or `type="application/vnd.mapbox-vector-tile"` (XYZ MVT tiles),
  // styled by a sibling `rel="stylesheet" type="application/vnd.maplibre-style+json"`
  // link. Ported from MapML.js map-link.js `_createTemplatedLink` (pmtiles/MVT
  // branch) + TemplatedPMTilesLayer, adopting the MapML-MapLibre style-JSON
  // contract (see TemplatedPMTilesLayer.js).
  async _applyVectorTile(kind) {
    // A tref naming a variable no <map-input> gives isn't a template (no
    // `_templateVars`): MapML.js draws nothing for it.
    if (!this.tref || !this._templateVars || !this._extent || !this._viewer) {
      return;
    }
    const viewer = this._viewer;
    await viewer.whenReady();
    if (!this.isConnected) {
      return;
    }
    // A pmtiles archive is in Web Mercator (PMTiles' only projection), so it
    // is drawn in OSMTILE only, as MapML.js's TemplatedPMTilesLayer.isVisible
    // draws every vector tile link. {z}/{x}/{y} tiles are the extent's tile
    // matrix's, in any TCRS (mapml-test CONTRACT.md "Vector tile
    // projections").
    if (kind === 'pmtiles' && viewer.projection !== 'OSMTILE') {
      console.warn(
        '<map-link rel="tile" type="application/pmtiles"> archives are only supported in the OSMTILE projection.'
      );
      return;
    }
    const styleLink = this._findVectorStyleLink();
    if (!styleLink) {
      console.warn('Stylesheet not found for ' + this.tref);
      return;
    }
    const glStyle = await styleLink.whenStyleReady();
    if (!this.isConnected || !glStyle) {
      return;
    }
    const mProj = window.M[viewer.projection];
    this.zIndex = Array.from(
      this._extent.querySelectorAll(
        'map-link[rel=image],map-link[rel=tile],map-link[rel=features]'
      )
    ).indexOf(this);
    const options = {
      type: kind,
      glStyle,
      styleUrl: styleLink.href,
      zoomBounds: this._templateVars ? this.getZoomBounds() : undefined,
      extentBounds: this._templateVars ? this.getBounds() : undefined,
      zIndex: this.zIndex,
      attributions: this._attribution(),
      linkEl: this
    };
    if (kind === 'mvt') {
      // XYZ MVT tiles: rewrite author var names to OL {z}/{x}/{y} and render on
      // the extent's MapML tile grid (tilematrix zoom == map zoom), like raster,
      // up to the zoom input's max: past it, OL draws the max's tiles scaled.
      const grid = getTileGrid(mProj);
      const maxNativeZoom = options.zoomBounds?.maxNativeZoom;
      options.url = this._toOLTemplate(this.tref, this._extent.getInputs());
      options.projection = getProjection(mProj);
      // The style is evaluated at the zoom of the tiles it draws, as MapML.js
      // does (protomaps levelDiff 0), not at ol-mapbox-style's 512px zooms.
      options.resolutions = grid.getResolutions();
      options.tileGrid = Number.isInteger(maxNativeZoom)
        ? new TileGrid({
            extent: grid.getExtent(),
            origin: grid.getOrigin(0),
            resolutions: grid.getResolutions().slice(0, maxNativeZoom + 1),
            tileSize: grid.getTileSize(0)
          })
        : grid;
    } else {
      // pmtiles archive: the tref points straight at the .pmtiles file.
      options.url = new URL(this.tref, this.getBase()).href;
    }
    this._pmtilesLayer = new TemplatedPMTilesLayer(this._templateVars, options);
    this._layer = this._pmtilesLayer.getLayer();
    this._targetCollection = this._extent.getLayerGroup().getLayers();
    insertByPosition(this._targetCollection, this._layer, () => this.zIndex);
    // Built only now, after its stylesheet loaded: it may have come into view.
    this.getLayerEl()?._validateDisabled?.();
  }

  // Locate the sibling `application/vnd.maplibre-style+json` stylesheet link a
  // vector-tile link should paint with. Mirrors MapML.js's scope resolution:
  // for a remote (`map-layer src`) layer look in the enclosing map-extent then
  // the shadow root; otherwise walk up to the nearest map-extent/map-layer that
  // owns such a link. First `:not([disabled])` in document order wins.
  _findVectorStyleLink() {
    const s = STYLE_JSON_SELECTOR;
    const layerEl = this.getLayerEl();
    if (layerEl && layerEl.src) {
      // Remote layer: the stylesheet was grafted from the fetched document's
      // <map-head> into the layer's shadow root. Prefer one scoped to this
      // extent, else the first in the shadow root.
      return (
        this.closest('map-extent')?.querySelector(s) ??
        contentRoot(layerEl)?.querySelector(s) ??
        null
      );
    }
    return Util.getClosest(
      this,
      `map-extent:has(${s}),map-layer:has(${s}),layer-:has(${s})`
    )?.querySelector(s);
  }

  // `rel="image"` — a templated single image (WMS GetMap-style). Ported from
  // MapML.js TemplatedImageLayer: a fresh image covering the current view is
  // requested on every view change, its bounds/size substituted into `tref`.
  // In OL this maps onto an ol/source/Image `loader`, whose requested extent is
  // the view extent (in PCRS metres, = the view projection) and resolution is
  // the map resolution, so width/height derive to the map's CSS-pixel size.
  async _applyImage() {
    if (!this.tref || !this._extent || !this._viewer) {
      return;
    }

    const viewer = this._viewer;
    await viewer.whenReady();
    if (!this.isConnected) {
      return;
    }

    const mProj = window.M[viewer.projection];
    // DOM-order z-index among the renderable links in this extent, matching
    // MapML.js: Array.from(parentExtent.querySelectorAll(...)).indexOf(this).
    this.zIndex = Array.from(
      this._extent.querySelectorAll(
        'map-link[rel=image],map-link[rel=tile],map-link[rel=features]'
      )
    ).indexOf(this);

    // Map author input names to width/height/left/right/top/bottom (+ hidden)
    // roles the template expects (MapML.js `_setUpExtentTemplateVars`).
    const extentVars = this._setUpExtentTemplateVars(this._templateVars);
    const source = new ImageSource({
      projection: getProjection(mProj),
      attributions: this._attribution(),
      loader: (extent, resolution) => {
        // With a zoom input `step`, the image of the stepped zoom, which OL
        // draws scaled (MapML.js TemplatedImageLayer `_scaleImage`). OL asks
        // again at every resolution, but within a step that's the same URL.
        const stepped = steppedView(
          viewer.map.getView(),
          viewer.map.getSize(),
          this._templateVars?.step
        );
        if (stepped) {
          ({ extent, resolution } = stepped);
        }
        const url = this._imageUrl(extentVars, extent, resolution);
        const image = new Image();
        return decode(image, url).then((img) => {
          const resX = getWidth(extent) / img.width;
          const resY = getHeight(extent) / img.height;
          return {
            image: img,
            extent,
            resolution: resX !== resY ? [resX, resY] : resY,
            pixelRatio: 1
          };
        });
      }
    });
    const layerOptions = { source };
    // Constrain display zoom from the extent's derived bounds, as the tile
    // branch does (see _applyTile). Not the layer `extent`: OL would clip the
    // image request to it, where MapML.js fetches and draws the whole view
    // while the link is in view (which the disabled cascade decides).
    if (this._templateVars) {
      const zoomBounds = this.getZoomBounds();
      layerOptions.minZoom = zoomBounds.minZoom - 1;
      layerOptions.maxZoom = zoomBounds.maxZoom;
    }
    this._layer = new ImageLayer(layerOptions);
    this._targetCollection = this._extent.getLayerGroup().getLayers();
    insertByPosition(this._targetCollection, this._layer, () => this.zIndex);
  }

  // `rel="features"` — a templated vector-feature layer. Ported from MapML.js
  // TemplatedFeaturesOrTilesLayer: on the initial add and every view change a
  // fresh MapML document covering the current view is fetched, its
  // `<map-feature>`s (and, once ported, `<map-tile>`s) grafted into this link's
  // shadow root and rendered. The fetch/graft cycle lives in the
  // `TemplatedFeaturesOrTilesLayer` controller; the vector layer it owns is
  // nested in the extent's group like tile/image.
  async _applyFeatures() {
    if (!this.tref || !this._extent || !this._viewer || !this._templateVars) {
      return;
    }

    const viewer = this._viewer;
    await viewer.whenReady();
    if (!this.isConnected) {
      return;
    }

    // map-feature retrieved by this link is stored in a shadow root it owns.
    if (!this.shadowRoot) {
      this.attachShadow({ mode: 'open' });
    }
    // DOM-order z-index among the renderable links in this extent, matching
    // MapML.js: Array.from(parentExtent.querySelectorAll(...)).indexOf(this).
    this.zIndex = Array.from(
      this._extent.querySelectorAll(
        'map-link[rel=image],map-link[rel=tile],map-link[rel=features]'
      )
    ).indexOf(this);
    // Adjacent grafted <map-feature>/<map-tile> runs each become one
    // position-keyed sub-layer (MapFeatureLayer/MapTileLayer) via this registry,
    // so interleaved responses keep DOM z-order. == MapML.js link._layerRegistry.
    this._layerRegistry = new Map();
    this._featuresLayer = new TemplatedFeaturesOrTilesLayer(
      this,
      this._templateVars,
      {
        viewer,
        projection: viewer.projection,
        zoomBounds: this.getZoomBounds(),
        extentBounds: this.getBounds(),
        zIndex: this.zIndex
      }
    );
    this._layer = this._featuresLayer.getLayer();
    this._targetCollection = this._extent.getLayerGroup().getLayers();
    insertByPosition(this._targetCollection, this._layer, () => this.zIndex);
  }

  // The TemplatedFeaturesOrTilesLayer controller for a rel=features link. It
  // owns the position-keyed sub-layer group (into which grafted
  // <map-feature>/<map-tile> runs render themselves) and fans author styles out
  // to its feature sub-layers, so it is also the renderStyles target for a
  // grafted <map-style>/<map-link rel=stylesheet>.
  _getTemplatedFeatureLayer() {
    return this._featuresLayer ?? null;
  }

  // Substitute the extent template variables for the given view `extent` (PCRS
  // metres [minX,minY,maxX,maxY]) + `resolution`, mirroring MapML.js
  // TemplatedImageLayer.getImageUrl. width/height are the request size in CSS
  // pixels; left/right/top/bottom are the PCRS bounds; other (hidden/select)
  // variables are resolved by name (functions are called, as Leaflet's
  // template does).
  _imageUrl(extentVars, extent, resolution) {
    const [minX, minY, maxX, maxY] = extent;
    const ev = extentVars.extent;
    const obj = {};
    obj[ev.width] = Math.round((maxX - minX) / resolution);
    obj[ev.height] = Math.round((maxY - minY) / resolution);
    obj[ev.left] = minX;
    obj[ev.right] = maxX;
    obj[ev.top] = maxY;
    obj[ev.bottom] = minY;
    const gcrs = Util.pcrsBoundsToGcrsBounds(
      bounds(point(minX, minY), point(maxX, maxY)),
      window.M[this.getMapEl().projection]
    );
    obj[ev.gcrsleft] = gcrs.min.x;
    obj[ev.gcrsright] = gcrs.max.x;
    obj[ev.gcrstop] = gcrs.max.y;
    obj[ev.gcrsbottom] = gcrs.min.y;
    for (const v in ev) {
      if (
        [
          'width',
          'height',
          'left',
          'right',
          'top',
          'bottom',
          'gcrsleft',
          'gcrsright',
          'gcrstop',
          'gcrsbottom'
        ].indexOf(v) < 0
      ) {
        obj[v] = typeof ev[v] === 'function' ? ev[v]() : ev[v];
      }
    }
    const template = this._templateVars?.template ?? this.tref;
    return template.replace(/{(.*?)}/g, (match, name) =>
      obj[name] !== undefined ? obj[name] : match
    );
  }

  // Port of MapML.js TemplatedImageLayer `_setUpExtentTemplateVars`: build an
  // { extent: { width, height, left, right, top, bottom, ...hidden } } map from
  // the inputs associated to this link, keyed role -> author input NAME.
  _setUpExtentTemplateVars(template) {
    const extentVarNames = { extent: {} },
      inputs = template.values;

    for (let i = 0; i < template.values.length; i++) {
      const type = inputs[i].getAttribute('type'),
        units = inputs[i].getAttribute('units'),
        axis = inputs[i].getAttribute('axis'),
        name = inputs[i].getAttribute('name'),
        position = inputs[i].getAttribute('position'),
        select = inputs[i].tagName.toLowerCase() === 'map-select';
      if (type === 'width') {
        extentVarNames.extent.width = name;
      } else if (type === 'height') {
        extentVarNames.extent.height = name;
      } else if (
        type === 'location' &&
        (units === 'pcrs' || units === 'gcrs')
      ) {
        // the axis names the coordinate system: longitude and latitude are
        // filled from the gcrs box of the view, easting and northing from its
        // pcrs box
        const cs = axis === 'longitude' || axis === 'latitude' ? 'gcrs' : '';
        switch (axis) {
          case 'longitude':
          case 'easting':
            if (position) {
              if (position.match(/.*?-left/i)) {
                extentVarNames.extent[cs + 'left'] = name;
              } else if (position.match(/.*?-right/i)) {
                extentVarNames.extent[cs + 'right'] = name;
              }
            }
            break;
          case 'latitude':
          case 'northing':
            if (position) {
              if (position.match(/top-.*?/i)) {
                extentVarNames.extent[cs + 'top'] = name;
              } else if (position.match(/bottom-.*?/i)) {
                extentVarNames.extent[cs + 'bottom'] = name;
              }
            }
            break;
        }
      } else if (select) {
        const parsedselect = inputs[i];
        extentVarNames.extent[name] = function () {
          return parsedselect.htmlselect?.value;
        };
      } else {
        const input = inputs[i];
        extentVarNames.extent[name] = function () {
          return input.getAttribute('value');
        };
      }
    }
    return extentVarNames;
  }

  // Rewrite author tref variables to OL {x}/{y}/{z} using the input metadata.
  // For a `tms` link the row axis maps to OL's `{-y}` placeholder, whose
  // built-in inversion (`getFullTileRange(z).getHeight() - y - 1`) is identical
  // to MapML.js's `_globalTileRange.max.y - coords.y`.
  _toOLTemplate(tref, inputs) {
    // decodeURI restores the {var} braces the URL parser percent-encodes.
    let url = decodeURI(new URL(tref, this.getBase()));
    const rowToken = this.tms ? '{-y}' : '{y}';
    for (const input of inputs) {
      const token = `{${input.name}}`;
      if (input.type === 'zoom') {
        url = url.replaceAll(token, '{z}');
      } else if (input.axis === 'column') {
        url = url.replaceAll(token, '{x}');
      } else if (input.axis === 'row') {
        url = url.replaceAll(token, rowToken);
      }
    }
    return url;
  }

  // Build a role -> author-input-NAME descriptor for a BBOX/WMS-GetMap tile
  // tref: easting/northing corner inputs become left/right/top/bottom, and
  // <map-select>/`type=hidden` variables become `extras` value functions.
  // Port of MapML.js TemplatedTileLayer `_setUpTileTemplateVars` (the
  // easting/northing/select/hidden branches; the col/row PCRS-bounds math is
  // handled by OL's tile grid).
  _setUpTileTemplateVars(template) {
    const tv = { extras: {} };
    const inputs = template.values;
    for (let i = 0; i < inputs.length; i++) {
      const el = inputs[i];
      const type = el.getAttribute('type'),
        units = el.getAttribute('units'),
        axis = el.getAttribute('axis'),
        name = el.getAttribute('name'),
        position = el.getAttribute('position'),
        select = el.tagName.toLowerCase() === 'map-select';
      if (type === 'location' && units === 'tilematrix') {
        // the axis names the coordinate system: a tile's longitude and
        // latitude corners come from its gcrs box
        const cs = axis === 'longitude' || axis === 'latitude' ? 'gcrs' : '';
        switch (axis) {
          case 'column':
            tv.col = name;
            break;
          case 'row':
            tv.row = name;
            break;
          case 'longitude':
          case 'easting':
            if (position && position.match(/.*?-left/i)) tv[cs + 'left'] = name;
            else if (position && position.match(/.*?-right/i))
              tv[cs + 'right'] = name;
            break;
          case 'latitude':
          case 'northing':
            if (position && position.match(/top-.*?/i)) tv[cs + 'top'] = name;
            else if (position && position.match(/bottom-.*?/i))
              tv[cs + 'bottom'] = name;
            break;
          default:
        }
      } else if (type === 'zoom') {
        tv.zoom = name;
      } else if (select) {
        tv.extras[name] = () => el.value;
      } else if (type === 'hidden') {
        tv.extras[name] = () => el.getAttribute('value');
      }
    }
    return tv;
  }

  // Substitute a single tile's variables into the tref. `tileCoord` is OL's
  // `[z, x, y]`; the PCRS corners come from the tile grid (OL's view projection
  // IS PCRS), so left/right = the extent's west/east easting and top/bottom =
  // its north/south northing. Port of MapML.js TemplatedTileLayer.getTileUrl +
  // `_tileMatrixToPCRSPosition`.
  _tileUrl(tileVars, tileCoord, tileGrid) {
    const [z, x, y] = tileCoord;
    const [minX, minY, maxX, maxY] = tileGrid.getTileCoordExtent(tileCoord);
    const obj = {};
    if (tileVars.left) obj[tileVars.left] = minX;
    if (tileVars.right) obj[tileVars.right] = maxX;
    if (tileVars.top) obj[tileVars.top] = maxY;
    if (tileVars.bottom) obj[tileVars.bottom] = minY;
    if (
      tileVars.gcrsleft ||
      tileVars.gcrsright ||
      tileVars.gcrstop ||
      tileVars.gcrsbottom
    ) {
      const gcrs = Util.pcrsBoundsToGcrsBounds(
        bounds(point(minX, minY), point(maxX, maxY)),
        window.M[this.getMapEl().projection]
      );
      obj[tileVars.gcrsleft] = gcrs.min.x;
      obj[tileVars.gcrsright] = gcrs.max.x;
      obj[tileVars.gcrstop] = gcrs.max.y;
      obj[tileVars.gcrsbottom] = gcrs.min.y;
    }
    if (tileVars.col) obj[tileVars.col] = x;
    // TMS inverts the row: identical math to OL's `{-y}` placeholder and to
    // MapML.js's `_globalTileRange.max.y - coords.y`.
    if (tileVars.row) {
      obj[tileVars.row] = this.tms
        ? tileGrid.getFullTileRange(z).getHeight() - y - 1
        : y;
    }
    if (tileVars.zoom) obj[tileVars.zoom] = z;
    for (const name in tileVars.extras) {
      obj[name] = tileVars.extras[name]();
    }
    // `_templateVars.template` is the tref already resolved against the link's
    // base, which for a remote layer is the fetched document, not the page.
    const template = this._templateVars?.template ?? this.tref;
    return template.replace(/{(.*?)}/g, (match, name) =>
      obj[name] !== undefined ? obj[name] : match
    );
  }

  // The owning layer's license, for this link's OL source (see license.js).
  _attribution() {
    const layer = Util.getClosest(this, 'map-layer');
    return layer ? layerAttribution(layer) : undefined;
  }

  // Scoped port of MapML.js map-link.js _initTemplateVars: associates the
  // <map-input>/<map-select> variables referenced by tref (plus the extent's
  // zoom input) to this link. The full URL/template/inputsReady fields are
  // built separately by _toOLTemplate, so only the bounds-relevant fields
  // (values, zoom, projection) and the zoom input's `step` are populated here.
  _initTemplateVars() {
    var varNamesRe = new RegExp('(?:{)(.*?)(?:})', 'g'),
      zoomInput = this.parentElement.querySelector('map-input[type="zoom" i]'),
      includesZoom = false,
      linkedZoomInput;

    var template = this.tref;
    // A tile link without a tref is drawn by the author (CustomTileLayer); as
    // in MapML.js, its template references every input of its extent, so it
    // has the extent and zoom range they give. So does a features link
    // without a tref, which draws nothing (`_applyFeatures`).
    if (
      (this.rel === 'tile' || this.rel === 'features') &&
      !this.hasAttribute('tref')
    ) {
      template = M.BLANK_TT_TREF;
      for (let i of this.parentElement.querySelectorAll('map-input')) {
        template += `{${i.getAttribute('name')}}`;
      }
    }
    this.zoomInput = zoomInput;

    var v,
      vcount = template.match(varNamesRe) || [],
      inputs = [];
    while ((v = varNamesRe.exec(template)) !== null) {
      let varName = v[1],
        inp = this.parentElement.querySelector(
          'map-input[name=' + varName + '],map-select[name=' + varName + ']'
        );
      if (inp) {
        inputs.push(inp);
        if (
          inp.hasAttribute('type') &&
          inp.getAttribute('type').toLowerCase() === 'zoom'
        ) {
          linkedZoomInput = inp;
          includesZoom = true;
        }
      }
    }
    if (template && vcount.length === inputs.length) {
      if (!includesZoom && zoomInput) {
        inputs.push(zoomInput);
        linkedZoomInput = zoomInput;
      }
      let step = zoomInput ? zoomInput.getAttribute('step') : 1;
      if (!step || step === '0' || isNaN(step)) step = 1;
      this._templateVars = {
        // Resolved here, so a relative tref in a remote layer document resolves
        // against that document and not against the embedding page.
        template: decodeURI(new URL(template, this.getBase())),
        values: inputs,
        zoom: linkedZoomInput,
        projection: this.parentElement.units,
        step: +step
      };
    }
  }

  // Port of MapML.js map-link.js `_setupQueryVars`: from the inputs associated
  // to this query template, build a `query` object mapping each query ROLE
  // (width, height, x/y/column/row, mapleft/…, tilei/…, zoom, hidden/select
  // value functions) to the author's input NAME, so QueryHandler can compute
  // the substitution values keyed by input name.
  _setupQueryVars(template) {
    var queryVarNames = { query: {} },
      inputs = template.values;

    for (var i = 0; i < template.values.length; i++) {
      var type = inputs[i].getAttribute('type'),
        units = inputs[i].getAttribute('units'),
        axis = inputs[i].getAttribute('axis'),
        name = inputs[i].getAttribute('name'),
        position = inputs[i].getAttribute('position'),
        rel = inputs[i].getAttribute('rel'),
        select = inputs[i].tagName.toLowerCase() === 'map-select';
      if (type === 'width') {
        queryVarNames.query.width = name;
      } else if (type === 'height') {
        queryVarNames.query.height = name;
      } else if (type === 'location') {
        // the axis names the coordinate system: a map or tile box's longitude
        // and latitude corners are filled from its gcrs box
        const cs = axis === 'longitude' || axis === 'latitude' ? 'gcrs' : '';
        switch (axis) {
          case 'x':
          case 'y':
          case 'column':
          case 'row':
            queryVarNames.query[axis] = name;
            break;
          case 'longitude':
          case 'easting':
            if (position) {
              if (position.match(/.*?-left/i)) {
                if (rel === 'pixel') {
                  queryVarNames.query.pixelleft = name;
                } else if (rel === 'tile') {
                  queryVarNames.query[cs + 'tileleft'] = name;
                } else {
                  queryVarNames.query[cs + 'mapleft'] = name;
                }
              } else if (position.match(/.*?-right/i)) {
                if (rel === 'pixel') {
                  queryVarNames.query.pixelright = name;
                } else if (rel === 'tile') {
                  queryVarNames.query[cs + 'tileright'] = name;
                } else {
                  queryVarNames.query[cs + 'mapright'] = name;
                }
              }
            } else {
              queryVarNames.query[axis] = name;
            }
            break;
          case 'latitude':
          case 'northing':
            if (position) {
              if (position.match(/top-.*?/i)) {
                if (rel === 'pixel') {
                  queryVarNames.query.pixeltop = name;
                } else if (rel === 'tile') {
                  queryVarNames.query[cs + 'tiletop'] = name;
                } else {
                  queryVarNames.query[cs + 'maptop'] = name;
                }
              } else if (position.match(/bottom-.*?/i)) {
                if (rel === 'pixel') {
                  queryVarNames.query.pixelbottom = name;
                } else if (rel === 'tile') {
                  queryVarNames.query[cs + 'tilebottom'] = name;
                } else {
                  queryVarNames.query[cs + 'mapbottom'] = name;
                }
              }
            } else {
              queryVarNames.query[axis] = name;
            }
            break;
          case 'i':
            if (units === 'tile') {
              queryVarNames.query.tilei = name;
            } else {
              queryVarNames.query.mapi = name;
            }
            break;
          case 'j':
            if (units === 'tile') {
              queryVarNames.query.tilej = name;
            } else {
              queryVarNames.query.mapj = name;
            }
            break;
          default:
          // unsupported axis value
        }
      } else if (type === 'zoom') {
        queryVarNames.query.zoom = name;
      } else if (select) {
        const parsedselect = inputs[i];
        queryVarNames.query[name] = function () {
          return parsedselect.htmlselect?.value;
        };
      } else {
        const input = inputs[i];
        queryVarNames.query[name] = function () {
          return input.getAttribute('value');
        };
      }
    }
    return queryVarNames;
  }

  // The native zooms a tile link's tiles are drawn from (see clampZoom).
  // MapML.js takes a zoom input without `max` to have a native maximum of 0,
  // which would draw its zoom 0 tiles at every zoom; here such an input's
  // native maximum is the link's maximum zoom.
  _tileZoomBounds() {
    const zoomBounds = this.getZoomBounds();
    if (!this._templateVars.zoom?.hasAttribute('max')) {
      zoomBounds.maxNativeZoom = zoomBounds.maxZoom;
    }
    return zoomBounds;
  }

  getZoomBounds() {
    return this._getZoomBounds(this._templateVars.zoom);
  }

  getBounds() {
    let template = this._templateVars;
    let inputs = template.values,
      projection = this.parentElement.units,
      boundsUnit = {};
    boundsUnit.name = M.FALLBACK_CS;
    let bnds = M[projection].options.crs.tilematrix.bounds(0),
      locInputs = false;
    for (let i = 0; i < inputs.length; i++) {
      if (inputs[i].getAttribute('type') === 'location') {
        if (!inputs[i].getAttribute('max') || !inputs[i].getAttribute('min'))
          continue;
        let max = +inputs[i].getAttribute('max'),
          min = +inputs[i].getAttribute('min');
        switch (inputs[i].getAttribute('axis').toLowerCase()) {
          case 'x':
          case 'longitude':
          case 'column':
          case 'easting':
            boundsUnit.name = Util.axisToCS(
              inputs[i].getAttribute('axis').toLowerCase()
            );
            bnds.min.x = min;
            bnds.max.x = max;
            boundsUnit.horizontalAxis = inputs[i]
              .getAttribute('axis')
              .toLowerCase();
            break;
          case 'y':
          case 'latitude':
          case 'row':
          case 'northing':
            boundsUnit.name = Util.axisToCS(
              inputs[i].getAttribute('axis').toLowerCase()
            );
            bnds.min.y = min;
            bnds.max.y = max;
            boundsUnit.verticalAxis = inputs[i]
              .getAttribute('axis')
              .toLowerCase();
            break;
          default:
            break;
        }
      }
    }
    if (
      boundsUnit.horizontalAxis &&
      boundsUnit.verticalAxis &&
      ((boundsUnit.horizontalAxis === 'x' && boundsUnit.verticalAxis === 'y') ||
        (boundsUnit.horizontalAxis === 'longitude' &&
          boundsUnit.verticalAxis === 'latitude') ||
        (boundsUnit.horizontalAxis === 'column' &&
          boundsUnit.verticalAxis === 'row') ||
        (boundsUnit.horizontalAxis === 'easting' &&
          boundsUnit.verticalAxis === 'northing'))
    ) {
      locInputs = true;
    }
    if (locInputs) {
      let zoomValue = this._templateVars.zoom?.hasAttribute('value')
        ? +this._templateVars.zoom.getAttribute('value')
        : 0;
      bnds = Util.boundsToPCRSBounds(
        bnds,
        zoomValue,
        projection,
        boundsUnit.name
      );
    } else if (!locInputs) {
      bnds = this.getFallbackBounds(projection);
    }
    return bnds;
  }
  getFallbackBounds(projection) {
    let bnds;

    let zoom = 0;
    let metaExtent = this.parentElement.getMeta('extent');
    if (metaExtent) {
      let content = Util._metaContentToObject(
          metaExtent.getAttribute('content')
        ),
        cs;

      zoom = content.zoom || zoom;

      let metaKeys = Object.keys(content);
      for (let i = 0; i < metaKeys.length; i++) {
        if (!metaKeys[i].includes('zoom')) {
          cs = Util.axisToCS(metaKeys[i].split('-')[2]);
          break;
        }
      }
      let axes = Util.csToAxes(cs);
      // its bottom-left and top-right corners as given (see
      // Util.getBoundsFromMeta)
      bnds = Util.boundsToPCRSBounds(
        {
          min: point(
            +content[`top-left-${axes[0]}`],
            +content[`bottom-right-${axes[1]}`]
          ),
          max: point(
            +content[`bottom-right-${axes[0]}`],
            +content[`top-left-${axes[1]}`]
          )
        },
        zoom,
        projection,
        cs
      );
    } else {
      let crs = M[projection];
      bnds = crs.options.crs.pcrs.bounds;
    }
    return bnds;
  }
  // Whether this template link's rendered content is within zoom range and
  // overlaps the current view. Ported from MapML.js map-link.js `isVisible`;
  // OL's view extent is already PCRS, so the map bounds come straight off the
  // view (no `viewer.extent` round-trip). Only templated (tile/image/features)
  // and query links participate; a disabled link is never visible.
  isVisible() {
    if (this.disabled) return false;
    if (!this._templateVars) return false;
    // A vector tile link is drawn only once it has a stylesheet (MapML.js
    // `isVisible` asks its `_templatedLayer`, which it creates only then).
    if (
      this.rel === 'tile' &&
      (this.type === PMTILES_TYPE || this.type === MVT_TYPE) &&
      !this._pmtilesLayer
    ) {
      return false;
    }
    const map = this._viewer?.map;
    const size = map?.getSize();
    if (!map || !size) return false;
    const view = map.getView();
    const mapZoom = Math.round(view.getZoom());
    const [xmin, ymin, xmax, ymax] = view.calculateExtent(size);
    const mapBounds = bounds(point(xmin, ymin), point(xmax, ymax));
    const zoomBounds = this.getZoomBounds();
    const withinZoomBounds =
      zoomBounds.minZoom <= mapZoom && mapZoom <= zoomBounds.maxZoom;
    return this.getBounds().overlaps(mapBounds) && withinZoomBounds;
  }
  /**
   * Return BOTH min/max(Display)Zoom AND min/maxNativeZoom which
   * are options that can be passed to GridLayer...
   * https://leafletjs.com/reference.html#gridlayer-minzoom
   *
   * @param {Object} zoomInput - is an element reference to a map-input[type=zoom]
   * @returns {Object} - returns {minZoom: n,maxZoom: n,minNativeZoom: n,maxNativeZoom: n}
   */
  _getZoomBounds(zoomInput) {
    // native variables should ONLY come from map-input min/max attributes
    // BUT they should fall back to map-meta or projection values for min/max (display) zoom
    // display zoom variables should be EQUAL to native unless specified differently
    // via map-meta name=zoom
    // in particular minNativeZoom being > minZoom can be problematic because
    // you fetch tiles at larger scales (i.e. many many small tiles) and render
    // them at smaller scale (i.e. little postage stamps), which can freez your
    // browser and bury a tile cache in requests, getting you banned/blocked
    //
    // minZoom = map-meta name=zoom min || input type=zoom min || projection minZoom
    // minNativeZoom = input type=zoom min || minZoom
    // maxZoom = map-meta name=zoom max || input type=zoom max || projection maxZoom
    // maxNativeZoom = input type=zoom max || maxZoom

    let zoomBounds = {};
    // search document from here up, using closest source of zoom bounds info
    let meta = this.parentElement.getMeta('zoom');
    let metaMin = meta
      ? +Util._metaContentToObject(meta.getAttribute('content'))?.min
      : null;
    zoomBounds.minZoom =
      metaMin || (zoomInput ? +zoomInput.getAttribute('min') : 0);
    zoomBounds.minNativeZoom = zoomInput
      ? +zoomInput.getAttribute('min')
      : zoomBounds.minZoom;
    let metaMax = meta
      ? +Util._metaContentToObject(meta.getAttribute('content'))?.max
      : null;
    zoomBounds.maxZoom =
      metaMax ||
      (zoomInput
        ? +zoomInput.getAttribute('max')
        : M[this.parentElement.units].options.resolutions.length - 1);
    zoomBounds.maxNativeZoom = zoomInput
      ? +zoomInput.getAttribute('max')
      : zoomBounds.maxZoom;

    return zoomBounds;
  }
}
