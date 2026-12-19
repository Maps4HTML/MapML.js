import { describe, expect, it, beforeEach } from 'vitest';
import { MapHistory } from '../../src/mapml/handlers/MapHistory.js';

// Minimal ol/Map + ol/View stub. The handler only needs getView(),
// on/un('moveend', ...) and the view's get/set center/zoom. Programmatic
// replays (back/forward/reload) are expected to be suppressed from history
// via the traversal guard, so we fire a `moveend` after each set to mimic OL.
function createFakeMap(initialCenter = [0, 0], initialZoom = 0) {
  let center = initialCenter;
  let zoom = initialZoom;
  const listeners = [];
  const view = {
    getCenter: () => center,
    getZoom: () => zoom,
    setCenter: (c) => {
      center = c;
    },
    setZoom: (z) => {
      zoom = z;
    }
  };
  return {
    getView: () => view,
    on: (type, fn) => {
      if (type === 'moveend') listeners.push(fn);
    },
    un: (type, fn) => {
      const i = listeners.indexOf(fn);
      if (i >= 0) listeners.splice(i, 1);
    },
    // Test helper: simulate a user pan/zoom that ends in a `moveend`.
    userMoveTo: (c, z) => {
      center = c;
      zoom = z;
      listeners.forEach((fn) => fn());
    },
    // Test helper: OL fires one `moveend` after a programmatic view change.
    fireMoveEnd: () => listeners.forEach((fn) => fn()),
    getState: () => ({ center, zoom })
  };
}

describe('MapHistory — back/forward/reload navigation history', () => {
  let map;
  let history;

  beforeEach(() => {
    map = createFakeMap([0, 0], 0);
    history = new MapHistory(map);
    history.enable();
  });

  it('starts with only the initial location and everything disabled', () => {
    expect(history.getState()).toEqual({
      canBack: false,
      canForward: false,
      canReload: false
    });
  });

  it('enables Back/Reload after a user move', () => {
    map.userMoveTo([10, 20], 2);
    expect(history.getState()).toEqual({
      canBack: true,
      canForward: false,
      canReload: true
    });
  });

  it('back() restores the previous location and suppresses its moveend', () => {
    map.userMoveTo([10, 20], 2);
    history.back();
    map.fireMoveEnd(); // the replay-triggered moveend must be ignored
    expect(map.getState()).toEqual({ center: [0, 0], zoom: 0 });
    expect(history.getState()).toEqual({
      canBack: false,
      canForward: true,
      canReload: false
    });
  });

  it('forward() re-applies a location undone by back()', () => {
    map.userMoveTo([10, 20], 2);
    history.back();
    map.fireMoveEnd();
    history.forward();
    map.fireMoveEnd();
    expect(map.getState()).toEqual({ center: [10, 20], zoom: 2 });
    expect(history.getState()).toEqual({
      canBack: true,
      canForward: false,
      canReload: true
    });
  });

  it('truncates the future when moving after a back()', () => {
    map.userMoveTo([10, 20], 2);
    map.userMoveTo([30, 40], 3);
    history.back();
    map.fireMoveEnd();
    // A new user move here should discard the [30,40] future entry.
    map.userMoveTo([50, 60], 4);
    expect(history.getState().canForward).toBe(false);
  });

  it('reload() collapses history back to the initial location', () => {
    map.userMoveTo([10, 20], 2);
    map.userMoveTo([30, 40], 3);
    history.reload();
    map.fireMoveEnd();
    expect(map.getState()).toEqual({ center: [0, 0], zoom: 0 });
    expect(history.getState()).toEqual({
      canBack: false,
      canForward: false,
      canReload: false
    });
  });
});
