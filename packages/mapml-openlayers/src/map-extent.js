/**
 * `<map-extent>` — groups the `<map-input>` variables and the `<map-link>` that
 * references them. Named `HTMLExtentElement` to match MapML.js, where each
 * `<map-extent>` *is* a Leaflet `LayerGroup`; here it owns a nested
 * `ol/layer/Group` pushed into its parent `<map-layer>`'s group in DOM order.
 *
 * `checked` drives the extent group's visibility; `units` names the tiled CRS.
 * The layer-control sub-fieldset is built by `getLayerControlHTML()` (ported
 * from MapML.js's createLayerControlForExtent.js).
 */
/* global M */
import LayerGroup from 'ol/layer/Group.js';
import {
  calculatePosition,
  insertByPosition,
  repositionContent
} from './mapml/elementSupport/layers/calculatePosition.js';
import { createLayerControlForExtent } from './mapml/elementSupport/extents/createLayerControlForExtent.js';
import { Util } from './mapml/utils/Util.js';
import { contentChildren } from './mapml/utils/contentRoot.js';
import { toBounds as bounds } from './mapml/geometry/Bounds.js';

export class HTMLExtentElement extends HTMLElement {
  static get observedAttributes() {
    return ['units', 'checked', 'hidden', 'opacity', 'label'];
  }

  constructor() {
    super();
    this._settingsExpanded = false;
  }

  get units() {
    return this.getAttribute('units') || '';
  }

  // Extent name shown in the layer control; without a label attribute, the
  // locale's dfExtent ("Sub-layer"). Ported from MapML.js map-extent.js.
  get label() {
    return this.hasAttribute('label')
      ? this.getAttribute('label')
      : (this.getMapEl()?.locale ?? window.M.options.locale).dfExtent;
  }

  get checked() {
    return this.hasAttribute('checked');
  }
  set checked(value) {
    if (value) {
      this.setAttribute('checked', '');
    } else {
      this.removeAttribute('checked');
    }
  }

  // Ported from MapML.js map-extent.js. Uses `??` (not `||`) so an explicit 0
  // opacity isn't overridden by the attribute; `_opacity` records the current
  // value once the extent is connected.
  get opacity() {
    return +(this._opacity ?? this.getAttribute('opacity'));
  }
  set opacity(val) {
    if (+val > 1 || +val < 0) return;
    this.setAttribute('opacity', val);
  }

  attributeChangedCallback(name, oldValue, newValue) {
    if (oldValue === newValue) {
      return;
    }
    if (name === 'checked') {
      this._handleChange();
    } else if (name === 'hidden' || name === 'label') {
      // `hidden` toggles this extent's presence as a sublayer in the layer
      // control, and `label` names it there; rebuild it. Ported from MapML.js
      // map-extent.js.
      this._viewer?.dispatchEvent(new CustomEvent('mapml:layerschanged'));
    } else if (name === 'opacity') {
      // Ported from MapML.js map-extent.js: record the value and cascade it to
      // the extent group and the layer-control slider (the OL analog of
      // `_extentLayer.changeOpacity`).
      this._opacity = +newValue;
      this._extentGroup?.setOpacity(this._opacity);
      if (this._opacitySlider) this._opacitySlider.value = newValue;
    }
  }

  // Reflect opacity to the extent group (called by the opacity slider). Records
  // `_opacity` so `get opacity()` and the slider stay in sync.
  setOpacity(value) {
    this._opacity = Number(value);
    this._extentGroup?.setOpacity(this._opacity);
  }

  // Centre the map on this extent at the deepest zoom that shows all of it.
  // Ported from MapML.js map-extent.js `zoomTo`; used by the layer-control
  // context menu ("Zoom To Extent").
  zoomTo() {
    const extent = this.extent;
    if (!extent || !this._viewer?.map) return;
    const tL = extent.topLeft.pcrs,
      bR = extent.bottomRight.pcrs;
    Util.zoomToBounds(
      bounds([tL.horizontal, bR.vertical], [bR.horizontal, tL.vertical]),
      this._viewer,
      extent.zoom.minZoom,
      extent.zoom.maxZoom
    );
  }

  // Serialize this extent to markup with template `href`/`tref` URLs resolved
  // to absolute so the copied text works when pasted elsewhere. Ported from
  // MapML.js map-extent.js `getOuterHTML` (used by the "Copy Extent" menu item).
  getOuterHTML() {
    const tempElement = this.cloneNode(true);
    if (this.querySelector('map-link')) {
      tempElement.querySelectorAll('map-link').forEach((mapLink) => {
        const base = this.baseURI || document.baseURI;
        if (mapLink.hasAttribute('href')) {
          mapLink.setAttribute(
            'href',
            decodeURI(new URL(mapLink.getAttribute('href'), base).href)
          );
        } else if (mapLink.hasAttribute('tref')) {
          mapLink.setAttribute(
            'tref',
            decodeURI(new URL(mapLink.getAttribute('tref'), base).href)
          );
        }
      });
    }
    return tempElement.outerHTML;
  }

  // The extent's envelope (pcrs/gcrs/tcrs/tilematrix corners + zoom), ported
  // from MapML.js map-extent.js `get extent`. MapML.js stores the derived
  // bounds on the Leaflet `_extentLayer` LayerGroup; the OL analog is this
  // extent's `ol/layer/Group` (`_extentGroup`), created via `getLayerGroup()`.
  get extent() {
    const getExtent = (extent) => {
      return Object.assign(
        Util._convertAndFormatPCRS(
          extent._extentGroup.bounds,
          M[extent.units],
          extent.units
        ),
        { zoom: extent._extentGroup.zoomBounds }
      );
    };
    const getCalculatedExtent = (extent) => {
      extent._calculateBounds();
      return getExtent(extent);
    };
    const extentGroup = this.getLayerGroup();
    return extentGroup.bounds ? getExtent(this) : getCalculatedExtent(this);
  }

  // DOM-order z-index within the parent layer group (each extent is unique).
  get position() {
    return calculatePosition(this);
  }

  async connectedCallback() {
    // Skip re-init when this extent (or its parent layer) is being relocated by
    // a layer-control drag-reorder. Ported from MapML.js map-extent.js.
    if (
      this.hasAttribute('data-moving') ||
      Util.getClosest(this, 'map-layer')?.hasAttribute('data-moving')
    ) {
      return;
    }
    this._viewer = Util.getClosest(this, 'mapml-viewer,map[is="web-map"]');
    if (!this._viewer || Util.isFallbackMap(this._viewer)) {
      return;
    }
    // Ported from MapML.js map-extent.js: units may name a custom projection
    // that is yet to be defined; if it never is, report it.
    await this._viewer.whenProjectionDefined(this.units).catch(() => {
      throw new Error('Undefined projection:' + this.units);
    });
    await this._viewer.whenReady();
    if (!this.isConnected) {
      return;
    }
    this.getLayerGroup();
    // Rebuild the layer control so this extent appears as a sublayer.
    this._viewer.dispatchEvent(new CustomEvent('mapml:layerschanged'));
  }

  disconnectedCallback() {
    // Skip teardown while a drag-reorder relocates this extent or its parent
    // layer (see connectedCallback). Ported from MapML.js map-extent.js.
    if (
      this.hasAttribute('data-moving') ||
      Util.getClosest(this, 'map-layer')?.hasAttribute('data-moving')
    ) {
      return;
    }
    if (this._extentGroup && this._parentCollection) {
      this._parentCollection.remove(this._extentGroup);
    }
    this._extentGroup = null;
    this._parentCollection = null;
    repositionContent(this._positionLayerEl);
    this._positionLayerEl = null;
    this._viewer?.dispatchEvent(new CustomEvent('mapml:layerschanged'));
  }

  // Live list of the child <map-input> elements declaring tref variables.
  getInputs() {
    return Array.from(this.querySelectorAll(':scope > map-input'));
  }

  // Ancestor accessors (ported from MapML.js map-extent.js). Cross the shadow
  // boundary for grafted (remote <map-layer src>) extents.
  getMapEl() {
    return Util.getClosest(this, 'mapml-viewer,map[is=web-map]');
  }
  getLayerEl() {
    return Util.getClosest(this, 'map-layer,layer-');
  }

  // Resolve a <map-meta name=extent|zoom|cs> for this extent: its own child
  // first, then the containing <map-layer>'s. Ported from MapML.js
  // map-extent.js getMeta.
  getMeta(metaName) {
    let name = metaName.toLowerCase();
    if (name !== 'extent' && name !== 'zoom' && name !== 'cs') return;
    const layerEl = Util.getClosest(this, 'map-layer');
    const selector = `map-meta[name=${name}]`;
    return (
      this.querySelector(`:scope > ${selector}`) ??
      (layerEl ? contentChildren(layerEl, selector)[0] : undefined) ??
      null
    );
  }

  // Derive the extent's PCRS bounds + zoomBounds by unioning the child
  // <map-link> template bounds/zoom over the extent's own <map-meta>. Ported
  // from MapML.js map-extent.js _calculateBounds. As in MapML.js — where the
  // result lives on the Leaflet `_extentLayer` LayerGroup — the OL port stores
  // it on `_extentGroup`, this extent's `ol/layer/Group` (its OL analog), which
  // the parent <map-layer> union reads. The dead top-of-function zoom
  // accumulators from the source (shadowed by the loop's own locals) are omitted.
  _calculateBounds() {
    const extentLayer = this.getLayerGroup();
    delete extentLayer.bounds;
    delete extentLayer.zoomBounds;
    let templates = this.querySelectorAll(
      'map-link[rel=image]:not([disabled]),map-link[rel=tile]:not([disabled]),map-link[rel=features]:not([disabled]),map-link[rel=query]:not([disabled])'
    );

    // initialize bounds from this.scope > map-meta
    let bnds = this.querySelector(':scope > map-meta[name=extent][content]')
      ? Util.getBoundsFromMeta(this, this.units)
      : undefined;

    // initialize zoom bounds from this.scope > map-meta
    let zoomBounds = this.querySelector(':scope > map-meta[name=zoom][content]')
      ? Util.getZoomBoundsFromMeta(this)
      : undefined;

    // bounds should be able to be calculated unconditionally, not depend on map-extent.checked
    for (let j = 0; j < templates.length; j++) {
      const templateZoomBounds = templates[j].getZoomBounds(),
        templateBounds = templates[j].getBounds();
      let zoomMax =
          zoomBounds && Object.hasOwn(zoomBounds, 'maxZoom')
            ? zoomBounds.maxZoom
            : -Infinity,
        zoomMin =
          zoomBounds && Object.hasOwn(zoomBounds, 'minZoom')
            ? zoomBounds.minZoom
            : Infinity,
        minNativeZoom =
          zoomBounds && Object.hasOwn(zoomBounds, 'minNativeZoom')
            ? zoomBounds.minNativeZoom
            : Infinity,
        maxNativeZoom =
          zoomBounds && Object.hasOwn(zoomBounds, 'maxNativeZoom')
            ? zoomBounds.maxNativeZoom
            : -Infinity;
      if (!zoomBounds) {
        zoomBounds = Object.assign({}, templateZoomBounds);
      } else {
        zoomMax = Math.max(zoomMax, templateZoomBounds.maxZoom);
        zoomMin = Math.min(zoomMin, templateZoomBounds.minZoom);
        maxNativeZoom = Math.max(
          maxNativeZoom,
          templateZoomBounds.maxNativeZoom
        );
        minNativeZoom = Math.min(
          minNativeZoom,
          templateZoomBounds.minNativeZoom
        );
        zoomBounds.minZoom = zoomMin;
        zoomBounds.maxZoom = zoomMax;
        zoomBounds.minNativeZoom = minNativeZoom;
        zoomBounds.maxNativeZoom = maxNativeZoom;
      }
      if (!bnds) {
        bnds = bounds(templateBounds.min, templateBounds.max);
      } else {
        bnds.extend(templateBounds);
      }
    }
    if (bnds) {
      extentLayer.bounds = bnds;
    } else {
      extentLayer.bounds = bounds(
        M[this.units].options.bounds.min,
        M[this.units].options.bounds.max
      );
    }
    if (!zoomBounds) zoomBounds = {};
    if (!Object.hasOwn(zoomBounds, 'minZoom')) {
      zoomBounds.minZoom = 0;
    }
    if (!Object.hasOwn(zoomBounds, 'maxZoom')) {
      zoomBounds.maxZoom = M[this.units].options.resolutions.length - 1;
    }
    if (
      !Object.hasOwn(zoomBounds, 'minNativeZoom') ||
      zoomBounds.minNativeZoom === Infinity
    ) {
      zoomBounds.minNativeZoom = zoomBounds.minZoom;
    }
    if (
      !Object.hasOwn(zoomBounds, 'maxNativeZoom') ||
      zoomBounds.maxNativeZoom === -Infinity
    ) {
      zoomBounds.maxNativeZoom = zoomBounds.maxZoom;
    }
    extentLayer.zoomBounds = zoomBounds;
  }

  // Whether this extent's tiled CRS matches the map's projection. Ported from
  // MapML.js map-extent.js `_projectionMatch`.
  _projectionMatch() {
    return (
      this.units.toUpperCase() === (this._viewer?.projection || '').toUpperCase()
    );
  }

  // Resolve once the child template links have built their layers. The OL
  // map-link builds asynchronously in its own connectedCallback; there is no
  // per-link ready promise yet, so this resolves immediately and callers rely
  // on the map `moveend` re-validation to settle transient states. Kept as a
  // named method to mirror MapML.js map-extent.js `whenLinksReady`.
  whenLinksReady() {
    return Promise.resolve();
  }

  // Disable this extent when its CRS doesn't match the map projection or none
  // of its template links are visible; enable it otherwise. Sets/removes the
  // `disabled` attribute (asserted by tests) and italicizes the layer-control
  // sub-fieldset. Ported from MapML.js map-extent.js `_validateDisabled`.
  _validateDisabled() {
    if (!this._extentGroup) return this.disabled;
    const templates = this.querySelectorAll(
      'map-link[rel=image],map-link[rel=tile],map-link[rel=features],map-link[rel=query]'
    );
    const noTemplateVisible = () => {
      let total = templates.length,
        disabledCount = 0;
      for (let j = 0; j < total; j++) {
        if (!templates[j].isVisible()) disabledCount++;
      }
      return disabledCount === total;
    };
    if (!this._projectionMatch() || noTemplateVisible()) {
      this.setAttribute('disabled', '');
      this.disabled = true;
    } else {
      this.removeAttribute('disabled');
      this.disabled = false;
    }
    this.toggleLayerControlDisabled();
    this._handleChange();
    return this.disabled;
  }

  // Show or hide this extent's rendered content: it renders only when checked
  // AND not disabled (e.g. its CRS matches the map projection). Ported from
  // MapML.js map-extent.js `_handleChange`, which adds/removes `_extentLayer`
  // from the parent layer group; the OL analog toggles the group's visibility
  // so a projection-mismatched extent stops rendering after a live projection
  // switch instead of drawing reprojected tiles.
  _handleChange() {
    const visible = this.checked && !this.disabled;
    const group = this._extentGroup;
    if (!group || group.getVisible() === visible) return;
    group.setVisible(visible);
    // MapML.js (un)indexes the features as the layer is added or removed.
    this._viewer?._featureIndex?.scheduleRefresh();
  }

  // Disable/italicize the extent's layer-control sub-fieldset based on
  // `this.disabled`. Ported from MapML.js map-extent.js
  // `toggleLayerControlDisabled`; guards each reference because the OL layer
  // control is rebuilt on `mapml:layerschanged` and may not have stamped them.
  toggleLayerControlDisabled() {
    const input = this._layerControlCheckbox,
      label = this._layerControlLabel,
      opacityControl = this._opacityControl,
      opacitySlider = this._opacitySlider,
      selectDetails = this._selectdetails;
    const fs = this.disabled ? 'italic' : 'normal';
    if (input) input.disabled = this.disabled;
    if (opacitySlider) opacitySlider.disabled = this.disabled;
    if (label) label.style.fontStyle = fs;
    if (opacityControl) opacityControl.style.fontStyle = fs;
    if (selectDetails) {
      selectDetails.forEach((i) => {
        i.querySelectorAll('select').forEach((j) => {
          j.disabled = this.disabled;
          j.style.fontStyle = fs;
        });
        i.style.fontStyle = fs;
      });
    }
  }

  // Lazily create the extent group and nest it in the parent layer's group
  // (or the map root when used directly under the viewer).
  getLayerGroup() {
    if (this._extentGroup) {
      return this._extentGroup;
    }
    this._viewer =
      this._viewer || Util.getClosest(this, 'mapml-viewer,map[is="web-map"]');
    const layerEl = Util.getClosest(this, 'map-layer');
    this._parentCollection = layerEl
      ? layerEl.getLayerGroup().getLayers()
      : this._viewer.map.getLayers();
    // Record the initial opacity from the attribute (default 1.0) and apply it
    // when creating the group, mirroring MapML.js map-extent.js connectedCallback
    // (`this._opacity = this.opacity || 1.0` / `mapExtentLayer({opacity})`).
    this._opacity = this.opacity || 1.0;
    // MapML.js only adds `_extentLayer` to its layer from `_handleChange`, so
    // an extent in another CRS never renders. Start such a group hidden: the
    // deferred `_validateDisabled` comes too late to stop the first frame
    // fetching tiles on the map's grid with this extent's template.
    this._extentGroup = new LayerGroup({
      layers: [],
      visible: this.checked && this._projectionMatch(),
      opacity: this._opacity
    });
    // No explicit zIndex: MapML content layers render in ol/layer/Group
    // nesting + collection order. Insert this extent's group at its DOM-order
    // slot among sibling sublayers (a later drag/DOM reorder re-sorts via
    // _reorderExtentGroups), so document order == render order (painter's:
    // earlier extent underneath). Under the map root (extent used directly
    // under the viewer) fall back to append.
    if (layerEl) {
      insertByPosition(this._parentCollection, this._extentGroup, () => this.position);
      // the content after it moved up a place
      this._positionLayerEl = layerEl;
      repositionContent(layerEl);
    } else {
      this._parentCollection.push(this._extentGroup);
    }
    return this._extentGroup;
  }

  // Build the per-extent sub-fieldset for the layer control. Delegates to the
  // ported createLayerControlForExtent.js builder (kept standalone to diff 1:1
  // against MapML.js).
  getLayerControlHTML(locale) {
    return createLayerControlForExtent(this, locale);
  }

  // Re-apply this extent's templated links (tile/image/features) so a changed
  // template variable takes effect. Ported from MapML.js map-select.js, where
  // changing a `<map-select>` calls `this.parentElement._extentLayer.redraw()`.
  refresh() {
    this.querySelectorAll(
      ':scope > map-link[rel=tile],:scope > map-link[rel=image],:scope > map-link[rel=features]'
    ).forEach((link) => link.refresh?.());
  }

  // Style fan-out for an author `<map-style>`/`<map-link rel=stylesheet>` child
  // of this extent: MapML.js renders it into `_extentLayer._container`, which
  // holds the extent's templated content, so it styles every feature its links
  // load. The OL analog replays it into each templated link's controller (see
  // map-layer.js renderStyles).
  renderStyles(styleOrLink) {
    for (const controller of this._templatedControllers()) {
      controller.renderStyles(styleOrLink);
    }
  }

  _restyleFeatures() {
    for (const controller of this._templatedControllers()) {
      controller._restyleFeatures();
    }
  }

  _templatedControllers() {
    return contentChildren(this, 'map-link')
      .map((link) => link._featuresLayer)
      .filter(Boolean);
  }

  // Extent-scoped styles that have already rendered, for a controller created
  // after them to replay (see TemplatedFeaturesOrTilesLayer).
  _connectedStyleContributors() {
    return contentChildren(this, 'map-style, map-link[rel=stylesheet]').filter(
      (el) => el.styleElement || el.link
    );
  }

  // Resolve once this extent's OL group exists (its bounds/templates are then
  // computed). Ported from MapML.js map-extent.js whenReady (which polls
  // `_extentLayer`); the OL analog is `_extentGroup`.
  whenReady() {
    return new Promise((resolve, reject) => {
      let interval, failureTimer;
      if (this._extentGroup) {
        resolve();
      } else {
        interval = setInterval(testForExtent, 300, this);
        failureTimer = setTimeout(extentNotDefined, 10000);
      }
      function testForExtent(extentElement) {
        if (extentElement._extentGroup) {
          clearInterval(interval);
          clearTimeout(failureTimer);
          resolve();
        } else if (!extentElement.isConnected) {
          clearInterval(interval);
          clearTimeout(failureTimer);
          reject('map-extent was disconnected while waiting to be ready');
        }
      }
      function extentNotDefined() {
        clearInterval(interval);
        clearTimeout(failureTimer);
        reject('Timeout reached waiting for extent to be ready');
      }
    });
  }
}
