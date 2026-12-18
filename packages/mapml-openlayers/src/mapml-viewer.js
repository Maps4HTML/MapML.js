/**
 * `<mapml-viewer>` — root MapML map container.
 *
 * Phase 1: creates a native OpenLayers `Map` + `View` in the projection named
 * by the `projection` attribute, using the resolutions/extent derived from the
 * `M[projection]` tables (see mapml/geo/crs/olcrs.js). Method names mirror
 * MapML.js's viewer (`_initShadowRoot`, `_createMap`) to keep the two ports
 * diffable; the Leaflet `L.map(...)` call becomes an `ol/Map` + `View`.
 *
 * Controls, history, layer wiring and map-caption/locale handling are ported
 * in later phases.
 */
import Map from 'ol/Map.js';
import View from 'ol/View.js';
import Zoom from 'ol/control/Zoom.js';
import { defaults as defaultInteractions } from 'ol/interaction/defaults.js';
import MouseWheelZoom from 'ol/interaction/MouseWheelZoom.js';
import { transform } from 'ol/proj.js';
import olCss from 'ol/ol.css?inline';

import './mapml/GlobalM.js';
import { getProjection, getTileGrid } from './mapml/geo/crs/olcrs.js';
import Proj from './mapml/geo/crs/Proj.js';
import { toBounds as bounds } from './mapml/geometry/Bounds.js';
import { toLatLngBounds as latLngBounds } from './mapml/geo/LatLngBounds.js';
import { LayerControl } from './mapml/control/LayerControl.js';
import { layerControlCss } from './mapml/control/layerControl.css.js';
import { AttributionControl } from './mapml/control/AttributionControl.js';
import { attributionControlCss } from './mapml/control/attributionControl.css.js';
import { ReloadButton } from './mapml/control/ReloadButton.js';
import { reloadButtonCss } from './mapml/control/reloadButton.css.js';
import { FullscreenButton } from './mapml/control/FullscreenButton.js';
import { fullscreenButtonCss } from './mapml/control/fullscreenButton.css.js';
import { ScaleBar } from './mapml/control/ScaleBar.js';
import { scaleBarCss } from './mapml/control/scaleBar.css.js';
import { zoomControlCss } from './mapml/control/zoomControl.css.js';
import { MapHistory } from './mapml/handlers/MapHistory.js';
import { MapKeyboard } from './mapml/handlers/MapKeyboard.js';
import { AnnounceMovement } from './mapml/handlers/AnnounceMovement.js';
import { announceMovementCss } from './mapml/handlers/announceMovement.css.js';
import { ContextMenu } from './mapml/handlers/ContextMenu.js';
import { contextMenuCss } from './mapml/handlers/contextMenu.css.js';
import { FeatureInteraction } from './mapml/handlers/FeatureInteraction.js';
import { FeatureIndex } from './mapml/handlers/FeatureIndex.js';
import { QueryHandler } from './mapml/handlers/QueryHandler.js';
import { featureInteractionCss } from './mapml/handlers/featureInteraction.css.js';
import {
  FeatureIndexOverlay,
  featureIndexPreference
} from './mapml/layers/FeatureIndexOverlay.js';
import { featureIndexOverlayCss } from './mapml/layers/featureIndexOverlay.css.js';
import { Crosshair } from './mapml/layers/Crosshair.js';
import { crosshairCss } from './mapml/layers/crosshair.css.js';
import { DebugOverlay } from './mapml/layers/DebugOverlay.js';
import { debugOverlayCss } from './mapml/layers/debugOverlay.css.js';
import { FeatureIndexControl } from './mapml/control/FeatureIndexControl.js';
import { featureIndexControlCss } from './mapml/control/featureIndexControl.css.js';
import { SearchButton } from './mapml/control/SearchButton.js';
import { searchControlCss } from './mapml/control/searchControl.css.js';
import { GeolocationButton } from './mapml/control/GeolocationButton.js';
import { geolocationButtonCss } from './mapml/control/geolocationButton.css.js';
import { StaticButton } from './mapml/control/StaticButton.js';
import { staticControlCss } from './mapml/control/staticControl.css.js';
import { DOMTokenList } from './mapml/utils/DOMTokenList.js';
import { Util } from './mapml/utils/Util.js';
import { matchMedia } from './mapml/elementSupport/viewers/matchMedia.js';

const DEFAULT_PROJECTION = 'OSMTILE';

// Logical tab order of the map's controls, matching Leaflet/MapML.js, whose
// control-position corners sit in the DOM as top-left, top-right, bottom-left,
// bottom-right. OpenLayers instead renders every control into one container in
// add-order, so `_orderControls()` restores this spatial order. The full tab
// order is: viewer host (focus ring) -> features (one stop, arrow-navigated)
// -> these corners in order.
//
// Preserve this as controls are added: tag each control element with
// `dataset.mapmlCorner` (which corner) and `dataset.mapmlOrder` (rank within
// the corner; lower is earlier). Each corner has a fixed ANCHOR control
// (mapmlOrder 0) that must always lead it, so screen-reader users hear a stable
// first control per corner regardless of install order:
//   top-left    : Zoom (then Reload, Fullscreen)
//   top-right   : Layer control
//   bottom-left : Scale bar
//   bottom-right: Attribution
const CONTROL_CORNER_ORDER = [
  'top-left',
  'top-right',
  'bottom-left',
  'bottom-right'
];

// The zoom level in `resolutions` whose scale is nearest `target`. Scale is
// multiplicative, so nearness is a ratio rather than a difference. Tables are
// not necessarily dyadic: CBMTILE's levels were chosen from the scales of the
// available source map data and step by about 1.7. Both are in metres per
// pixel (see metresPerUnit), or a geographic CRS's degrees would be compared
// with another's metres.
function nearestZoomTo(resolutions, target) {
  let best = 0;
  for (let i = 1; i < resolutions.length; i++) {
    const closer =
      Math.abs(Math.log(resolutions[i] / target)) <
      Math.abs(Math.log(resolutions[best] / target));
    if (closer) best = i;
  }
  return best;
}

// Metres in one unit of `projection` (an ol/proj Projection). A degree counts
// as 2π·6378137/360 m, as for OpenLayers' EPSG:4326, whatever radius a custom
// geographic CRS was registered with.
function metresPerUnit(projection) {
  if (projection.getUnits() === 'degrees') return (2 * Math.PI * 6378137) / 360;
  return projection.getMetersPerUnit() ?? 1;
}

// The viewer core is a class-factory mixin so it can be shared verbatim
// between the autonomous `<mapml-viewer>` (extends HTMLElement) and the
// customized built-in `<map is="web-map">` (extends HTMLMapElement). MapML.js
// keeps these as two duplicated files; the OpenLayers port shares one core and
// overrides only the handful of seams that differ (shadow-root host, size
// style, `layers`/`areas`). See src/web-map.js.
export const MapmlViewerMixin = (Base) =>
  class extends Base {
    static get observedAttributes() {
      return [
        'lat',
        'lon',
        'zoom',
        'projection',
        'width',
        'height',
        'controls',
        'controlslist',
        'featureindex',
        'static'
      ];
    }

    constructor() {
      super();
      // The original authored markup, captured before children mutate it, shown
      // by the context menu's "View Source". Ported from MapML.js mapml-viewer.js.
      this._source = this.outerHTML;
      // Resolved once _createMap() has run, so children (which upgrade before
      // the parent's connectedCallback) can await the map before adding layers.
      this._ready = new Promise((resolve) => {
        this._resolveReady = resolve;
      });
    }

    get map() {
      return this._map;
    }

    // The ShadowRoot hosting the map chrome. For `<mapml-viewer>` this is the
    // element's own shadow root; for `<map is="web-map">` (which can't host a
    // shadow root) it's the shadow root on the `.mapml-web-map` child. Code that
    // needs the map's shadow root must read this, not `.shadowRoot`.
    get renderRoot() {
      return this._renderRoot || this.shadowRoot;
    }

    // UI strings for the viewer chrome (layer control, context menu, etc.),
    // resolved from the element's `:lang()` by _setLocale(). Falls back to the
    // browser-picked default before connection.
    get locale() {
      return this._locale || window.M.options.locale;
    }

    _setLocale() {
      if (this.closest(':lang(fr)') === this) {
        this._locale = window.M.options.localeFr;
      } else if (this.closest(':lang(en)') === this) {
        this._locale = window.M.options.localeEn;
      } else {
        // "browser" locale
        this._locale = window.M.options.locale;
      }
    }

    // The direct-child <map-layer> elements, in DOM order.
    get layers() {
      return Array.from(this.querySelectorAll(':scope > map-layer'));
    }

    // The current view envelope (pcrs/gcrs/tcrs/tilematrix corners + zoom
    // min/max), ported from MapML.js mapml-viewer.js `get extent`. In OpenLayers
    // the projected view extent IS the PCRS (unlike Leaflet, which converts pixel
    // bounds via `pixelToPCRSBounds`), so read it straight off the view and feed
    // it to `Util._convertAndFormatPCRS`.
    get extent() {
      const view = this._map?.getView();
      const size = this._map?.getSize();
      if (!view || !size) return null;
      const viewExtent = view.calculateExtent(size);
      const pcrsBounds = bounds(
        [viewExtent[0], viewExtent[1]],
        [viewExtent[2], viewExtent[3]]
      );
      const formattedExtent = Util._convertAndFormatPCRS(
        pcrsBounds,
        window.M[this.projection],
        this.projection
      );
      // Widen to the min/max zoom across the current layers, falling back to the
      // view's own limits when no layer advertises an extent.
      let minZoom = Infinity,
        maxZoom = -Infinity;
      for (const layer of this.layers) {
        const layerExtent = layer.extent;
        if (layerExtent) {
          if (layerExtent.zoom.minZoom < minZoom)
            minZoom = layerExtent.zoom.minZoom;
          if (layerExtent.zoom.maxZoom > maxZoom)
            maxZoom = layerExtent.zoom.maxZoom;
        }
      }
      formattedExtent.zoom = {
        minZoom: minZoom !== Infinity ? minZoom : view.getMinZoom(),
        maxZoom: maxZoom !== -Infinity ? maxZoom : view.getMaxZoom()
      };
      return formattedExtent;
    }

    whenReady() {
      return this._ready;
    }

    // Viewer-level `matchMedia(query)` API (ported from MapML.js mapml-viewer.js).
    // Returns a live MediaQueryList-shaped matcher that understands the
    // map-scoped media features (`map-projection`, `map-zoom`, `map-*-easting` /
    // `map-*-northing`) in addition to the standard `window.matchMedia` ones.
    matchMedia(query) {
      return matchMedia.call(this, query);
    }

    // Ported from MapML.js mapml-viewer.js: resolves once every child <map-layer>
    // has settled (used by tests/authors before reading layer/feature state).
    whenLayersReady() {
      const layersReady = [];
      for (const layer of this.layers) {
        if (layer.whenReady) {
          layersReady.push(layer.whenReady());
        }
      }
      return Promise.allSettled(layersReady);
    }

    // The body of MapML.js's `setMapMinAndMaxZoom`: max first, then min, from
    // the layers' combined zoom range (`extent.zoom`, which keeps the view's
    // current limits when no layer has an extent). OL's View re-applies its
    // resolution constraint, so a view outside the new range is brought into
    // it, as Leaflet's setMaxZoom/setMinZoom do.
    _setMinAndMaxZoomFromLayers() {
      const view = this._map?.getView();
      const extent = this.extent;
      if (!view || !extent) return;
      view.setMaxZoom(extent.zoom.maxZoom);
      view.setMinZoom(extent.zoom.minZoom);
      this._updateZoomButtons();
    }

    // Ported from MapML.js mapml-viewer.js: resolves once the named projection is
    // registered on the global `M` (polls, since a custom projection may be
    // defined asynchronously via defineCustomProjection). Rejects after 5s.
    whenProjectionDefined(projection) {
      return new Promise((resolve, reject) => {
        let interval, failureTimer;
        if (window.M[projection]) {
          resolve();
        } else {
          interval = setInterval(testForProjection, 200, projection);
          failureTimer = setTimeout(projectionNotDefined, 5000);
        }
        function testForProjection(p) {
          if (window.M[p]) {
            clearInterval(interval);
            clearTimeout(failureTimer);
            resolve();
          }
        }
        function projectionNotDefined() {
          clearInterval(interval);
          clearTimeout(failureTimer);
          reject('Timeout reached waiting for projection to be defined');
        }
      });
    }

    // Ported from MapML.js mapml-viewer.js defineCustomProjection: registers a
    // named TCRS from a JSON template. Builds `M[name]` with the same crs.* table
    // shape as the built-ins (see GlobalM.js), then bridges it into ol/proj +
    // ol/tilegrid (getProjection/getTileGrid) so the OL map can render in it.
    defineCustomProjection(jsonTemplate) {
      const M = window.M;
      const t = JSON.parse(jsonTemplate);
      if (
        t === undefined ||
        !t.proj4string ||
        !t.projection ||
        !t.resolutions ||
        !t.origin ||
        !t.bounds
      )
        throw new Error('Incomplete TCRS Definition');
      if (t.projection.indexOf(':') >= 0)
        throw new Error('":" is not permitted in projection name');
      if (M[t.projection.toUpperCase()]) return t.projection.toUpperCase();
      const tileSize = [256, 512, 1024, 2048, 4096].includes(t.tilesize)
        ? t.tilesize
        : M.TILE_SIZE;

      M[t.projection] = new Proj.CRS(t.projection, t.proj4string, {
        origin: t.origin,
        resolutions: t.resolutions,
        bounds: bounds(t.bounds),
        crs: {
          tcrs: {
            horizontal: {
              name: 'x',
              min: 0,
              max: (zoom) =>
                Math.round(
                  M[t.projection].options.bounds.getSize().x /
                    M[t.projection].options.resolutions[zoom]
                )
            },
            vertical: {
              name: 'y',
              min: 0,
              max: (zoom) =>
                Math.round(
                  M[t.projection].options.bounds.getSize().y /
                    M[t.projection].options.resolutions[zoom]
                )
            },
            bounds: (zoom) =>
              bounds(
                [
                  M[t.projection].options.crs.tcrs.horizontal.min,
                  M[t.projection].options.crs.tcrs.vertical.min
                ],
                [
                  M[t.projection].options.crs.tcrs.horizontal.max(zoom),
                  M[t.projection].options.crs.tcrs.vertical.max(zoom)
                ]
              )
          },
          pcrs: {
            horizontal: {
              name: 'easting',
              get min() {
                return M[t.projection].options.bounds.min.x;
              },
              get max() {
                return M[t.projection].options.bounds.max.x;
              }
            },
            vertical: {
              name: 'northing',
              get min() {
                return M[t.projection].options.bounds.min.y;
              },
              get max() {
                return M[t.projection].options.bounds.max.y;
              }
            },
            get bounds() {
              return M[t.projection].options.bounds;
            }
          },
          gcrs: {
            horizontal: {
              name: 'longitude',
              // Robustness deviation from MapML.js: derive the gcrs domain from
              // the projection's OWN pcrs bounds, not the Web Mercator world
              // extent (M.OSMTILE.options.bounds). Unprojecting the full mercator
              // extent is NaN for any limited-domain custom projection (e.g. BNG),
              // which collapses this range and corrupts gcrs->pcrs feature math.
              get min() {
                return M[t.projection].unproject(
                  M[t.projection].options.bounds.min
                ).lng;
              },
              get max() {
                return M[t.projection].unproject(
                  M[t.projection].options.bounds.max
                ).lng;
              }
            },
            vertical: {
              name: 'latitude',
              get min() {
                return M[t.projection].unproject(
                  M[t.projection].options.bounds.min
                ).lat;
              },
              get max() {
                return M[t.projection].unproject(
                  M[t.projection].options.bounds.max
                ).lat;
              }
            },
            get bounds() {
              return latLngBounds(
                [
                  M[t.projection].options.crs.gcrs.vertical.min,
                  M[t.projection].options.crs.gcrs.horizontal.min
                ],
                [
                  M[t.projection].options.crs.gcrs.vertical.max,
                  M[t.projection].options.crs.gcrs.horizontal.max
                ]
              );
            }
          },
          map: {
            horizontal: {
              name: 'i',
              min: 0,
              max: (map) => map.getSize().x
            },
            vertical: {
              name: 'j',
              min: 0,
              max: (map) => map.getSize().y
            },
            bounds: (map) => bounds([0, 0], map.getSize())
          },
          tile: {
            horizontal: {
              name: 'i',
              min: 0,
              max: tileSize
            },
            vertical: {
              name: 'j',
              min: 0,
              max: tileSize
            },
            get bounds() {
              return bounds(
                [
                  M[t.projection].options.crs.tile.horizontal.min,
                  M[t.projection].options.crs.tile.vertical.min
                ],
                [
                  M[t.projection].options.crs.tile.horizontal.max,
                  M[t.projection].options.crs.tile.vertical.max
                ]
              );
            }
          },
          tilematrix: {
            horizontal: {
              name: 'column',
              min: 0,
              max: (zoom) =>
                Math.round(
                  M[t.projection].options.crs.tcrs.horizontal.max(zoom) /
                    M[t.projection].options.crs.tile.bounds.getSize().x
                )
            },
            vertical: {
              name: 'row',
              min: 0,
              max: (zoom) =>
                Math.round(
                  M[t.projection].options.crs.tcrs.vertical.max(zoom) /
                    M[t.projection].options.crs.tile.bounds.getSize().y
                )
            },
            bounds: (zoom) =>
              bounds(
                [
                  M[t.projection].options.crs.tilematrix.horizontal.min,
                  M[t.projection].options.crs.tilematrix.vertical.min
                ],
                [
                  M[t.projection].options.crs.tilematrix.horizontal.max(zoom),
                  M[t.projection].options.crs.tilematrix.vertical.max(zoom)
                ]
              )
          }
        }
      });
      M[t.projection.toUpperCase()] = M[t.projection]; // adds the projection uppercase to global M
      // OL-specific: bridge the new CRS into ol/proj + ol/tilegrid so the map can
      // render in it (proj4 re-register happens inside getProjection).
      getProjection(M[t.projection]);
      getTileGrid(M[t.projection]);
      return t.projection;
    }

    get projection() {
      return this.getAttribute('projection') || DEFAULT_PROJECTION;
    }
    // Ported from MapML.js mapml-viewer.js: only reflect the attribute once the
    // named projection is defined (a custom projection may be registered
    // asynchronously via defineCustomProjection).
    set projection(val) {
      if (val) {
        this.whenProjectionDefined(val)
          .then(() => {
            this.setAttribute('projection', val);
          })
          .catch(() => {
            throw new Error('Undefined projection: ' + val);
          });
      }
    }
    get lat() {
      return +(this.getAttribute('lat') || 0);
    }
    // Ported from MapML.js: 0 is falsy on purpose (don't reflect a bare 0).
    set lat(val) {
      if (val) {
        this.setAttribute('lat', val);
      }
    }
    get lon() {
      return +(this.getAttribute('lon') || 0);
    }
    set lon(val) {
      if (val) {
        this.setAttribute('lon', val);
      }
    }
    get zoom() {
      return +(this.getAttribute('zoom') || 0);
    }
    set zoom(val) {
      const parsedVal = parseInt(val, 10);
      if (!isNaN(parsedVal) && parsedVal >= 0 && parsedVal <= 25) {
        this.setAttribute('zoom', parsedVal);
      }
    }

    // Width/height mirror the `<img>`-style presentation attributes (ported from
    // MapML.js mapml-viewer.js): the getter reads the computed pixel size, the
    // setter reflects to the attribute (which resizes via attributeChangedCallback).
    get width() {
      return parseInt(window.getComputedStyle(this).width, 10);
    }
    set width(val) {
      this.setAttribute('width', val);
    }
    get height() {
      return parseInt(window.getComputedStyle(this).height, 10);
    }
    set height(val) {
      this.setAttribute('height', val);
    }

    connectedCallback() {
      if (this._map || Util.isFallbackMap(this)) {
        return;
      }
      // A custom projection may be registered (defineCustomProjection) after the
      // element upgrades but before the map is built, so gate map creation on the
      // projection being defined (ported from MapML.js connectedCallback). When
      // the projection is already defined (every built-in: OSMTILE/CBMTILE/…),
      // connect synchronously so existing timing is unchanged.
      if (window.M[this.projection]) {
        this._connect();
      } else {
        this.whenProjectionDefined(this.projection)
          .then(() => this._connect())
          .catch(() => {
            throw new Error('Undefined projection: ' + this.projection);
          });
      }
    }

    _connect() {
      if (this._map) {
        return;
      }
      // Focusable so keyboard shortcuts (context menu, history) reach the viewer.
      if (!this.hasAttribute('tabindex')) {
        this.setAttribute('tabindex', '0');
        // Not the author's: Copy Map leaves it out.
        this._addedTabindex = true;
      }
      // Expose the map as an ARIA application (mirrors MapML.js); its accessible
      // name comes from <map-caption> via map-caption.js.
      this.setAttribute('role', 'application');
      this._setLocale();
      this._initShadowRoot();
      // Apply the `<img>`-style width/height attributes over the default object
      // size BEFORE the map exists, so _createControls() measures the real map
      // height for its vertical-space budget. Ported from MapML.js
      // mapml-viewer.js connectedCallback, which also sizes before _createMap.
      if (this.hasAttribute('width')) {
        this._changeWidth(this.getAttribute('width'));
      }
      if (this.hasAttribute('height')) {
        this._changeHeight(this.getAttribute('height'));
      }
      this._createMap();
      this._setUpEvents();
      // Honour the initial `static` attribute now that the map + controls exist
      // (ported from MapML.js mapml-viewer.js connectedCallback's trailing
      // _toggleStatic()).
      this._toggleStatic();
      this._observeMapCaption();
      this._resolveReady(this._map);
    }

    // Ported from MapML.js mapml-viewer.js connectedCallback: once the first
    // <map-caption> has named the map (map-caption.js), the name goes when
    // that caption is no longer the first, e.g. removed. An author's
    // aria-label is left alone. MapML.js runs this from a promise
    // continuation, after the captions' own setTimeout(0) are queued; the
    // microtask keeps that order, since _connect can run synchronously
    // before <map-caption> is defined.
    _observeMapCaption() {
      let mapcaption = this.querySelector('map-caption');
      if (mapcaption === null) {
        return;
      }
      Promise.resolve().then(() =>
        setTimeout(() => {
          if (!this._map) {
            return;
          }
          let ariaupdate = this.getAttribute('aria-label');
          if (ariaupdate === mapcaption.innerHTML) {
            this.mapCaptionObserver = new MutationObserver(() => {
              let mapcaptionupdate = this.querySelector('map-caption');
              if (mapcaptionupdate !== mapcaption) {
                this.removeAttribute('aria-label');
              }
            });
            this.mapCaptionObserver.observe(this, { childList: true });
          }
        }, 0)
      );
    }

    disconnectedCallback() {
      if (this._map) {
        this._removeEvents();
        document.removeEventListener(
          'fullscreenchange',
          this._onFullscreenChange
        );
        this._contextMenu?.destroy();
        this._contextMenu = null;
        this._deleteControls();
        this._crosshair?.destroy();
        this._crosshair = null;
        this._featureIndexOverlay?.destroy();
        this._featureIndexOverlay = null;
        this._featureIndex?.destroy();
        this._featureIndex = null;
        this._featureInteraction?.destroy();
        this._featureInteraction = null;
        this._queryHandler?.destroy();
        this._queryHandler = null;
        this._announceMovement?.disable();
        this._announceMovement = null;
        this._debug?.disable();
        this._debug = null;
        this._history?.disable();
        this._history = null;
        this.mapCaptionObserver?.disconnect();
        this.mapCaptionObserver = null;
        this._map.setTarget(null);
        this._map = null;
        // Ported from MapML.js mapml-viewer.js disconnectedCallback: emptying
        // the shadow root is what lets _initShadowRoot() rebuild the chrome on
        // a later reconnect instead of stacking a second copy of it.
        this.renderRoot?.replaceChildren();
        this._container = null;
        this._sizeStyle = null;
        // removed while fullscreen, which the browser then exits
        this._staticForFullscreen();
      }
    }

    // Dropping a dragged link, selection or file text on the map adds it as a
    // layer. Ported from MapML.js mapml-viewer.js _dropHandler/_dragoverHandler/
    // _setUpEvents; `Util._pasteLayer` sorts out URL vs GeoJSON vs markup.
    _dropHandler(event) {
      event.preventDefault();
      let text = event.dataTransfer.getData('text');
      Util._pasteLayer(this, text);
    }

    _dragoverHandler(event) {
      event.preventDefault();
      event.dataTransfer.dropEffect = 'copy';
    }

    // Ctrl+V pastes the clipboard as the map menu's Paste does. Ported from
    // MapML.js mapml-viewer.js _setUpEvents; a key in a text field (the
    // search input) is left to that field.
    _pasteKeydownHandler(e) {
      if (e.keyCode !== 86 || !e.ctrlKey) return;
      const target = e.composedPath()[0];
      if (
        target?.isContentEditable ||
        target?.localName === 'input' ||
        target?.localName === 'textarea'
      ) {
        return;
      }
      navigator.clipboard
        .readText()
        .then((text) => Util._pasteLayer(this, text))
        .catch(() => {});
    }

    _setUpEvents() {
      this._boundDropHandler = this._dropHandler.bind(this);
      this._boundDragoverHandler = this._dragoverHandler.bind(this);
      this._boundPasteKeydownHandler = this._pasteKeydownHandler.bind(this);
      this.addEventListener('drop', this._boundDropHandler, false);
      this.addEventListener('dragover', this._boundDragoverHandler, false);
      this.addEventListener('keydown', this._boundPasteKeydownHandler, false);
    }

    _removeEvents() {
      if (this._boundDropHandler) {
        this.removeEventListener('drop', this._boundDropHandler, false);
        this._boundDropHandler = null;
      }
      if (this._boundDragoverHandler) {
        this.removeEventListener('dragover', this._boundDragoverHandler, false);
        this._boundDragoverHandler = null;
      }
      if (this._boundPasteKeydownHandler) {
        this.removeEventListener(
          'keydown',
          this._boundPasteKeydownHandler,
          false
        );
        this._boundPasteKeydownHandler = null;
      }
    }

    // Append a GeoJSON object as a <map-layer>. Ported from MapML.js
    // mapml-viewer.js geojson2mapml.
    geojson2mapml(json, options = {}) {
      if (options.projection === undefined) {
        options.projection = this.projection;
      }
      let geojsonLayer = Util.geojson2mapml(json, options);
      this.appendChild(geojsonLayer);
      return geojsonLayer;
    }

    // Seam: return the ShadowRoot the map chrome lives in. `<mapml-viewer>` is an
    // autonomous element so it hosts its own shadow root; `<map is="web-map">`
    // cannot (a `<map>` element can't attach a shadow root), so web-map.js
    // overrides this to host the shadow on a child `<div class="mapml-web-map">`.
    _attachShadowRoot() {
      return this.shadowRoot || this.attachShadow({ mode: 'open' });
    }

    // Seam: install the default-object-size stylesheet and record it on
    // `this._sizeStyle` for _changeWidth/_changeHeight to mutate. web-map.js
    // overrides this (it sizes the `<map>` element itself, not the shadow host).
    _createSizeStyle(shadow) {
      const sizeStyle = document.createElement('style');
      // The size rule stays first: _changeWidth/_changeHeight mutate cssRules[0].
      sizeStyle.textContent =
        ':host { display: inline-block; contain: layout size; width: 300px; height: 150px; border-width: 2px; border-style: inset; }\n' +
        ':host([frameborder="0"]) { border-width: 0; }';
      this._sizeStyle = sizeStyle;
      shadow.append(sizeStyle);
    }

    _initShadowRoot() {
      const shadow = this._attachShadowRoot();
      this._renderRoot = shadow;
      this._createSizeStyle(shadow);
      const style = document.createElement('style');
      style.textContent = [
        olCss,
        layerControlCss,
        attributionControlCss,
        zoomControlCss,
        reloadButtonCss,
        fullscreenButtonCss,
        scaleBarCss,
        contextMenuCss,
        announceMovementCss,
        debugOverlayCss,
        featureInteractionCss,
        crosshairCss,
        featureIndexOverlayCss,
        featureIndexControlCss,
        searchControlCss,
        geolocationButtonCss,
        staticControlCss,
        // Global hidden rule (ported from MapML.js mapml.css): `!important` beats
        // author `display` rules like `.mapml-layer-item-settings > *`, which
        // otherwise reveal an empty [hidden] sublayers fieldset.
        '[hidden] { display: none !important; }',
        // Single source of truth for the focus-ring colour, inherited by every
        // control and the feature ring in this shadow root. Owned (not the UA's
        // -webkit-focus-ring-color) so it's consistent cross-platform and needs no
        // vendor prefix; forced-colors mode swaps to a system colour.
        ':host { --mapml-focus-ring-color: #e59700; }',
        '@media (forced-colors: active) { :host { --mapml-focus-ring-color: Highlight; } }',
        // The map's own focus ring is the crosshair's `.mapml-outline`.
        ':host(:focus) { outline: none; }',
        // Map cursors, as Leaflet's: grab over a map that can be dragged
        // (.leaflet-grab, see _toggleStatic), pointer over a feature
        // (.leaflet-interactive, see FeatureInteraction), and auto over the
        // controls and popups (.leaflet-control, .leaflet-popup-pane).
        '.ol-viewport.mapml-grab { cursor: grab; }',
        '.ol-viewport.mapml-grab:active { cursor: grabbing; }',
        '.ol-viewport.mapml-interactive, .ol-viewport.mapml-interactive:active { cursor: pointer; }',
        '.ol-overlaycontainer, .ol-overlaycontainer-stopevent { cursor: auto; }',
        '.mapml-container { position: relative; width: 100%; height: 100%; }'
      ].join('\n');
      const container = document.createElement('div');
      container.className = 'mapml-container';
      shadow.append(style, container);
      this._container = container;
      Util.installMapmlDefaultStyle(this);
    }

    _createMap() {
      if (this._map) {
        return;
      }
      const mProj = window.M[this.projection];
      const projection = getProjection(mProj);
      // View center is in the view projection's units; attributes are lon/lat.
      const center = transform(
        [this.lon, this.lat],
        'EPSG:4326',
        projection.getCode()
      );
      this._view = new View({
        projection,
        center,
        zoom: this.zoom,
        resolutions: mProj.options.resolutions,
        // Render/pan across repeated worlds at the natural per-zoom scale like
        // Leaflet (OL's default multiWorld:false constrains the resolution to a
        // single world, which shifts the effective scale and blocks wrapping).
        multiWorld: true
      });
      this._writtenCenter = this._view.getCenter().slice();
      // The MapML projection name currently rendered by the View; the guard in
      // the `projection` attributeChangedCallback compares against it so setting
      // the attribute to the same value is a no-op.
      this._currentProjection = this.projection;
      this._attributionControl = new AttributionControl({ viewer: this });
      this._attributionControl.element.dataset.mapmlCorner = 'bottom-right';
      this._attributionControl.element.dataset.testid = 'attribution-control';
      this._attributionControl.element.dataset.mapmlOrder = '0';
      this._map = new Map({
        target: this._container,
        view: this._view,
        // Attribution is always present (mirrors MapML.js); tile sources feed it
        // via <map-link rel="license"> extracted in map-link. The circular
        // info-outline disclosure widget starts collapsed.
        controls: [this._attributionControl],
        // Replace OpenLayers' split KeyboardPan/KeyboardZoom with a single
        // MapML.js-style handler (Shift/Ctrl+Arrow pan modifiers, whole-level
        // +/- zoom). The wheel, too, ends on a whole level, in one move, as
        // Leaflet's (zoomSnap 1) does: OpenLayers' default zooms a third of
        // a level per notch.
        interactions: defaultInteractions({
          keyboard: false,
          mouseWheelZoom: false
        }).extend([
          new MouseWheelZoom({ constrainResolution: true }),
          new MapKeyboard()
        ]),
        layers: []
      });
      // OpenLayers, unlike Leaflet, doesn't move DOM focus into the map when the
      // user drags/clicks the map surface, so keyboard features that need map
      // focus (MapKeyboard pan/zoom, the feature-index number keys) go dead after
      // a mouse pan. Mirror Leaflet: focus the viewport on pointerdown on the map
      // surface, but let clicks on a control focus their own button.
      const viewport = this._map.getViewport();
      if (!viewport.hasAttribute('tabindex')) {
        viewport.setAttribute('tabindex', '-1');
      }
      viewport.addEventListener('pointerdown', (e) => {
        if (e.target.closest('.ol-control')) return;
        viewport.focus({ preventScroll: true });
      });
      // OL's MapBrowserEventHandler hears pointer events from controls and
      // popups too: the map ignores the click, but it starts the 250ms
      // double-click timer, so a map click right after a click on a popup or
      // control was a dblclick, which zoomed in. Stop them, as Leaflet's
      // disableClickPropagation does on its controls and popups.
      this._map
        .getOverlayContainerStopEvent()
        .addEventListener('pointerdown', (e) => e.stopPropagation());
      // Create and enable history BEFORE installing controls so its `moveend`
      // listener is registered first. The ReloadButton reads `_history.getState()`
      // on `moveend`; if the button's listener ran before MapHistory updated the
      // index, it would react one move late (enabling only on the second move).
      this._history = new MapHistory(this._map);
      this._history.enable();
      // Reflect the map centre/zoom back onto the lat/lon/zoom attributes on every
      // moveend (ported from MapML.js mapml-viewer.js `_updateMapCenter`), so the
      // public lat/lon/zoom getters and the locate() API report the live view.
      // The `map-moveend` DOM event is dispatched afterwards (once the attributes
      // are current) so viewer `matchMedia` matchers observing zoom / PCRS-corner
      // features re-evaluate — ported from MapML.js's `map-moveend` dispatch. A
      // zoom completes as part of an OL `moveend` (there is no OL `zoomend`), so
      // re-dispatch MapML.js's `zoomend` DOM event when the integer zoom changes.
      this._lastZoom = Math.round(this._view.getZoom());
      this._map.on('moveend', () => {
        this._updateMapCenter();
        this._updateZoomButtons();
        this.dispatchEvent(
          new CustomEvent('map-moveend', { detail: { target: this } })
        );
        const zoom = Math.round(this._view.getZoom());
        if (zoom !== this._lastZoom) {
          this._lastZoom = zoom;
          this.dispatchEvent(
            new CustomEvent('zoomend', { detail: { target: this } })
          );
        }
      });
      // Limit the map's zoom range to its layers' (ported from MapML.js
      // mapml-viewer.js `setMapMinAndMaxZoom`): once the layers are ready, and
      // again whenever a <map-layer>'s group (tagged `_layerEl`, like MapML.js's
      // Leaflet MapLayer) is added to or removed from the map, the OL analog of
      // Leaflet's `layeradd`/`layerremove`.
      const setMapMinAndMaxZoom = (e) => {
        this.whenLayersReady().then(() => {
          if (e && e.element._layerEl) {
            this._setMinAndMaxZoomFromLayers();
          }
        });
      };
      this.whenLayersReady().then(() => {
        this._setMinAndMaxZoomFromLayers();
        this._map?.getLayers().on(['add', 'remove'], setMapMinAndMaxZoom);
      });
      // Screen-reader movement announcements, opt-in via M.options.announceMovement
      // (set through a <map-options> element). Registered after MapHistory so the
      // history array is already updated when it reads it on moveend.
      if (window.M.options.announceMovement) {
        this._announceMovement = new AnnounceMovement(this);
        this._announceMovement.enable();
      }
      this._contextMenu = new ContextMenu(this);
      this._featureInteraction = new FeatureInteraction(this);
      this._queryHandler = new QueryHandler(this);
      this._queryHandler.enable();
      this._featureIndex = new FeatureIndex(this);
      this._crosshair = new Crosshair(this);
      this._featureIndexOverlay = new FeatureIndexOverlay(this);
      // controlslist DOMTokenList (mirrors MapML.js); `featureindex` is the token
      // that installs the feature-index overlay control. The other tokens are
      // kept in the domain for forward-compat as their controls land.
      this._controlsList = new DOMTokenList(
        this.getAttribute('controlslist'),
        this,
        'controlslist',
        [
          'noreload',
          'nofullscreen',
          'nozoom',
          'nolayer',
          'noscale',
          'geolocation',
          'search',
          'static',
          'featureindex'
        ]
      );
      // Resolve the overlay's initial state first so the feature-index control
      // renders the correct aria-pressed on construction.
      this._initFeatureIndexState();
      // Every control is created once, here; `controls` and `controlslist` only
      // ever flip `hidden` from now on (ported from MapML.js's _createControls
      // followed by _toggleControls). Attribution is sacred and lives outside
      // this path so authors cannot suppress the data-licensing UI.
      this._createControls();
      this._toggleControls();
      // Keep the map sized to its container when entering/leaving fullscreen,
      // and not static while it is fullscreen (_staticForFullscreen).
      this._onFullscreenChange = () => {
        this._map?.updateSize();
        this._staticForFullscreen();
      };
      document.addEventListener('fullscreenchange', this._onFullscreenChange);
    }

    // Navigation history API (mirrors MapML.js's viewer back/forward/reload).
    back() {
      this._history?.back();
    }

    forward() {
      this._history?.forward();
    }

    reload() {
      this._history?.reload();
      // As MapML.js: reload returns focus to the map.
      this.focus();
    }

    // Resize the host (and OL viewport) to an author-supplied pixel width/height,
    // overriding the default object size. Ported from MapML.js mapml-viewer.js
    // _changeWidth/_changeHeight (which poke the :host rule + container, then
    // invalidateSize); OL's equivalent of Leaflet invalidateSize is updateSize.
    // Unlike MapML.js, the container is not given the attribute's size too:
    // `.mapml-container` fills the host, and author CSS on the host beats
    // the attribute, as it does an <img>'s.
    _changeWidth(width) {
      if (this._sizeStyle?.sheet) {
        this._sizeStyle.sheet.cssRules[0].style.width = width + 'px';
      }
      this._map?.updateSize();
    }

    _changeHeight(height) {
      if (this._sizeStyle?.sheet) {
        this._sizeStyle.sheet.cssRules[0].style.height = height + 'px';
      }
      this._map?.updateSize();
    }

    // Whether the optional controls (currently the layer control) are shown.
    // Presence of the `controls` attribute gates them, mirroring MapML.js.
    get controls() {
      return this.hasAttribute('controls');
    }
    set controls(value) {
      if (value) {
        this.setAttribute('controls', '');
      } else {
        this.removeAttribute('controls');
      }
    }

    // Flip control visibility. Mirrors MapML.js's _toggleControls (which flips
    // mapEl.controls); the attribute observer installs/uninstalls the controls.
    toggleControls() {
      this.controls = !this.controls;
    }

    // Toggle the developer debug overlay (coordinate panel + tile grid + bounds
    // vectors). Ported from MapML.js mapml-viewer.js toggleDebug.
    toggleDebug() {
      if (this._debug) {
        this._debug.disable();
        this._debug = undefined;
      } else {
        this._debug = new DebugOverlay(this).enable();
      }
    }

    // Open the map's original source markup in a new browser tab. Ported from
    // MapML.js mapml-viewer.js viewSource.
    viewSource() {
      const blob = new Blob([this._source], { type: 'text/plain' });
      const url = URL.createObjectURL(blob);
      window.open(url);
      URL.revokeObjectURL(url);
    }

    // Boolean reflection of the `static` attribute. When present, map interaction
    // is frozen (see _toggleStatic). Ported from MapML.js mapml-viewer.js.
    get static() {
      return this.hasAttribute('static');
    }
    set static(value) {
      if (value) {
        this.setAttribute('static', '');
      } else {
        this.removeAttribute('static');
      }
    }

    // Freeze/thaw map interaction to match the `static` attribute. Ported from
    // MapML.js mapml-viewer.js _toggleStatic, which disables the Leaflet drag/
    // zoom/keyboard handlers and the zoom control. The OL analog deactivates
    // every map interaction (DragPan, MouseWheelZoom, DoubleClickZoom, PinchZoom,
    // DragZoom, the rotate handlers and our MapKeyboard) and disables the zoom
    // control's buttons.
    _toggleStatic() {
      if (!this._map) return;
      const active = !this.hasAttribute('static');
      this._map.getInteractions().forEach((interaction) => {
        interaction.setActive(active);
      });
      // The grab cursor, as Leaflet's dragging handler toggles .leaflet-grab.
      this._map.getViewport().classList.toggle('mapml-grab', active);
      this._updateZoomButtons();
    }

    // Fullscreen is for using the map, so a static map isn't static while it
    // is fullscreen. Leaving fullscreen brings back the state from before.
    // Ported from MapML.js mapml-viewer.js _staticForFullscreen.
    _staticForFullscreen() {
      if (this._map && this.isFullScreen()) {
        if (this._staticBeforeFullscreen === undefined)
          this._staticBeforeFullscreen = this.static;
        this.static = false;
      } else if (this._staticBeforeFullscreen !== undefined) {
        this.static = this._staticBeforeFullscreen;
        delete this._staticBeforeFullscreen;
      }
    }

    // Disable the (optional) zoom control's buttons that can't act: both while
    // the map is static, else zoom in at the maximum zoom and zoom out at the
    // minimum, as Leaflet's zoom control does (`disable()`, `_updateDisabled`).
    // OL's ol/control/Zoom does neither, so we set `disabled` on its buttons and
    // mirror Leaflet's `leaflet-disabled` styling hook via `aria-disabled` (see
    // zoomControl.css.js). A button can't act when the zoom it would go to,
    // constrained as ol/control/Zoom constrains it, is the current one. Called
    // on every move, when the layers change the zoom range, from _toggleStatic,
    // and after (re)creating the zoom control.
    _updateZoomButtons() {
      if (!this._zoomControl) return;
      const isStatic = this.hasAttribute('static');
      const view = this._map?.getView();
      const zoom = view?.getZoom();
      const atLimit = (delta) =>
        zoom !== undefined &&
        Math.abs(view.getConstrainedZoom(zoom + delta) - zoom) < 1e-6;
      const [zoomIn, zoomOut] =
        this._zoomControl.element.querySelectorAll('button');
      for (const [button, delta] of [
        [zoomIn, 1],
        [zoomOut, -1]
      ]) {
        const disabled = isStatic || atLimit(delta);
        button.disabled = disabled;
        button.setAttribute('aria-disabled', String(disabled));
      }
    }

    // The controlslist DOMTokenList (mirrors MapML.js's `controlsList` property).
    get controlsList() {
      return this._controlsList;
    }
    set controlsList(value) {
      this._controlsList.value = value;
      this.setAttribute('controlslist', value);
    }

    // Whether the feature-index accessibility overlay (reticle + aria-live list)
    // is active. A user/UA preference (M.options.featureIndexOverlayOption) wins
    // over this setter, so it can't be toggled from the map UI when forced.
    get featureIndex() {
      return Boolean(this._featureIndexActive);
    }
    set featureIndex(value) {
      if (featureIndexPreference() !== undefined) return;
      const on = Boolean(value);
      this._featureIndexActive = on;
      if (on) this._featureIndexOverlay?.enable();
      else this._featureIndexOverlay?.disable();
      // Reflect to the attribute only when it is already present, so a control
      // toggle doesn't churn author markup (matches MapML-MapLibre).
      if (!on && this.hasAttribute('featureindex')) {
        this.removeAttribute('featureindex');
      }
      this.dispatchEvent(new CustomEvent('mapml:featureindexchanged'));
    }

    // Apply the `controls` attribute and the controlslist tokens to the
    // controls' `hidden` state. Ported from MapML.js mapml-viewer.js
    // _toggleControls: visibility is the ONLY thing these attributes decide;
    // whether a control exists at all is settled once, in _createControls.
    _toggleControls() {
      if (!this._map) return;
      if (this.controls) {
        this._showControls();
      } else {
        this._hideControls();
      }
      // MapML.js's toggleContextMenuItem('Controls', ...): a map without
      // controls when created (or when its controlslist changes) can't have
      // them switched on from the context menu.
      this._toggleControlsEnabled = this.controls;
      this._contextMenu?._updateEnabledState();
      this._orderControls();
    }

    // Ported from MapML.js mapml-viewer.js _hideControls.
    _hideControls() {
      for (const spec of this._standardControlsSpec()) {
        this._setControlsVisibility(spec.key, true);
      }
    }

    // Ported from MapML.js mapml-viewer.js _showControls: the default-on
    // controls show unless their `no*` token is present, the opt-in ones
    // (search/geolocation/static/featureindex) stay hidden unless their own
    // token is, and an empty layer control stays hidden regardless.
    _showControls() {
      for (const spec of this._standardControlsSpec()) {
        const hide = spec.showToken
          ? !this._controlsList?.contains(spec.showToken)
          : Boolean(this._controlsList?.contains(spec.hideToken));
        this._setControlsVisibility(spec.key, hide);
      }
      if (this._layerControl?.isEmpty()) {
        this._setControlsVisibility('_layerControl', true);
      }
    }

    // Ported from MapML.js mapml-viewer.js _setControlsVisibility, children
    // included: some control chrome is styled by descendant selectors that
    // would otherwise ignore the container's `hidden`.
    _setControlsVisibility(key, hide) {
      const container = this[key]?.element;
      if (!container) return;
      for (const child of container.children) {
        child.toggleAttribute('hidden', hide);
      }
      container.toggleAttribute('hidden', hide);
    }

    // Apply the initial feature-index overlay state: a user/UA preference forces
    // it on/off, otherwise the `featureindex` boolean attribute opts in.
    _initFeatureIndexState() {
      const pref = featureIndexPreference();
      const on =
        pref === 'on' ||
        (pref === undefined && this.hasAttribute('featureindex'));
      this._featureIndexActive = on;
      if (on) this._featureIndexOverlay?.enable();
    }

    attributeChangedCallback(name, oldValue, newValue) {
      if (!this._map) {
        return;
      }
      switch (name) {
        case 'controls':
          // As MapML.js: only show or hide them. Toggle Controls' enabled
          // state is _toggleControls's, at creation and on controlslist.
          if (this.controls) {
            this._showControls();
          } else {
            this._hideControls();
          }
          this._orderControls();
          break;
        case 'width':
          if (oldValue !== newValue) {
            this._changeWidth(newValue);
          }
          break;
        case 'height':
          if (oldValue !== newValue) {
            this._changeHeight(newValue);
          }
          break;
        case 'controlslist':
          if (this._controlsList && this._controlsList.valueSet === false) {
            this._controlsList.value = newValue;
          }
          this._toggleControls();
          break;
        case 'static':
          this._toggleStatic();
          break;
        case 'projection':
          // Live projection switch (Path B): rebuild the map in the new CRS.
          // Guarded by whenProjectionDefined so a custom projection registered
          // asynchronously (defineCustomProjection) is resolved first. Ported
          // from MapML.js mapml-viewer.js attributeChangedCallback `case
          // 'projection'`.
          if (newValue && newValue !== this._currentProjection) {
            this.whenProjectionDefined(newValue)
              .then(() => this._changeProjection(newValue))
              .catch(() => {
                throw new Error('Undefined projection: ' + newValue);
              });
          }
          break;
        case 'featureindex': {
          // Author toggled the boolean attribute; a forced preference wins.
          if (featureIndexPreference() !== undefined) break;
          const present = newValue !== null;
          if (present && !this._featureIndexActive) {
            this._featureIndexActive = true;
            this._featureIndexOverlay?.enable();
            this.dispatchEvent(new CustomEvent('mapml:featureindexchanged'));
          } else if (!present && this._featureIndexActive) {
            this._featureIndexActive = false;
            this._featureIndexOverlay?.disable();
            this.dispatchEvent(new CustomEvent('mapml:featureindexchanged'));
          }
          break;
        }
      }
    }

    // Every control the viewer can show, in creation order. Ported from
    // MapML.js's _createControls (zoom → search → reload → fullscreen top-left;
    // layer control top-right) and its _showControls token mapping: `hideToken`
    // is a `no*` opt-OUT for a control that shows by default, `showToken` is an
    // opt-IN for one that doesn't. `budget` is the vertical space the control
    // claims in the top-left stack; a control that doesn't fit the map height is
    // never created (upstream charges only zoom/reload/fullscreen).
    //
    // `testid` is the cross-implementation selector contract: the same value is
    // set by MapML.js and MapML-MapLibre, so a shared test can locate a control
    // by `getByTestId(...)` instead of a renderer-specific class, and assert
    // placement via `data-mapml-corner`.
    _standardControlsSpec() {
      return [
        {
          key: '_zoomControl',
          testid: 'zoom-control',
          // Sub-parts tests drive individually; the selector is renderer-specific
          // but the resulting testid is the same across implementations.
          parts: {
            '.ol-zoom-in': 'zoom-in-button',
            '.ol-zoom-out': 'zoom-out-button'
          },
          hideToken: 'nozoom',
          corner: 'top-left',
          order: '0',
          stackHeight: 80,
          budget: 93,
          make: () =>
            new Zoom({
              zoomInTipLabel: this.locale.btnZoomIn,
              zoomOutTipLabel: this.locale.btnZoomOut,
              zoomInLabel: '+',
              zoomOutLabel: '\u2212'
            })
        },
        {
          key: '_searchButton',
          testid: 'search-control',
          showToken: 'search',
          corner: 'top-left',
          order: '1',
          stackHeight: 40,
          make: () => new SearchButton(this)
        },
        {
          key: '_reloadButton',
          testid: 'reload-control',
          hideToken: 'noreload',
          corner: 'top-left',
          order: '2',
          stackHeight: 40,
          budget: 49,
          make: () => new ReloadButton(this)
        },
        {
          key: '_fullscreenButton',
          testid: 'fullscreen-control',
          hideToken: 'nofullscreen',
          corner: 'top-left',
          order: '3',
          stackHeight: 40,
          budget: 49,
          make: () => new FullscreenButton(this)
        },
        {
          key: '_layerControl',
          testid: 'layer-control',
          hideToken: 'nolayer',
          corner: 'top-right',
          order: '0',
          stackHeight: 40,
          make: () => new LayerControl(this)
        },
        {
          key: '_staticButton',
          testid: 'static-control',
          showToken: 'static',
          corner: 'top-right',
          // Sits above the feature-index button, matching MapML-MapLibre's order.
          order: '30',
          stackHeight: 40,
          make: () => new StaticButton(this)
        },
        {
          key: '_featureIndexControl',
          testid: 'feature-index-control',
          showToken: 'featureindex',
          corner: 'top-right',
          // Order matches MapML-MapLibre's top-right stack (layer control 0,
          // compass 10, view 20, static 30, feature-index 40) so the same tab/
          // stacking order holds across ports for cross-port tests.
          order: '40',
          stackHeight: 40,
          make: () => new FeatureIndexControl(this)
        },
        {
          key: '_scaleBar',
          testid: 'scale-control',
          hideToken: 'noscale',
          corner: 'bottom-left',
          order: '0',
          make: () => new ScaleBar(this)
        },
        {
          key: '_geolocationButton',
          testid: 'locate-control',
          showToken: 'geolocation',
          corner: 'bottom-right',
          order: '1',
          make: () => new GeolocationButton(this)
        }
      ];
    }

    // Create every control once and add it to the map. Ported from MapML.js
    // mapml-viewer.js _createControls: existence is decided here and only here
    // (by the vertical-space budget), never by `controls`/`controlslist`, which
    // own `hidden` instead. _toggleControls settles visibility straight after.
    _createControls() {
      if (!this._map) return;
      const mapHeight = this._map.getSize()?.[1] ?? 0;
      let totalSize = 0;
      for (const spec of this._standardControlsSpec()) {
        if (this[spec.key]) continue;
        if (spec.budget) {
          if (totalSize + spec.budget > mapHeight) continue;
          totalSize += spec.budget;
        }
        const ctrl = spec.make();
        this._map.addControl(ctrl);
        const el = ctrl.element;
        el.dataset.mapmlCorner = spec.corner;
        el.dataset.mapmlOrder = spec.order;
        el.dataset.testid = spec.testid;
        if (spec.stackHeight) {
          el.dataset.mapmlStackHeight = String(spec.stackHeight);
        }
        for (const [selector, testid] of Object.entries(spec.parts ?? {})) {
          const part = el.querySelector(selector);
          if (part) part.dataset.testid = testid;
        }
        this[spec.key] = ctrl;
      }
      this._orderControls();
      // A control may have just been created while the map is already static.
      this._updateZoomButtons();
    }

    // Drop the control references so a reconnect recreates them; the elements
    // themselves go with the map. Ported from MapML.js's _deleteControls.
    _deleteControls() {
      for (const spec of this._standardControlsSpec()) {
        this[spec.key]?.destroy?.();
        this[spec.key] = null;
      }
    }

    // Reorder the control elements in OpenLayers' single control container to the
    // logical corner tab order (CONTROL_CORNER_ORDER), then by each corner's
    // fixed anchor rank (dataset.mapmlOrder). Controls are absolutely positioned,
    // so moving them in the DOM changes only tab order, not layout.
    _orderControls() {
      const stopEvent = this._map
        ?.getViewport()
        .querySelector('.ol-overlaycontainer-stopevent');
      if (!stopEvent) return;
      const corner = (el) => {
        const i = CONTROL_CORNER_ORDER.indexOf(el.dataset.mapmlCorner);
        return i === -1 ? CONTROL_CORNER_ORDER.length : i;
      };
      const order = (el) => Number(el.dataset.mapmlOrder) || 0;
      [...stopEvent.querySelectorAll(':scope > [data-mapml-corner]')]
        .sort((a, b) => corner(a) - corner(b) || order(a) - order(b))
        .forEach((el) => stopEvent.appendChild(el));
      this._layoutColumn(stopEvent, 'top-left');
      this._layoutColumn(stopEvent, 'top-right');
    }

    // Stack the controls in a corner (top-left zoom/search/reload/fullscreen, or
    // top-right layer control/static/feature-index, in mapmlOrder) as a single
    // column by assigning each an accumulated `top`. Unlike fixed CSS offsets,
    // this collapses the gap left by any hidden or absent control so the
    // remaining controls keep their relative places and never overlap. Heights
    // are the controls' nominal stack heights (zoom bar 80px, single buttons
    // 40px) with an 8px gap between them.
    _layoutColumn(stopEvent, corner) {
      const gap = 8;
      let offset = 0;
      [
        ...stopEvent.querySelectorAll(
          `:scope > [data-mapml-corner="${corner}"]`
        )
      ]
        .filter((el) => !el.hidden)
        .sort(
          (a, b) =>
            (Number(a.dataset.mapmlOrder) || 0) -
            (Number(b.dataset.mapmlOrder) || 0)
        )
        .forEach((el) => {
          el.style.top = `calc(.5em + ${offset}px)`;
          const height =
            Number(el.dataset.mapmlStackHeight) || el.offsetHeight || 40;
          offset += height + gap;
        });
    }

    // Permute the map's layer collection so the `<map-layer>` groups follow the
    // current DOM order of the `<map-layer>` elements. OpenLayers breaks z-index
    // ties by collection order (a stable sort of the flattened states array), so
    // this is what makes a drag-reordered layer stack actually re-render. Any
    // non-`<map-layer>` layers (debug/query overlays) carry high explicit z-index
    // and keep their collection slots so their relative order is untouched.
    // Called by the layer-control drag-reorder commit after it rewrites the DOM.
    _reorderLayerGroups() {
      const collection = this._map?.getLayers();
      if (!collection) return;
      const arr = collection.getArray();
      const domGroups = this.layers
        .map((l) => l._layerGroup)
        .filter((g) => g && arr.includes(g));
      // Collection indices currently occupied by the map-layer groups, ascending.
      const slots = [];
      arr.forEach((layer, i) => {
        if (domGroups.includes(layer)) slots.push(i);
      });
      // Remove all groups, then re-insert them (in DOM order) at those same slots
      // so the interleaving with any overlay layers is preserved.
      for (const g of domGroups) collection.remove(g);
      domGroups.forEach((g, k) => collection.insertAt(slots[k], g));
    }

    // Recentre + zoom the map on a lon/lat (EPSG:4326) location. Ported from
    // MapML.js mapml-viewer.js `zoomTo`; used by feature link traversal
    // (Util._handleLink) for hash "pan-to" links.
    zoomTo(lat, lon, zoom) {
      if (!this._view) return;
      zoom = Number.isInteger(+zoom) ? +zoom : this.zoom;
      const center = transform(
        [+lon, +lat],
        'EPSG:4326',
        this._view.getProjection()
      );
      this._view.setCenter(center);
      this._view.setZoom(zoom);
      this._updateMapCenter();
    }

    // Fit the map to a longitude/latitude box. Ported from MapML.js
    // mapml-viewer.js `zoomToExtent`, i.e. Leaflet's `fitBounds`: the deepest
    // whole zoom level, within the map's zoom range, at which the box's
    // projected north-west to south-east corners fit in the map, centred on
    // the middle of its projected south-west and north-east corners.
    zoomToExtent(west, south, east, north) {
      if (!this._view || !this._map) return;
      const projection = this._view.getProjection();
      const project = (lon, lat) =>
        transform([+lon, +lat], 'EPSG:4326', projection);
      const nw = project(west, north);
      const se = project(east, south);
      const sw = project(west, south);
      const ne = project(east, north);
      const [width, height] = this._map.getSize();
      const resolution = Math.max(
        Math.abs(se[0] - nw[0]) / width,
        Math.abs(nw[1] - se[1]) / height
      );
      const minZoom = Math.ceil(this._view.getMinZoom());
      const maxZoom = Math.floor(this._view.getMaxZoom());
      let zoom = minZoom;
      for (let z = minZoom; z <= maxZoom; z++) {
        if (this._view.getResolutionForZoom(z) >= resolution * (1 - 1e-9)) {
          zoom = z;
        }
      }
      const [lon, lat] = transform(
        [(sw[0] + ne[0]) / 2, (sw[1] + ne[1]) / 2],
        projection,
        'EPSG:4326'
      );
      this.zoomTo(lat, lon, zoom);
    }

    // Reflect the map centre/zoom onto the lat/lon/zoom attributes (ported from
    // MapML.js mapml-viewer.js `_updateMapCenter`).
    _updateMapCenter() {
      if (!this._view) return;
      const center = this._view.getCenter();
      if (!center) return;
      // A centre that hasn't moved keeps the lat/lon it came from: the
      // transform back to EPSG:4326 isn't exact (47 becomes 46.99999999999995),
      // and OL's first moveend comes with nothing moved, where Leaflet's map
      // creation fires none.
      const written = this._writtenCenter;
      if (!written || written[0] !== center[0] || written[1] !== center[1]) {
        const [lon, lat] = transform(
          center,
          this._view.getProjection(),
          'EPSG:4326'
        );
        this.lat = lat;
        this.lon = lon;
        this._writtenCenter = center.slice();
      }
      this.zoom = this._view.getZoom();
    }

    // Live projection switch (Path B): rebuild the OpenLayers View in the target
    // CRS and re-attach every <map-layer> so their tile pyramids rebuild for the
    // new projection. Ported from MapML.js mapml-viewer.js attributeChangedCallback
    // `case 'projection'`; because an OL View's projection is immutable we build a
    // NEW View and `map.setView` it, rather than mutating `map.options.crs` in
    // place as Leaflet does. This is less fragile than the Leaflet original, which
    // fights the framework's per-zoom scale compensation (Leaflet #2553).
    //
    // The View takes the view state as a constructor input, so what the switch
    // preserves is a stated decision rather than something restored afterwards:
    // the SCALE is held, landing on the level of the new projection nearest the
    // resolution in use. A zoom level number means a different ground resolution
    // in every projection, so carrying the number across would move the map
    // (OSMTILE z3 is 19568 m/px, CBMTILE z3 is 7938).
    async _changeProjection(newValue) {
      if (!this._map || newValue === this._currentProjection) return;
      // lat/lon (EPSG:4326) and the resolution are projection-independent; the
      // zoom number is not, so it is re-derived from the resolution below.
      const lat = this.lat,
        lon = this.lon,
        resolution =
          this._view.getResolution() *
          metresPerUnit(this._view.getProjection());
      const mProj = window.M[newValue];
      const projection = getProjection(mProj);
      const center = transform([lon, lat], 'EPSG:4326', projection.getCode());
      const zoom = nearestZoomTo(
        mProj.options.resolutions.map((r) => r * metresPerUnit(projection)),
        resolution
      );
      const view = new View({
        projection,
        center,
        zoom,
        resolutions: mProj.options.resolutions,
        multiWorld: true
      });
      this._map.setView(view);
      this._view = view;
      this._writtenCenter = view.getCenter().slice();
      this._currentProjection = newValue;
      this._lastZoom = Math.round(view.getZoom());
      // Pause movement announcements while the layers churn through the rebuild.
      const wasAnnouncing = !!this._announceMovement;
      if (wasAnnouncing) this._announceMovement.disable();
      // Re-attach every layer so its tile sources / tile grids rebuild in the new
      // projection (mirrors MapML.js removeChild/appendChild). A fresh ready
      // promise per layer lets us await each rebuild (the OL layer records its
      // readiness in a promise rather than polling like MapML.js's whenReady).
      // A layer whose promise is still pending asked for this switch (Path B);
      // its awaiters are answered after the view is restored below, as
      // MapML.js's polling whenReady answers them, so that a link traversal
      // zooms to the new layer instead of being undone by the restore.
      const layersReady = [];
      const pending = [];
      for (const layer of this.layers) {
        layer.removeAttribute('disabled');
        if (layer._ready && !layer._ready.settled) {
          pending.push({
            layer,
            resolve: layer._readyResolve,
            reject: layer._readyReject
          });
        }
        layer._createReadyPromise();
        const reAttach = this.removeChild(layer);
        this.appendChild(reAttach);
        layersReady.push(reAttach.whenReady());
      }
      await Promise.allSettled(layersReady);
      // Single-layer case (e.g. link traversal): adopt the layer's zoom
      // constraints so zoomTo clamps correctly (matches MapML.js).
      const layers = this.layers;
      if (layers.length === 1 && layers[0].extent) {
        view.setMinZoom(layers[0].extent.zoom.minZoom);
        view.setMaxZoom(layers[0].extent.zoom.maxZoom);
        this._updateZoomButtons();
      }
      // Re-assert the view once the layers have settled, so any zoom
      // constraints they brought with them clamp it and the lat/lon/zoom
      // attributes reflect where it landed.
      this.zoomTo(lat, lon, zoom);
      for (const { layer, resolve, reject } of pending) {
        layer.whenReady().then(resolve, reject);
      }
      if (wasAnnouncing) this._announceMovement.enable();
      // Rebuild the debug overlay in the new projection (off then on).
      if (this._debug) for (let i = 0; i < 2; i++) this.toggleDebug();
      // Reset navigation history to the new projection's coordinate space.
      this._history?.reset();
      // Defer until map-extent.disabled has settled (map-layer._validateDisabled
      // runs on a 0ms timer) so `matchMedia (map-projection: …)` matchers and
      // Util link-traversal see the final state (ported from MapML.js).
      setTimeout(() => {
        this.dispatchEvent(new CustomEvent('map-projectionchange'));
      }, 0);
    }
    _fireLocationFound(coords) {
      this.dispatchEvent(
        new CustomEvent('maplocationfound', {
          detail: {
            latlng: { lat: coords.latitude, lng: coords.longitude },
            accuracy: coords.accuracy
          }
        })
      );
    }

    // Dispatch the `locationerror` event (ported from MapML.js's re-dispatch of
    // Leaflet's `locationerror`).
    _fireLocationError(message) {
      this.dispatchEvent(
        new CustomEvent('locationerror', { detail: { error: message } })
      );
    }

    // Public locate API (ported from MapML.js mapml-viewer.js `locate`). Leaflet's
    // `map.locate` has no OpenLayers equivalent, so drive the browser Geolocation
    // API directly: a one-shot fix that (optionally) recentres the view and always
    // dispatches `maplocationfound` / `locationerror` on the viewer.
    locate(options) {
      // Stop the tracking button first, so its continuous watch doesn't fight the
      // one-shot fix (matches MapML.js).
      if (this._geolocationButton) {
        this._geolocationButton.stop();
      }
      const opts = { setView: true, maxZoom: 16 };
      if (options) {
        Object.assign(opts, options);
        // Leaflet-compatible alias used by some authors.
        if (opts.zoomTo !== undefined) {
          opts.setView = opts.zoomTo;
          delete opts.zoomTo;
        }
      }
      if (!navigator.geolocation) {
        this._fireLocationError('Geolocation is not supported.');
        return;
      }
      navigator.geolocation.getCurrentPosition(
        (position) => {
          const { latitude, longitude, accuracy } = position.coords;
          if (opts.setView && this._view) {
            const center = transform(
              [longitude, latitude],
              'EPSG:4326',
              this._view.getProjection()
            );
            this._view.setCenter(center);
            if (opts.maxZoom !== undefined) {
              this._view.setZoom(opts.maxZoom);
            }
            this._updateMapCenter();
          }
          this._fireLocationFound({ latitude, longitude, accuracy });
        },
        (error) => this._fireLocationError(error.message),
        {
          enableHighAccuracy: !!opts.enableHighAccuracy,
          maximumAge: opts.maximumAge ?? 0,
          timeout: opts.timeout ?? Infinity
        }
      );
    }

    // `document.fullscreenElement` is RETARGETED to the outermost shadow host,
    // so it is not `this` when the viewer is used inside another custom
    // element's shadow root — the `:fullscreen` flag is set on the viewer
    // itself, which is what MapML.js tests via `getClosest(el, ':fullscreen')`.
    isFullScreen() {
      return this.matches(':fullscreen');
    }

    // Fullscreen the whole viewer. MapML.js exposes this via Leaflet's
    // fullscreen plugin (`map.toggleFullscreen()`); OpenLayers ships no such
    // helper, so drive the standard Fullscreen API on the host element. The
    // top-left FullscreenButton and the context menu / keyboard all route here.
    toggleFullScreen() {
      if (this.isFullScreen()) {
        document.exitFullscreen?.();
      } else {
        this.requestFullscreen?.();
      }
      // As MapML.js's toggleFullscreen: focus the map.
      this.focus();
    }
  };

export class HTMLMapmlViewerElement extends MapmlViewerMixin(HTMLElement) {}
