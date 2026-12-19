// Ported from Leaflet's Map.TapHold (leaflet/src/map/handler/Map.TapHold.js),
// which MapML.js gets with Leaflet. Mobile Safari fires no `contextmenu` on a
// long press, so a touch held still for `tapHoldDelay` gets a simulated one,
// dispatched on the element under the finger: OpenLayers makes it its map
// `contextmenu`, and the layer control handles it, as they do a right-click.

const tapHoldDelay = 600;
// The pixels a finger may move during the hold (Leaflet's `tapTolerance`).
const tapTolerance = 15;

// Leaflet's `tapHold` default: Browser.touchNative && Browser.safari &&
// Browser.mobile. Every other browser fires `contextmenu` on a long press.
export function tapHoldNeeded() {
  const ua = navigator.userAgent.toLowerCase();
  const touchNative = 'ontouchstart' in window || !!window.TouchEvent;
  const safari = !ua.includes('chrome') && ua.includes('safari');
  const mobile =
    typeof window.orientation !== 'undefined' || ua.includes('mobile');
  return touchNative && safari && mobile;
}

const preventDefault = (e) => e.preventDefault();

export class TapHold {
  constructor(map, container) {
    this._map = map;
    this._container = container;
    this._held = false;
    this._onDown = this._onDown.bind(this);
    this._onMove = this._onMove.bind(this);
    this._cancel = this._cancel.bind(this);
    this._cancelClickPrevent = this._cancelClickPrevent.bind(this);
    this._onPointerUp = this._onPointerUp.bind(this);
  }

  enable() {
    this._container.addEventListener('touchstart', this._onDown, {
      passive: true
    });
    this._map.on('pointerup', this._onPointerUp);
  }

  disable() {
    this._container.removeEventListener('touchstart', this._onDown);
    this._map.un('pointerup', this._onPointerUp);
    this._cancel();
    this._cancelClickPrevent();
  }

  _onDown(e) {
    clearTimeout(this._holdTimeout);
    this._held = false;
    if (e.touches.length !== 1) return;

    const first = e.touches[0];
    const target = e.composedPath()[0];
    this._startPos = this._newPos = [first.clientX, first.clientY];

    this._holdTimeout = setTimeout(() => {
      this._cancel();
      if (!this._isTapValid()) return;

      this._held = true;
      // Prevent the emulated mouse events, whose mousedown would close the
      // menu (https://w3c.github.io/touch-events/#mouse-events).
      document.addEventListener('touchend', preventDefault, { passive: false });
      document.addEventListener('touchend', this._cancelClickPrevent);
      document.addEventListener('touchcancel', this._cancelClickPrevent);
      this._simulateEvent('contextmenu', first, target);
    }, tapHoldDelay);

    document.addEventListener('touchend', this._cancel);
    document.addEventListener('touchcancel', this._cancel);
    document.addEventListener('contextmenu', this._cancel);
    document.addEventListener('touchmove', this._onMove, { passive: true });
  }

  _cancelClickPrevent() {
    document.removeEventListener('touchend', preventDefault);
    document.removeEventListener('touchend', this._cancelClickPrevent);
    document.removeEventListener('touchcancel', this._cancelClickPrevent);
  }

  _cancel() {
    clearTimeout(this._holdTimeout);
    document.removeEventListener('touchend', this._cancel);
    document.removeEventListener('touchcancel', this._cancel);
    document.removeEventListener('contextmenu', this._cancel);
    document.removeEventListener('touchmove', this._onMove);
  }

  _onMove(e) {
    const first = e.touches[0];
    if (first) this._newPos = [first.clientX, first.clientY];
  }

  // Leaflet makes its clicks from the emulated mouse events, which touchend
  // prevents; OpenLayers makes its own from pointerup, unless prevented, so
  // lifting the finger would also click the map (a query, a link followed).
  _onPointerUp(evt) {
    if (!this._held) return;
    this._held = false;
    evt.preventDefault();
  }

  _isTapValid() {
    const [x0, y0] = this._startPos;
    const [x1, y1] = this._newPos;
    return Math.hypot(x1 - x0, y1 - y0) <= tapTolerance;
  }

  _simulateEvent(type, touch, target) {
    target.dispatchEvent(
      new MouseEvent(type, {
        bubbles: true,
        cancelable: true,
        composed: true,
        view: window,
        screenX: touch.screenX,
        screenY: touch.screenY,
        clientX: touch.clientX,
        clientY: touch.clientY
      })
    );
  }
}
