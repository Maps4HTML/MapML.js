import { describe, expect, it } from 'vitest';
import {
  isMapMetaName,
  parseExtentMeta,
  parseMetaContent,
  parseZoomMeta
} from './mapMeta';
import { osmtileGcrsToPcrs, osmtileTilematrixToPcrs, osmtileTcrsToPcrs } from './crs';

describe('isMapMetaName', () => {
  it('accepts the four MapML-defined names', () => {
    expect(isMapMetaName('projection')).toBe(true);
    expect(isMapMetaName('extent')).toBe(true);
    expect(isMapMetaName('cs')).toBe(true);
    expect(isMapMetaName('zoom')).toBe(true);
  });
  it('rejects unknown names', () => {
    expect(isMapMetaName('viewport')).toBe(false);
    expect(isMapMetaName('')).toBe(false);
  });
});

describe('parseMetaContent', () => {
  it('returns an empty object for null', () => {
    expect(parseMetaContent(null)).toEqual({});
  });

  it('splits comma-separated key=value pairs and trims whitespace', () => {
    expect(parseMetaContent(' a=1, b = 2 ,c=three ')).toEqual({
      a: '1',
      b: '2',
      c: 'three'
    });
  });

  it('preserves "=" within the value', () => {
    expect(parseMetaContent('foo=a=b=c')).toEqual({ foo: 'a=b=c' });
  });

  it('skips items without an "=" or with an empty key', () => {
    expect(parseMetaContent('foo,bar=baz,=ignored')).toEqual({ bar: 'baz' });
  });

  it('lets the last duplicate key win', () => {
    expect(parseMetaContent('a=1,a=2')).toEqual({ a: '2' });
  });
});

describe('parseExtentMeta', () => {
  it('parses a GCRS extent into PCRS bounds', () => {
    const out = parseExtentMeta(
      'top-left-longitude=-100,top-left-latitude=50,' +
        'bottom-right-longitude=-50,bottom-right-latitude=20',
      'OSMTILE'
    );
    // Expected bounds derived through the same closed-form transform.
    const [xTl, yTl] = osmtileGcrsToPcrs(-100, 50);
    const [xBr, yBr] = osmtileGcrsToPcrs(-50, 20);
    expect(out).not.toBeNull();
    expect(out!.bounds.min[0]).toBeCloseTo(Math.min(xTl, xBr), 6);
    expect(out!.bounds.min[1]).toBeCloseTo(Math.min(yTl, yBr), 6);
    expect(out!.bounds.max[0]).toBeCloseTo(Math.max(xTl, xBr), 6);
    expect(out!.bounds.max[1]).toBeCloseTo(Math.max(yTl, yBr), 6);
    expect(out!.zoom).toBeUndefined();
  });

  it('captures an optional zoom', () => {
    const out = parseExtentMeta(
      'top-left-longitude=-100,top-left-latitude=50,' +
        'bottom-right-longitude=-50,bottom-right-latitude=20,zoom=4',
      'OSMTILE'
    );
    expect(out).not.toBeNull();
    expect(out!.zoom).toBe(4);
  });

  it('parses a PCRS extent directly (no reprojection)', () => {
    const out = parseExtentMeta(
      'top-left-easting=-7786477,top-left-northing=7928344,' +
        'bottom-right-easting=7148753,bottom-right-northing=-927808',
      'OSMTILE'
    );
    expect(out).not.toBeNull();
    // Author supplied top-left = north-west (min-x, max-y),
    // bottom-right = south-east (max-x, min-y). The parser normalises.
    expect(out!.bounds.min).toEqual([-7786477, -927808]);
    expect(out!.bounds.max).toEqual([7148753, 7928344]);
  });

  it('parses a TILEMATRIX extent with a required zoom', () => {
    const out = parseExtentMeta(
      'top-left-column=1,top-left-row=1,' +
        'bottom-right-column=3,bottom-right-row=3,zoom=2',
      'OSMTILE'
    );
    expect(out).not.toBeNull();
    // TILEMATRIX rows grow southward: top-left row 1 -> max y (PCRS),
    // bottom-right row 3 -> min y.
    const [xTl, yTop] = osmtileTilematrixToPcrs(1, 1, 2);
    const [xBr, yBot] = osmtileTilematrixToPcrs(3, 3, 2);
    expect(out!.bounds.min[0]).toBeCloseTo(Math.min(xTl, xBr), 6);
    expect(out!.bounds.max[0]).toBeCloseTo(Math.max(xTl, xBr), 6);
    expect(out!.bounds.min[1]).toBeCloseTo(Math.min(yTop, yBot), 6);
    expect(out!.bounds.max[1]).toBeCloseTo(Math.max(yTop, yBot), 6);
    expect(out!.zoom).toBe(2);
  });

  it('parses a TCRS extent with a required zoom', () => {
    const out = parseExtentMeta(
      'top-left-x=256,top-left-y=256,' +
        'bottom-right-x=768,bottom-right-y=768,zoom=2',
      'OSMTILE'
    );
    expect(out).not.toBeNull();
    const [xTl, yTop] = osmtileTcrsToPcrs(256, 256, 2);
    const [xBr, yBot] = osmtileTcrsToPcrs(768, 768, 2);
    expect(out!.bounds.min[0]).toBeCloseTo(Math.min(xTl, xBr), 6);
    expect(out!.bounds.max[0]).toBeCloseTo(Math.max(xTl, xBr), 6);
    expect(out!.bounds.min[1]).toBeCloseTo(Math.min(yTop, yBot), 6);
    expect(out!.bounds.max[1]).toBeCloseTo(Math.max(yTop, yBot), 6);
  });

  it('returns null when TCRS is supplied without a zoom', () => {
    expect(
      parseExtentMeta(
        'top-left-x=256,top-left-y=256,' +
          'bottom-right-x=768,bottom-right-y=768',
        'OSMTILE'
      )
    ).toBeNull();
  });

  it('returns null when TILEMATRIX is supplied without a zoom', () => {
    expect(
      parseExtentMeta(
        'top-left-column=1,top-left-row=1,' +
          'bottom-right-column=3,bottom-right-row=3',
        'OSMTILE'
      )
    ).toBeNull();
  });

  it('returns null when a required corner key is missing', () => {
    expect(
      parseExtentMeta('top-left-longitude=-100,top-left-latitude=50', 'OSMTILE')
    ).toBeNull();
  });

  it('returns null when any coordinate fails to parse as a number', () => {
    expect(
      parseExtentMeta(
        'top-left-longitude=-100,top-left-latitude=fifty,' +
          'bottom-right-longitude=-50,bottom-right-latitude=20',
        'OSMTILE'
      )
    ).toBeNull();
  });

  it('returns null on unknown axis names', () => {
    expect(
      parseExtentMeta(
        'top-left-frobnitz=1,bottom-right-frobnitz=2',
        'OSMTILE'
      )
    ).toBeNull();
  });
});

describe('parseZoomMeta', () => {
  it('parses "min=N,max=M"', () => {
    expect(parseZoomMeta('min=3,max=8')).toEqual({ min: 3, max: 8 });
  });
  it('tolerates whitespace', () => {
    expect(parseZoomMeta(' min = 0 , max = 19 ')).toEqual({ min: 0, max: 19 });
  });
  it('returns null when either key is missing', () => {
    expect(parseZoomMeta('min=3')).toBeNull();
    expect(parseZoomMeta('max=8')).toBeNull();
  });
  it('returns null on non-numeric values', () => {
    expect(parseZoomMeta('min=foo,max=8')).toBeNull();
  });
});
