/**
 * `<mapml-viewer view="…">` presentation modes.
 *
 * Unlike {@link MapmlProjection} (a CRS / tile-grid concept), a `view` is a
 * *camera regime* layered over the same Web-Mercator data:
 *
 * | `view`        | MapLibre projection    | camera                              |
 * |---------------|------------------------|-------------------------------------|
 * | `map`         | `mercator`             | top-down; rotation / tilt locked    |
 * | `globe`       | `globe`                | 3-D globe; rotation / tilt allowed  |
 * | `perspective` | `mercator`             | tilted (pitched) camera over a flat map |
 *
 * The list is intentionally open-ended — future values (`table`, …) can be
 * added here, and unknown authored values warn + fall back to `map`.
 *
 * `globe` is OSMTILE only: MapLibre's globe draws Web Mercator tiles on a
 * sphere, and a CRS registered with `addProjection` (WGS84, CBMTILE,
 * APSTILE) is flat. `perspective` (pitch + bearing) works in every
 * projection. See {@link isViewAvailable}.
 */
import { isWebMercatorProjection } from './projection';

export const MAPML_VIEWS = ['map', 'globe', 'perspective'] as const;

export type MapmlView = (typeof MAPML_VIEWS)[number];

export function isMapmlView(value: string): value is MapmlView {
  return (MAPML_VIEWS as readonly string[]).includes(value);
}

/** MapLibre's own projection identifiers (a `view` resolves to one of these). */
export type MapLibreProjectionType = 'mercator' | 'globe' | 'vertical-perspective';

export interface ViewProfile {
  /** MapLibre projection to hand to `map.setProjection({ type })`. */
  projection: MapLibreProjectionType;
  /** Whether interactive rotation + tilt (drag-rotate / touch-pitch) is enabled. */
  allowTilt: boolean;
  /** Pitch (deg) applied when the author gives no explicit `pitch`. */
  defaultPitch: number;
}

/** Resolve a {@link MapmlView} to its concrete MapLibre projection + camera profile. */
export function viewProfile(view: MapmlView): ViewProfile {
  switch (view) {
    case 'globe':
      return { projection: 'globe', allowTilt: true, defaultPitch: 0 };
    case 'perspective':
      return { projection: 'mercator', allowTilt: true, defaultPitch: 60 };
    case 'map':
    default:
      return { projection: 'mercator', allowTilt: false, defaultPitch: 0 };
  }
}

/** Whether `view` can be drawn in `projection` (`globe` needs Web Mercator). */
export function isViewAvailable(view: MapmlView, projection: string): boolean {
  return view !== 'globe' || isWebMercatorProjection(projection);
}

/**
 * The next view in the cycle `map → globe → perspective → map`, skipping
 * the views `projection` can't draw (`map → perspective → map` outside
 * OSMTILE).
 */
export function nextView(view: MapmlView, projection = 'OSMTILE'): MapmlView {
  let i = MAPML_VIEWS.indexOf(view);
  for (let n = 0; n < MAPML_VIEWS.length; n++) {
    i = (i + 1) % MAPML_VIEWS.length;
    if (isViewAvailable(MAPML_VIEWS[i]!, projection)) return MAPML_VIEWS[i]!;
  }
  return view;
}
