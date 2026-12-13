import { describe, expect, it } from 'vitest';
import {
  isMapmlView,
  isViewAvailable,
  MAPML_VIEWS,
  nextView,
  viewProfile,
  type MapmlView
} from './view';

describe('isMapmlView', () => {
  it('accepts the three known views', () => {
    expect(isMapmlView('map')).toBe(true);
    expect(isMapmlView('globe')).toBe(true);
    expect(isMapmlView('perspective')).toBe(true);
  });

  it('rejects unknown / empty / cased values', () => {
    expect(isMapmlView('table')).toBe(false);
    expect(isMapmlView('MAP')).toBe(false);
    expect(isMapmlView('')).toBe(false);
    expect(isMapmlView('globe ')).toBe(false);
  });
});

describe('viewProfile', () => {
  it('map view is a locked top-down mercator map', () => {
    expect(viewProfile('map')).toEqual({
      projection: 'mercator',
      allowTilt: false,
      defaultPitch: 0
    });
  });

  it('globe view uses the globe projection with tilt allowed, flat by default', () => {
    expect(viewProfile('globe')).toEqual({
      projection: 'globe',
      allowTilt: true,
      defaultPitch: 0
    });
  });

  it('perspective view is a tilted mercator camera (60deg default)', () => {
    expect(viewProfile('perspective')).toEqual({
      projection: 'mercator',
      allowTilt: true,
      defaultPitch: 60
    });
  });
});

describe('nextView', () => {
  it('cycles map -> globe -> perspective -> map', () => {
    expect(nextView('map')).toBe('globe');
    expect(nextView('globe')).toBe('perspective');
    expect(nextView('perspective')).toBe('map');
  });

  it('a full cycle returns to the start for every view', () => {
    for (const start of MAPML_VIEWS) {
      let v: MapmlView = start;
      for (let i = 0; i < MAPML_VIEWS.length; i++) v = nextView(v);
      expect(v).toBe(start);
    }
  });

  it('skips globe outside Web Mercator (map -> perspective -> map)', () => {
    for (const p of ['WGS84', 'CBMTILE', 'APSTILE']) {
      expect(nextView('map', p)).toBe('perspective');
      expect(nextView('perspective', p)).toBe('map');
      // A globe view left over from OSMTILE moves on to perspective.
      expect(nextView('globe', p)).toBe('perspective');
    }
    expect(nextView('map', 'GLOBE')).toBe('globe');
  });
});

describe('isViewAvailable', () => {
  it('globe is OSMTILE (and its GLOBE alias) only', () => {
    expect(isViewAvailable('globe', 'OSMTILE')).toBe(true);
    expect(isViewAvailable('globe', 'GLOBE')).toBe(true);
    for (const p of ['WGS84', 'CBMTILE', 'APSTILE']) {
      expect(isViewAvailable('globe', p)).toBe(false);
      expect(isViewAvailable('map', p)).toBe(true);
      expect(isViewAvailable('perspective', p)).toBe(true);
    }
  });
});
