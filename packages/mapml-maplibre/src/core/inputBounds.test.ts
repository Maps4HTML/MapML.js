import { describe, expect, it } from 'vitest';
import { inputsToPcrsBounds, inputsToZoomRange } from './inputBounds';
import type { MapInputDef } from './template';

const HALF_C = 20037508.342789244;

describe('inputsToPcrsBounds', () => {
  it('returns null when there are no location inputs', () => {
    expect(inputsToPcrsBounds([], 'OSMTILE')).toBeNull();
    expect(
      inputsToPcrsBounds(
        [{ name: 'z', type: 'zoom', min: 0, max: 19 }],
        'OSMTILE'
      )
    ).toBeNull();
  });

  it('returns null when only one axis is provided', () => {
    const inputs: MapInputDef[] = [
      { name: 'lon', type: 'location', axis: 'longitude', min: -75, max: -70 }
    ];
    expect(inputsToPcrsBounds(inputs, 'OSMTILE')).toBeNull();
  });

  it('returns null when min/max are missing on a location input', () => {
    const inputs: MapInputDef[] = [
      { name: 'lon', type: 'location', axis: 'longitude' },
      { name: 'lat', type: 'location', axis: 'latitude' }
    ];
    expect(inputsToPcrsBounds(inputs, 'OSMTILE')).toBeNull();
  });

  it('projects a GCRS pair to PCRS', () => {
    const inputs: MapInputDef[] = [
      { name: 'lon', type: 'location', axis: 'longitude', min: -75, max: -70 },
      { name: 'lat', type: 'location', axis: 'latitude', min: 45, max: 50 }
    ];
    const out = inputsToPcrsBounds(inputs, 'OSMTILE');
    expect(out).not.toBeNull();
    expect(out!.min[0]).toBeLessThan(out!.max[0]);
    expect(out!.min[1]).toBeLessThan(out!.max[1]);
  });

  it('passes a PCRS pair through', () => {
    const inputs: MapInputDef[] = [
      {
        name: 'e',
        type: 'location',
        axis: 'easting',
        min: -HALF_C,
        max: HALF_C
      },
      {
        name: 'n',
        type: 'location',
        axis: 'northing',
        min: -HALF_C,
        max: HALF_C
      }
    ];
    const out = inputsToPcrsBounds(inputs, 'OSMTILE');
    expect(out).toEqual({
      min: [-HALF_C, -HALF_C],
      max: [HALF_C, HALF_C]
    });
  });

  it('uses the zoom input\u2019s value for TILEMATRIX pairs', () => {
    // At zoom=2 there are 4 tiles per axis; tiles (1..2)\u00d7(1..2) span
    // the central quadrant \u2014 the (0..HALF_C) NE quadrant in PCRS.
    const inputs: MapInputDef[] = [
      { name: 'z', type: 'zoom', min: 0, max: 19, value: '2' },
      { name: 'x', type: 'location', axis: 'column', min: 1, max: 2 },
      { name: 'y', type: 'location', axis: 'row', min: 1, max: 2 }
    ];
    const out = inputsToPcrsBounds(inputs, 'OSMTILE');
    expect(out).not.toBeNull();
    // Central quadrant: columns 1..2 -> x in [-HALF_C/2, 0]? Let's check.
    // At zoom 2, n=4. col/n = 0.25..0.5. x = 2*HALF_C*(0.25..0.5 - 0.5) = -HALF_C/2..0.
    expect(out!.min[0]).toBeCloseTo(-HALF_C / 2, 3);
    expect(out!.max[0]).toBeCloseTo(0, 3);
    // rows 1..2 -> y = 2*HALF_C*(0.5 - 0.25..0.5) = 0..HALF_C/2 (top-heavy).
    // After normalisation min.y is the smaller value.
    expect(out!.min[1]).toBeCloseTo(0, 3);
    expect(out!.max[1]).toBeCloseTo(HALF_C / 2, 3);
  });

  it('falls back to zoom.min when the zoom input has no value', () => {
    // At zoom 4, 2^4 = 16 tiles per axis, so (0..16) = whole world.
    const inputs: MapInputDef[] = [
      { name: 'z', type: 'zoom', min: 4, max: 19 },
      { name: 'x', type: 'location', axis: 'column', min: 0, max: 16 },
      { name: 'y', type: 'location', axis: 'row', min: 0, max: 16 }
    ];
    const out = inputsToPcrsBounds(inputs, 'OSMTILE');
    expect(out).not.toBeNull();
    expect(out!.min[0]).toBeCloseTo(-HALF_C, 3);
    expect(out!.max[0]).toBeCloseTo(HALF_C, 3);
    expect(out!.min[1]).toBeCloseTo(-HALF_C, 3);
    expect(out!.max[1]).toBeCloseTo(HALF_C, 3);
  });

  it('rejects mixed-CS pairs (first CS wins, later ignored)', () => {
    // longitude locks CS=GCRS; the row input (TILEMATRIX) is then
    // ignored, so only the horizontal axis is filled -> null.
    const inputs: MapInputDef[] = [
      { name: 'lon', type: 'location', axis: 'longitude', min: -75, max: -70 },
      { name: 'row', type: 'location', axis: 'row', min: 0, max: 1 }
    ];
    expect(inputsToPcrsBounds(inputs, 'OSMTILE')).toBeNull();
  });

  it('returns null for an unknown projection', () => {
    const inputs: MapInputDef[] = [
      { name: 'lon', type: 'location', axis: 'longitude', min: -75, max: -70 },
      { name: 'lat', type: 'location', axis: 'latitude', min: 45, max: 50 }
    ];
    expect(inputsToPcrsBounds(inputs, 'NOT-A-PROJECTION')).toBeNull();
  });
});

describe('inputsToZoomRange', () => {
  it('extracts { minZoom, maxZoom } from a zoom input', () => {
    expect(
      inputsToZoomRange([{ name: 'z', type: 'zoom', min: 3, max: 6 }])
    ).toEqual({ minZoom: 3, maxZoom: 6 });
  });

  it('returns null when min or max is missing', () => {
    expect(
      inputsToZoomRange([{ name: 'z', type: 'zoom', min: 3 }])
    ).toBeNull();
    expect(
      inputsToZoomRange([{ name: 'z', type: 'zoom', max: 6 }])
    ).toBeNull();
  });

  it('returns null when there is no zoom input', () => {
    expect(inputsToZoomRange([])).toBeNull();
    expect(
      inputsToZoomRange([
        { name: 'x', type: 'location', axis: 'column', min: 0, max: 1 }
      ])
    ).toBeNull();
  });
});
