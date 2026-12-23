/**
 * `<map-layer>` — a named, toggleable layer. Named `HTMLLayerElement` to match
 * MapML.js, where a `<map-layer>` *is* a Leaflet `LayerGroup`; here it owns an
 * `ol/layer/Group` added to the map. Child `<map-extent>` groups and tile
 * layers are pushed into it in DOM order (index === render z-order).
 *
 * `checked` drives group visibility; `opacity` drives group opacity. The layer
 * control markup/events are built by `getLayerControlHTML()` (ported from
 * MapML.js's createLayerControlForLayer.js).
 */
/* global M */
import LayerGroup from 'ol/layer/Group.js';
import { createLayerControlForLayer } from './mapml/elementSupport/layers/createLayerControlForLayer.js';
import {
  insertByPosition,
  reposition
} from './mapml/elementSupport/layers/calculatePosition.js';
import { MapFeatureLayer } from './mapml/layers/MapFeatureLayer.js';
import { MapTileLayer } from './mapml/layers/MapTileLayer.js';
import { Util } from './mapml/utils/Util.js';
import { contentRoot, contentChildren } from './mapml/utils/contentRoot.js';
import { toBounds as bounds } from './mapml/geometry/Bounds.js';

// an hreflang value as Util.selectHreflang returns them
const languageTag = (tag) => (tag || '').trim().toLowerCase();
const alternateUrl = (link) =>
  new URL(link.getAttribute('href'), link.getBase()).href;

export class HTMLLayerElement extends HTMLElement {
  static get observedAttributes() {
    return ['label', 'checked', 'hidden', 'opacity', 'src', 'media'];
  }

  constructor() {
    super();
    this._settingsExpanded = false;
    // Dedup key for the "no projection assigned" warning (see getProjection).
    this.loggedMessages = new Set();
    this._createReadyPromise();
  }

  // Deferred resolved once the layer (and, for a remote `src`, its grafted
  // shadow content) is ready; rejected on fetch/parse error. Mirrors MapML.js
  // layer.js whenReady()/`_fetchError`.
  _createReadyPromise() {
    // Per promise, so a resolver kept from an earlier promise can't mark a
    // later one settled (see mapml-viewer _changeProjection).
    const ready = { settled: false };
    this._ready = ready;
    this._readyPromise = new Promise((resolve, reject) => {
      this._readyResolve = (value) => {
        ready.settled = true;
        resolve(value);
      };
      this._readyReject = (error) => {
        ready.settled = true;
        reject(error);
      };
    });
    // Swallow unhandled-rejection noise; callers that care attach handlers.
    this._readyPromise.catch(() => {});
  }

  whenReady() {
    return this._readyPromise;
  }

  // The layer's accessible name. Once the layer has initialised, this is the
  // name resolved by `_setLayerTitle` (an inline/remote `<map-title>`, else the
  // `label` attribute); before that it falls back to the raw attribute. The
  // setter reflects to the `label` attribute, which `attributeChangedCallback`
  // routes through `setName` (a no-op when a `<map-title>` owns the name).
  // Ported from MapML.js layer.js `label`/MapLayer.js `getName`/`setName`.
  get label() {
    if (this._hasConnected) return this.getName() || '';
    return this.getAttribute('label') || '';
  }
  set label(val) {
    if (val) {
      this.setAttribute('label', val);
    }
  }

  // Whether the accessible name is fixed by a `<map-title>` and therefore
  // cannot be overridden via the `label` attribute/setter. Ported from
  // MapML.js MapLayer.js titleIsReadOnly.
  titleIsReadOnly() {
    return !!this._titleIsReadOnly;
  }

  getName() {
    return this._title;
  }

  // Update the accessible name unless a `<map-title>` owns it, then refresh the
  // layer control. Ported from MapML.js MapLayer.js setName.
  setName(newName) {
    if (!this.titleIsReadOnly()) {
      this._title = newName;
      this._notifyLayersChanged();
    }
  }

  // A remote MapML document to graft into this layer's shadow root. When set,
  // the layer's content (map-meta/map-extent/map-feature/map-link/map-style)
  // is fetched and mirrored under `this.shadowRoot`. Ported from MapML.js
  // layer.js.
  get src() {
    return this.getAttribute('src');
  }
  set src(value) {
    if (value) {
      this.setAttribute('src', value);
    } else {
      this.removeAttribute('src');
    }
  }

  // The layer's extent envelope (pcrs/gcrs/tcrs/tilematrix corners + zoom),
  // ported from MapML.js layer.js. Bounds are (re)derived on every read.
  get extent() {
    this._calculateBounds();
    return this.bounds
      ? Object.assign(
          Util._convertAndFormatPCRS(
            this.bounds,
            window.M[this.getProjection()],
            this.getProjection()
          ),
          { zoom: this.zoomBounds }
        )
      : null;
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

  // Ported from MapML.js layer.js. Uses `??` (not `||`) so an explicit 0
  // opacity isn't overridden by the attribute; `_opacity` records the current
  // value once the layer is connected.
  get opacity() {
    return +(this._opacity ?? this.getAttribute('opacity'));
  }
  set opacity(val) {
    if (+val > 1 || +val < 0) return;
    this.setAttribute('opacity', val);
  }

  // A media query gating the layer: while it matches the layer is rendered and
  // appears in the layer control, otherwise it is removed and disabled. Ported
  // from MapML.js layer.js.
  get media() {
    return this.getAttribute('media');
  }
  set media(val) {
    this.setAttribute('media', val);
  }

  // The language of the document at src, as <track srclang>: of the viewer's
  // layers in different languages, only those in the one that suits the
  // map's are used (Util.isLayerLanguageExcluded). Ported from MapML.js
  // layer.js.
  get srclang() {
    return this.getAttribute('srclang') ?? '';
  }
  set srclang(val) {
    this.setAttribute('srclang', val);
  }

  attributeChangedCallback(name, oldValue, newValue) {
    if (oldValue === newValue) {
      return;
    }
    // a layer left out for its language stays out (connectedCallback)
    if (this._languageExcluded) return;
    if (name === 'label') {
      // Ignore the initial attribute upgrade; `_setLayerTitle` resolves the
      // name once, then runtime writes flow through `setName`.
      if (this._hasConnected) {
        this.setName(newValue);
      }
    } else if (name === 'checked') {
      this._layerGroup?.setVisible(this.checked);
      if (!this.checked) this._viewer?._featureInteraction?.closePopupIn(this);
      if (this._layerControlCheckbox) {
        this._layerControlCheckbox.checked = this.checked;
      }
      // MapML.js (un)indexes the features as the layer is added or removed.
      this._viewer?._featureIndex?.scheduleRefresh();
      // MapML.js validates on `layeradd`, not only on `moveend`.
      if (this._hasConnected && this.checked) this._validateDisabled();
    } else if (name === 'hidden') {
      // `hidden` toggles the layer's presence in the layer control (rendering
      // follows `checked`, not `hidden`); rebuild it. Ported from MapML.js
      // layer.js (addOrUpdateOverlay / removeLayer).
      this._notifyLayersChanged();
    } else if (name === 'opacity' && newValue !== null) {
      // Ported from MapML.js layer.js: record the value and cascade it to the
      // group and the layer-control slider (the OL analog of
      // `_layer.changeOpacity`).
      this._opacity = Number(newValue);
      this._layerGroup?.setOpacity(this._opacity);
      if (this._opacitySlider) this._opacitySlider.value = newValue;
    } else if (name === 'src') {
      // Runtime `src` change (e.g. the layer-control alternate-style radio
      // rewrites it): tear down and reload. Ported from MapML.js layer.js.
      // The projection-negotiation swap (see _handleChangeProjection) sets this
      // flag so it can reload on the SAME pending readyPromise instead.
      if (this._hasConnected && !this._suppressSrcReload) {
        void this._reload();
      }
    } else if (name === 'media') {
      // Register/replace the media-query matcher. Ported from MapML.js layer.js.
      if (this._hasConnected) {
        this._registerMediaQuery(newValue);
      }
    }
  }

  // Reflect opacity to the group (called by the layer-control opacity slider).
  setOpacity(value) {
    this._opacity = Number(value);
    this.setAttribute('opacity', String(value));
    this._layerGroup?.setOpacity(this._opacity);
  }

  // Serialize this layer to markup with `src` and any template `href`/`tref`
  // URLs resolved to absolute so the copied text works when pasted elsewhere.
  // Ported from MapML.js layer.js `getOuterHTML` (used by "Copy Layer").
  getOuterHTML() {
    const tempElement = this.cloneNode(true);
    const base = this.baseURI || document.baseURI;
    if (this.hasAttribute('src')) {
      tempElement.setAttribute(
        'src',
        decodeURI(new URL(this.getAttribute('src'), base).href)
      );
    }
    if (this.querySelector('map-link')) {
      tempElement.querySelectorAll('map-link').forEach((mapLink) => {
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

  // Centre the map on this layer's extent at the deepest zoom that shows all
  // of it. Ported from MapML.js layer.js `zoomTo`; used by feature link
  // traversal (Util._handleLink) after a new <map-layer src> is appended, and
  // by the layer context menu.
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

  async connectedCallback() {
    // A layer-control drag-reorder relocates this element in the DOM (firing
    // disconnect/connect); `data-moving` marks that transient move so we skip
    // the full teardown/rebuild. Ported from MapML.js layer.js.
    if (this.hasAttribute('data-moving')) return;
    this._viewer = this.closest('mapml-viewer,map[is="web-map"]');
    if (!this._viewer || Util.isFallbackMap(this._viewer)) {
      return;
    }
    await this._viewer.whenReady();
    if (!this.isConnected) {
      return;
    }
    // Of the viewer's layers in different languages (srclang, or an inline
    // layer's own lang), only those in the one that suits the map's are
    // used: chosen as the layer connects, once all the page's layers have,
    // and for good. Before media, which only applies to a layer that is
    // used. Ported from MapML.js layer.js connectedCallback.
    if (Util.isLayerLanguageExcluded(this, this._viewer)) {
      this._languageExcluded = true;
      // inline content may have attached the layer's group already
      this._onRemove();
      this._readyReject(new Error("Layer not in the map's language"));
      this._notifyLayersChanged();
      return;
    }
    // Mark connected up front (matches MapML.js layer.js `#hasConnected`) so
    // runtime attribute changes (notably `src` from an alternate-style pick)
    // act even while the initial remote content is still loading.
    this._hasConnected = true;
    // When the user picks an alternate style in the layer control, swap `src`
    // to the chosen document (its attributeChangedCallback reloads). Ported
    // from MapML.js layer.js `_onAdd`.
    this._setUpChangeStyleListener();
    // A media-gated layer only adds itself while its query matches; otherwise
    // the matcher's initial evaluation leaves it removed. Ported from MapML.js
    // layer.js connectedCallback.
    const mq = this.media;
    if (mq) {
      this._registerMediaQuery(mq);
    } else {
      await this._onAdd();
    }
  }

  getMapEl() {
    return this._viewer || this.closest('mapml-viewer,map[is="web-map"]');
  }

  // Register (or clear) a viewer `matchMedia` matcher for the `media` attribute:
  // while the query matches the layer is added, otherwise it is removed (and
  // drops out of the layer control) and marked disabled. Ported from MapML.js
  // layer.js `_registerMediaQuery`.
  _registerMediaQuery(mq) {
    if (!this._changeHandler) {
      this._changeHandler = () => {
        this._onRemove();
        if (this._mql.matches) {
          void this._onAdd();
        } else {
          // Media no longer matches: the layer renders nothing and leaves the
          // layer control. Settle whenReady so awaiters don't hang, rebuild the
          // control, and reflect the disabled state.
          this._createReadyPromise();
          this._readyResolve();
          this._notifyLayersChanged();
          this._validateDisabled();
        }
      };
    }
    if (mq) {
      const map = this.getMapEl();
      if (!map) return;
      if (this._mql) {
        this._mql.removeEventListener('change', this._changeHandler);
      }
      this._mql = map.matchMedia(mq);
      this._changeHandler();
      this._mql.addEventListener('change', this._changeHandler);
    } else if (this._mql) {
      // The media attribute was removed or set to empty: no query means always
      // matches, so re-add the layer.
      this._mql.removeEventListener('change', this._changeHandler);
      delete this._mql;
      this._onRemove();
      void this._onAdd();
    }
  }

  _setUpChangeStyleListener() {
    if (this._changeStyleListening) return;
    this._changeStyleListening = true;
    this.addEventListener('changestyle', (e) => {
      e.stopPropagation();
      if (e.detail) {
        this.src = e.detail.src;
      }
    });
  }

  // Load (or re-load) the layer's content into a fresh layer group. Shared by
  // connectedCallback and the runtime `src` reload. Ported from MapML.js
  // layer.js `_onAdd`.
  async _onAdd() {
    if (this._languageExcluded) return;
    this.getLayerGroup();
    this._attachLayerGroup();
    // `_onRemove` starts a new generation: a load still in flight when the
    // layer was removed (e.g. re-attached by a projection change) must not
    // graft its document next to the new load's, nor settle its whenReady.
    const generation = this._contentGeneration;
    const stale = () => generation !== this._contentGeneration;
    try {
      if (this.src) {
        // Remote layer: fetch the MapML document and graft its head/body
        // children into this element's shadow root, then let those grafted
        // custom elements self-register. Ported from MapML.js layer.js _onAdd.
        await this._loadRemoteContent(stale);
        if (stale()) return;
      } else {
        // Inline layer: read the accessible name from a child `<map-title>`.
        this._setLayerTitle(this);
      }
      this._parseLegend();
      // Projection negotiation: if the layer's content is in a projection other
      // than the map's, either swap to a `rel=alternate` document in the map's
      // projection or (single-layer case) ask the map to change projection.
      // May throw `changeprojection`. Ported from MapML.js layer.js.
      await this.selectAlternateOrChangeProjection();
      if (stale()) return;
      this._setLocalizedDefaultLabel();
      this._notifyLayersChanged();
      this._readyResolve();
      // Re-validate the layer's disabled state on every map move (the OL
      // analog of MapML.js wiring `_validateDisabled` to `moveend layeradd`)
      // and whenever a sublayer (e.g. a child <map-extent> group) is added or
      // removed (the analog of `_layer.on('add remove')`), plus once now.
      if (this._viewer?.map && !this._validateDisabledBound) {
        this._validateDisabledBound = () => {
          // OL has no per-layer event binding (Leaflet's getEvents), so the
          // owning <map-layer> drives the static feature layer's zoom-based
          // rendering pruning, the analog of MapML.js's `zoomend` handler.
          for (const layer of this._staticFeatureLayers()) {
            layer._validateRendering();
          }
          this._validateDisabled();
        };
        this._viewer.map.on('moveend', this._validateDisabledBound);
        this._layerGroup
          ?.getLayers()
          .on(['add', 'remove'], this._validateDisabledBound);
      }
      this._validateDisabled();
      // Signal end of layer initialisation (extent/projection metadata ready),
      // re-using the HTMLMediaElement `loadedmetadata` event name. Ported from
      // MapML.js layer.js; authors listen for it before mutating the layer.
      this.dispatchEvent(
        new CustomEvent('loadedmetadata', { detail: { target: this } })
      );
    } catch (error) {
      if (stale()) return;
      if (error.message === 'changeprojection') {
        await this._handleChangeProjection(error);
        return;
      }
      this._notifyLayersChanged();
      this._readyReject(error);
      // As MapML.js layer.js: a response that isn't OK or isn't MapML is
      // reported to the author; a network failure only rejects whenReady.
      if (error.message !== 'Failed to fetch') {
        this.dispatchEvent(
          new CustomEvent('error', { detail: { target: this } })
        );
      }
    }
  }

  // Resolve a projection mismatch between the layer's content and the map.
  // Path A: swap to a `rel=alternate` document in the map's projection. Path B
  // (single-layer case): adopt the layer's projection for the whole map, which
  // the viewer now re-renders live. Ported from MapML.js layer.js
  // selectAlternateOrChangeProjection.
  selectAlternateOrChangeProjection() {
    const mapml = contentRoot(this);
    const mapProjection = this.parentElement.projection;
    const language = Util.getOperatingLanguage(this.parentElement);
    const contentProjection = this.getProjection();
    if (contentProjection !== mapProjection) {
      const alternates = Array.from(
        mapml?.querySelectorAll(
          `map-link[rel=alternate][projection=${mapProjection}][href]`
        ) ?? []
      );
      // of several, the one in the language that best suits the viewer's
      const lang = Util.selectHreflang(
        alternates.map((link) => link.getAttribute('hreflang')),
        language
      );
      const selectedAlternate = alternates.find(
        (link) => !lang || languageTag(link.getAttribute('hreflang')) === lang
      );
      if (selectedAlternate) {
        throw new Error('changeprojection', {
          cause: { href: alternateUrl(selectedAlternate) }
        });
      }
      if (this.parentElement.layers.length === 1) {
        throw new Error('changeprojection', {
          cause: { mapprojection: contentProjection }
        });
      }
      return;
    }
    this._selectAlternateLanguage(mapml, mapProjection, language);
  }

  // Load the rel=alternate document in the language that best suits the
  // viewer's, if the content isn't in it. The content's language is that of
  // the alternate that links to it, else the layer's srclang or, inline, its
  // lang attribute. Ported from MapML.js layer.js.
  _selectAlternateLanguage(mapml, mapProjection, language) {
    const alternates = Array.from(
      mapml?.querySelectorAll('map-link[rel=alternate][hreflang][href]') ?? []
    ).filter(
      (link) =>
        !link.hasAttribute('projection') ||
        link.getAttribute('projection') === mapProjection
    );
    const contentUrl = this.src ? new URL(this.src, this.baseURI).href : null;
    const self = alternates.find((link) => alternateUrl(link) === contentUrl);
    const contentLang = self
      ? self.getAttribute('hreflang')
      : this.src
        ? this.getAttribute('srclang') || null
        : this.getAttribute('lang');
    // fall back on x-default or English, but not on just any language
    const lang = Util.selectHreflang(
      [contentLang, ...alternates.map((link) => link.getAttribute('hreflang'))],
      language,
      false
    );
    // content in an unknown language may be the default: only leave it for
    // an alternate in the viewer's language
    const inLanguage =
      lang && lang.split('-')[0] === languageTag(language).split('-')[0];
    // documents that don't link to themselves can lead back to one another
    const visited = this._visitedAlternates ?? new Set();
    if (contentUrl) visited.add(contentUrl);
    const selected =
      lang &&
      (contentLang || inLanguage) &&
      languageTag(contentLang) !== lang &&
      alternates.find(
        (link) =>
          languageTag(link.getAttribute('hreflang')) === lang &&
          !visited.has(alternateUrl(link))
      );
    if (!selected) {
      delete this._visitedAlternates;
      return;
    }
    this._visitedAlternates = visited;
    // the same change of src as for an alternate in the map's projection
    throw new Error('changeprojection', {
      cause: { href: alternateUrl(selected) }
    });
  }

  // Act on a `changeprojection` throw from selectAlternateOrChangeProjection.
  async _handleChangeProjection(error) {
    const cause = error.cause || {};
    if (cause.href) {
      // Path A: reload from the alternate document (in the map's projection).
      // Swap `src` WITHOUT the attributeChangedCallback reload so the current
      // pending readyPromise resolves once the alternate finishes loading.
      console.log('Changing layer src to: ' + cause.href);
      this._onRemove();
      this._suppressSrcReload = true;
      this.setAttribute('src', cause.href);
      this._suppressSrcReload = false;
      await this._onAdd();
    } else if (cause.mapprojection) {
      // Path B: reflect the layer's projection onto the viewer, whose
      // `projection` attributeChangedCallback now re-renders the map in the new
      // CRS (and re-attaches this layer). Ported from MapML.js layer.js. The
      // layer isn't ready until it has been re-attached in the new projection
      // (MapML.js's whenReady polls for the built layer), so whenReady stays
      // pending: the viewer settles it once the switch has restored the view,
      // and a link traversal waiting on it then zooms to the layer.
      console.log(
        'Changing map projection to match layer: ' + cause.mapprojection
      );
      this.parentElement.setAttribute('projection', cause.mapprojection);
      this._notifyLayersChanged();
    }
  }

  // Tear down the layer's rendered content (group, feature vector, grafted
  // shadow content) so it can be reloaded. Ported from MapML.js layer.js
  // `_onRemove`.
  _onRemove() {
    this._contentGeneration = (this._contentGeneration ?? 0) + 1;
    this._viewer?._featureInteraction?.closePopupIn(this);
    if (this._layerGroup && this._viewer?.map) {
      this._viewer.map.removeLayer(this._layerGroup);
    }
    if (this._validateDisabledBound && this._viewer?.map) {
      this._viewer.map.un('moveend', this._validateDisabledBound);
      this._layerGroup
        ?.getLayers()
        .un(['add', 'remove'], this._validateDisabledBound);
      this._validateDisabledBound = null;
    }
    // Only a remote layer's content is rebuilt by the next `_onAdd` (refetched
    // and re-grafted), so only then may the group be discarded. An inline
    // layer's <map-extent>/<map-feature>/<map-tile> children cached their OL
    // layers inside this group and won't rebuild them, so keep it (now
    // detached from the map) for `getLayerGroup` to re-attach.
    if (this.src) {
      // A remote layer's content is its document, so any light-DOM content
      // (e.g. left by an inline layer that was just given a src) goes, as in
      // MapML.js layer.js `_onRemove`. Cleared while the group refs are still
      // set, so disconnecting children don't lazily create new ones.
      this.innerHTML = '';
      this._layerGroup = null;
      this._layerRegistry = null;
      if (this.shadowRoot) {
        this.shadowRoot.innerHTML = '';
      }
    }
    this._title = undefined;
    this._titleIsReadOnly = false;
    delete this._legendUrl;
    delete this.legendLinks;
    delete this._fetchError;
  }

  // Reload after a runtime `src` change: remove the current content, arm a
  // fresh whenReady, and re-run the add path.
  async _reload() {
    this._onRemove();
    this._createReadyPromise();
    if (this.isConnected) {
      await this._onAdd();
    }
  }

  // Record the layer's legend link, which the layer control renders as an
  // anchor around the layer name. The href is scheme-allowlisted because a
  // `<map-layer src>` document is untrusted content and could otherwise
  // smuggle a `javascript:` URL into that anchor. Ported from MapML.js
  // MapLayer.js `parseLicenseAndLegend` (whose license half is handled by
  // map-link.js `_attribution`).
  _parseLegend() {
    const legendLink = contentRoot(this)?.querySelector(
      'map-link[rel=legend i]'
    );
    const safeLegendUrl = Util.sanitizeUrl(
      legendLink?.getAttribute('href') || ''
    );
    if (!safeLegendUrl) return;
    this._legendUrl = safeLegendUrl;
    // A document can carry several rel=legend links differing by type/language;
    // like MapML.js only a single link is supported for now.
    this.legendLinks = [
      {
        type: 'application/octet-stream',
        href: safeLegendUrl,
        rel: 'legend',
        lang: null,
        hreflang: null,
        sizes: null
      }
    ];
  }

  // Set the layer's accessible name from a `<map-title>` (inline child or
  // remote document; of several, the one in the language that best suits the
  // map's), marking it read-only so the `label` attribute can't override it;
  // otherwise fall back to the `label` attribute. A remote document's titles
  // are read before they leave its `<mapml->`, so they still inherit its
  // `lang`. Ported from MapML.js MapLayer.js setLayerTitle.
  _setLayerTitle(content) {
    const title = Util.selectByLanguage(
      Array.from(content.querySelectorAll('map-title')),
      (el) => Util.languageOf(el),
      Util.getOperatingLanguage(this.parentElement)
    );
    if (title) {
      this._title = title.textContent.trim();
      this._titleIsReadOnly = true;
    } else if (this.hasAttribute('label')) {
      this._title = this.getAttribute('label').trim();
    }
  }

  // A layer named by neither a `<map-title>` nor `label` is given the
  // viewer locale's `dfLayer` as its label. Ported from MapML.js layer.js.
  _setLocalizedDefaultLabel() {
    if (!this._titleIsReadOnly && !this._title) {
      this.label = this._viewer?.locale.dfLayer;
    }
  }

  // Fetch the remote MapML document referenced by `src`, verify it, graft its
  // <map-head>/<map-body> children into the shadow root, and wait for those
  // grafted extents/features to register. Ported from MapML.js layer.js
  // (_onAdd remote branch + copyRemoteContentToShadowRoot).
  async _loadRemoteContent(stale = () => false) {
    if (!this.shadowRoot) {
      this.attachShadow({ mode: 'open' });
    }
    const base = this.baseURI || document.baseURI;
    const url = new URL(this.src, base).href;
    const headers = new Headers();
    headers.append('Accept', 'text/mapml');
    let response;
    try {
      response = await fetch(url, { headers });
    } catch (error) {
      if (!stale()) this._fetchError = true;
      throw error;
    }
    if (stale()) return;
    if (!response.ok) {
      this._fetchError = true;
      throw new Error(`HTTP error! Status: ${response.status}`);
    }
    const mapmlText = await response.text();
    if (stale()) return;
    const content = new DOMParser().parseFromString(mapmlText, 'text/xml');
    if (
      content.querySelector('parsererror') ||
      !content.querySelector('mapml-')
    ) {
      this._fetchError = true;
      console.log('Error fetching layer content:\n\n' + mapmlText + '\n');
      throw new Error('Parser error');
    }
    const mapml = content.querySelector('mapml-');
    this._setLayerTitle(mapml);
    this._copyRemoteContentToShadowRoot(mapml);
    await this._whenElemsReady();
  }

  // Move the remote document's <map-head>/<map-body> children into the shadow
  // root (the MapML document uses the XHTML namespace, so its custom elements
  // upgrade on insertion). Ported from MapML.js layer.js
  // copyRemoteContentToShadowRoot.
  _copyRemoteContentToShadowRoot(mapml) {
    // the language of the content, which leaves its <mapml-> element behind
    this._remoteLang = mapml.getAttribute('lang');
    const frag = document.createDocumentFragment();
    const elements = mapml.querySelectorAll('map-head > *, map-body > *');
    for (let i = 0; i < elements.length; i++) {
      frag.appendChild(elements[i]);
    }
    this.shadowRoot.appendChild(frag);
  }

  // Resolve once every grafted <map-extent>/<map-feature> has registered its
  // OL layer (bounds/query templates/rendering ready). Ported from MapML.js
  // layer.js whenElemsReady.
  _whenElemsReady() {
    const target = contentRoot(this);
    const elemsReady = [];
    for (const elem of [
      ...target.querySelectorAll('map-extent'),
      ...target.querySelectorAll('map-feature')
    ]) {
      if (elem.whenReady) {
        elemsReady.push(elem.whenReady());
      }
    }
    return Promise.allSettled(elemsReady);
  }

  disconnectedCallback() {
    // Skip teardown while a drag-reorder is relocating this element (see
    // connectedCallback). Ported from MapML.js layer.js.
    if (this.hasAttribute('data-moving')) return;
    // Tear the layer's content fully down (incl. clearing the grafted shadow
    // root) so a later reconnect reloads cleanly. Ported from MapML.js
    // layer.js disconnectedCallback -> _onRemove; the lighter cleanup this
    // replaced left the shadow root populated, so re-adding a remote layer
    // (e.g. toggling prefers-color-scheme) grafted duplicate style links.
    this._onRemove();
    if (this._mql && this._changeHandler) {
      this._mql.removeEventListener('change', this._changeHandler);
      delete this._mql;
    }
    // chosen again, against the layers then, if it connects again
    if (this._languageExcluded) {
      delete this._languageExcluded;
      this._createReadyPromise();
    }
    this._notifyLayersChanged();
  }

  _notifyLayersChanged() {
    this._viewer?.dispatchEvent(new CustomEvent('mapml:layerschanged'));
  }

  // Lazily create the group (and attach it to the map) so descendants can
  // obtain it regardless of custom-element upgrade order.
  getLayerGroup() {
    this._viewer =
      this._viewer || this.closest('mapml-viewer,map[is="web-map"]');
    if (this._layerGroup) {
      return this._layerGroup;
    }
    // Record the initial opacity from the attribute (default 1.0) and apply it
    // when creating the group, mirroring MapML.js layer.js connectedCallback
    // (`this._opacity = this.opacity || 1.0` / `mapMLLayer({opacity})`).
    this._opacity = this.opacity || 1.0;
    this._layerGroup = new LayerGroup({
      layers: [],
      visible: this.checked,
      opacity: this._opacity
    });
    // Back-reference from the map's layer to its element, as MapML.js's
    // Leaflet MapLayer has (`_layerEl`); the viewer uses it to tell <map-layer>
    // groups apart from other layers when its layer collection changes.
    this._layerGroup._layerEl = this;
    // a layer left out for its language draws nothing
    if (!this._languageExcluded) this._addLayerGroupInOrder();
    return this._layerGroup;
  }

  // Insert the group into the map's layer collection at this <map-layer>'s
  // document-order slot among its sibling layer groups, instead of appending.
  // OL breaks zIndex ties by collection order (stable sort of the flattened
  // layerStatesArray), and sibling <map-extent>/feature sublayers carry
  // tie-ing layer-local zIndex values, so a group appended at the end would
  // render ABOVE later-DOM layers — e.g. features drawn under images after a
  // media toggle removes and re-adds the image layer. This is the OL analog of
  // MapML.js layer.js `_onAdd` re-setting every sibling's zIndex to its DOM
  // index on each add. Non-<map-layer> layers (debug/query) are skipped: they
  // carry high explicit zIndex and sort above regardless of collection slot.
  _addLayerGroupInOrder() {
    const map = this._viewer.map;
    const collection = map.getLayers();
    const arr = collection.getArray();
    const siblings = this._viewer.layers;
    const myIndex = siblings.indexOf(this);
    let insertAt = arr.length;
    for (let i = 0; i < arr.length; i++) {
      const owner = siblings.find(
        (s) => s !== this && s._layerGroup === arr[i]
      );
      if (owner && siblings.indexOf(owner) > myIndex) {
        insertAt = i;
        break;
      }
    }
    collection.insertAt(insertAt, this._layerGroup);
  }

  // Put the group back on the map after an `_onRemove` detached it (a `media`
  // query toggle, or a disconnect/reconnect). For an inline layer the group
  // still holds the sublayers its <map-extent>/<map-feature>/<map-tile>
  // children built, so re-attaching restores the whole layer.
  _attachLayerGroup() {
    const map = this._viewer?.map;
    if (!map || !this._layerGroup) return;
    if (!map.getLayers().getArray().includes(this._layerGroup)) {
      this._addLayerGroupInOrder();
    }
  }

  // Re-sort this layer's group collection so every sublayer (extent groups,
  // feature and tile runs) follows the current DOM order of its owning
  // element. Content layers carry no zIndex, so collection order IS render
  // order. Called by the layer-control drag-reorder commit after it rewrites
  // the DOM (with `data-moving`, so the moved extents don't reposition
  // themselves).
  _reorderExtentGroups() {
    reposition(this);
  }

  // The MapFeatureLayers of this layer's runs of inline <map-feature>s, in
  // drawing order. MapML.js gives each run (adjacent <map-feature>s) its own
  // MapFeatureLayer, so a <map-extent> or <map-tile> run between two features
  // draws between them.
  _staticFeatureLayers() {
    return (this._layerGroup?.getLayers().getArray() ?? []).filter(
      (l) => l instanceof MapFeatureLayer && l._static
    );
  }

  // The first run's MapFeatureLayer (the layer's only one when its features
  // are adjacent), for callers that predate one per run.
  get _mapmlvectors() {
    return this._staticFeatureLayers()[0] ?? null;
  }

  // A MapFeatureLayer for a new run of inline <map-feature>s, styled by the
  // layer's stylesheets so far and inserted at `getPos`'s place in the layer
  // group (calculatePosition.js `reposition` keeps it there). == MapML.js
  // map-feature.js `_createOrGetFeatureLayer` (MAP-LAYER branch).
  _createFeatureLayer(getPos = () => Infinity) {
    const layer = new MapFeatureLayer({
      projection: this.getProjection(),
      mapEl: this._viewer,
      static: true
    });
    for (const contributor of this._connectedStyleContributors()) {
      layer.renderStyles(contributor);
    }
    insertByPosition(this.getLayerGroup().getLayers(), layer, getPos);
    return layer;
  }

  // A MapTileLayer for a run of inline <map-tile>s split off by a move, like
  // the one map-tile.js `_createOrGetTileLayer` makes for the run's first tile.
  _createTileLayer() {
    const layer = new MapTileLayer({
      projection: this._viewer.projection
    });
    insertByPosition(this.getLayerGroup().getLayers(), layer, () => Infinity);
    return layer;
  }

  // Drop a run's layer once its last element has left it.
  _removeContentLayer(layer) {
    this._layerGroup?.getLayers().remove(layer);
    layer._container?.remove();
    for (const [position, entry] of this._layerRegistry ?? []) {
      if (entry.layer === layer) this._layerRegistry.delete(position);
    }
  }

  // Style fan-out for an author `<map-style>`/`<map-link rel=stylesheet>` whose
  // styling host is this layer. Leaflet lets one injected stylesheet cascade
  // over every feature in the layer's SVG; the OL port resolves styles per
  // feature-layer style container, so a layer-scoped style has to be replayed
  // into each one. That includes the sub-layers owned by a templated
  // <map-link> — a `rel="tile" type="text/mapml"` layer keeps its CSS in the
  // parent document's <map-head> (GeoServer sends the tiles with
  // `mapmlskipheadstyles:true`), so without this its features paint unstyled.
  renderStyles(styleOrLink) {
    for (const layer of this._staticFeatureLayers()) {
      layer.renderStyles(styleOrLink);
    }
    for (const controller of this._templatedControllers()) {
      controller.renderStyles(styleOrLink);
    }
  }

  _restyleFeatures() {
    for (const layer of this._staticFeatureLayers()) {
      layer._restyleFeatures();
    }
    for (const controller of this._templatedControllers()) {
      controller._restyleFeatures();
    }
  }

  // The TemplatedFeaturesOrTilesLayer/TemplatedTileLayer controllers of every
  // templated <map-link> in this layer's content.
  _templatedControllers() {
    const content = contentRoot(this);
    if (!content) return [];
    return [...content.querySelectorAll('map-extent map-link')]
      .map((link) => link._featuresLayer)
      .filter(Boolean);
  }

  // Layer-scoped styles that have already rendered, in document order. A
  // templated <map-link> controller created AFTER them replays these so it does
  // not miss the layer's CSS (see renderStyles).
  _connectedStyleContributors() {
    return contentChildren(this, 'map-style, map-link[rel=stylesheet]').filter(
      (el) => el.styleElement || el.link
    );
  }

  // Whether this layer currently participates in map queries. Ported from
  // MapML.js layer.js `queryable()`: a checked, visible (non-hidden) layer with
  // at least one enabled `<map-link rel=query>` in a checked extent. For a
  // remote `src` layer the extents live in the shadow root.
  queryable() {
    const content = contentRoot(this);
    return Boolean(
      content?.querySelector(
        'map-extent[checked] > map-link[rel=query]:not([disabled])'
      ) &&
      this.checked &&
      this._layerGroup &&
      !this.hidden
    );
  }

  // The query templates whose bounds contain `location` (a PCRS Point) at the
  // given zoom. Ported from MapML.js MapLayer.js `getQueryTemplates`.
  getQueryTemplates(location, zoom) {
    const content = contentRoot(this);
    const queryLinks = content.querySelectorAll(
      'map-extent[checked] map-link[rel=query]'
    );
    const templates = [];
    for (const link of queryLinks) {
      if (!link._templateVars) continue;
      const zoomBounds = link.getZoomBounds();
      const bounds = link.getBounds();
      const withinZoomBounds =
        zoomBounds.minZoom <= zoom && zoom <= zoomBounds.maxZoom;
      if (bounds.contains(location) && withinZoomBounds) {
        templates.push(link._templateVars);
      }
    }
    return templates;
  }

  // Return a GeoJSON FeatureCollection for this layer's <map-feature>s.
  // Ported from MapML.js layer.js; delegates to Util.mapml2geojson.
  mapml2geojson(options = {}) {
    return Util.mapml2geojson(this, options);
  }

  // Build the per-layer fieldset for the layer control. Delegates to the
  // ported createLayerControlForLayer.js builder (kept standalone to diff 1:1
  // against MapML.js).
  getLayerControlHTML(locale) {
    return createLayerControlForLayer(this, locale);
  }

  // Disable this layer when every one of its extents / sublayers is disabled
  // (out of view/zoom or projection-mismatched), enable it otherwise; then
  // italicize the layer control. Deferred with setTimeout(0) so it runs after
  // the map `moveend`/render bookkeeping (matching MapML.js layer.js
  // `_validateDisabled`). Wired to the map `moveend` and run once per load.
  _validateDisabled() {
    setTimeout(() => {
      const map = this._viewer?.map;
      if (!map) return;
      // A media-gated layer that no longer matches is disabled regardless of its
      // (removed) content. Checked before the group guard because `_onRemove`
      // has nulled `_layerGroup`. Ported from MapML.js layer.js.
      if (this._mql && !this._mql.matches) {
        this.setAttribute('disabled', '');
        this.disabled = true;
        this.toggleLayerControlDisabled();
        return;
      }
      if (!this._layerGroup) return;
      const content = contentRoot(this);
      const mapExtents = content ? content.querySelectorAll('map-extent') : [];
      const extentLinksReady = [];
      for (let i = 0; i < mapExtents.length; i++) {
        extentLinksReady.push(mapExtents[i].whenLinksReady());
      }
      Promise.allSettled(extentLinksReady)
        .then(() => {
          let disabledExtentCount = 0,
            totalExtentCount = 0;
          if (this.checked) {
            // <map-extent> sublayers validate their own templates.
            for (let i = 0; i < mapExtents.length; i++) {
              totalExtentCount++;
              if (mapExtents[i]._validateDisabled()) disabledExtentCount++;
            }
            // Inline static features (_mapmlvectors) and inline <map-tile>
            // runs (MapTileLayer) live directly in the layer group.
            for (const sub of this._layerGroup.getLayers().getArray()) {
              if (
                sub instanceof MapFeatureLayer ||
                sub instanceof MapTileLayer
              ) {
                totalExtentCount++;
                if (!sub._isVisible(map)) disabledExtentCount++;
              }
            }
          }
          if (
            disabledExtentCount === totalExtentCount &&
            disabledExtentCount !== 0
          ) {
            this.setAttribute('disabled', '');
            this.disabled = true;
          } else {
            this.removeAttribute('disabled');
            this.disabled = false;
          }
          this.toggleLayerControlDisabled();
        })
        .catch((e) => {
          console.log(e);
        });
    }, 0);
  }

  // Disable/italicize the layer-control elements based on `this.disabled`.
  // Ported from MapML.js layer.js `toggleLayerControlDisabled`; guards each
  // reference because the OL layer control is rebuilt on `mapml:layerschanged`
  // and may not have stamped them.
  toggleLayerControlDisabled() {
    const input = this._layerControlCheckbox,
      label = this._layerControlLabel,
      opacityControl = this._opacityControl,
      opacitySlider = this._opacitySlider,
      styleControl = this._styles;
    const fs = this.disabled ? 'italic' : 'normal';
    if (input) input.disabled = this.disabled;
    if (opacitySlider) opacitySlider.disabled = this.disabled;
    if (label) label.style.fontStyle = fs;
    if (opacityControl) opacityControl.style.fontStyle = fs;
    if (styleControl) {
      styleControl.style.fontStyle = fs;
      styleControl.querySelectorAll('input').forEach((i) => {
        i.disabled = this.disabled;
      });
    }
  }

  // Derive this.bounds (PCRS) + this.zoomBounds from the layer's own
  // <map-meta name="extent"|"zoom"> unioned with the bounds/zoom of every child
  // <map-extent> and the layer's static-feature vector layer (_mapmlvectors).
  // Ported from MapML.js MapLayer.js `_calculateBounds`; the inline-tile
  // (<map-tile>) branch lands when that element is ported. Falls back to the
  // whole projection extent + zoom range for a layer with no bounds source.
  _calculateBounds() {
    delete this.bounds;
    delete this.zoomBounds;
    const projection = this.getProjection();
    const content = contentRoot(this);
    // A remote layer's shadow root isn't attached until `_loadRemoteContent`
    // runs; `get extent` can be read before then (e.g. viewer.extent iterating
    // layers while a media-gated layer registers its matchMedia query), so bail
    // out with no bounds rather than dereferencing a null content root.
    if (!content) return;
    let bnds = contentChildren(this, 'map-meta[name=extent][content]').length
      ? Util.getBoundsFromMeta(content, projection)
      : undefined;
    let zoomBounds = contentChildren(this, 'map-meta[name=zoom][content]')
      .length
      ? Util.getZoomBoundsFromMeta(content)
      : undefined;
    const mapExtents = contentChildren(this, 'map-extent');
    let zoomMax, zoomMin, minNativeZoom, maxNativeZoom;
    if (zoomBounds) {
      zoomMax = zoomBounds.maxZoom;
      zoomMin = zoomBounds.minZoom;
      maxNativeZoom = zoomBounds.maxNativeZoom
        ? zoomBounds.maxNativeZoom
        : -Infinity;
      minNativeZoom = zoomBounds.minNativeZoom
        ? zoomBounds.minNativeZoom
        : Infinity;
    }
    for (let i = 0; i < mapExtents.length; i++) {
      mapExtents[i]._calculateBounds();
      let mapExtentLayer = mapExtents[i]._extentGroup;
      if (mapExtentLayer?.bounds) {
        if (!bnds) {
          bnds = bounds(mapExtentLayer.bounds.min, mapExtentLayer.bounds.max);
        } else {
          bnds.extend(mapExtentLayer.bounds);
        }
        if (mapExtentLayer.zoomBounds) {
          if (!zoomBounds) {
            zoomBounds = { ...mapExtentLayer.zoomBounds };
            zoomMax = zoomBounds.maxZoom;
            zoomMin = zoomBounds.minZoom;
            maxNativeZoom = zoomBounds.maxNativeZoom;
            minNativeZoom = zoomBounds.minNativeZoom;
          } else {
            // Extend layer zoombounds
            zoomMax = Math.max(zoomMax, mapExtentLayer.zoomBounds.maxZoom);
            zoomMin = Math.min(zoomMin, mapExtentLayer.zoomBounds.minZoom);
            maxNativeZoom = Math.max(
              maxNativeZoom,
              mapExtentLayer.zoomBounds.maxNativeZoom
            );
            minNativeZoom = Math.min(
              minNativeZoom,
              mapExtentLayer.zoomBounds.minNativeZoom
            );
            zoomBounds.minZoom = zoomMin;
            zoomBounds.maxZoom = zoomMax;
            zoomBounds.minNativeZoom = minNativeZoom;
            zoomBounds.maxNativeZoom = maxNativeZoom;
          }
        }
      }
    }
    // Static sub-layers: union each MapFeatureLayer (_mapmlvectors) and
    // MapTileLayer (a <map-tile> run) bounds/zoom held in the layer's group.
    const featureLayers = this._layerGroup
      ? this._layerGroup
          .getLayers()
          .getArray()
          .filter(
            (l) => l instanceof MapFeatureLayer || l instanceof MapTileLayer
          )
      : [];
    for (const layer of featureLayers) {
      if (layer.layerBounds) {
        if (!bnds) {
          bnds = bounds(layer.layerBounds.min, layer.layerBounds.max);
        } else {
          bnds.extend(layer.layerBounds);
        }
      }
      if (layer.zoomBounds) {
        if (!zoomBounds) {
          zoomBounds = { ...layer.zoomBounds };
          zoomMax = zoomBounds.maxZoom;
          zoomMin = zoomBounds.minZoom;
          maxNativeZoom = zoomBounds.maxNativeZoom ?? -Infinity;
          minNativeZoom = zoomBounds.minNativeZoom ?? Infinity;
        } else {
          zoomMax = Math.max(zoomMax, layer.zoomBounds.maxZoom);
          zoomMin = Math.min(zoomMin, layer.zoomBounds.minZoom);
          maxNativeZoom = Math.max(
            maxNativeZoom,
            layer.zoomBounds.maxNativeZoom
          );
          minNativeZoom = Math.min(
            minNativeZoom,
            layer.zoomBounds.minNativeZoom
          );
          zoomBounds.minZoom = zoomMin;
          zoomBounds.maxZoom = zoomMax;
          zoomBounds.minNativeZoom = minNativeZoom;
          zoomBounds.maxNativeZoom = maxNativeZoom;
        }
      }
    }
    if (bnds) {
      this.bounds = bnds;
    } else {
      let projectionBounds = M[projection].options.bounds;
      this.bounds = bounds(projectionBounds.min, projectionBounds.max);
    }
    // we could get here and zoomBounds might still not be defined (empty layer)
    if (!zoomBounds) zoomBounds = {};
    if (!zoomBounds.minZoom) {
      zoomBounds.minZoom = 0;
    }
    if (!zoomBounds.maxZoom) {
      zoomBounds.maxZoom = M[projection].options.resolutions.length - 1;
    }
    if (zoomBounds.minNativeZoom === Infinity) {
      zoomBounds.minNativeZoom = zoomBounds.minZoom;
    }
    if (zoomBounds.maxNativeZoom === -Infinity) {
      zoomBounds.maxNativeZoom = zoomBounds.maxZoom;
    }
    this.zoomBounds = zoomBounds;
  }

  // Resolve the layer's projection: its own <map-meta name="projection">, else a
  // unanimous <map-extent units>, else the parent viewer's projection (warning
  // once when nothing declares one). Ported from MapML.js layer.js; remote
  // (<map-layer src>) content is read from the shadow root.
  getProjection() {
    let mapml = contentRoot(this);
    let projection = this.parentElement?.projection ?? this._viewer?.projection;
    if (mapml?.querySelector('map-meta[name=projection][content]')) {
      projection =
        Util._metaContentToObject(
          mapml
            .querySelector('map-meta[name=projection]')
            .getAttribute('content')
        ).content || projection;
    } else if (mapml?.querySelector('map-extent[units]')) {
      const getProjectionFrom = (extents) => {
        let extentProj = extents[0].attributes.units.value;
        let isMatch = true;
        for (let i = 0; i < extents.length; i++) {
          if (extentProj !== extents[i].attributes.units.value) {
            isMatch = false;
          }
        }
        return isMatch ? extentProj : null;
      };
      projection =
        getProjectionFrom(
          Array.from(mapml.querySelectorAll('map-extent[units]'))
        ) || projection;
    } else if (mapml) {
      const message = `A projection was not assigned to the '${this.label}' Layer. \nPlease specify a projection for that layer using a map-meta element. \nSee more here - https://maps4html.org/web-map-doc/docs/elements/meta/`;
      if (!this.loggedMessages.has(message)) {
        console.log(message);
        this.loggedMessages.add(message);
      }
    }
    return projection;
  }
}
