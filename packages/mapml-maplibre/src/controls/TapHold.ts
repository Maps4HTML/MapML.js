/**
 * Ported from Leaflet's `Map.TapHold` (as MapML-OpenLayers'
 * `handlers/TapHold.js`), which MapML.js gets with Leaflet. Mobile Safari
 * fires no `contextmenu` on a long press, so a touch held still for
 * `TAP_HOLD_DELAY` gets a simulated one, dispatched on the element under the
 * finger. The layer control uses it, so a long press on a layer or extent
 * opens its menu (`LayerContextMenu` hears it on the shadow root); the map
 * canvas has its own long-press handler (`ContextMenu`).
 */

const TAP_HOLD_DELAY = 600;
// The pixels a finger may move during the hold (Leaflet's `tapTolerance`).
const TAP_TOLERANCE = 15;

/**
 * Leaflet's `tapHold` default: `Browser.touchNative && Browser.safari &&
 * Browser.mobile`. Every other browser fires `contextmenu` on a long press.
 */
export function tapHoldNeeded(): boolean {
  const ua = navigator.userAgent.toLowerCase();
  const touchNative = 'ontouchstart' in window || !!window.TouchEvent;
  const safari = !ua.includes('chrome') && ua.includes('safari');
  const mobile = 'orientation' in window || ua.includes('mobile');
  return touchNative && safari && mobile;
}

const preventDefault = (e: Event): void => e.preventDefault();

export class TapHold {
  readonly #container: HTMLElement;
  #holdTimeout: ReturnType<typeof setTimeout> | undefined;
  #startPos: [number, number] = [0, 0];
  #newPos: [number, number] = [0, 0];

  constructor(container: HTMLElement) {
    this.#container = container;
  }

  enable(): void {
    // Captured: the layer control's drag-to-reorder stops the touchstart on a
    // layer's name.
    this.#container.addEventListener('touchstart', this.#onDown, {
      capture: true,
      passive: true
    });
  }

  disable(): void {
    this.#container.removeEventListener('touchstart', this.#onDown, { capture: true });
    this.#cancel();
    this.#cancelClickPrevent();
  }

  readonly #onDown = (e: TouchEvent): void => {
    clearTimeout(this.#holdTimeout);
    const first = e.touches[0];
    if (e.touches.length !== 1 || !first) return;

    const target = e.composedPath()[0];
    this.#startPos = this.#newPos = [first.clientX, first.clientY];

    this.#holdTimeout = setTimeout(() => {
      this.#cancel();
      if (!this.#isTapValid()) return;

      // Prevent the emulated mouse events, whose mousedown would close the
      // menu (https://w3c.github.io/touch-events/#mouse-events).
      document.addEventListener('touchend', preventDefault, { passive: false });
      document.addEventListener('touchend', this.#cancelClickPrevent);
      document.addEventListener('touchcancel', this.#cancelClickPrevent);
      target?.dispatchEvent(
        new MouseEvent('contextmenu', {
          bubbles: true,
          cancelable: true,
          composed: true,
          view: window,
          screenX: first.screenX,
          screenY: first.screenY,
          clientX: first.clientX,
          clientY: first.clientY
        })
      );
    }, TAP_HOLD_DELAY);

    document.addEventListener('touchend', this.#cancel);
    document.addEventListener('touchcancel', this.#cancel);
    document.addEventListener('contextmenu', this.#cancel);
    document.addEventListener('touchmove', this.#onMove, { passive: true });
  };

  readonly #cancelClickPrevent = (): void => {
    document.removeEventListener('touchend', preventDefault);
    document.removeEventListener('touchend', this.#cancelClickPrevent);
    document.removeEventListener('touchcancel', this.#cancelClickPrevent);
  };

  readonly #cancel = (): void => {
    clearTimeout(this.#holdTimeout);
    document.removeEventListener('touchend', this.#cancel);
    document.removeEventListener('touchcancel', this.#cancel);
    document.removeEventListener('contextmenu', this.#cancel);
    document.removeEventListener('touchmove', this.#onMove);
  };

  readonly #onMove = (e: TouchEvent): void => {
    const first = e.touches[0];
    if (first) this.#newPos = [first.clientX, first.clientY];
  };

  #isTapValid(): boolean {
    const [x0, y0] = this.#startPos;
    const [x1, y1] = this.#newPos;
    return Math.hypot(x1 - x0, y1 - y0) <= TAP_TOLERANCE;
  }
}
