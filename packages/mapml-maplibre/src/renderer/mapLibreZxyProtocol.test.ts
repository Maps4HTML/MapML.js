import { describe, expect, it } from 'vitest';
import { zxyTileUrl } from './mapLibreZxyProtocol';

describe('zxyTileUrl', () => {
  const entry = {
    template: 'https://t.example/{z}/{x}/{y}.png',
    zoomOffset: 1,
    projection: 'WGS84',
    scheme: 'xyz' as const
  };

  it("fills the template with MapML's zoom: quad tile (z + k)/x/y", () => {
    expect(zxyTileUrl(entry, 3, 5, 2)).toBe('https://t.example/2/5/2.png');
  });

  it('has no tile above MapML zoom 0', () => {
    expect(zxyTileUrl(entry, 0, 0, 0)).toBeNull();
  });

  it("counts a TMS row from the bottom of MapML's matrix, not the quad grid's", () => {
    // WGS84 zoom 2 has 4 rows; the quad grid at its level 3 has 8.
    expect(zxyTileUrl({ ...entry, scheme: 'tms' }, 3, 5, 0)).toBe('https://t.example/2/5/3.png');
  });
});
