/**
 * Calculate the sequence position for map elements based on their position in a
 * sequence of target elements (map-tile, map-feature, map-extent).
 * - map-extent: Each element gets its own unique position (each is its own MapExtentLayer)
 * - map-tile/map-feature: Adjacent elements of same type share the same position (they share a MapTileLayer/MapFeatureLayer)
 * - used to set the zIndex for the LayerGroup's _container (rendering).
 *
 * @param {HTMLElement} element - The element to calculate position for (map-tile, map-extent, or map-feature)
 * @returns {number} The position of this element's LayerGroup
 */
export function calculatePosition(element) {
  const tagName = element.tagName.toLowerCase();
  const validTags = ['map-tile', 'map-extent', 'map-feature'];

  // Validate element type
  if (!validTags.includes(tagName)) {
    console.warn(`calculatePosition: Invalid element type ${tagName}`);
    return 0;
  }

  // Get parent - could be Element or ShadowRoot
  const parent = element.parentNode;
  if (!parent) return 1;

  // Get children - works for both Element and ShadowRoot
  // For ShadowRoot, we need to filter to get only element nodes
  const children =
    parent.children ||
    Array.from(parent.childNodes).filter(
      (node) => node.nodeType === Node.ELEMENT_NODE
    );

  if (!children || children.length === 0) return 1;

  let position = 0;
  let lastTag = null;
  let foundTarget = false;

  // Iterate through all child elements
  for (const child of children) {
    // Skip non-element nodes (shouldn't happen with .children, but safe for childNodes)
    if (child.nodeType !== Node.ELEMENT_NODE) continue;

    const childTag = child.tagName.toLowerCase();

    // Skip non-map elements
    if (!validTags.includes(childTag)) continue;

    // Check if we've reached our target element
    if (child === element) {
      foundTarget = true;

      // map-extent always needs a new z-index
      if (childTag === 'map-extent') {
        position++;
        return position;
      }

      // For map-tile and map-feature:
      // If this element continues a sequence of the same type, return the current z-index
      if (lastTag === childTag) {
        return position;
      }

      // This element starts a new layer group
      position++;
      return position;
    }

    // Before reaching target, count layer group transitions
    if (!foundTarget) {
      if (childTag === 'map-extent') {
        // Each map-extent increments z-index
        position++;
      } else if (lastTag !== null && lastTag !== childTag) {
        // Transition between different types (excluding map-extent)
        position++;
      } else if (lastTag === null) {
        // First valid element starts at z-index 1
        position = 1;
      }

      lastTag = childTag;
    }
  }
  // Element not found (shouldn't happen in normal usage)
  return 0;
}

/**
 * Bring the drawing order of a parent's content back in line with its DOM
 * order, after a map-tile, map-feature or map-extent connected to it or
 * disconnected from it. calculatePosition() is only asked when an element
 * connects, so content moved or added among what is already drawn leaves its
 * siblings at their old positions, and a run of map-tiles or map-features can
 * be split or joined. This regroups each run into one MapTileLayer or
 * MapFeatureLayer, rebuilds the parent's _layerRegistry and sets every run's
 * and map-extent's zIndex to its position. Calls made in the same task are
 * run once, in a microtask.
 *
 * @param {HTMLElement} parentEl - the map-layer or map-link whose content changed
 */
export function repositionContent(parentEl) {
  if (!parentEl || parentEl._repositionQueued) return;
  parentEl._repositionQueued = true;
  queueMicrotask(() => {
    delete parentEl._repositionQueued;
    reposition(parentEl);
  });
}

function reposition(parentEl) {
  const group = parentEl._templatedLayer?.addLayer
    ? parentEl._templatedLayer
    : parentEl._layer;
  const root =
    parentEl.nodeName === 'MAP-LINK' || parentEl.src
      ? parentEl.shadowRoot
      : parentEl;
  if (!group || !root || !parentEl._layerRegistry) return;

  // the runs of map-tiles and map-features, positioned as calculatePosition does
  const runs = [];
  let position = 0;
  let lastTag = null;
  let run = null;
  for (const child of root.children) {
    const tag = child.nodeName;
    if (tag === 'MAP-EXTENT') {
      position++;
      child._extentLayer?.setZIndex(position);
    } else if (tag === 'MAP-TILE' || tag === 'MAP-FEATURE') {
      if (tag !== lastTag) {
        position++;
        run = { tile: tag === 'MAP-TILE', position, members: [] };
        runs.push(run);
      }
      run.members.push(child);
    } else {
      continue;
    }
    lastTag = tag;
  }

  const layerOf = (el, tile) => (tile ? el._tileLayer : el._featureLayer);
  const used = new Set();
  const seen = new Set();
  parentEl._layerRegistry.clear();
  for (const { tile, position, members } of runs) {
    const rendered = members.filter((el) => layerOf(el, tile));
    if (rendered.length === 0) continue;
    for (const el of rendered) seen.add(layerOf(el, tile));
    const target = rendered
      .map((el) => layerOf(el, tile))
      .find((layer) => !used.has(layer));
    if (!target) {
      // split off a run whose layer draws an earlier run: its first element
      // makes a new layer, at this position, and the next pass moves the
      // others into it
      const first = rendered[0];
      const from = layerOf(first, tile);
      if (tile) {
        from.removeMapTile(first);
        delete first._tileLayer;
        delete first._renderedInto;
        first._createOrGetTileLayer();
      } else {
        if (first._geometry) first.removeFeature(from);
        delete first._featureLayer;
        delete first._renderedInto;
        first._createOrGetFeatureLayer();
      }
      continue;
    }
    used.add(target);
    for (const el of rendered) {
      const from = layerOf(el, tile);
      if (from === target) continue;
      if (tile) {
        from.removeMapTile(el);
        target.addMapTile(el);
        el._tileLayer = target;
      } else {
        if (el._geometry) el.removeFeature(from);
        el.addFeature(target);
      }
    }
    target.setZIndex(position);
    parentEl._layerRegistry.set(position, {
      layer: target,
      count: rendered.length
    });
  }
  // layers whose content all moved to other runs
  for (const layer of seen) {
    if (used.has(layer)) continue;
    if (layer._mapTiles) {
      if (layer._mapTiles.length === 0) group.removeLayer(layer);
    } else if (layer.getLayers().length === 0) {
      layer.options.renderer?.remove();
      group.removeLayer(layer);
    }
  }
}
