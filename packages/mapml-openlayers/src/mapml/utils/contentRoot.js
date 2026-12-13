/**
 * Where a `<map-layer>`'s MapML content lives. A remote (`src`) layer grafts its
 * fetched content into its shadow root; an inline one keeps it in the light DOM.
 *
 * Prefer these over hand-rolling `el.src ? el.shadowRoot : el`, and never write
 * a `:scope > child` selector against the result: a ShadowRoot is not an
 * element, so `:scope` matches nothing there (verified in Chromium, Firefox and
 * WebKit) and a remote layer silently loses its extents/styles. Use a plain
 * descendant selector, or `contentChildren` when depth matters.
 */

// Null for a remote layer whose content has not loaded yet.
export function contentRoot(el) {
  return el.src ? el.shadowRoot : el;
}

export function contentChildren(el, selector) {
  const root = contentRoot(el);
  return root ? [...root.children].filter((c) => c.matches(selector)) : [];
}
