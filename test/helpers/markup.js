// An element's markup as a spec may compare it.
//
// A component framework adds to the elements it upgrades: Stencil, which
// gcds-ext-map is built with, marks each one class="hydrated" and leaves
// empty comments (<!---->) where it renders. Neither is the markup a viewer
// produced, so a spec comparing markup leaves them out (decided 2026-12-12).
//
// Run in the page, on an element handle (or one to undefined, for an element
// not there yet):
//
//   await handle.evaluate(markup, 'outerHTML')
//
// The copy is made in a document of its own, where nothing is upgraded.
export function markup(element, property = 'outerHTML') {
  if (!element) return undefined;
  const copy = document.implementation
    .createHTMLDocument('')
    .importNode(element, true);
  const walker = document.createTreeWalker(copy, NodeFilter.SHOW_COMMENT);
  const comments = [];
  while (walker.nextNode()) comments.push(walker.currentNode);
  comments.forEach((c) => c.remove());
  for (const el of [copy, ...copy.querySelectorAll('*')]) {
    el.classList.remove('hydrated');
    if (el.getAttribute('class') === '') el.removeAttribute('class');
  }
  return copy[property];
}
