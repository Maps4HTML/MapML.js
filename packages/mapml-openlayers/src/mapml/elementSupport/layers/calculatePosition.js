import { contentRoot } from '../../utils/contentRoot.js';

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

// MapML content layers carry NO explicit zIndex, so an ol/layer/Group renders
// its children in collection order (OL fills undefined leaf zIndex with the
// group's, all landing at 0, then a stable sort preserves collection order).
// To keep render order == document order, sublayers must be held in the
// collection in DOM order. These helpers do that WITHOUT storing a fixed
// numeric position: each member carries a `_getPos()` closure that recomputes
// its owner element's DOM position on demand, so a later DOM reorder (which
// shifts siblings' positions) re-sorts correctly.

// Insert `layer` into `collection` at the slot dictated by its live DOM
// position (`getPos`), before the first existing member with a greater
// position. Painter's model: lower position (earlier in document) renders
// first / underneath.
export function insertByPosition(collection, layer, getPos) {
  layer._getPos = getPos;
  const pos = getPos();
  const arr = collection.getArray();
  let insertAt = arr.length;
  for (let i = 0; i < arr.length; i++) {
    const other = arr[i]._getPos;
    if (other && other() > pos) {
      insertAt = i;
      break;
    }
  }
  collection.insertAt(insertAt, layer);
}

// Re-sort `collection` so its members follow their live DOM positions again,
// after a drag-reorder relocated the owning elements (their `_getPos` closures
// now report new positions). No-op when already ordered.
export function resortByPosition(collection) {
  const current = collection.getArray();
  const sorted = current
    .slice()
    .sort((a, b) => (a._getPos ? a._getPos() : 0) - (b._getPos ? b._getPos() : 0));
  const changed = sorted.some((l, i) => l !== current[i]);
  if (!changed) return;
  for (const l of sorted) collection.remove(l);
  for (const l of sorted) collection.push(l);
}

// Bring a <map-layer>'s drawing order back in line with its content's DOM
// order, after a <map-tile>, <map-feature> or <map-extent> connected to it or
// disconnected from it: content moved or added among what is already drawn
// shifts its siblings' positions, and can split or join a run of <map-tile>s
// or <map-feature>s. Regroups each run into one MapTileLayer or
// MapFeatureLayer, rebuilds the layer's `_layerRegistry`, gives each run's
// layer its position and re-sorts the layer group. == MapML.js
// calculatePosition.js `repositionContent` (which sets Leaflet zIndex instead).
// Calls made in the same task run once, in a microtask.
export function repositionContent(layerEl) {
  if (!layerEl || layerEl._repositionQueued) return;
  layerEl._repositionQueued = true;
  queueMicrotask(() => {
    delete layerEl._repositionQueued;
    reposition(layerEl);
  });
}

export function reposition(layerEl) {
  const group = layerEl._layerGroup;
  const root = contentRoot(layerEl);
  if (!group || !root) return;
  const layers = group.getLayers();

  // the runs of <map-tile>s and <map-feature>s, positioned as calculatePosition does
  const runs = [];
  let position = 0;
  let lastTag = null;
  let run = null;
  for (const child of root.children) {
    const tag = child.nodeName;
    if (tag === 'MAP-EXTENT') {
      position++;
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
  const move = (el, from, to, tile) => {
    if (tile) {
      from?.removeMapTile(el);
      to.addMapTile(el);
      el._tileLayer = to;
    } else {
      if (from && el._olFeature) el.removeFeature(from);
      el.addFeature(to);
    }
  };
  const registry = (layerEl._layerRegistry ??= new Map());
  const used = new Set();
  const seen = new Set();
  registry.clear();
  for (const { tile, position, members } of runs) {
    const rendered = members.filter((el) => layerOf(el, tile));
    if (rendered.length === 0) continue;
    for (const el of rendered) seen.add(layerOf(el, tile));
    let target = rendered
      .map((el) => layerOf(el, tile))
      .find((layer) => !used.has(layer));
    if (!target) {
      // every layer they're in draws an earlier run: split this one off
      target = tile
        ? layerEl._createTileLayer()
        : layerEl._createFeatureLayer();
    } else if (!layers.getArray().includes(target)) {
      layers.push(target);
    }
    used.add(target);
    for (const el of rendered) {
      const from = layerOf(el, tile);
      if (from !== target) move(el, from, target, tile);
      if (tile) el._registryPosition = position;
    }
    target._getPos = () => position;
    registry.set(position, { layer: target, count: rendered.length });
  }
  // layers whose content all moved to other runs
  for (const layer of seen) {
    if (used.has(layer)) continue;
    if ((layer._mapTiles ?? layer._features).length === 0) {
      layers.remove(layer);
      layer._container?.remove();
    }
  }
  resortByPosition(layers);
}
