/**
 * Insert a `<map-style>`/`<map-link rel=stylesheet>`-generated `<style>`/`<link>`
 * element into a layer's shadow-DOM container, preserving light-DOM order among
 * the rendered style siblings so the CSS cascade matches author order.
 *
 * Ported from MapML.js `src/mapml/elementSupport/layers/renderStyles.js`. Bound
 * to a layer whose `this._container` is the DOM element that holds the rendered
 * styles and (in this OpenLayers port) the hidden per-feature style probes; the
 * probe `<svg>` plays the role MapML.js's rendered feature/vector container
 * plays, so styles are inserted before it.
 */
export function renderStyles(mapStyleOrLink) {
  const primary = mapStyleOrLink.link || mapStyleOrLink.styleElement;
  if (primary === undefined) return;
  // A DOM node lives in one place, but a layer-scoped style has to reach EVERY
  // feature sub-layer's style container (a templated <map-link> owns one per
  // feature run). Render the generated element itself into the first container
  // and a tracked copy into each additional one.
  const e = renderedCopyFor(mapStyleOrLink, primary, this._container);

  const getStylePositionAndNode = (styleOrLink) => {
    const renderedSiblingStyles = Array.from(
      this._container.querySelectorAll('style, link[rel="stylesheet"]')
    );

    if (renderedSiblingStyles.length === 0) {
      const lastChild = this._container.lastChild;
      if (!lastChild) {
        return { position: 'afterbegin', node: this._container };
      }
      const isSVG = lastChild.nodeName === 'svg' || lastChild.nodeName === 'SVG';
      const isContainer =
        lastChild.classList?.contains('mapml-style-probe') ||
        lastChild.classList?.contains('mapml-vector-container');
      return isSVG || isContainer
        ? { position: 'beforebegin', node: lastChild }
        : { position: 'afterend', node: lastChild };
    }

    const mapStyleOrLinkLightDOMElement =
      styleOrLink.mapStyle || styleOrLink.mapLink;

    for (let i = 0; i < renderedSiblingStyles.length; i++) {
      const rendered = renderedSiblingStyles[i];
      const siblingMapStyleOrLinkLightDOMElement =
        rendered.mapStyle || rendered.mapLink;
      if (
        siblingMapStyleOrLinkLightDOMElement &&
        mapStyleOrLinkLightDOMElement.compareDocumentPosition(
          siblingMapStyleOrLinkLightDOMElement
        ) &
          Node.DOCUMENT_POSITION_FOLLOWING
      ) {
        return { position: 'beforebegin', node: rendered };
      }
    }
    return { position: 'afterend', node: renderedSiblingStyles.at(-1) };
  };

  const positionAndNode = getStylePositionAndNode(e);
  positionAndNode.node.insertAdjacentElement(positionAndNode.position, e);
  // A <link> (re)loads whenever it is inserted, a copy as much as the
  // original, and getComputedStyle only reflects its rules once it has: the
  // layer it now styles must re-resolve its features then.
  if (e.localName === 'link') {
    if (!e._restyleTarget) {
      e.addEventListener('load', () => e._restyleTarget?._restyleFeatures?.());
    }
    e._restyleTarget = this;
  }
}

// The generated element to insert into `container`: the original unless it is
// already rendered elsewhere, in which case a copy, remembered on the
// <map-style>/<map-link> so edits and teardown reach every container.
function renderedCopyFor(mapStyleOrLink, primary, container) {
  if (!primary.parentNode || primary.parentNode === container) {
    return primary;
  }
  const copies = (mapStyleOrLink._renderedCopies ??= []);
  const existing = copies.find((copy) => copy.parentNode === container);
  if (existing) return existing;
  const copy = primary.cloneNode(true);
  // The insertion-order comparison reads these back-refs off the rendered node.
  copy.mapStyle = primary.mapStyle;
  copy.mapLink = primary.mapLink;
  copies.push(copy);
  return copy;
}

// Mirror an author edit of the <map-style> textContent into every copy.
export function syncRenderedStyles(mapStyleOrLink, textContent) {
  for (const copy of mapStyleOrLink._renderedCopies ?? []) {
    copy.textContent = textContent;
  }
}

// Drop every copy when the <map-style>/<map-link> stops rendering.
export function removeRenderedStyles(mapStyleOrLink) {
  for (const copy of mapStyleOrLink._renderedCopies ?? []) {
    copy.remove();
  }
  mapStyleOrLink._renderedCopies = [];
}
