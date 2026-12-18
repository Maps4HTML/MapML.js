/**
 * Wrap `fn` so that consecutive synchronous calls collapse into a
 * single microtask-deferred exec. A call made from within `fn` itself
 * re-arms for the next tick so nested-invalidation patterns work.
 *
 * Extracted from the near-identical `#…ChangeScheduled` blocks in
 * `map-layer.ts` (`notifyFeaturesChanged`, `notifyStylesChanged`) and
 * `mapml-viewer.ts` (`notifyLayersChanged`) so `LayerGroup`-shaped
 * consumers can share the pattern instead of re-hand-rolling it.
 */
export function coalesced(fn: () => void): () => void {
  let scheduled = false;
  return () => {
    if (scheduled) return;
    scheduled = true;
    queueMicrotask(() => {
      scheduled = false;
      fn();
    });
  };
}
