import type { PaintOverrides } from './paintExpressions';
import type { RendererLayer } from './LayerGroup';

/**
 * Draft for a `FeatureFocusItem` — same shape as the renderer's
 * final `FeatureFocusItem` minus the `sourceId`, which the
 * aggregator assigns from its own handle's id.
 *
 * Kept as `unknown` here so `RendererHandles.ts` stays free of
 * MapLibre imports; the concrete draft shape lives with the
 * consumer.
 */
export type FocusItemDraft = unknown;

/**
 * Composite feature-layer handle. Extends the base `RendererLayer`
 * contract with the four data-plane operations the aggregator
 * performs on each rebuild: geometry (`setData`), paint
 * (`setStyle`), keyboard-focus items (`setFocusItems`), and
 * attribution (`setAttribution`).
 *
 * MapLibre's concrete implementation composites three sub-layers
 * (fill / line / circle) under one id and fans the operations out
 * internally. Non-MapLibre renderers may implement each op via
 * whatever native mechanism their geometry backing exposes.
 */
export interface FeatureRendererLayer extends RendererLayer {
  readonly kind: 'feature-collection';
  setData(fc: GeoJSON.FeatureCollection): void;
  setStyle(overrides: PaintOverrides): void;
  setFocusItems(items: readonly FocusItemDraft[]): void;
  setAttribution(attribution: string | undefined): void;
}

/**
 * Update payload for an image-source overlay. Same fields as
 * MapLibre's `ImageSource.updateImage`.
 */
export interface ImageLayerUpdate {
  url: string;
  coordinates: [
    [number, number],
    [number, number],
    [number, number],
    [number, number]
  ];
}

/**
 * Handle for a WMS-style single-image overlay. Adds `update()` for
 * per-`moveend` refreshes on top of the base contract.
 */
export interface ImageRendererLayer extends RendererLayer {
  readonly kind: 'image';
  update(payload: ImageLayerUpdate): void;
}

/**
 * Handle for a `<map-tile>` contiguous-run raster layer. Adds
 * `setTiles()` so a mutation to any tile's `src` (the only mutable
 * `<map-tile>` attribute) or an add/remove within the run re-uploads
 * the sparse tile table and forces MapLibre to reload the affected
 * cells.
 */
export interface MapTileRunRendererLayer extends RendererLayer {
  readonly kind: 'map-tile-run';
  setTiles(tiles: Map<string, string>): void;
}

/**
 * Handle for a `<map-link rel="tile" type="text/mapml">` templated
 * MapML-tile layer. Owns one raster source per stacked `<map-tile>`
 * run found in the fetched tiles; `setRunCount()` grows that set when
 * a parsed tile reveals more runs than currently modelled (painter
 * order = run/document order, bottom run first).
 */
export interface MapmlTileRendererLayer extends RendererLayer {
  readonly kind: 'mapml-tile';
  setRunCount(count: number): void;
  /**
   * The layers drawn among the runs, as a tile document's content is
   * drawn in DOM order: `levels[0]` under run 0, `levels[k]` over run
   * `k - 1` (and under run `k`). They take this handle's visibility and
   * opacity, and its place: they belong to no group of their own.
   */
  setLevels(levels: readonly (RendererLayer | undefined)[]): void;
}

