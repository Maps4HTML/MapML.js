/**
 * `LayerControl` — a genuine OpenLayers `Control` that renders the MapML.js
 * layer-toggle panel.
 *
 * Re-written against `ol/control/Control` (the previous MapML.js control
 * extended Leaflet's `Control.Layers`), but the per-item DOM and event
 * handling still come from MapML.js: each row is produced by
 * `MapLayer.getLayerControlHTML()` (which calls `MapExtent.getLayerControlHTML()`
 * for its sublayers), so the markup and class names match
 * `createLayerControlForLayer.js` / `createLayerControlForExtent.js`.
 *
 * The collapsed pill sizing/styling (40 x 40, stacked-layers icon) follows the
 * MapML-MapLibre port. Behaviour ported from MapML.js: hover/click to expand,
 * collapse on map movestart, a map click or an outside touch, and keyboard
 * focus moves to the first layer checkbox when expanded via the keyboard.
 */
import Control from 'ol/control/Control.js';
import { unByKey } from 'ol/Observable.js';

export class LayerControl extends Control {
  constructor(viewer) {
    const container = document.createElement('div');
    container.className = 'mapml-layer-control leaflet-control-layers';
    container.setAttribute('aria-haspopup', 'true');

    const toggle = document.createElement('a');
    toggle.className = 'leaflet-control-layers-toggle';
    toggle.href = '#';
    toggle.title = viewer.locale.btnLayers;
    toggle.setAttribute('role', 'button');
    toggle.setAttribute('aria-label', viewer.locale.btnLayers);

    const list = document.createElement('div');
    list.className = 'leaflet-control-layers-list';

    container.append(toggle, list);

    super({ element: container });

    this._viewer = viewer;
    this._container = container;
    this._toggle = toggle;
    this._list = list;

    this._expand = (event) => {
      event?.preventDefault();
      container.classList.add('leaflet-control-layers-expanded');
      this._fitToMap();
      // Keyboard-triggered "clicks" have detail === 0; move focus to the
      // first checkbox so the list is immediately navigable (MapML.js's
      // _focusFirstLayer). A mouseenter has detail 0 too, but hovering leaves
      // focus where it is (on the map, whose arrow keys keep panning).
      if (event?.type === 'click' && event.detail === 0) {
        setTimeout(() => this._focusFirstCheckbox(), 0);
      }
    };
    this._collapse = () => {
      // Keep the panel open while a layer/extent context menu is showing
      // (MapML.js collapse() returns early when a layer menu is visible).
      if (this._viewer._contextMenu?.isLayerMenuOpen) return;
      container.classList.remove('leaflet-control-layers-expanded');
    };

    toggle.addEventListener('click', this._expand);
    // On touch, expand() hides the toggle (display:none), so the browser
    // would retarget the synthetic click to whatever now sits under the
    // finger. preventDefault() on touchend suppresses those synthetic events.
    toggle.addEventListener(
      'touchend',
      (e) => {
        e.preventDefault();
        this._expand();
      },
      { passive: false }
    );
    container.addEventListener('mouseenter', this._expand);
    container.addEventListener('mouseleave', this._collapse);

    // Right-click / keyboard menu key on a layer or extent row opens the
    // layer-control context menu (Zoom To / Copy). Ported from MapML.js
    // LayerControl `_preventDefaultContextMenu` + ContextMenu `_show`.
    // Anywhere else in the control (e.g. a long press on the closed control's
    // toggle) it opens no menu: the event stops here, short of the map's.
    this._onContextMenu = (e) => {
      this._openLayerContextMenu(e);
      e.preventDefault();
      e.stopPropagation();
    };
    container.addEventListener('contextmenu', this._onContextMenu);

    this._outsideTouch = (e) => {
      if (e.target instanceof Node && !container.contains(e.target)) {
        this._collapse();
      }
    };

    // As MapML.js: fit the list to the map as the control opens (Leaflet's
    // expand()), and again whenever the list's content or the map changes
    // size while it is open, e.g. when a layer's settings or legend opens.
    // A frame later, as fitting can itself resize what is observed (the
    // scrollbar narrows the list).
    this._fitObserver = new ResizeObserver(() => {
      cancelAnimationFrame(this._fitFrame);
      this._fitFrame = requestAnimationFrame(() => this._fitToMap());
    });

    this._rebuild = () => this._rebuildList();
    viewer.addEventListener('mapml:layerschanged', this._rebuild);

    this._rebuildList();
  }

  // Called by the viewer's _deleteControls when it disconnects. Stop listening
  // to the viewer: its map is gone, and a re-attached viewer builds a new
  // layer control, so this one would otherwise rebuild against a dead map.
  destroy() {
    this._viewer.removeEventListener('mapml:layerschanged', this._rebuild);
    this._stopHoverCheck();
    this._fitObserver.disconnect();
    cancelAnimationFrame(this._fitFrame);
  }

  // Called by map.addControl / removeControl; wire the map-scoped listeners.
  setMap(map) {
    const previous = this.getMap();
    if (previous) {
      unByKey(this._collapseKeys);
      previous
        .getTargetElement()
        ?.removeEventListener('touchstart', this._outsideTouch);
      this._fitObserver.unobserve(previous.getViewport());
    }
    super.setMap(map);
    if (map) {
      this._fitObserver.observe(map.getViewport());
      // Auto-collapse on pan/zoom and on any touch outside the control.
      // OL dispatches the map's first movestart (+ moveend) on its SECOND
      // frame, i.e. once tiles arrive, well after load and with nothing
      // moved; Leaflet's comes synchronously while the map is created. So
      // only collapse on the movestarts after that initial move, else a
      // control opened while the map loads snaps shut by itself.
      this._collapseKeys = [
        map.once('moveend', () => {
          this._collapseKeys.push(map.on('movestart', this._collapse));
        }),
        // And on a click on the map, as Leaflet's Control.Layers does
        // (MapML.js's base class): e.g. the click that dismisses a
        // layer/extent menu, which kept the control open after the pointer
        // left it.
        map.on('click', this._collapse)
      ];
      map
        .getTargetElement()
        ?.addEventListener('touchstart', this._outsideTouch, { passive: true });
    }
  }

  // Whether the control currently lists no layers; the viewer keeps an empty
  // layer control hidden even when `controls` is on (matches MapML.js).
  isEmpty() {
    return this._empty !== false;
  }

  _rebuildList() {
    const list = this._list;
    const container = this._container;
    if (!list || !container) {
      return;
    }
    list.replaceChildren();
    if (this._overlays) {
      this._fitObserver.unobserve(this._overlays);
      this._overlays = null;
    }
    // `hidden` map-layers are hidden from the control (rendering follows
    // `checked` only), matching MapML.js. A layer whose `media` query no longer
    // matches (`_mql` present and not matching), or that is left out for its
    // language (`_languageExcluded`), is removed entirely (MapML.js
    // `_onRemove` drops it from the control). Skip not-yet-upgraded elements:
    // the control is built during map creation, before child <map-layer>
    // elements necessarily upgrade; each fires `mapml:layerschanged` on connect,
    // which rebuilds the list once they can produce their fieldset.
    const layers = this._viewer.layers.filter(
      (l) =>
        !l.hasAttribute('hidden') &&
        !(l._mql && !l._mql.matches) &&
        !l._languageExcluded &&
        typeof l.getLayerControlHTML === 'function'
    );
    if (layers.length === 0) {
      container.setAttribute('hidden', '');
      this._empty = true;
      return;
    }
    this._empty = false;
    // Whether a non-empty control is actually shown is the viewer's call
    // (`controls` attribute + controlslist), so ask rather than unhide here.
    this._viewer._toggleControls();

    // Wrap in .leaflet-control-layers-overlays so MapML.js CSS that targets
    // descendants of that wrapper still applies.
    const overlays = document.createElement('fieldset');
    overlays.className = 'leaflet-control-layers-overlays';
    for (const layer of layers) {
      overlays.appendChild(layer.getLayerControlHTML(this._viewer.locale));
    }
    list.appendChild(overlays);
    this._overlays = overlays;
    this._fitObserver.observe(overlays);
    if (container.classList.contains('leaflet-control-layers-expanded')) {
      this._checkHoverOnNextMove();
    }
  }

  // Replacing the list removes the element under the pointer (e.g. the style
  // radio just clicked), and the browser then sends the container no
  // mouseleave, though the control may have shrunk (the layer's settings
  // close) and left the pointer over the map. So the control would stay open
  // until the map moves. Check on the next pointer move instead, as the
  // mouseleave would have. Focus inside the control keeps it open.
  _checkHoverOnNextMove() {
    if (this._hoverCheck) return;
    this._hoverCheck = (e) => {
      this._stopHoverCheck();
      const focused = this._viewer.renderRoot?.activeElement;
      if (
        !e.composedPath().includes(this._container) &&
        !this._container.contains(focused)
      ) {
        this._collapse();
      }
    };
    document.addEventListener('mousemove', this._hoverCheck, true);
  }

  _stopHoverCheck() {
    if (!this._hoverCheck) return;
    document.removeEventListener('mousemove', this._hoverCheck, true);
    this._hoverCheck = null;
  }

  // Leaflet's Control.Layers expand() sizing, for an open control (MapML.js
  // LayerControl _fitToMap): cap the list at the map's height, less the
  // control's offset and 50px, and let it scroll. scrollHeight is the
  // content's height whether the list is capped or not, so refitting keeps
  // the list's scroll position.
  _fitToMap() {
    const map = this.getMap();
    const list = this._list;
    if (
      !map ||
      !this._container.classList.contains('leaflet-control-layers-expanded')
    ) {
      return;
    }
    const acceptableHeight =
      map.getViewport().clientHeight - (this._container.offsetTop + 50);
    if (acceptableHeight < list.scrollHeight) {
      list.classList.add('leaflet-control-layers-scrollbar');
      list.style.height = `${acceptableHeight}px`;
    } else {
      list.classList.remove('leaflet-control-layers-scrollbar');
      list.style.height = '';
    }
  }

  _focusFirstCheckbox() {
    this._list
      ?.querySelector(
        'fieldset.mapml-layer-item input.leaflet-control-layers-selector'
      )
      ?.focus();
  }

  // Open the Zoom/Copy context menu for the layer or extent row under the
  // pointer (or focused row for a keyboard menu key).
  _openLayerContextMenu(e) {
    const fieldset = e.target.closest(
      'fieldset.mapml-layer-item, fieldset.mapml-layer-extent'
    );
    const contextMenu = this._viewer._contextMenu;
    if (!fieldset || !fieldset._layerControlElement || !contextMenu) return;
    e.preventDefault();
    e.stopPropagation();
    const kind = fieldset.classList.contains('mapml-layer-extent')
      ? 'extent'
      : 'layer';
    const containerRect = this._viewer._container.getBoundingClientRect();
    // A keyboard menu key (Shift+F10 / ContextMenu) reports no usable pointer
    // coordinates; anchor the menu to the row instead.
    const byKeyboard = e.button < 0 || (e.clientX === 0 && e.clientY === 0);
    let pixel;
    if (byKeyboard) {
      const rect = fieldset.getBoundingClientRect();
      pixel = [
        rect.left - containerRect.left + 8,
        rect.top - containerRect.top + 8
      ];
    } else {
      pixel = [e.clientX - containerRect.left, e.clientY - containerRect.top];
    }
    const returnFocus = fieldset.querySelector(
      'input.leaflet-control-layers-selector'
    );
    contextMenu.openLayerMenu(
      kind,
      fieldset._layerControlElement,
      pixel,
      returnFocus,
      byKeyboard
    );
  }
}
