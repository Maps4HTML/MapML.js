import { describe, expect, it } from 'vitest';

import {
  evaluateFeaturesTemplate,
  evaluateImageTemplate,
  evaluateQueryTemplate,
  evaluateTileTemplate,
  resolveTemplateUrl,
  type ClickSnapshot,
  type MapInputDef,
  type ViewSnapshot
} from './template';

const OSMTILE = 'OSMTILE' as const;

const zoom: MapInputDef = { name: 'z', type: 'zoom', min: 0, max: 19 };
const col: MapInputDef = {
  name: 'x',
  type: 'location',
  axis: 'column',
  units: 'tilematrix'
};
const row: MapInputDef = {
  name: 'y',
  type: 'location',
  axis: 'row',
  units: 'tilematrix'
};

describe('evaluateTileTemplate', () => {
  it('rewrites z/x/y inputs to MapLibre-native tokens for an OSM-style tref', () => {
    const result = evaluateTileTemplate(
      'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
      [zoom, col, row]
    );
    expect(result).toEqual({
      kind: 'maplibre-tile',
      url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png'
    });
  });

  it('rewrites author-chosen variable names to MapLibre tokens', () => {
    const result = evaluateTileTemplate(
      'https://example.com/tiles/{level}/{col}/{row}.png',
      [
        { name: 'level', type: 'zoom', min: 0, max: 19 },
        { name: 'col', type: 'location', axis: 'column', units: 'tilematrix' },
        { name: 'row', type: 'location', axis: 'row', units: 'tilematrix' }
      ]
    );
    expect(result).toEqual({
      kind: 'maplibre-tile',
      url: 'https://example.com/tiles/{z}/{x}/{y}.png'
    });
  });

  it('errors when a referenced {token} has no matching <map-input>', () => {
    const result = evaluateTileTemplate(
      'https://example.com/{z}/{x}/{y}.png',
      [zoom, col] // no row input
    );
    expect(result.kind).toBe('error');
    if (result.kind === 'error') {
      expect(result.reason).toMatch(/\{y\}/);
      expect(result.reason).toMatch(/no <map-input/);
    }
  });

  it('errors for inputs with unsupported axis/units (e.g. gcrs)', () => {
    const result = evaluateTileTemplate(
      'https://example.com/{z}/{lon}/{lat}.png',
      [
        zoom,
        { name: 'lon', type: 'location', axis: 'longitude', units: 'gcrs' },
        { name: 'lat', type: 'location', axis: 'latitude', units: 'gcrs' }
      ]
    );
    expect(result.kind).toBe('error');
    if (result.kind === 'error') {
      expect(result.reason).toMatch(/not yet supported/i);
    }
  });

  it('errors when the tref has no variable tokens at all', () => {
    const result = evaluateTileTemplate(
      'https://example.com/single.png',
      [zoom, col, row]
    );
    expect(result.kind).toBe('error');
    if (result.kind === 'error') {
      expect(result.reason).toMatch(/no `\{name\}` variables/i);
    }
  });

  it('recognises the WMS bbox-per-tile shape (PCRS corners)', () => {
    const inputs: MapInputDef[] = [
      { name: 'z', type: 'zoom', min: 0, max: 18 },
      {
        name: 'txmin',
        type: 'location',
        axis: 'easting',
        units: 'tilematrix',
        position: 'top-left'
      },
      {
        name: 'tymin',
        type: 'location',
        axis: 'northing',
        units: 'tilematrix',
        position: 'bottom-left'
      },
      {
        name: 'txmax',
        type: 'location',
        axis: 'easting',
        units: 'tilematrix',
        position: 'top-right'
      },
      {
        name: 'tymax',
        type: 'location',
        axis: 'northing',
        units: 'tilematrix',
        position: 'top-left'
      }
    ];
    const result = evaluateTileTemplate(
      'https://wms.example/wms?BBOX={txmin},{tymin},{txmax},{tymax}',
      inputs
    );
    expect(result.kind).toBe('wms-tile');
    if (result.kind === 'wms-tile') {
      expect(result.templateUrl).toBe(
        'https://wms.example/wms?BBOX={txmin},{tymin},{txmax},{tymax}'
      );
      expect(result.cornerMap).toEqual({
        txmin: 'west',
        tymin: 'south',
        txmax: 'east',
        tymax: 'north'
      });
    }
  });

  it('substitutes zoom/static tokens but keeps corner tokens for the WMS shape', () => {
    const inputs: MapInputDef[] = [
      { name: 'z', type: 'zoom', min: 0, max: 18 },
      { name: 'fmt', type: 'hidden', value: 'image/png' },
      {
        name: 'w',
        type: 'location',
        axis: 'longitude',
        units: 'gcrs',
        position: 'top-left'
      },
      {
        name: 'e',
        type: 'location',
        axis: 'longitude',
        units: 'gcrs',
        position: 'top-right'
      },
      {
        name: 'n',
        type: 'location',
        axis: 'latitude',
        units: 'gcrs',
        position: 'top-left'
      },
      {
        name: 's',
        type: 'location',
        axis: 'latitude',
        units: 'gcrs',
        position: 'bottom-left'
      }
    ];
    const result = evaluateTileTemplate(
      'https://wms.example/wms?FORMAT={fmt}&ZOOM={z}&BBOX={w},{s},{e},{n}',
      inputs
    );
    expect(result.kind).toBe('wms-tile');
    if (result.kind === 'wms-tile') {
      // {z} is left alone (MapLibre substitutes it in the outer
      // `mapmlwmstile://…/{z}/{x}/{y}` wrapper); {fmt} is baked in.
      expect(result.templateUrl).toBe(
        'https://wms.example/wms?FORMAT=image/png&ZOOM={z}&BBOX={w},{s},{e},{n}'
      );
      // longitude/latitude axes: the tile's gcrs box
      expect(result.cornerMap).toEqual({
        w: 'gcrs-west',
        s: 'gcrs-south',
        e: 'gcrs-east',
        n: 'gcrs-north'
      });
    }
  });
});

describe('evaluateImageTemplate', () => {
  // A sample view snapshot chosen so the four bbox coordinates are
  // easy to eyeball in the substituted URL. Values are intentionally
  // asymmetric so a bug that mixes up which corner goes with which
  // axis is caught by string comparison rather than lucky symmetry.
  const view: ViewSnapshot = {
    widthPx: 800,
    heightPx: 600,
    zoom: 4,
    pcrs: {
      west: -1000000,
      south: -500000,
      east: 2000000,
      north: 1500000
    },
    gcrs: {
      west: -10,
      south: -5,
      east: 20,
      north: 15
    },
    gcrsBox: { west: -10, south: -5, east: 20, north: 15 }
  };

  const zoomInp: MapInputDef = { name: 'z', type: 'zoom', min: 0, max: 19 };
  const widthInp: MapInputDef = { name: 'w', type: 'width' };
  const heightInp: MapInputDef = { name: 'h', type: 'height' };

  // PCRS bbox inputs — one per corner-selecting position/axis pair.
  const pcrsWest: MapInputDef = {
    name: 'xmin',
    type: 'location',
    axis: 'easting',
    units: 'pcrs',
    position: 'top-left'
  };
  const pcrsEast: MapInputDef = {
    name: 'xmax',
    type: 'location',
    axis: 'easting',
    units: 'pcrs',
    position: 'bottom-right'
  };
  const pcrsNorth: MapInputDef = {
    name: 'ymax',
    type: 'location',
    axis: 'northing',
    units: 'pcrs',
    position: 'top-left'
  };
  const pcrsSouth: MapInputDef = {
    name: 'ymin',
    type: 'location',
    axis: 'northing',
    units: 'pcrs',
    position: 'bottom-right'
  };

  // GCRS bbox inputs
  const gcrsWest: MapInputDef = {
    name: 'w0',
    type: 'location',
    axis: 'longitude',
    units: 'gcrs',
    position: 'top-left'
  };
  const gcrsEast: MapInputDef = {
    name: 'e0',
    type: 'location',
    axis: 'longitude',
    units: 'gcrs',
    position: 'top-right'
  };
  const gcrsNorth: MapInputDef = {
    name: 'n0',
    type: 'location',
    axis: 'latitude',
    units: 'gcrs',
    position: 'top-left'
  };
  const gcrsSouth: MapInputDef = {
    name: 's0',
    type: 'location',
    axis: 'latitude',
    units: 'gcrs',
    position: 'bottom-left'
  };

  it('substitutes width/height + PCRS bbox for a WMS-shape URL', () => {
    const result = evaluateImageTemplate(
      'https://wms.example/wms?SERVICE=WMS&WIDTH={w}&HEIGHT={h}&BBOX={xmin},{ymin},{xmax},{ymax}',
      [widthInp, heightInp, pcrsWest, pcrsSouth, pcrsEast, pcrsNorth],
      OSMTILE,
      view
    );
    expect(result.kind).toBe('image');
    if (result.kind === 'image') {
      expect(result.url).toBe(
        'https://wms.example/wms?SERVICE=WMS&WIDTH=800&HEIGHT=600&BBOX=-1000000,-500000,2000000,1500000'
      );
      // Coordinates are always GCRS regardless of input units, in
      // MapLibre image-source order: TL, TR, BR, BL.
      expect(result.coordinates).toEqual([
        [-10, 15],
        [20, 15],
        [20, -5],
        [-10, -5]
      ]);
    }
  });

  it('substitutes a GCRS bbox in degrees', () => {
    const result = evaluateImageTemplate(
      'https://wms.example/wms?bbox={w0},{s0},{e0},{n0}',
      [gcrsWest, gcrsSouth, gcrsEast, gcrsNorth],
      OSMTILE,
      view
    );
    expect(result.kind).toBe('image');
    if (result.kind === 'image') {
      expect(result.url).toBe('https://wms.example/wms?bbox=-10,-5,20,15');
    }
  });

  it('resolves type="zoom" to the view snapshot zoom', () => {
    const result = evaluateImageTemplate(
      'https://wms.example/wms?z={z}&w={w}&h={h}&bbox={xmin},{ymin},{xmax},{ymax}',
      [zoomInp, widthInp, heightInp, pcrsWest, pcrsSouth, pcrsEast, pcrsNorth],
      OSMTILE,
      view
    );
    expect(result.kind).toBe('image');
    if (result.kind === 'image') {
      expect(result.url).toContain('z=4');
    }
  });

  it('accepts a hidden input with a static `value` and substitutes it verbatim', () => {
    const layers: MapInputDef = {
      name: 'layers',
      type: 'hidden',
      value: 'ROADS,STREAMS'
    };
    const result = evaluateImageTemplate(
      'https://wms.example/wms?LAYERS={layers}&w={w}&h={h}&bbox={xmin},{ymin},{xmax},{ymax}',
      [layers, widthInp, heightInp, pcrsWest, pcrsSouth, pcrsEast, pcrsNorth],
      OSMTILE,
      view
    );
    expect(result.kind).toBe('image');
    if (result.kind === 'image') {
      expect(result.url).toContain('LAYERS=ROADS,STREAMS');
    }
  });

  it('errors when a referenced {token} has no matching <map-input>', () => {
    const result = evaluateImageTemplate(
      'https://wms.example/wms?bbox={xmin},{ymin},{xmax},{ymax}',
      [pcrsWest, pcrsSouth, pcrsEast], // ymax missing
      OSMTILE,
      view
    );
    expect(result.kind).toBe('error');
    if (result.kind === 'error') {
      expect(result.reason).toMatch(/\{ymax\}/);
      expect(result.reason).toMatch(/no <map-input/);
    }
  });

  it('errors for location inputs whose axis/position combination has no cardinal edge', () => {
    // axis=column is tilematrix-only; it isn't a viewport-corner axis
    // for rel="image".
    const bogus: MapInputDef = {
      name: 'bad',
      type: 'location',
      axis: 'column',
      units: 'tilematrix',
      position: 'top-left'
    };
    const result = evaluateImageTemplate(
      'https://wms.example/wms?x={bad}&w={w}&h={h}&bbox={xmin},{ymin},{xmax},{ymax}',
      [bogus, widthInp, heightInp, pcrsWest, pcrsSouth, pcrsEast, pcrsNorth],
      OSMTILE,
      view
    );
    expect(result.kind).toBe('error');
    if (result.kind === 'error') {
      expect(result.reason).toMatch(/not a recognised rel="image" template variable/);
    }
  });

  it('resolves in any projection (the view snapshot carries its CRS)', () => {
    const result = evaluateImageTemplate(
      'https://wms.example/wms?bbox={xmin},{ymin},{xmax},{ymax}',
      [pcrsWest, pcrsSouth, pcrsEast, pcrsNorth],
      'CBMTILE',
      view
    );
    expect(result.kind).toBe('image');
  });

  it('errors when the tref has no variable tokens at all', () => {
    const result = evaluateImageTemplate(
      'https://wms.example/wms?fixed=1',
      [pcrsWest],
      OSMTILE,
      view
    );
    expect(result.kind).toBe('error');
    if (result.kind === 'error') {
      expect(result.reason).toMatch(/no `\{name\}` variables/i);
    }
  });
});

describe('evaluateQueryTemplate', () => {
  const view: ViewSnapshot = {
    widthPx: 800,
    heightPx: 600,
    zoom: 4,
    pcrs: { west: -1000000, south: -500000, east: 2000000, north: 1500000 },
    gcrs: { west: -10, south: -5, east: 20, north: 15 },
    gcrsBox: { west: -10, south: -5, east: 20, north: 15 }
  };

  const click: ClickSnapshot = {
    iPx: 320,
    jPx: 240,
    gcrs: { lng: 2.5, lat: 5 },
    pcrs: { easting: 278298.6, northing: 557305.3 },
    tcrs: { x: 2144, y: 1873 },
    tilematrix: { column: 8, row: 7 },
    tile: { i: 96, j: 81 },
    tileBounds: { west: 250000, south: 500000, east: 350000, north: 600000 },
    tileGcrsBox: { west: 2.25, south: 4.5, east: 3.15, north: 5.4 }
  };

  const zoomInp: MapInputDef = { name: 'z', type: 'zoom', min: 0, max: 19 };
  const widthInp: MapInputDef = { name: 'w', type: 'width' };
  const heightInp: MapInputDef = { name: 'h', type: 'height' };

  // Cursor-relative shapes (query-only).
  const mapI: MapInputDef = { name: 'i', type: 'location', units: 'map', axis: 'i' };
  const mapJ: MapInputDef = { name: 'j', type: 'location', units: 'map', axis: 'j' };
  const tileI: MapInputDef = { name: 'ti', type: 'location', units: 'tile', axis: 'i' };
  const tileJ: MapInputDef = { name: 'tj', type: 'location', units: 'tile', axis: 'j' };
  const tmCol: MapInputDef = {
    name: 'col',
    type: 'location',
    units: 'tilematrix',
    axis: 'column'
  };
  const tmRow: MapInputDef = {
    name: 'row',
    type: 'location',
    units: 'tilematrix',
    axis: 'row'
  };
  const tcrsX: MapInputDef = { name: 'tx', type: 'location', units: 'tcrs', axis: 'x' };
  const tcrsY: MapInputDef = { name: 'ty', type: 'location', units: 'tcrs', axis: 'y' };
  const clickEasting: MapInputDef = {
    name: 'cx',
    type: 'location',
    units: 'pcrs',
    axis: 'easting'
  };
  const clickNorthing: MapInputDef = {
    name: 'cy',
    type: 'location',
    units: 'pcrs',
    axis: 'northing'
  };
  const clickLon: MapInputDef = {
    name: 'lon',
    type: 'location',
    units: 'gcrs',
    axis: 'longitude'
  };
  const clickLat: MapInputDef = {
    name: 'lat',
    type: 'location',
    units: 'gcrs',
    axis: 'latitude'
  };

  // Viewport-corner shapes (shared with rel="image").
  const bboxWest: MapInputDef = {
    name: 'xmin',
    type: 'location',
    axis: 'easting',
    units: 'pcrs',
    position: 'top-left'
  };
  const bboxSouth: MapInputDef = {
    name: 'ymin',
    type: 'location',
    axis: 'northing',
    units: 'pcrs',
    position: 'bottom-left'
  };
  const bboxEast: MapInputDef = {
    name: 'xmax',
    type: 'location',
    axis: 'easting',
    units: 'pcrs',
    position: 'bottom-right'
  };
  const bboxNorth: MapInputDef = {
    name: 'ymax',
    type: 'location',
    axis: 'northing',
    units: 'pcrs',
    position: 'top-right'
  };

  // Per-tile bbox shapes: `units="tilematrix"` + a corner position
  // resolves to the clicked tile's PCRS bbox edge (GeoServer's
  // tile-shaped WMS GetFeatureInfo request).
  const tileBboxWest: MapInputDef = {
    name: 'txmin',
    type: 'location',
    axis: 'easting',
    units: 'tilematrix',
    position: 'top-left'
  };
  const tileBboxSouth: MapInputDef = {
    name: 'tymin',
    type: 'location',
    axis: 'northing',
    units: 'tilematrix',
    position: 'bottom-left'
  };
  const tileBboxEast: MapInputDef = {
    name: 'txmax',
    type: 'location',
    axis: 'easting',
    units: 'tilematrix',
    position: 'top-right'
  };
  const tileBboxNorth: MapInputDef = {
    name: 'tymax',
    type: 'location',
    axis: 'northing',
    units: 'tilematrix',
    position: 'top-left'
  };

  it('substitutes cursor pixel coords (i/j) for MAP-units location inputs', () => {
    const result = evaluateQueryTemplate(
      'https://wms.example/query?i={i}&j={j}&w={w}&h={h}',
      [mapI, mapJ, widthInp, heightInp],
      OSMTILE,
      view,
      click
    );
    expect(result.kind).toBe('query');
    if (result.kind === 'query') {
      expect(result.url).toBe('https://wms.example/query?i=320&j=240&w=800&h=600');
    }
  });

  it('substitutes tile-local cursor pixel coords for TILE-units location inputs', () => {
    const result = evaluateQueryTemplate(
      'https://q.example/q?ti={ti}&tj={tj}',
      [tileI, tileJ],
      OSMTILE,
      view,
      click
    );
    expect(result.kind).toBe('query');
    if (result.kind === 'query') {
      expect(result.url).toBe('https://q.example/q?ti=96&tj=81');
    }
  });

  it('substitutes tilematrix column/row for TILEMATRIX-units cursor inputs (no position)', () => {
    const result = evaluateQueryTemplate(
      'https://q.example/q?col={col}&row={row}',
      [tmCol, tmRow],
      OSMTILE,
      view,
      click
    );
    expect(result.kind).toBe('query');
    if (result.kind === 'query') {
      expect(result.url).toBe('https://q.example/q?col=8&row=7');
    }
  });

  it('substitutes TCRS cursor pixel coords for TCRS-units cursor inputs (no position)', () => {
    const result = evaluateQueryTemplate(
      'https://q.example/q?x={tx}&y={ty}',
      [tcrsX, tcrsY],
      OSMTILE,
      view,
      click
    );
    expect(result.kind).toBe('query');
    if (result.kind === 'query') {
      expect(result.url).toBe('https://q.example/q?x=2144&y=1873');
    }
  });

  it('substitutes cursor PCRS coords (easting/northing) when no position is set', () => {
    const result = evaluateQueryTemplate(
      'https://q.example/q?e={cx}&n={cy}',
      [clickEasting, clickNorthing],
      OSMTILE,
      view,
      click
    );
    expect(result.kind).toBe('query');
    if (result.kind === 'query') {
      expect(result.url).toBe('https://q.example/q?e=278298.6&n=557305.3');
    }
  });

  it('substitutes cursor GCRS coords (lon/lat) when no position is set', () => {
    const result = evaluateQueryTemplate(
      'https://q.example/q?lon={lon}&lat={lat}',
      [clickLon, clickLat],
      OSMTILE,
      view,
      click
    );
    expect(result.kind).toBe('query');
    if (result.kind === 'query') {
      expect(result.url).toBe('https://q.example/q?lon=2.5&lat=5');
    }
  });

  it('reuses the rel="image" viewport-corner branch for PCRS bbox inputs with `position`', () => {
    const result = evaluateQueryTemplate(
      'https://q.example/q?bbox={xmin},{ymin},{xmax},{ymax}',
      [bboxWest, bboxSouth, bboxEast, bboxNorth],
      OSMTILE,
      view,
      click
    );
    expect(result.kind).toBe('query');
    if (result.kind === 'query') {
      expect(result.url).toBe(
        'https://q.example/q?bbox=-1000000,-500000,2000000,1500000'
      );
    }
  });

  it('resolves TILEMATRIX bbox corners to the clicked tile\u2019s PCRS bbox (not the viewport)', () => {
    const result = evaluateQueryTemplate(
      'https://q.example/q?bbox={txmin},{tymin},{txmax},{tymax}',
      [tileBboxWest, tileBboxSouth, tileBboxEast, tileBboxNorth],
      OSMTILE,
      view,
      click
    );
    expect(result.kind).toBe('query');
    if (result.kind === 'query') {
      // click.tileBounds = { west: 250000, south: 500000, east: 350000, north: 600000 }
      expect(result.url).toBe('https://q.example/q?bbox=250000,500000,350000,600000');
    }
  });

  it('mixes tile bbox corners with tile-local i/j (GeoServer tiled GetFeatureInfo shape)', () => {
    const result = evaluateQueryTemplate(
      'https://wms.example/q?bbox={txmin},{tymin},{txmax},{tymax}&x={ti}&y={tj}',
      [tileBboxWest, tileBboxSouth, tileBboxEast, tileBboxNorth, tileI, tileJ],
      OSMTILE,
      view,
      click
    );
    expect(result.kind).toBe('query');
    if (result.kind === 'query') {
      expect(result.url).toBe(
        'https://wms.example/q?bbox=250000,500000,350000,600000&x=96&y=81'
      );
    }
  });

  it('mixes cursor + viewport variables in a single tref (WMS GetFeatureInfo shape)', () => {
    const result = evaluateQueryTemplate(
      'https://wms.example/q?i={i}&j={j}&w={w}&h={h}&bbox={xmin},{ymin},{xmax},{ymax}&z={z}',
      [mapI, mapJ, widthInp, heightInp, bboxWest, bboxSouth, bboxEast, bboxNorth, zoomInp],
      OSMTILE,
      view,
      click
    );
    expect(result.kind).toBe('query');
    if (result.kind === 'query') {
      expect(result.url).toBe(
        'https://wms.example/q?i=320&j=240&w=800&h=600&bbox=-1000000,-500000,2000000,1500000&z=4'
      );
    }
  });

  it('errors when a referenced {token} has no matching <map-input>', () => {
    const result = evaluateQueryTemplate(
      'https://q.example/q?i={i}&missing={oops}',
      [mapI],
      OSMTILE,
      view,
      click
    );
    expect(result.kind).toBe('error');
    if (result.kind === 'error') {
      expect(result.reason).toMatch(/\{oops\}/);
      expect(result.reason).toMatch(/no <map-input/);
    }
  });

  it('errors for unrecognised axis/units combinations', () => {
    // axis="row" with units="tile" isn't a recognised cursor shape.
    const bogus: MapInputDef = {
      name: 'bad',
      type: 'location',
      units: 'tile',
      axis: 'row'
    };
    const result = evaluateQueryTemplate(
      'https://q.example/q?x={bad}',
      [bogus],
      OSMTILE,
      view,
      click
    );
    expect(result.kind).toBe('error');
    if (result.kind === 'error') {
      expect(result.reason).toMatch(/not a recognised rel="query" template variable/);
    }
  });

  it('resolves in any projection (the snapshots carry its CRS)', () => {
    const result = evaluateQueryTemplate(
      'https://q.example/q?i={i}&j={j}',
      [mapI, mapJ],
      'CBMTILE',
      view,
      click
    );
    expect(result.kind).toBe('query');
  });

  it('passes a tref without variable tokens through unchanged, as MapML.js does', () => {
    const result = evaluateQueryTemplate(
      'https://q.example/q?fixed=1',
      [mapI],
      OSMTILE,
      view,
      click
    );
    expect(result).toEqual({ kind: 'query', url: 'https://q.example/q?fixed=1' });
  });
});

describe('evaluateFeaturesTemplate', () => {
  const view: ViewSnapshot = {
    widthPx: 800,
    heightPx: 600,
    zoom: 4,
    pcrs: {
      west: -1000000,
      south: -500000,
      east: 2000000,
      north: 1500000
    },
    gcrs: {
      west: -10,
      south: -5,
      east: 20,
      north: 15
    },
    gcrsBox: { west: -10, south: -5, east: 20, north: 15 }
  };

  const zoomInp: MapInputDef = { name: 'z', type: 'zoom', min: 0, max: 19 };
  const widthInp: MapInputDef = { name: 'w', type: 'width' };
  const heightInp: MapInputDef = { name: 'h', type: 'height' };
  const gcrsWest: MapInputDef = {
    name: 'w0',
    type: 'location',
    axis: 'longitude',
    units: 'gcrs',
    position: 'top-left'
  };
  const gcrsEast: MapInputDef = {
    name: 'e0',
    type: 'location',
    axis: 'longitude',
    units: 'gcrs',
    position: 'top-right'
  };
  const gcrsNorth: MapInputDef = {
    name: 'n0',
    type: 'location',
    axis: 'latitude',
    units: 'gcrs',
    position: 'top-left'
  };
  const gcrsSouth: MapInputDef = {
    name: 's0',
    type: 'location',
    axis: 'latitude',
    units: 'gcrs',
    position: 'bottom-left'
  };

  it('substitutes the standard rel="image" set (width/height/zoom + gcrs bbox)', () => {
    const result = evaluateFeaturesTemplate(
      'https://features.example/mapml?w={w}&h={h}&z={z}&bbox={w0},{s0},{e0},{n0}',
      [widthInp, heightInp, zoomInp, gcrsWest, gcrsSouth, gcrsEast, gcrsNorth],
      OSMTILE,
      view
    );
    expect(result).toEqual({
      kind: 'features',
      url: 'https://features.example/mapml?w=800&h=600&z=4&bbox=-10,-5,20,15'
    });
  });

  it('errors when the tref has no variable tokens at all', () => {
    const result = evaluateFeaturesTemplate(
      'https://features.example/mapml?fixed=1',
      [zoomInp],
      OSMTILE,
      view
    );
    expect(result.kind).toBe('error');
    if (result.kind === 'error') {
      expect(result.reason).toMatch(/no `\{name\}` variables/i);
    }
  });

  it('errors when a referenced {token} has no matching <map-input>', () => {
    const result = evaluateFeaturesTemplate(
      'https://features.example/mapml?w={w}&missing={q}',
      [widthInp],
      OSMTILE,
      view
    );
    expect(result.kind).toBe('error');
    if (result.kind === 'error') {
      expect(result.reason).toMatch(/\{q\}/);
      expect(result.reason).toMatch(/no <map-input/);
    }
  });

  it('resolves in any projection (the view snapshot carries its CRS)', () => {
    const result = evaluateFeaturesTemplate(
      'https://features.example/mapml?z={z}',
      [zoomInp],
      'CBMTILE',
      view
    );
    expect(result.kind).toBe('features');
  });
});

describe('resolveTemplateUrl', () => {
  const style = 'https://example.test/VectorTileServer/resources/styles/root.json';

  it('resolves a relative URL against the base, keeping its placeholders', () => {
    expect(resolveTemplateUrl('../fonts/{fontstack}/{range}.pbf', style)).toBe(
      'https://example.test/VectorTileServer/resources/fonts/{fontstack}/{range}.pbf'
    );
    expect(resolveTemplateUrl('../sprites/sprite', style)).toBe(
      'https://example.test/VectorTileServer/resources/sprites/sprite'
    );
  });

  it('returns an absolute URL unchanged, braces and all', () => {
    const url = 'https://tiles.example.test/{z}/{y}/{x}.pbf';
    expect(resolveTemplateUrl(url, style)).toBe(url);
  });
});
