import { Util } from './Util.js';
import { contentChildren } from './contentRoot.js';

// The attribution HTML of a `<map-layer>`'s `<map-link rel="license">`
// children, inline or in its `<map-layer src>` document, joined with `; `
// (undefined if none). MapML conveys attribution through license links (per
// the `<map-link>` spec) rather than an `attribution=` attribute.
export function layerAttribution(layer) {
  const parts = [];
  // a disabled one, e.g. in another language than the map's (hreflang),
  // isn't the layer's licence
  for (const child of contentChildren(
    layer,
    'map-link[rel=license i]:not([disabled])'
  )) {
    const title = child.getAttribute('title') || '';
    const href = child.getAttribute('href') || '';
    if (!title && !href) {
      continue;
    }
    const part = formatLicenseLink(title, href);
    if (part) {
      parts.push(part);
    }
  }
  return parts.length > 0 ? parts.join('; ') : undefined;
}

// Ported from MapML.js MapLayer.js parseLicenseAndLegend: the href is
// author content, so only an http(s) one becomes a link (a javascript: href
// would run when clicked), and the element is built with the DOM so that the
// title and href can't inject markup.
function formatLicenseLink(title, href) {
  const licenseTitle = title.trim();
  const licenseUrl = Util.sanitizeUrl(href);
  const text = licenseTitle || licenseUrl;
  if (licenseUrl) {
    const a = document.createElement('a');
    a.href = licenseUrl;
    a.title = licenseTitle;
    a.textContent = text;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    return a.outerHTML;
  }
  if (text) {
    const span = document.createElement('span');
    span.textContent = text;
    return span.outerHTML;
  }
  return undefined;
}
