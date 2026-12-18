/**
 * Shared helpers for building the per-`<map-layer>` / per-`<map-extent>`
 * layer-control fieldsets. Extracted so both elements build the same markup
 * without depending on the control itself.
 */

let controlIdCounter = 0;

// Monotonic id source used for the `id`/`aria-labelledby` pairs on the
// layer-name span and opacity summary. Replaces MapML.js's Leaflet `stamp()`.
export function nextControlId() {
  return ++controlIdCounter;
}

const SVGNS = 'http://www.w3.org/2000/svg';

// The "settings" (three vertical dots) icon, path data verbatim from MapML.js's
// createLayerControlForLayer.js.
export function settingsControlSvg() {
  const svg = document.createElementNS(SVGNS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('height', '22');
  svg.setAttribute('width', '22');
  svg.setAttribute('fill', 'currentColor');
  const path1 = document.createElementNS(SVGNS, 'path');
  path1.setAttribute('d', 'M0 0h24v24H0z');
  path1.setAttribute('fill', 'none');
  const path2 = document.createElementNS(SVGNS, 'path');
  path2.setAttribute(
    'd',
    'M12 8c1.1 0 2-.9 2-2s-.9-2-2-2-2 .9-2 2 .9 2 2 2zm0 2c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2zm0 6c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2z'
  );
  svg.append(path1, path2);
  return svg;
}

// Pointer/touch drag-to-reorder for a layer-control `<fieldset>` row. Ported
// from the identical `fieldset.ontouchstart = fieldset.onmousedown` handler
// duplicated in MapML.js's createLayerControlForLayer.js /
// createLayerControlForExtent.js; factored here so the two OL builders share
// one interaction implementation. The only per-row differences MapML.js has —
// whether to `stopPropagation` (extents stop it so the parent layer row doesn't
// also start dragging) and what to do on drop — are passed in as options.
//
// options:
//   mapEl           the owning <mapml-viewer> (its shadowRoot is used for
//                   elementFromPoint hit-testing, matching MapML.js)
//   stopPropagation stop the mousedown/touchstart from bubbling (extents)
//   commit(controls) called on drop when the row's position changed; `controls`
//                   is the fieldset's parent container whose direct children are
//                   the reorderable rows, now in the new visual order.
export function enableLayerControlReorder(fieldset, options) {
  const { mapEl, stopPropagation, commit } = options;
  fieldset.ontouchstart = fieldset.onmousedown = (downEvent) => {
    // Only start a drag when the grab lands on the row's label (not the
    // checkbox, remove/settings buttons, opacity slider, etc.).
    const targetTag = downEvent.target.tagName.toLowerCase();
    const parentTag = downEvent.target.parentElement?.tagName.toLowerCase();
    if (!((parentTag === 'label' && targetTag !== 'input') || targetTag === 'label')) {
      return;
    }
    if (stopPropagation) downEvent.stopPropagation();
    downEvent = downEvent instanceof TouchEvent ? downEvent.touches[0] : downEvent;

    let control = fieldset,
      controls = fieldset.parentNode,
      moving = false,
      yPos = downEvent.clientY,
      originalPosition = Array.from(
        controls.querySelectorAll('fieldset')
      ).indexOf(fieldset);

    document.body.ontouchmove = document.body.onmousemove = (moveEvent) => {
      moveEvent.preventDefault();
      moveEvent =
        moveEvent instanceof TouchEvent ? moveEvent.touches[0] : moveEvent;

      // Fixes flickering by only moving the element when there is enough space.
      let offset = moveEvent.clientY - yPos;
      moving = Math.abs(offset) > 15 || moving;
      if (
        (controls && !moving) ||
        (controls && controls.childElementCount <= 1) ||
        controls.getBoundingClientRect().top >
          control.getBoundingClientRect().bottom ||
        controls.getBoundingClientRect().bottom <
          control.getBoundingClientRect().top
      ) {
        return;
      }

      controls.classList.add('mapml-draggable');
      control.style.transform = 'translateY(' + offset + 'px)';
      control.style.pointerEvents = 'none';

      let x = moveEvent.clientX,
        y = moveEvent.clientY,
        root = mapEl.renderRoot,
        elementAt = root.elementFromPoint(x, y),
        swapControl =
          !elementAt || !elementAt.closest('fieldset')
            ? control
            : elementAt.closest('fieldset');

      swapControl =
        Math.abs(offset) <= swapControl.offsetHeight ? control : swapControl;

      control.setAttribute('aria-grabbed', 'true');
      control.setAttribute('aria-dropeffect', 'move');
      if (swapControl && controls === swapControl.parentNode) {
        swapControl =
          swapControl !== control.nextSibling
            ? swapControl
            : swapControl.nextSibling;
        if (control !== swapControl) {
          yPos = moveEvent.clientY;
          control.style.transform = null;
        }
        controls.insertBefore(control, swapControl);
      }
    };

    document.body.ontouchend = document.body.onmouseup = () => {
      let newPosition = Array.from(
        controls.querySelectorAll('fieldset')
      ).indexOf(fieldset);
      control.setAttribute('aria-grabbed', 'false');
      control.removeAttribute('aria-dropeffect');
      control.style.pointerEvents = null;
      control.style.transform = null;
      if (originalPosition !== newPosition) {
        commit(controls);
      }
      controls.classList.remove('mapml-draggable');
      document.body.ontouchmove =
        document.body.onmousemove =
        document.body.ontouchend =
        document.body.onmouseup =
          null;
    };
  };
}
