import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { MapmlExtent } from '../core/crs';
import { matchMedia, type MatchMediaMapContext } from './matchMedia';

/**
 * Minimal `MatchMediaMapContext` implementation for unit tests.
 *
 * Wraps `EventTarget` so the fixture can call `emit(...)` to fire
 * `map-moveend` / `map-projectionchange` events the same way the real
 * `<mapml-viewer>` does. All viewer state (projection, zoom, extent)
 * is exposed as mutable properties so tests can drive re-evaluation
 * end-to-end.
 */
class MockViewer implements MatchMediaMapContext {
  projection: MatchMediaMapContext['projection'] = 'OSMTILE';
  zoom = 5;
  extent: MapmlExtent | null = null;
  #target = new EventTarget();

  addEventListener(type: string, listener: EventListener): void {
    this.#target.addEventListener(type, listener);
  }
  removeEventListener(type: string, listener: EventListener): void {
    this.#target.removeEventListener(type, listener);
  }
  emit(type: string): void {
    this.#target.dispatchEvent(new Event(type));
  }
}

/** Build a full `MapmlExtent` from PCRS corners; other CRS arrays are unused by matchMedia. */
function makeExtent(
  topLeftX: number,
  topLeftY: number,
  bottomRightX: number,
  bottomRightY: number
): MapmlExtent {
  const corner = (x: number, y: number) => ({
    tcrs: [],
    tilematrix: [],
    gcrs: { horizontal: 0, vertical: 0 },
    pcrs: { horizontal: x, vertical: y }
  });
  return {
    topLeft: corner(topLeftX, topLeftY),
    bottomRight: corner(bottomRightX, bottomRightY),
    zoom: { minZoom: 0, maxZoom: 24 },
    projection: 'OSMTILE'
  };
}

/**
 * `window.matchMedia` shim used by tests. Node's environment doesn't
 * provide one, and matchMedia.ts reads it for `prefers-color-scheme`.
 *
 * The shim exposes a `set(...)` method so tests can flip the dark/light
 * result mid-flight and re-fire a synthetic `change` event.
 */
type ColorSchemeShim = {
  dark: boolean;
  listeners: Set<EventListener>;
  set(newDark: boolean): void;
};

let colorScheme: ColorSchemeShim;

beforeEach(() => {
  colorScheme = {
    dark: false,
    listeners: new Set(),
    set(newDark: boolean): void {
      if (this.dark === newDark) return;
      this.dark = newDark;
      for (const l of this.listeners) l(new Event('change'));
    }
  };
  const fakeMatchMedia = (query: string): MediaQueryList => {
    const isDarkQuery = query === '(prefers-color-scheme: dark)';
    const target = new EventTarget();
    return {
      media: query,
      get matches(): boolean {
        return isDarkQuery ? colorScheme.dark : false;
      },
      onchange: null,
      addEventListener(type: string, listener: EventListener): void {
        if (isDarkQuery && type === 'change') colorScheme.listeners.add(listener);
        target.addEventListener(type, listener);
      },
      removeEventListener(type: string, listener: EventListener): void {
        if (isDarkQuery && type === 'change') colorScheme.listeners.delete(listener);
        target.removeEventListener(type, listener);
      },
      dispatchEvent(ev: Event): boolean {
        return target.dispatchEvent(ev);
      }
    } as MediaQueryList;
  };
  // `vi.stubGlobal` handles the read-only `navigator` binding that a
  // plain assignment can't touch. It's automatically restored by
  // `vi.unstubAllGlobals()` in the afterEach hook.
  vi.stubGlobal('window', { matchMedia: fakeMatchMedia });
  vi.stubGlobal('navigator', { language: 'en-CA' });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('matchMedia — map-projection', () => {
  it('matches the viewer projection (lowercased)', () => {
    const viewer = new MockViewer();
    viewer.projection = 'OSMTILE';
    const mql = matchMedia.call(viewer, '(map-projection: osmtile)');
    expect(mql.matches).toBe(true);
  });

  it('does not match a different projection', () => {
    const viewer = new MockViewer();
    viewer.projection = 'OSMTILE';
    const mql = matchMedia.call(viewer, '(map-projection: cbmtile)');
    expect(mql.matches).toBe(false);
  });

  it('re-evaluates on map-projectionchange and fires a change event', () => {
    const viewer = new MockViewer();
    viewer.projection = 'OSMTILE';
    const mql = matchMedia.call(viewer, '(map-projection: globe)');
    const onChange = vi.fn();
    mql.addEventListener('change', onChange);
    expect(mql.matches).toBe(false);

    viewer.projection = 'GLOBE';
    viewer.emit('map-projectionchange');

    expect(mql.matches).toBe(true);
    expect(onChange).toHaveBeenCalledTimes(1);
  });
});

describe('matchMedia — map-zoom', () => {
  it('matches an exact zoom equality', () => {
    const viewer = new MockViewer();
    viewer.zoom = 12;
    const mql = matchMedia.call(viewer, '(map-zoom: 12)');
    expect(mql.matches).toBe(true);
  });

  it('supports the < comparison', () => {
    const viewer = new MockViewer();
    viewer.zoom = 10;
    expect(matchMedia.call(viewer, '(map-zoom < 15)').matches).toBe(true);
    viewer.zoom = 15;
    expect(matchMedia.call(viewer, '(map-zoom < 15)').matches).toBe(false);
  });

  it('supports the <=, >, >= comparisons', () => {
    const viewer = new MockViewer();
    viewer.zoom = 15;
    expect(matchMedia.call(viewer, '(map-zoom <= 15)').matches).toBe(true);
    expect(matchMedia.call(viewer, '(map-zoom >= 15)').matches).toBe(true);
    expect(matchMedia.call(viewer, '(map-zoom > 14)').matches).toBe(true);
    expect(matchMedia.call(viewer, '(map-zoom > 15)').matches).toBe(false);
  });

  it('supports the double-range shape (0 <= map-zoom <= 3)', () => {
    // The media-query-solver decomposes double-range queries into two
    // single-op unknown-feature callbacks (one for each side), so
    // this is handled by the same solveRangeFeature branch as
    // single-op queries. MapML.js's own fixtures use this shape
    // (`(0 <= map-zoom <= 3)`, `(11 < map-zoom <= 18)`), so keep it
    // pinned as a compatibility guarantee.
    const viewer = new MockViewer();
    viewer.zoom = 2;
    expect(matchMedia.call(viewer, '(0 <= map-zoom <= 3)').matches).toBe(true);
    viewer.zoom = 4;
    expect(matchMedia.call(viewer, '(0 <= map-zoom <= 3)').matches).toBe(false);
    viewer.zoom = 14;
    expect(matchMedia.call(viewer, '(11 < map-zoom <= 18)').matches).toBe(true);
    viewer.zoom = 10;
    expect(matchMedia.call(viewer, '(11 < map-zoom <= 18)').matches).toBe(false);
  });

  it('re-evaluates on map-moveend and fires change', () => {
    const viewer = new MockViewer();
    viewer.zoom = 10;
    const mql = matchMedia.call(viewer, '(map-zoom < 15)');
    const onChange = vi.fn();
    mql.addEventListener('change', onChange);

    viewer.zoom = 20;
    viewer.emit('map-moveend');

    expect(mql.matches).toBe(false);
    expect(onChange).toHaveBeenCalledTimes(1);
  });
});

describe('matchMedia — bounding-box features', () => {
  it('matches (map-top-left-easting < X) against the extent PCRS corner', () => {
    const viewer = new MockViewer();
    viewer.extent = makeExtent(-100, 200, 300, -400);
    expect(
      matchMedia.call(viewer, '(map-top-left-easting < 0)').matches
    ).toBe(true);
    expect(
      matchMedia.call(viewer, '(map-top-left-easting > 0)').matches
    ).toBe(false);
  });

  it('exposes all four corners', () => {
    const viewer = new MockViewer();
    viewer.extent = makeExtent(-100, 200, 300, -400);
    expect(
      matchMedia.call(viewer, '(map-top-left-northing: 200)').matches
    ).toBe(true);
    expect(
      matchMedia.call(viewer, '(map-bottom-right-easting: 300)').matches
    ).toBe(true);
    expect(
      matchMedia.call(viewer, '(map-bottom-right-northing: -400)').matches
    ).toBe(true);
  });

  it('re-evaluates the extent envelope on map-moveend', () => {
    const viewer = new MockViewer();
    viewer.extent = makeExtent(-100, 200, 300, -400);
    const mql = matchMedia.call(
      viewer,
      '(map-top-left-easting < 0)'
    );
    const onChange = vi.fn();
    mql.addEventListener('change', onChange);
    expect(mql.matches).toBe(true);

    viewer.extent = makeExtent(50, 200, 300, -400);
    viewer.emit('map-moveend');

    expect(mql.matches).toBe(false);
    expect(onChange).toHaveBeenCalledTimes(1);
  });
});

describe('matchMedia — prefers-color-scheme', () => {
  it('matches light when window.matchMedia says not dark', () => {
    colorScheme.dark = false;
    const viewer = new MockViewer();
    expect(
      matchMedia.call(viewer, '(prefers-color-scheme: light)').matches
    ).toBe(true);
    expect(
      matchMedia.call(viewer, '(prefers-color-scheme: dark)').matches
    ).toBe(false);
  });

  it('matches dark when window.matchMedia says dark', () => {
    colorScheme.dark = true;
    const viewer = new MockViewer();
    expect(
      matchMedia.call(viewer, '(prefers-color-scheme: dark)').matches
    ).toBe(true);
  });

  it('fires change when the OS-level preference flips', () => {
    const viewer = new MockViewer();
    const mql = matchMedia.call(
      viewer,
      '(prefers-color-scheme: dark)'
    );
    const onChange = vi.fn();
    mql.addEventListener('change', onChange);
    expect(mql.matches).toBe(false);

    colorScheme.set(true);

    expect(mql.matches).toBe(true);
    expect(onChange).toHaveBeenCalledTimes(1);
  });
});

describe('matchMedia — prefers-lang', () => {
  it('matches the primary subtag of navigator.language', () => {
    vi.stubGlobal('navigator', { language: 'en-CA' });
    const viewer = new MockViewer();
    expect(matchMedia.call(viewer, '(prefers-lang: en)').matches).toBe(
      true
    );
    expect(matchMedia.call(viewer, '(prefers-lang: fr)').matches).toBe(
      false
    );
  });

  it('picks up a fresh navigator.language on each evaluation', () => {
    vi.stubGlobal('navigator', { language: 'fr-CA' });
    const viewer = new MockViewer();
    expect(matchMedia.call(viewer, '(prefers-lang: fr)').matches).toBe(
      true
    );
  });
});

describe('matchMedia — compound queries', () => {
  it('composes multiple features with `and`', () => {
    const viewer = new MockViewer();
    viewer.projection = 'OSMTILE';
    viewer.zoom = 12;
    viewer.extent = makeExtent(-1000, 500, 1000, -500);
    const mql = matchMedia.call(
      viewer,
      '(map-projection: osmtile) and (map-zoom < 15) and (map-top-left-easting < 0)'
    );
    expect(mql.matches).toBe(true);
  });

  it('honours a top-level `not`', () => {
    const viewer = new MockViewer();
    viewer.zoom = 20;
    expect(
      matchMedia.call(viewer, 'not (map-zoom < 15)').matches
    ).toBe(true);
  });

  it('returns false when the extent is null and a bbox feature is used', () => {
    const viewer = new MockViewer();
    viewer.extent = null;
    // With `unknown` for the range feature, the overall query is
    // `unknown`, which the solver reports as not-true — matches
    // `window.matchMedia` semantics for unrecognised features.
    expect(
      matchMedia.call(viewer, '(map-top-left-easting < 0)').matches
    ).toBe(false);
  });
});

describe('matchMedia — listener lifecycle', () => {
  it('subscribes lazily and tears down after the last listener leaves', () => {
    const viewer = new MockViewer();
    // Spy on the addEventListener / removeEventListener calls so we
    // can verify the observe / stop-observe cadence.
    const addSpy = vi.spyOn(viewer, 'addEventListener');
    const removeSpy = vi.spyOn(viewer, 'removeEventListener');
    const mql = matchMedia.call(viewer, '(map-zoom < 15)');

    // No subscription until a listener is registered.
    expect(addSpy).not.toHaveBeenCalled();

    const listener = vi.fn();
    mql.addEventListener('change', listener);
    // At least the two viewer events (map-moveend + map-projectionchange).
    expect(addSpy.mock.calls.map((c) => c[0])).toEqual(
      expect.arrayContaining(['map-moveend', 'map-projectionchange'])
    );

    mql.removeEventListener('change', listener);
    expect(removeSpy.mock.calls.map((c) => c[0])).toEqual(
      expect.arrayContaining(['map-moveend', 'map-projectionchange'])
    );
  });

  it('does not fire change when the verdict is stable', () => {
    const viewer = new MockViewer();
    viewer.zoom = 10;
    const mql = matchMedia.call(viewer, '(map-zoom < 15)');
    const onChange = vi.fn();
    mql.addEventListener('change', onChange);

    // Zoom moves but stays inside the query bracket.
    viewer.zoom = 11;
    viewer.emit('map-moveend');
    viewer.zoom = 12;
    viewer.emit('map-moveend');

    expect(mql.matches).toBe(true);
    expect(onChange).not.toHaveBeenCalled();
  });
});
