/**
 * `FeatureInteraction` — hover tooltip + click popup for `<map-feature>`s.
 *
 * MapML.js implements feature interactivity on focusable SVG `<g>`/`<path>`
 * DOM produced by its Leaflet `featureRenderer` (see `map-feature._setUpEvents`
 * / `MapLayer._attachSkipButtons`). OpenLayers draws features to a canvas, so
 * there is no per-feature DOM to focus or listen on. This map-level handler is
 * the re-architected analog: it hit-tests features under the pointer and
 *   - shows a hover tooltip carrying the feature caption
 *     (`<map-featurecaption>` or `locale.dfFeatureCaption`), and
 *   - on click, re-dispatches a cancelable `click` event on the owning
 *     `<map-feature>` element (preserving the `addEventListener('click')`
 *     contract) and, if the feature has `<map-properties>`, toggles a popup
 *     rendering that content plus a "zoom to here" link.
 *
 * Both tooltip and popup are `ol/Overlay`s mounted in the map's overlay
 * container. Keyboard/focus navigation of features (the popup skip-buttons and
 * feature index) belongs with the deferred a11y focus-proxy overlay slice.
 */
import Overlay from 'ol/Overlay.js';
import { Util } from '../utils/Util.js';
import { subParts } from '../features/parseGeometry.js';
import { VISITED_COLOR } from '../layers/MapFeatureLayer.js';

// Pixel radius within which a pointer counts as being on a sub-ring.
const SUB_RING_TOLERANCE = 8;

export class FeatureInteraction {
  constructor(viewer) {
    this._viewer = viewer;
    this._map = viewer.map;
    // The <map-feature> whose popup is currently open, or null.
    this._openFeatureEl = null;

    this._tooltipEl = document.createElement('div');
    this._tooltipEl.className = 'mapml-feature-tooltip';
    this._tooltipEl.setAttribute('role', 'tooltip');
    this._tooltipEl.hidden = true;
    this._tooltip = new Overlay({
      element: this._tooltipEl,
      offset: [14, 0],
      positioning: 'center-left',
      stopEvent: false
    });

    // Hover preview of a linked feature's resolved href, mounted in the map
    // viewport bottom-left (ported from MapML.js Path.attachLinkHandler's
    // `.mapml-link-preview` toast).
    this._linkPreviewEl = document.createElement('div');
    this._linkPreviewEl.className = 'mapml-link-preview';
    this._linkPreviewEl.hidden = true;
    this._linkPreviewP = document.createElement('p');
    this._linkPreviewEl.appendChild(this._linkPreviewP);
    this._map.getViewport().appendChild(this._linkPreviewEl);

    this._popupEl = document.createElement('div');
    this._popupEl.className = 'mapml-popup';
    this._popupEl.hidden = true;
    this._popup = new Overlay({
      element: this._popupEl,
      offset: [0, -12],
      positioning: 'bottom-center',
      autoPan: true,
      stopEvent: true
    });

    this._map.addOverlay(this._tooltip);
    this._map.addOverlay(this._popup);

    this._onPointerMove = this._onPointerMove.bind(this);
    this._onSingleClick = this._onSingleClick.bind(this);
    this._onPopupKeyDown = this._onPopupKeyDown.bind(this);
    this._popupEl.addEventListener('keydown', this._onPopupKeyDown);
    this._map.on('pointermove', this._onPointerMove);
    this._map.on('singleclick', this._onSingleClick);
  }

  destroy() {
    this._map.un('pointermove', this._onPointerMove);
    this._map.un('singleclick', this._onSingleClick);
    this._map.removeOverlay(this._tooltip);
    this._map.removeOverlay(this._popup);
    this._linkPreviewEl.remove();
    this._openFeatureEl = null;
  }

  // The topmost interactive feature under a pixel, or null. As in MapML.js
  // (geometry.js and path.js add `leaflet-interactive` only then), a feature
  // is interactive when it has <map-properties> or a link, or the pixel is on
  // one of its linked sub-parts; the pointer goes through any other feature
  // to what is beneath it.
  _featureAtPixel(pixel) {
    return this._map.forEachFeatureAtPixel(
      pixel,
      (feature) =>
        feature._featureEl && this._isInteractiveAt(feature, pixel)
          ? feature
          : null,
      { hitTolerance: 4 }
    );
  }

  _isInteractiveAt(feature, pixel) {
    return Boolean(
      feature._featureLink ||
        feature._featureEl.querySelector('map-properties') ||
        this._subRingAt(feature, pixel)
    );
  }

  _featureCaption(featureEl) {
    // of several, the one in the map's language (MapML.js Util.featureCaption)
    const caption = Util.featureCaption(featureEl, this._viewer);
    return caption
      ? caption.textContent
      : this._viewer.locale.dfFeatureCaption;
  }

  // The linked sub-part (a `<map-a>` inside `<map-coordinates>`, or a
  // `<map-a>`-wrapped geometry collection member) under a pixel, or null.
  // MapML.js draws each as its own SVG path and attaches the link handler to
  // it; OL hit-tests whole features, so the sub-part under the pointer is
  // resolved geometrically here.
  _subRingAt(feature, pixel) {
    const segments = subParts(feature);
    if (!segments.length) return null;
    const coordinate = this._map.getCoordinateFromPixel(pixel);
    const resolution = this._map.getView().getResolution();
    if (!coordinate || !resolution) return null;
    const tolerance = SUB_RING_TOLERANCE * resolution;
    let hit = null;
    let best = Infinity;
    for (const seg of segments) {
      if (!seg.link) continue;
      const [x, y] = seg.geometry.getClosestPoint(coordinate);
      const dist = Math.hypot(x - coordinate[0], y - coordinate[1]);
      if (dist <= tolerance && dist < best) {
        best = dist;
        hit = seg;
      }
    }
    return hit;
  }

  _onPointerMove(e) {
    if (e.dragging) return;
    // A pointer over a popup or a control is not over the features beneath
    // it, though OL relays its moves (it only stops presses there).
    const overOverlay = this._map
      .getOverlayContainerStopEvent()
      .contains(e.originalEvent.target);
    const feature = overOverlay ? null : this._featureAtPixel(e.pixel);
    // The pointer cursor, over the viewport's grab cursor (see the viewer's
    // .mapml-interactive rule; Leaflet's .leaflet-interactive).
    this._map.getViewport().classList.toggle('mapml-interactive', !!feature);
    if (feature) {
      // A sub-ring link sits on top of the feature's own link, as its path
      // does upstream.
      const link =
        this._subRingAt(feature, e.pixel)?.link ?? feature._featureLink;
      if (link) {
        // A linked feature shows the resolved href toast instead of a caption
        // tooltip (matches MapML.js, which binds no tooltip on link features).
        this._tooltipEl.hidden = true;
        this._tooltip.setPosition(undefined);
        this.showLinkPreview(link);
      } else {
        this.hideLinkPreview();
        this._tooltipEl.textContent = this._featureCaption(feature._featureEl);
        this._tooltipEl.hidden = false;
        this._tooltip.setPosition(e.coordinate);
      }
    } else {
      this._tooltipEl.hidden = true;
      this._tooltip.setPosition(undefined);
      this.hideLinkPreview();
    }
  }

  // Keyboard focus on a feature shows its caption at `coordinate`, as
  // MapML.js geometry.js `_handleFocus` opens the feature's Leaflet tooltip
  // when a key that moved focus onto it is released.
  showTooltip(featureEl, coordinate) {
    this._tooltipEl.textContent = this._featureCaption(featureEl);
    this._tooltipEl.hidden = false;
    this._tooltip.setPosition(coordinate);
  }

  hideTooltip() {
    this._tooltipEl.hidden = true;
    this._tooltip.setPosition(undefined);
  }

  // Resolve a link href against the document base and show it in the preview
  // toast (a plain <a>.href resolves relative/#hash URLs like MapML.js).
  showLinkPreview(link) {
    const resolver = document.createElement('a');
    resolver.href = link.url;
    this._linkPreviewP.textContent = resolver.href;
    this._linkPreviewEl.hidden = false;
  }

  hideLinkPreview() {
    this._linkPreviewEl.hidden = true;
  }

  _onSingleClick(e) {
    const feature = this._featureAtPixel(e.pixel);
    if (!feature) {
      // Clicking the map background closes any open popup (Leaflet's
      // closePopupOnClick default).
      this.closePopup();
      return;
    }
    const featureEl = feature._featureEl;
    // Preserve the element-level API: a cancelable `click` on the
    // <map-feature>. User handlers may preventDefault() to suppress the popup,
    // or call originalEvent.stopPropagation() as with MapML.js (where that
    // keeps the DOM click from reaching Leaflet's popup handling).
    const clickEv = new PointerEvent('click', { cancelable: true });
    clickEv.originalEvent = e.originalEvent;
    featureEl.dispatchEvent(clickEv);
    if (clickEv.defaultPrevented) return;
    // A linked feature (or sub-ring) traverses instead of opening a popup
    // (MapML.js gives link features role=link + attachLinkHandler, not the
    // popup path).
    const segment = this._subRingAt(feature, e.pixel);
    if (segment || feature._featureLink) {
      this.activateLink(feature, segment);
      return;
    }
    if (!featureEl.querySelector('map-properties')) return;
    if (clickEv.originalEvent?.cancelBubble) return;
    if (this._openFeatureEl === featureEl) {
      this.closePopup();
    } else {
      this.openPopup(featureEl, e.coordinate);
    }
  }

  // Mark the link visited (recolour the feature) and dispatch the traversal.
  // `segment` is the linked sub-ring that was activated, if any.
  activateLink(feature, segment = null) {
    const link = segment ? segment.link : feature._featureLink;
    if (!link) return;
    const featureEl = feature._featureEl;
    link.visited = true;
    if (segment) {
      this._markSubRingVisited(feature, segment);
    } else {
      // the feature's style probe takes the visited colour (MapML.js path.js)
      const layer = featureEl?._featureLayer;
      if (layer?._applyStyle) {
        layer._applyStyle(feature);
        layer.changed();
      }
    }
    Util._handleLink(link, this._viewer, featureEl.getLayerEl());
  }

  // MapML.js marks a visited sub-ring with stroke="#6c00a2" + class
  // map-a-visited on its SVG path; the style probe IS that path here, so the
  // same mutation re-resolves through the real cascade.
  _markSubRingVisited(feature, segment) {
    const layer = feature._featureEl?._featureLayer;
    if (!layer?._ensureProbe) return;
    layer._ensureProbe(feature);
    if (!segment._probe) return;
    segment._probe.setAttribute('stroke', VISITED_COLOR);
    segment._probe.classList.add('map-a-visited');
    layer._applyStyle(feature);
    layer.changed();
  }

  isPopupOpenFor(featureEl) {
    return this._openFeatureEl === featureEl;
  }

  // Close the popup of a feature of `layerEl`, which is being unchecked or
  // removed: Leaflet closes the popup of a layer it removes from the map.
  closePopupIn(layerEl) {
    const featureEl = this._openFeatureEl;
    if (featureEl && featureEl.getLayerEl?.() === layerEl) this.closePopup();
  }

  // Keys that leave an open popup (MapML.js MapLayer.js `focusFeature`):
  // Escape, Enter on the close button, Tab from the close button (the last
  // stop), and Shift+Tab from the content or its first link (the first
  // stops) close it and return focus to the source feature, where the tooltip
  // reappears. For a query popup, or while the feature index overlay is on,
  // MapML.js binds `focusMap` instead: focus goes to the map, and Tab from
  // the close button only closes the popup.
  _onPopupKeyDown(e) {
    const target = e.composedPath()[0];
    const onClose = target.classList?.contains('mapml-popup-close-button');
    const atStart =
      target.classList?.contains('mapml-popup-content') ||
      target === this._popupEl.querySelector('.mapml-popup-content a');
    const toMap = this._viewer.featureIndex || this._queryPopup;
    const leave =
      e.key === 'Escape' ||
      (onClose && e.key === 'Enter') ||
      (onClose && e.key === 'Tab' && !e.shiftKey && !toMap) ||
      (atStart && e.key === 'Tab' && e.shiftKey);
    if (!leave) {
      if (onClose && e.key === 'Tab' && !e.shiftKey) this.closePopup();
      return;
    }
    e.preventDefault();
    e.stopPropagation();
    const featureEl = this._openFeatureEl;
    this.closePopup();
    if (toMap) {
      this._viewer.focus();
      return;
    }
    if (!featureEl) return;
    if (!this._viewer._featureIndex?.focusFeature(featureEl)) {
      this._viewer.focus();
    }
  }

  // The view-projection centre of a feature's geometry (PCRS == view CRS).
  _featureCoordinate(featureEl) {
    const geometry = featureEl._olFeature?.getGeometry();
    if (!geometry) return null;
    const [minX, minY, maxX, maxY] = geometry.getExtent();
    return [(minX + maxX) / 2, (minY + maxY) / 2];
  }

  openPopup(featureEl, coordinate, options = {}) {
    const { sandbox = false, paginate = null } = options;
    const properties = featureEl.querySelector('map-properties');
    if (!properties) return;
    const coord = coordinate ?? this._featureCoordinate(featureEl);
    if (!coord) return;

    const locale = this._viewer.locale;
    this._popupEl.replaceChildren();
    this._popupEl.setAttribute('role', 'dialog');

    const closeButton = document.createElement('button');
    closeButton.type = 'button';
    closeButton.className = 'mapml-popup-close-button';
    closeButton.setAttribute('aria-label', locale.btnClosePopup);
    closeButton.innerHTML = "<span aria-hidden='true'>&#215;</span>";
    closeButton.addEventListener('click', () => this.closePopup());

    const content = document.createElement('div');
    content.className = 'mapml-popup-content';
    content.setAttribute('tabindex', '-1');
    content.setAttribute('role', 'document');
    if (sandbox) {
      // Query responses are remote/untrusted: isolate their markup in a
      // sandboxed iframe (mirrors MapML.js's query popup), rather than
      // injecting it into the viewer's own DOM.
      const iframe = document.createElement('iframe');
      iframe.style = 'border: none';
      iframe.setAttribute('sandbox', 'allow-same-origin allow-forms');
      // its properties are kept in a <template> (QueryHandler)
      const template = properties.querySelector(':scope > template');
      iframe.srcdoc = (template ?? properties).innerHTML;
      content.appendChild(iframe);
    } else {
      content.insertAdjacentHTML('afterbegin', properties.innerHTML);
    }

    // As MapML.js, the link calls the feature's zoomTo() and focuses the
    // map. A templated layer re-fetches when the popup pans the map into
    // view, replacing the feature, so the destination is taken now, as
    // MapML.js writes it into the link's href, for a feature gone by then.
    const target = featureEl.zoomToTarget?.();
    const zoomLink = document.createElement('a');
    zoomLink.href = '#';
    zoomLink.className = 'mapml-zoom-link';
    zoomLink.textContent = locale.popupZoom;
    zoomLink.addEventListener('click', (ev) => {
      ev.preventDefault();
      if (featureEl.isConnected) {
        featureEl.zoomTo();
      } else if (target) {
        const view = this._map.getView();
        view.setCenter(target.center);
        view.setZoom(target.zoom);
        this._viewer._updateMapCenter();
      }
      this.closePopup();
      this._viewer.focus();
    });

    // the close button is the last stop, as in MapML.js (it is placed by CSS)
    this._popupEl.append(content, zoomLink);
    this._popupEl.append(this._buildSkipButtons(featureEl, locale, paginate));
    this._popupEl.append(closeButton);
    this._popupEl.hidden = false;
    this._popup.setPosition(coord);
    this._openFeatureEl = featureEl;
    this._queryPopup = sandbox;
    this._viewer.dispatchEvent(new CustomEvent('mapml:contentpopupopen'));
    content.focus();
  }

  // The keyboard skip-button nav bar appended to every feature popup. Ported
  // from MapML.js `MapLayer._attachSkipButtons`: focus-map | prev | count |
  // next | focus-controls. Feature-to-feature navigation and the map/control
  // focus jumps are delegated to the map-level `FeatureIndex`.
  _buildSkipButtons(featureEl, locale, paginate = null) {
    const index = this._viewer._featureIndex;
    const nav = document.createElement('nav');
    nav.className = 'mapml-focus-buttons';

    const button = (glyph, title, onClick) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'mapml-popup-button';
      btn.title = title;
      btn.innerHTML = `<span aria-hidden='true'>${glyph}</span>`;
      btn.addEventListener('click', (ev) => {
        ev.stopPropagation();
        onClick();
      });
      return btn;
    };

    // Inline/static feature popups represent a single feature: "1/1". Query
    // result popups pass `paginate` to cycle through the fetched feature set;
    // their prev/next re-open the popup on the neighbouring feature. Mirrors
    // MapML.js `_attachSkipButtons` / `showPaginationFeature`.
    const count = document.createElement('p');
    count.className = 'mapml-feature-count';
    count.textContent = paginate
      ? `${paginate.index + 1}/${paginate.total}`
      : '1/1';

    const onPrev = paginate
      ? () => {
          paginate.onNavigate(-1);
          this._refocusButton(locale.kbdPrevFeature);
        }
      : () => index?.previousFeature(featureEl);
    const onNext = paginate
      ? () => {
          paginate.onNavigate(1);
          this._refocusButton(locale.kbdNextFeature);
        }
      : () => index?.nextFeature(featureEl);

    nav.append(
      button('|&#10094;', locale.kbdFocusMap, () => index?.focusMap()),
      button('&#10094;', locale.kbdPrevFeature, onPrev),
      count,
      button('&#10095;', locale.kbdNextFeature, onNext),
      button('&#10095;|', locale.kbdFocusControls, () =>
        index?.focusControls()
      )
    );

    const divider = document.createElement('hr');
    divider.className = 'mapml-popup-divider';
    const wrapper = document.createDocumentFragment();
    wrapper.append(divider, nav);
    return wrapper;
  }

  // A query popup is rebuilt for each result it pages to; MapML.js updates
  // its popup in place, so focus stays on the button that paged.
  _refocusButton(title) {
    for (const button of this._popupEl.querySelectorAll(
      '.mapml-popup-button'
    )) {
      if (button.title === title) {
        button.focus();
        return;
      }
    }
  }

  closePopup() {
    if (!this._openFeatureEl) return;
    this._popupEl.hidden = true;
    this._popup.setPosition(undefined);
    this._openFeatureEl = null;
    this._viewer.dispatchEvent(new CustomEvent('mapml:contentpopupclose'));
  }
}
