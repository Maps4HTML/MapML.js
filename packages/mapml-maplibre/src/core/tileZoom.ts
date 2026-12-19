/**
 * The zoom a templated tile link's tiles are fetched at, for a map zoom.
 *
 * Port of MapML.js `TemplatedTileLayer._clampZoom`: Leaflet's GridLayer
 * clamps the map's zoom to the link's native zooms (its zoom input's
 * `min`/`max`), so beyond them the nearest native zoom's tiles are drawn
 * scaled; within them, a zoom input `step` takes the multiple of the step
 * at or below, so a step's tiles are drawn scaled at the zooms between.
 */
export interface TileZoom {
  minNativeZoom: number;
  maxNativeZoom: number;
  /** The zoom input's `step`; 1 for none. */
  step: number;
}

/** The tile zoom for whole map zoom `zoom`. */
export function clampZoom(zoom: number, { minNativeZoom, maxNativeZoom, step }: TileZoom): number {
  const clamp = Math.min(Math.max(zoom, minNativeZoom), maxNativeZoom);
  if (zoom !== clamp) return clamp;
  // MapML.js caps the step at the native maximum.
  const s = Math.max(1, Math.min(step, maxNativeZoom));
  return zoom % s !== 0 ? Math.floor(zoom / s) * s : zoom;
}

/** Whether every whole zoom in `minZoom`..`maxZoom` fetches its own tiles. */
export function isOwnTileZoom(tileZoom: TileZoom, minZoom: number, maxZoom: number): boolean {
  for (let z = Math.ceil(minZoom); z <= maxZoom; z++) {
    if (clampZoom(z, tileZoom) !== z) return false;
  }
  return true;
}

/**
 * A zoom input's `step` as MapML.js reads it (`_initTemplateVars`): 1
 * when absent, zero or not a number.
 */
export function inputStep(step: number | undefined): number {
  return step !== undefined && step > 0 ? step : 1;
}
